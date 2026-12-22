// Refreshes data/stats.json from the GitHub API.
// Any failed request keeps the previous value so the profile never blanks out.
import { readFile, writeFile, rm } from 'node:fs/promises';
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
async function step(name, fn) {
  try {
    return await fn();
  } catch (e) {
    console.warn(`! ${name}: ${String(e.message).split('\n')[0]} (keeping previous value)`);
    return undefined;
  }
}

const out = structuredClone(prev);

const user = await step('user', () => api(`/users/${cfg.user}`));
if (user) Object.assign(out, { followers: user.followers, publicRepos: user.public_repos, joined: user.created_at });

const owned = await step('repos', () => api(`/users/${cfg.user}/repos?per_page=100&type=owner`));
if (owned) {
  const mine = owned.filter((r) => !r.fork);
  out.ownStars = mine.reduce((s, r) => s + r.stargazers_count, 0);
  out.ownForks = mine.reduce((s, r) => s + r.forks_count, 0);
  const latest = mine
    .filter((r) => r.name.toLowerCase() !== cfg.user.toLowerCase())
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at))[0];
  if (latest) out.latest = { repo: latest.full_name, pushed: latest.pushed_at };
}

out.repos = { ...(prev.repos || {}) };
for (const item of cfg.works) {
  if (item.url) continue; // external showcase entry (no public GitHub repo)
  const listed = owned?.find((r) => r.full_name.toLowerCase() === item.repo.toLowerCase());
  const r = listed || (await step(item.repo, () => api(`/repos/${item.repo}`)));
  if (r) out.repos[item.repo] = { stars: r.stargazers_count, forks: r.forks_count, language: r.language, created: r.created_at };
}

async function calendarFromHtml() {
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
}

async function calendarFromGraphql() {
  if (!token) throw new Error('no token');
  const query = 'query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}';
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: cfg.user } }),
  });
  const j = await r.json();
  if (!r.ok || j.errors) throw new Error(JSON.stringify(j.errors || r.status));
  const cal = j.data.user.contributionsCollection.contributionCalendar;
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  return { start: days[0].date, total: cal.totalContributions, counts: days.map((d) => d.contributionCount) };
}

const cal = (await step('calendar (profile page)', calendarFromHtml)) ?? (await step('calendar (GraphQL)', calendarFromGraphql));
if (cal) out.contributions = cal;

const strip = ({ updated, ...rest }) => JSON.stringify(rest);
if (strip(out) !== strip(prev)) out.updated = new Date().toISOString();
await writeFile(statsPath, `${JSON.stringify(out, null, 2)}\n`);
console.log(`stats: ${out.publicRepos} repos · ${out.ownStars} stars · ${out.contributions?.total} contributions`);
