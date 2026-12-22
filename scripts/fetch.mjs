// Refreshes data/stats.json from the GitHub API, including dynamically discovered
// repositories where the user recently contributed commits (both own & upstream OSS).
// Any failed request keeps the previous value so the profile never blanks out.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const cfg = JSON.parse(await readFile(new URL('data/config.json', root), 'utf8'));
const statsPath = new URL('data/stats.json', root);
const prev = existsSync(statsPath) ? JSON.parse(await readFile(statsPath, 'utf8')) : {};
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const UA = { 'User-Agent': `${cfg.user}-profile-readme` };
const H = { ...UA, Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };

async function api(path) {
  const r = await fetch(`https://api.github.com${path}`, { headers: H });
  if (!r.ok) throw new Error(`${path} -> HTTP ${r.status}`);
  return r.json();
}
async function graphql(query, variables) {
  if (!token) throw new Error('no token');
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (!r.ok || j.errors) throw new Error(JSON.stringify(j.errors || r.status));
  return j.data;
}
async function step(name, fn) {
  try {
    return await fn();
  } catch (e) {
    console.warn(`! ${name}: ${String(e.message).split('\n')[0]} (keeping previous value)`);
    return undefined;
  }
}

const out = structuredClone(prev);
const skipRepos = new Set([`${cfg.user}/${cfg.user}`.toLowerCase(), ...(cfg.excludeRepos || []).map((s) => s.toLowerCase())]);

const user = await step('user', () => api(`/users/${cfg.user}`));
if (user) Object.assign(out, { followers: user.followers, publicRepos: user.public_repos, joined: user.created_at });

const owned = await step('repos', () => api(`/users/${cfg.user}/repos?per_page=100&type=owner&sort=pushed`));
if (owned) {
  const mine = owned.filter((r) => !r.fork && !r.private);
  out.ownStars = mine.reduce((s, r) => s + r.stargazers_count, 0);
  out.ownForks = mine.reduce((s, r) => s + r.forks_count, 0);
  const latest = mine
    .filter((r) => !skipRepos.has(r.full_name.toLowerCase()))
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at))[0];
  if (latest) out.latest = { repo: latest.full_name, pushed: latest.pushed_at };
}

// Dynamically collect recent public repos with commits via GraphQL commitContributionsByRepository.
const gqlData = await step('recent commits (GraphQL)', () =>
  graphql(
    `query($login:String!){
      user(login:$login){
        contributionsCollection{
          contributionCalendar{
            totalContributions
            weeks{ contributionDays{ date contributionCount } }
          }
          commitContributionsByRepository(maxRepositories:30){
            repository{
              nameWithOwner description url isPrivate stargazerCount
              primaryLanguage{ name } createdAt pushedAt
            }
            contributions(first:1){
              totalCount
              nodes{ occurredAt }
            }
          }
        }
      }
    }`,
    { login: cfg.user }
  )
);

const mergedByRepo = new Map();
if (gqlData?.user?.contributionsCollection) {
  const cc = gqlData.user.contributionsCollection;
  const cal = cc.contributionCalendar;
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  out.contributions = { start: days[0].date, total: cal.totalContributions, counts: days.map((d) => d.contributionCount) };

  for (const item of cc.commitContributionsByRepository || []) {
    const r = item.repository;
    if (!r || r.isPrivate || skipRepos.has(r.nameWithOwner.toLowerCase())) continue;
    const lastCommit = item.contributions?.nodes?.[0]?.occurredAt || r.pushedAt;
    mergedByRepo.set(r.nameWithOwner.toLowerCase(), {
      repo: r.nameWithOwner,
      url: r.url,
      description: r.description || '',
      stars: r.stargazerCount || 0,
      language: r.primaryLanguage?.name || '',
      commits: item.contributions?.totalCount || 0,
      lastCommit,
      created: r.createdAt,
    });
  }
}

// Supplement with recently pushed public non-fork own repos
if (owned) {
  for (const r of owned) {
    if (r.private || r.fork || skipRepos.has(r.full_name.toLowerCase())) continue;
    const key = r.full_name.toLowerCase();
    if (!mergedByRepo.has(key)) {
      mergedByRepo.set(key, {
        repo: r.full_name,
        url: r.html_url,
        description: r.description || '',
        stars: r.stargazers_count || 0,
        language: r.language || '',
        commits: 0,
        lastCommit: r.pushed_at,
        created: r.created_at,
      });
    }
  }
}

// Sort by most recent commit/activity first, prioritizing repos with actual commits when dates are close
const limit = cfg.recentWorksLimit || 6;
const sorted = [...mergedByRepo.values()].sort((a, b) => {
  const aHas = a.commits > 0 ? 1 : 0;
  const bHas = b.commits > 0 ? 1 : 0;
  if (aHas !== bHas) return bHas - aHas;
  return String(b.lastCommit || '').localeCompare(String(a.lastCommit || ''));
});
if (sorted.length) {
  out.recentWorks = sorted.slice(0, limit);
  out.moreRepos = sorted.slice(limit, limit + 6).map((x) => x.repo);
  if (out.recentWorks[0]) out.latest = { repo: out.recentWorks[0].repo, pushed: out.recentWorks[0].lastCommit };
}

// Fallback calendar from public HTML if GraphQL was unavailable
if (!out.contributions) {
  const cal = await step('calendar (profile page)', async () => {
    const r = await fetch(`https://github.com/users/${cfg.user}/contributions`, { headers: UA });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const html = await r.text();
    const dateById = {};
    for (const [tag] of html.matchAll(/<td\b[^>]*>/g)) {
      const d = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
      const id = tag.match(/id="(contribution-day-component-\d+-\d+)"/);
      if (d && id) dateById[id[1]] = d[1];
    }
    const counts = {};
    for (const m of html.matchAll(/<tool-tip\b[^>]*for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
      const date = dateById[m[1]];
      if (!date) continue;
      const n = m[2].match(/^\s*([\d,]+)\s+contribution/);
      counts[date] = n ? Number(n[1].replace(/,/g, '')) : 0;
    }
    const dates = Object.keys(counts).sort();
    if (dates.length < 300) throw new Error(`only parsed ${dates.length} days`);
    const series = [];
    for (let t = Date.parse(`${dates[0]}T00:00:00Z`), end = Date.parse(`${dates.at(-1)}T00:00:00Z`); t <= end; t += 864e5) {
      series.push(counts[new Date(t).toISOString().slice(0, 10)] ?? 0);
    }
    return { start: dates[0], total: series.reduce((a, b) => a + b, 0), counts: series };
  });
  if (cal) out.contributions = cal;
}

const strip = ({ updated, ...rest }) => JSON.stringify(rest);
if (strip(out) !== strip(prev)) out.updated = new Date().toISOString();
await writeFile(statsPath, `${JSON.stringify(out, null, 2)}\n`);
console.log(`stats: ${out.publicRepos} repos · ${out.contributions?.total} contributions · ${out.recentWorks?.length || 0} recent works`);
