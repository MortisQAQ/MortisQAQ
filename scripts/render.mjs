// Renders assets/*.svg and README.md for @MortisQAQ (娄宿三 · Hamal).
// Each section renders in three variants: light, dark, and narrow (adaptive).
// Usage: node scripts/render.mjs      (node scripts/render.mjs --pin to point README at HEAD commit)
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SERIF, KAI, THEMES, STAR, esc, r1, compact, thousands, measure, fit, wrap, sprite, typePath, typeWidth } from './lib.mjs';
import { ARIES, CHIBI_PALETTE, CHIBI_FRAMES, LANTERN_PALETTE, LANTERN_FRAMES, astrolabeBadge, HAMAL_FLOURISH, RIDGE_CSS, harborRidge } from './motifs.mjs';

const root = new URL('..', import.meta.url);
const readJson = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const cfg = await readJson('data/config.json');
const stats = await readJson('data/stats.json');

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9_.-]/g, '-').replace(/^-+|-+$/g, '');
const isMine = (repo) => repo.split('/')[0].toLowerCase() === cfg.user.toLowerCase();

// ---------- astronomical moment ----------
const DAY = 864e5;
const NOW = process.env.PROFILE_NOW ? new Date(process.env.PROFILE_NOW) : new Date();
const here = Object.fromEntries(
  new Intl.DateTimeFormat('en-US', { timeZone: cfg.timezone || 'UTC', hour12: false, year: 'numeric', month: 'numeric', hour: 'numeric' })
    .formatToParts(NOW)
    .map((part) => [part.type, Number(part.value)])
);
const season = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][here.month - 1];
const moonPhase = ((((NOW - Date.UTC(2000, 0, 6, 18, 14)) / DAY / 29.530588853) % 1) + 1) % 1;

const calendar = (() => {
  const { start, counts } = stats.contributions;
  const startMs = Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
  return { first: startMs, days: counts };
})();
const dateText = (ms, options) => new Date(ms).toLocaleString('en-US', { timeZone: 'UTC', ...options });

const numbers = {
  repos: thousands(stats.publicRepos ?? 0),
  stars: compact(stats.ownStars ?? 0),
  followers: thousands(stats.followers ?? 0),
  contributions: thousands(calendar.days.reduce((sum, v) => sum + v, 0)),
  year: here.year,
};
const fill = (sentence) => String(sentence).replace(/\{(\w+)\}/g, (all, key) => numbers[key] ?? all);

const lately = (() => {
  if (cfg.now?.zh || cfg.now?.en) return { zh: cfg.now.zh, en: cfg.now.en };
  const repo = stats.latest?.repo?.split('/')[1];
  return repo
    ? { zh: cfg.now.autoZh.replace('{repo}', repo), en: cfg.now.autoEn.replace('{repo}', repo) }
    : { zh: '', en: '' };
})();

// ---------- themes ----------
const PAGE = { light: '#ffffff', dark: '#0d1117' };
const PAINTS = ['text', 'sub', 'muted', 'line', 'accent', 'accentSoft', 'warm', 'rose', 'bg'];
const ADAPTIVE = { ...Object.fromEntries(PAINTS.map((key) => [key, `url(#p-${key})`])), adaptive: true };
const modes = { light: { ...THEMES.light, bg: PAGE.light }, dark: { ...THEMES.dark, bg: PAGE.dark }, narrow: ADAPTIVE };

const adaptiveDefs = () => {
  const rule = (theme) => PAINTS.map((key) => `.s-${key}{stop-color:${modes[theme][key]}}`).join('');
  return (
    '<defs>' +
    PAINTS.map((key) => `<linearGradient id="p-${key}" gradientUnits="userSpaceOnUse" x1="0" x2="1"><stop class="s-${key}"/></linearGradient>`).join('') +
    '</defs>' +
    `<style>${rule('light')}.night{display:none}@media (prefers-color-scheme:dark){${rule('dark')}.day{display:none}.night{display:inline}}</style>`
  );
};
const dayNight = (mode, day, night) => (mode === 'narrow' ? `<g class="day">${day}</g><g class="night">${night}</g>` : mode === 'dark' ? night : day);
const accentStop = (t, offset, opacity) => `<stop offset="${offset}" ${t.adaptive ? 'class="s-accent"' : `stop-color="${t.accent}"`} stop-opacity="${opacity}"/>`;
const svg = (t, w, h, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}" font-family="${SERIF}"><title>${esc(title)}</title>` +
  (t.adaptive ? `${adaptiveDefs()}<rect width="${w}" height="${h}" fill="${t.bg}"/>` : '') +
  `${body}</svg>\n`;

// ---------- text helpers ----------
function sys(x, y, str, { size, fill: color, anchor, spacing, italic, family } = {}) {
  const attrs = [
    `x="${r1(x)}" y="${y}" font-size="${size}" fill="${color}"`,
    italic ? 'font-style="italic"' : '',
    family ? `font-family="${family}"` : '',
    anchor ? `text-anchor="${anchor}"` : '',
    spacing ? `letter-spacing="${spacing}"` : '',
  ].filter(Boolean).join(' ');
  return `<text ${attrs}>${str}</text>`;
}
function set(x, y, str, { size, font = 'latin', fill: color, spacing = 0, anchor = 'start', opacity } = {}) {
  const outline = typePath(x, y, str, { size, font, spacing, anchor });
  if (!outline) return sys(x, y, esc(str), { size, fill: color, anchor, spacing, italic: font === 'italic', family: font === 'kai' ? KAI : undefined });
  return `<path fill="${color}"${opacity ? ` opacity="${opacity}"` : ''} d="${outline.d}"/>`;
}
const hairline = (t, x, y, w) => `<rect x="${r1(x)}" y="${y}" width="${r1(w)}" height="1" fill="${t.line}"/>`;

// ---------- shared animations & visual parts ----------
const motion = (rules, classes) => `${rules}@media (prefers-reduced-motion:reduce){${classes}{animation:none}.dr,.fm,.dw,.fl{stroke-dasharray:none}}`;
// Make entrance gentle & never leave sections stuck invisible on snapshots/slow scrolls.
const ENTER = '@keyframes in{from{opacity:0.01;transform:translateY(4px)}to{opacity:1;transform:none}}.in{animation:in .55s cubic-bezier(.2,.7,.2,1) both}';
const enter = (delay, inner) => (inner ? `<g class="in" style="animation-delay:${delay}s">${inner}</g>` : '');
const breath = (name, low, seconds) => `@keyframes ${name}{0%,100%{opacity:1}50%{opacity:${low}}}.${name}{animation:${name} ${seconds}s ease-in-out infinite}`;
const twinkle = (low) => `@keyframes tw{0%,100%{opacity:${low}}50%{opacity:1}}.tw{animation:tw 3.6s ease-in-out infinite}`;
const sparkle = (t, x, y, r, delay = 0) =>
  `<path class="tw" style="animation-delay:${-delay}s" transform="translate(${x} ${y})" d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="${t.accent}"/>`;
const RIPPLE = '@keyframes rp{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.76)}}.rp{transform-box:fill-box;transform-origin:center;animation:rp 5s ease-in-out infinite}';
const ripples = (t, cx, y, widths) =>
  widths.map((w, i) => `<rect class="rp" style="animation-delay:${-i * 0.9}s" x="${r1(cx - w / 2)}" y="${y + i * 8}" width="${w}" height="1.5" rx="0.75" fill="${t.accent}" opacity="${[0.55, 0.36, 0.22, 0.12][i] ?? 0.12}"/>`).join('');
const WATER = '@keyframes wl{to{transform:translateX(28px)}}.wl{animation:wl 7.5s linear infinite}';
function waterline(t, x, y, w) {
  const length = 28;
  let d = `M${r1(x - length)} ${y}`;
  for (let k = 0; k < Math.ceil(w / length) + 2; k++) d += `q${length / 4} -2.8 ${length / 2} 0t${length / 2} 0`;
  return `<clipPath id="span"><rect x="${r1(x)}" y="${y - 6}" width="${r1(w)}" height="12"/></clipPath><g clip-path="url(#span)"><path class="wl" d="${d}" fill="none" stroke="${t.accent}" stroke-width="1.2" opacity="0.5"/></g>`;
}

function moon(t, cx, cy, radius) {
  const c = Math.cos(2 * Math.PI * moonPhase), waxing = moonPhase < 0.5;
  const limb = waxing ? 1 : 0, terminator = (c > 0) === waxing ? 0 : 1;
  const lit = `M${cx} ${cy - radius}A${radius} ${radius} 0 0 ${limb} ${cx} ${cy + radius}A${r1(Math.max(0.1, Math.abs(c) * radius))} ${radius} 0 0 ${terminator} ${cx} ${cy - radius}Z`;
  return (
    `<circle class="ha" cx="${cx}" cy="${cy}" r="${r1(radius * 1.65)}" fill="none" stroke="${t.accent}" stroke-width="1"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${t.text}" opacity="0.1"/>` +
    `<path d="${lit}" fill="${t.text}" opacity="0.92"/>`
  );
}

function ariesConstellation(t, x, y, w, h, showLabel = true) {
  const at = ([u, v]) => [r1(x + u * w), r1(y + v * h)];
  const lines = ARIES.lines.map((line) => `M${line.map((i) => at(ARIES.stars[i]).join(' ')).join('L')}`).join('');
  const nodes = ARIES.stars.map(([u, v, rad, lbl], i) => {
    const [sx, sy] = at([u, v]);
    const isHamal = i === 1;
    const starShape = isHamal
      ? `<circle class="ha" cx="${sx}" cy="${sy}" r="${rad * 2.4}" fill="none" stroke="${t.accent}" stroke-width="0.9"/>` +
        `<path class="tw" transform="translate(${sx} ${sy})" d="M0 ${-rad * 2}Q0 0 ${rad * 2} 0Q0 0 0 ${rad * 2}Q0 0 ${-rad * 2} 0Q0 0 0 ${-rad * 2}Z" fill="${t.accent}"/>`
      : `<circle class="st" style="animation-delay:${-i * 0.6}s" cx="${sx}" cy="${sy}" r="${rad}" fill="${t.text}" opacity="0.88"/>`;
    const tag = showLabel && lbl
      ? sys(sx + (isHamal ? 10 : 7), sy + (isHamal ? -6 : 4), esc(lbl), { size: isHamal ? 11 : 9.5, fill: isHamal ? t.accent : t.muted, italic: true })
      : '';
    return starShape + tag;
  }).join('');
  return `<path class="cn" d="${lines}" fill="none" stroke="${t.accent}" stroke-width="0.9" stroke-dasharray="2 3"/>` + nodes;
}

function weather(t, night, { x0, x1, y0, y1, count }) {
  let seed = 19;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shape = {
    winter: () => `<rect width="2.4" height="2.4" transform="rotate(45)" fill="${night ? t.text : t.accent}" opacity="${night ? 0.72 : 0.42}"/>`,
    spring: () => `<ellipse rx="3" ry="1.8" transform="rotate(${Math.round(random() * 180)})" fill="${t.rose}" opacity="0.78"/>`,
    autumn: () => `<path d="M0 -3.6Q3 -1 0 3.6Q-3 -1 0 -3.6Z" transform="rotate(${Math.round(random() * 180)})" fill="${t.warm}" opacity="0.78"/>`,
    summer: () => (night ? `<circle r="1.7" fill="${t.accent}"/>` : ''),
  }[season];
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = Math.round(x0 + random() * (x1 - x0));
    const one = shape();
    if (!one) continue;
    out += season === 'summer'
      ? `<g transform="translate(${x} ${Math.round(y0 + 0.4 * (y1 - y0) + random() * 0.52 * (y1 - y0))})"><g class="tw" style="animation-delay:${-r1(random() * 4)}s"><g class="sway" style="animation-delay:${-r1(random() * 6)}s">${one}</g></g></g>`
      : `<g transform="translate(${x} ${y0})"><g class="fall" style="animation-duration:${r1(11 + random() * 9)}s;animation-delay:${-r1(random() * 18)}s"><g class="sway" style="animation-delay:${-r1(random() * 6)}s">${one}</g></g></g>`;
  }
  return out;
}
const weatherCss = (fall) =>
  `@keyframes fall{0%{transform:translateY(-10px);opacity:0}7%{opacity:1}86%{opacity:1}100%{transform:translateY(${fall}px);opacity:0}}.fall{animation:fall 15s linear infinite}` +
  '@keyframes sway{0%,100%{transform:translateX(-7px)}50%{transform:translateX(7px)}}.sway{animation:sway 5.2s ease-in-out infinite}';

// ---------- embedded images ----------
const embedImg = async (rel) => {
  const full = new URL(rel, root);
  if (!existsSync(full)) return null;
  const buf = await readFile(full);
  const ext = rel.endsWith('.png') ? 'png' : 'jpeg';
  return `data:image/${ext};base64,${buf.toString('base64')}`;
};
const portraitUri = cfg.portrait ? await embedImg(`data/photos/${cfg.portrait.file}`) : null;
const photoData = (
  await Promise.all((cfg.photos?.items ?? []).map(async (p) => ({ ...p, uri: await embedImg(`data/photos/${p.file}`) })))
).filter((p) => p.uri);

// ---------- 1. portrait cover ----------
function portrait(t, mode) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900, pad = narrow ? 10 : 0;
  const p = cfg.portrait, site = cfg.site?.label, mat = narrow ? 5 : 6;
  const frameW = narrow ? W - pad * 2 : 504, frameX = W - pad - frameW;
  const picW = frameW - mat * 2, picH = (picW * p.h) / p.w, frameH = picH + mat * 2;
  const frameY = narrow ? 186 : 16;
  const [nameY, nameSize] = narrow ? [66, 52] : [Math.round(frameY + frameH / 2 - 16), 74];
  const nameW = typeWidth(cfg.name, { size: nameSize, font: 'italic' });
  const lines = narrow
    ? { eyebrow: [-44, 11], zh: [38, 15.5, 0.8], en: [60, 12.5], site: [82, 13.5] }
    : { eyebrow: [-64, 11.5], zh: [52, 18.5, 1.2], en: [76, 13.5], site: [104, 15] };
  const pic = `x="${r1(frameX + mat)}" y="${r1(frameY + mat)}" width="${r1(picW)}" height="${r1(picH)}"`;
  const capY = Math.round(frameY + frameH) + (narrow ? 19 : 21);

  const css = motion(
    `@keyframes dr{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.dr{stroke-dasharray:1 1.2;animation:dr 1.2s .25s ease-out both}` +
    `@keyframes fm{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.fm{stroke-dasharray:1 1.2;animation:fm 1.8s .2s cubic-bezier(.4,.1,.2,1) both}` +
    '@keyframes phin{from{opacity:0.01;transform:scale(1.015)}to{opacity:1;transform:none}}.phin{transform-box:fill-box;transform-origin:center;animation:phin .9s .1s ease-out both}' +
    ENTER + breath('dot', 0.35, 4.4),
    '.dr,.fm,.phin,.in,.dot'
  );

  const body = [
    `<style>${css}</style>`,
    enter(0, sys(pad + 2, nameY + lines.eyebrow[0], esc(`${cfg.cnName} · ${cfg.constellationTag}`), { size: lines.eyebrow[1], fill: t.muted, spacing: 1.4 })),
    enter(
      0.08,
      set(pad, nameY, cfg.name, { size: nameSize, font: 'italic', fill: t.text }) +
        `<g class="dot">${set(pad + nameW + 1, nameY, '.', { size: nameSize, fill: t.accent })}</g>`
    ),
    `<path class="dr" pathLength="1" d="M${pad} ${nameY + (narrow ? 13 : 16)}c${r1(nameW * 0.2)} -6 ${r1(nameW * 0.4)} 5 ${r1(nameW * 0.6)} -2s${r1(nameW * 0.26)} -5 ${r1(nameW * 0.42)} 1" fill="none" stroke="${t.accent}" stroke-width="1.8" stroke-linecap="round" opacity="0.78"/>`,
    enter(0.26, set(pad + 1, nameY + lines.zh[0], cfg.taglineZh, { size: lines.zh[1], font: 'kai', fill: t.text, spacing: lines.zh[2] })),
    enter(0.42, set(pad + 1, nameY + lines.en[0], cfg.taglineEn, { size: lines.en[1], font: 'italic', fill: t.muted })),
    site
      ? enter(
          0.56,
          set(pad + 1, nameY + lines.site[0], site, { size: lines.site[1], font: 'italic', fill: t.accent }) +
            `<path transform="translate(${r1(pad + 1 + typeWidth(site, { size: lines.site[1], font: 'italic' }) + 6)} ${nameY + lines.site[0] - 2})" d="M0 0L6 -6M1.6 -6H6V-1.6" fill="none" stroke="${t.accent}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
        )
      : '',
    `<clipPath id="pc"><rect ${pic} rx="3"/></clipPath>`,
    `<g clip-path="url(#pc)"><image class="phin" href="${portraitUri}" ${pic} preserveAspectRatio="xMidYMid slice"/></g>`,
    `<path class="fm" pathLength="1" d="M${r1(frameX + 0.5)} ${r1(frameY + 0.5)}h${r1(frameW - 1)}v${r1(frameH - 1)}h${r1(1 - frameW)}z" fill="none" stroke="${t.accent}" stroke-width="1" opacity="0.45"/>`,
    p.caption ? enter(0.85, set(W - pad, capY, p.caption, { size: narrow ? 11.5 : 12.5, font: 'italic', fill: t.muted, anchor: 'end' })) : '',
  ];
  const height = Math.max(capY + 8, narrow ? 0 : nameY + lines.site[0] + 18);
  return svg(t, W, height, `${cfg.name} (${cfg.cnName}) — ${cfg.taglineZh}`, body.join(''));
}

// ---------- 2. starlight & sea horizon strip ----------
function hero(t, mode) {
  const narrow = mode === 'narrow';
  const g = narrow
    ? {
        w: 420, pad: 10, horizon: 138, chibiS: 4.1, lanternS: 3.4, gap: 12,
        moon: [72, 46, 14], sunR: 22, aries: [148, 12, 138, 86],
        stars: [[18, 28, 1.8], [32, 92, 1.6], [122, 108, 1.8], [268, 22, 1.5]],
        clouds: [[126, 28, 2.8], [22, 68, 2.3]], shoot: [248, 14, -84, 34],
        birds: [[224, 48, 0.8], [238, 56, 0.62]], sky: { x0: 0, x1: 420, y0: 0, count: 9 },
        chibiRipples: [76, 44], lanternRipples: [28, 14], orbRipples: [30, 16],
      }
    : {
        w: 900, pad: 0, horizon: 174, chibiS: 5.6, lanternS: 4.2, gap: 18,
        moon: [442, 56, 17], sunR: 28, aries: [534, 18, 166, 108],
        stars: [[496, 26, 1.8], [516, 118, 1.6], [678, 34, 2.2], [708, 18, 1.6], [648, 128, 1.8], [352, 30, 1.8]],
        clouds: [[396, 62, 3.6], [612, 30, 2.8]], shoot: [684, 10, -118, 44],
        birds: [[466, 86, 1], [486, 98, 0.72]], sky: { x0: 330, x1: 900, y0: 0, count: 13 },
        chibiRipples: [112, 72, 38], lanternRipples: [34, 18], orbRipples: [42, 22],
      };

  const { w: W, pad, horizon } = g;
  const chibiW = CHIBI_FRAMES[0].rows[0].length * g.chibiS;
  const chibiH = CHIBI_FRAMES[0].rows.length * g.chibiS;
  const lanternW = LANTERN_FRAMES[0].rows[0].length * g.lanternS;
  const lanternH = LANTERN_FRAMES[0].rows.length * g.lanternS;
  const chibiX = W - pad - 18 - chibiW;
  const lanternX = chibiX - g.gap - lanternW;

  const chibi = sprite(CHIBI_PALETTE, CHIBI_FRAMES, { x: chibiX, y: horizon - chibiH, s: g.chibiS, id: 'ch' });
  const lantern = sprite(LANTERN_PALETTE, LANTERN_FRAMES, { x: lanternX, y: horizon - lanternH - 22, s: g.lanternS, id: 'ln' });

  const sunX = narrow ? 78 : lanternX - 92;
  const cloud = ([x, y, s], delay) =>
    `<g class="cl" style="animation-delay:${-delay}s" fill="${t.accent}" opacity="0.14">` +
    [[3, 0, 4], [1, 1, 8], [0, 2, 11]].map(([cx, cy, cw]) => `<rect x="${x + cx * s}" y="${y + cy * s}" width="${cw * s}" height="${s}"/>`).join('') +
    '</g>';

  const day =
    `<g clip-path="url(#above)"><circle class="ry" cx="${r1(sunX)}" cy="${horizon}" r="${g.sunR + 12}" fill="none" stroke="${t.accent}" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="1 10" opacity="0.6"/></g>` +
    `<g clip-path="url(#above)"><circle class="gw" cx="${r1(sunX)}" cy="${horizon}" r="${g.sunR + 5}" fill="none" stroke="${t.accent}" stroke-width="5"/></g>` +
    `<path d="M${r1(sunX - g.sunR)} ${horizon}a${g.sunR} ${g.sunR} 0 0 1 ${g.sunR * 2} 0" fill="none" stroke="${t.accent}" stroke-width="1.5" opacity="0.65"/>` +
    g.clouds.map((c, i) => cloud(c, i * 9)).join('') +
    ariesConstellation(t, ...g.aries, !narrow) +
    `<g class="bd" fill="none" stroke="${t.accent}" stroke-width="1.1" stroke-linecap="round" opacity="0.5">` +
    g.birds.map(([x, y, s], i) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="fp" style="animation-delay:${-i * 0.4}s" d="M-5 0q2.5 -3 5 0q2.5 -3 5 0"/></g>`).join('') +
    '</g>';

  const night =
    moon(t, ...g.moon) +
    ariesConstellation(t, ...g.aries, true) +
    g.stars.map(([x, y, s], i) => `<rect class="st" style="animation-delay:${-i * 0.7}s" x="${x}" y="${y}" width="${s}" height="${s}" fill="${t.text}"/>`).join('') +
    `<path class="sh" d="M${g.shoot[0]} ${g.shoot[1]}l-30 11" fill="none" stroke="${t.accent}" stroke-width="1.5" stroke-linecap="round"/>`;

  const css = motion(
    RIPPLE + twinkle(0.28) + weatherCss(horizon + 12) +
    '@keyframes st{0%,100%{opacity:.22}50%{opacity:.95}}.st{animation:st 4.2s ease-in-out infinite}' +
    '@keyframes ha{0%,100%{opacity:.08}50%{opacity:.28}}.ha{animation:ha 6s ease-in-out infinite}' +
    `@keyframes sh{0%{opacity:0;transform:translate(0,0)}2%{opacity:1}9%,100%{opacity:0;transform:translate(${g.shoot[2]}px,${g.shoot[3]}px)}}.sh{opacity:0;animation:sh 11s ease-in 3s infinite}` +
    '@keyframes ry{to{transform:rotate(360deg)}}.ry{transform-box:fill-box;transform-origin:center;animation:ry 80s linear infinite}' +
    '@keyframes cl{0%,100%{transform:translateX(0)}50%{transform:translateX(40px)}}.cl{animation:cl 28s ease-in-out infinite}' +
    '@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}.bob{animation:bob 4.2s ease-in-out infinite}' +
    '@keyframes hz{from{transform:scaleX(0)}to{transform:scaleX(1)}}.hz{transform-origin:0 0;animation:hz 1.4s .2s cubic-bezier(.3,.7,.2,1) both}' +
    `@keyframes gl{0%{transform:translateX(-90px);opacity:0}6%{opacity:1}40%{opacity:1}48%,100%{transform:translateX(${W}px);opacity:0}}.gl{animation:gl 12s ease-in-out 1.8s infinite both}` +
    '@keyframes gw{0%,100%{opacity:.05}50%{opacity:.22}}.gw{animation:gw 7s ease-in-out infinite}' +
    '@keyframes cn{0%,100%{opacity:.22}50%{opacity:.58}}.cn{animation:cn 8s ease-in-out infinite}' +
    '@keyframes bd{0%,100%{transform:translate(0,0)}50%{transform:translate(42px,-8px)}}.bd{animation:bd 46s ease-in-out infinite}' +
    '@keyframes fp{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.25)}}.fp{transform-origin:0 0;animation:fp 1.4s ease-in-out infinite}' +
    ENTER,
    '.rp,.tw,.fall,.sway,.st,.ha,.sh,.ry,.cl,.bob,.hz,.gl,.gw,.cn,.bd,.fp,.in'
  );

  const leftText = narrow
    ? [
        set(pad, horizon + 44, cfg.motto.text, { size: 19, font: 'kai', fill: t.text, spacing: 1 }),
        sys(pad, horizon + 65, esc(cfg.motto.en), { size: 12.5, fill: t.muted, italic: true }),
        lately.zh ? sys(pad, horizon + 94, esc(lately.zh), { size: 13.5, fill: t.sub, family: KAI }) : '',
        sys(pad, horizon + 118, esc(`${numbers.repos} ${cfg.statsLabel.repos}  ·  ${numbers.contributions} ${cfg.statsLabel.contributions}`), { size: 12, fill: t.accent, italic: true }),
      ]
    : [
        set(1, 56, cfg.motto.text, { size: 22, font: 'kai', fill: t.text, spacing: 1.5 }),
        sys(1, 80, esc(cfg.motto.en), { size: 13.5, fill: t.muted, italic: true }),
        lately.zh ? sys(1, 114, esc(lately.zh), { size: 14, fill: t.sub, family: KAI }) : '',
        lately.en ? sys(1, 134, esc(lately.en), { size: 12, fill: t.muted, italic: true }) : '',
        sparkle(t, 6, 156, 4.8, 0.2),
        set(18, 161, `${numbers.repos}`, { size: 19, fill: t.text }),
        sys(26 + typeWidth(numbers.repos, { size: 19 }), 160, esc(cfg.statsLabel.repos), { size: 12, fill: t.muted, italic: true }),
        set(138, 161, `${numbers.contributions}`, { size: 19, fill: t.text }),
        sys(146 + typeWidth(numbers.contributions, { size: 19 }), 160, esc(cfg.statsLabel.contributions), { size: 12, fill: t.muted, italic: true }),
      ];

  const body = [
    `<style>${chibi.css}${lantern.css}${css}</style>`,
    `<clipPath id="above"><rect x="0" y="0" width="${W}" height="${horizon}"/></clipPath>`,
    `<defs><linearGradient id="glint">${accentStop(t, 0, 0)}${accentStop(t, 0.5, 0.95)}${accentStop(t, 1, 0)}</linearGradient></defs>`,
    enter(0.55, dayNight(mode, day, night)),
    enter(0.45, `<g class="bob">${lantern.svg}</g>${chibi.svg}`),
    `<g clip-path="url(#above)">${dayNight(mode, weather(t, false, { ...g.sky, y1: horizon }), weather(t, true, { ...g.sky, y1: horizon }))}</g>`,
    `<g class="hz">${hairline(t, pad, horizon, W - pad * 2)}</g>`,
    `<rect class="gl" x="0" y="${horizon - 0.5}" width="90" height="2" fill="url(#glint)"/>`,
    enter(
      0.85,
      ripples(t, lanternX + lanternW / 2, horizon + 9, g.lanternRipples) +
        ripples(t, chibiX + chibiW / 2, horizon + 9, g.chibiRipples) +
        dayNight(mode, ripples(t, sunX, horizon + 9, g.orbRipples), ripples(t, g.moon[0], horizon + 9, g.orbRipples))
    ),
    enter(0.25, leftText.join('')),
  ];
  return svg(t, W, horizon + (narrow ? 136 : 42), `${cfg.name} — ${cfg.motto.text}`, body.join(''));
}

// ---------- 3. section labels ----------
function label(t, mode, zh, en, badge) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900, pad = narrow ? 10 : 0;
  const zhSize = narrow ? 18.5 : 21, spacing = narrow ? 4 : 6;
  const enX = pad + typeWidth(zh, { size: zhSize, font: 'kai', spacing }) + 14;
  const lineX = enX + typeWidth(en, { size: narrow ? 14 : 15.5, font: 'italic' }) + 16;
  const y = narrow ? 42 : 52;
  const lineEnd = W - pad - (badge ? 44 : 40);
  const tail = badge
    ? astrolabeBadge(t, W - pad - 18, y - 6, narrow ? 12 : 14)
    : sparkle(t, W - pad - 30, y - 3, 2.5, 1.2) + sparkle(t, W - pad - 17, y - 7, narrow ? 5.5 : 6.5, 0) + sparkle(t, W - pad - 4, y - 2, 3, 2.2);

  const body = [
    `<style>${motion(WATER + twinkle(0.22) + ENTER + '@keyframes ry{to{transform:rotate(360deg)}}.ry{transform-box:fill-box;transform-origin:center;animation:ry 40s linear infinite}', '.wl,.tw,.in,.ry')}</style>`,
    enter(0, set(pad, y, zh, { size: zhSize, font: 'kai', fill: t.text, spacing })),
    enter(0.12, set(enX, y, en, { size: narrow ? 14 : 15.5, font: 'italic', fill: t.muted })),
    enter(0.25, waterline(t, lineX, y - 6, lineEnd - lineX)),
    enter(0.42, tail),
  ];
  return svg(t, W, narrow ? 60 : 72, `${zh} · ${en}`, body.join(''));
}

// ---------- 4. works list ----------
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
function work(t, mode, item, index) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900, pad = narrow ? 10 : 0;
  const [owner, repoName] = item.repo.split('/');
  const titleText = item.title || repoName;
  const prefix = item.prefix ?? (isMine(item.repo) ? '' : `${owner} / `);
  const info = stats.repos?.[item.repo] || {};
  const roleKey = item.role || (isMine(item.repo) ? 'author' : 'frontend');
  const role = cfg.roles[roleKey] || cfg.roles.author;
  const badgeText = item.badge || info.language || '';
  const stars = info.stars > 0 ? compact(info.stars) : '';

  const left = pad + (narrow ? 28 : 46), titleY = narrow ? 28 : 32;
  const nameSize = narrow ? 19.5 : 23, ownerSize = narrow ? 14 : 16.5;
  const prefixW = prefix ? typeWidth(prefix, { size: ownerSize, font: 'italic' }) : 0;
  const rightMeta = stars ? `${badgeText ? `${badgeText} · ` : ''}${stars}` : badgeText;
  const metaSize = narrow ? 12 : 13;
  const metaW = rightMeta ? typeWidth(rightMeta, { size: metaSize, font: 'italic' }) : 0;
  const rightEdge = W - pad - (stars ? (narrow ? 18 : 22) : 0);
  const leaderFrom = left + prefixW + typeWidth(titleText, { size: nameSize }) + 14;
  const leaderTo = rightEdge - metaW - 14;

  const css = motion('@keyframes ld{to{stroke-dashoffset:-8.1}}.ld{animation:ld 2.8s linear infinite}' + twinkle(0.45) + ENTER, '.ld,.tw,.in');
  const arrive = (parts) => `<style>${css}</style>${enter(r1(Math.min(0.28, 0.04 + index * 0.04)), parts.join(''))}`;

  const head = [
    set(pad, titleY, `${NUMERALS[index] || index + 1}.`, { size: narrow ? 15.5 : 18, font: 'italic', fill: t.accent }),
    prefix ? set(left, titleY, prefix, { size: ownerSize, font: 'italic', fill: t.muted }) : '',
    set(left + prefixW, titleY, titleText, { size: nameSize, fill: t.text }),
    leaderTo - leaderFrom > 20
      ? `<line class="ld" x1="${r1(leaderFrom)}" y1="${titleY - 6}" x2="${r1(leaderTo)}" y2="${titleY - 6}" stroke="${t.muted}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="0.1 8" opacity="0.65"/>`
      : '',
    rightMeta ? sys(rightEdge, titleY - 1, esc(rightMeta), { size: metaSize, fill: stars ? t.sub : t.accent, italic: true, anchor: 'end' }) : '',
    stars
      ? `<path class="tw" style="animation-delay:${-index * 0.7}s" transform="translate(${r1(rightEdge + 5)} ${titleY - (narrow ? 12 : 13)}) scale(${r1((narrow ? 12.5 : 14) / 16 * 100) / 100})" fill="${t.accent}" d="${STAR}"/>`
      : '',
  ];

  const alt = `${titleText}: ${item.en || item.zh || ''}`;
  if (narrow) {
    const lines = wrap(item.zh || item.en || '', 14, W - left - pad, 2);
    const body = [
      ...head,
      ...lines.map((line, i) => sys(left, 52 + i * 20, esc(line), { size: 14, fill: t.sub, family: KAI })),
      sys(left, 52 + lines.length * 20 + 2, esc(`${role.zh}${badgeText && stars ? ` · ${badgeText}` : ''}`), { size: 12, fill: t.muted, family: KAI }),
    ];
    return svg(t, W, 52 + lines.length * 20 + 22, alt, arrive(body));
  }
  const roleW = 160;
  const body = [
    ...head,
    sys(left, 60, esc(fit(item.zh || '', 15.5, W - left - roleW)), { size: 15.5, fill: t.sub, family: KAI }),
    sys(left, 82, esc(fit(item.en || '', 12.5, W - left - roleW)), { size: 12.5, fill: t.muted, italic: true }),
    sys(W, 60, esc(role.zh), { size: 13.5, fill: t.muted, family: KAI, anchor: 'end' }),
    sys(W, 82, esc(role.en), { size: 12.5, fill: t.muted, italic: true, anchor: 'end' }),
  ];
  return svg(t, W, 106, alt, arrive(body));
}

// ---------- 5. contribution wave sea ----------
function year(t, mode) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900, pad = narrow ? 10 : 0;
  const { first, days } = calendar;
  const n = days.length, base = narrow ? 148 : 168, height = narrow ? 82 : 112, width = W - pad * 2 - 10;
  const x = (i) => pad + (i / (n - 1)) * width;
  const smooth = (reach) =>
    days.map((_, i) => {
      const from = Math.max(0, i - reach), to = Math.min(n - 1, i + reach);
      let sum = 0;
      for (let k = from; k <= to; k++) sum += days[k];
      return sum / (to - from + 1);
    });
  const top = Math.max(...smooth(3), 1);

  const curve = (reach, scale, phase) => {
    const values = smooth(reach);
    const point = (i) => [x(i), base - Math.sqrt(Math.min(values[i] / top, 1)) * height * scale - 1.4 * Math.sin(i / 3.4 + phase) - 2];
    const pts = [];
    for (let i = 0; i < n - 1; i += 3) pts.push(point(i));
    pts.push(point(n - 1));
    let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
    }
    return { d, end: pts.at(-1), y: (i) => point(i)[1] };
  };
  const surface = curve(3, 1, 0);

  const months = [];
  days.forEach((_, i) => {
    const date = new Date(first + i * DAY);
    if (date.getUTCDate() === 1 || i === 0) months.push({ x: x(i), name: dateText(date, { month: 'short' }) });
  });
  if (months.length > 1 && months[1].x - months[0].x < 44) months.shift();
  const monthGap = narrow ? 2 : 1;

  // Clean, collision-free milestones: show account join + at most 3 well-spaced repo creations.
  const noteSize = narrow ? 10.5 : 11.5;
  const rawNotes = cfg.works
    .filter((item) => !item.url && stats.repos?.[item.repo]?.created)
    .map((item) => {
      const createdMs = Date.parse(`${stats.repos[item.repo].created.slice(0, 10)}T00:00:00Z`);
      const shortName = item.repo.split('/')[1]
        .replace('tripleuni-end-year-review', 'tripleuni')
        .replace('dsh-personal-workbench', 'workbench')
        .replace('quorum-public-goods-osgt', 'quorum-osgt');
      return { text: cfg.milestone.replace('{name}', shortName), i: Math.round((createdMs - first) / DAY) };
    })
    .filter((note) => note.i > 0 && note.i < n - 1)
    .sort((a, b) => a.i - b.i);

  // Pick a curated spread of milestones so labels never crowd on top of each other.
  const picked = [];
  if (stats.joined) {
    const jMs = Date.parse(`${stats.joined.slice(0, 10)}T00:00:00Z`);
    const ji = Math.round((jMs - first) / DAY);
    if (ji > 0 && ji < n - 1) picked.push({ text: 'joined Oct 2026', i: ji, side: 'left', y: base - 28 });
  }
  const byFirstLast = rawNotes.length >= 2 ? [rawNotes[0], rawNotes[rawNotes.length - 1]] : rawNotes;
  if (byFirstLast[0]) picked.push({ ...byFirstLast[0], side: 'left', y: 92 });
  if (byFirstLast[1] && byFirstLast[1] !== byFirstLast[0]) picked.push({ ...byFirstLast[1], side: 'left', y: 66 });

  const marks = picked
    .filter((_, idx) => !narrow || idx === 0 || idx === picked.length - 1)
    .map((note) => {
      const nx = x(note.i), ny = surface.y(note.i);
      const tx = note.side === 'left' ? nx - (note.text.includes('quorum') ? 22 : 14) : nx + 12;
      return `<line x1="${r1(nx)}" y1="${r1(ny - 3)}" x2="${r1(nx)}" y2="${r1(note.y)}" stroke="${t.muted}" stroke-width="0.9" stroke-dasharray="1 3" opacity="0.65"/>` +
        `<circle cx="${r1(nx)}" cy="${r1(ny)}" r="2.6" fill="${t.bg}" stroke="${t.accent}" stroke-width="1.4"/>` +
        sys(r1(tx), r1(note.y + 3), esc(note.text), { size: noteSize, fill: t.sub, family: KAI, anchor: note.side === 'left' ? 'end' : 'start' });
    }).join('');

  const css = motion(
    '@keyframes sy{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}.sy{animation:sy 6s ease-in-out infinite}' +
    '@keyframes pg{0%{transform:scale(1);opacity:.85}70%,100%{transform:scale(3);opacity:0}}.pg{transform-box:fill-box;transform-origin:center;animation:pg 2.6s ease-out infinite}' +
    '@keyframes dw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.dw{stroke-dasharray:1 1.2;animation:dw 1.6s .15s cubic-bezier(.4,.5,.3,1) both}' +
    ENTER + twinkle(0.25),
    '.sy,.pg,.dw,.in,.tw'
  );
  const [nowX, nowY] = surface.end.map(r1);
  const body = [
    `<style>${css}</style>`,
    `<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">${accentStop(t, 0, 0.28)}${accentStop(t, 1, 0.02)}</linearGradient></defs>`,
    enter(0.2, `<path d="${surface.d}L${r1(pad + width)} ${base + 6}L${pad} ${base + 6}Z" fill="url(#sea)"/>`),
    enter(
      0.28,
      `<path class="sy" style="animation-delay:-2s;animation-duration:8s" d="${curve(7, 0.36, 2.1).d}" fill="none" stroke="${t.accent}" stroke-width="1" opacity="0.28"/>` +
        `<path class="sy" d="${curve(5, 0.68, 1.1).d}" fill="none" stroke="${t.accent}" stroke-width="1" opacity="0.48"/>`
    ),
    `<path class="dw" pathLength="1" d="${surface.d}" fill="none" stroke="${t.accent}" stroke-width="1.8" stroke-linecap="round"/>`,
    enter(0.32, marks),
    enter(0.35, `<circle class="pg" cx="${nowX}" cy="${nowY}" r="3" fill="none" stroke="${t.accent}" stroke-width="1.2"/><circle cx="${nowX}" cy="${nowY}" r="3" fill="${t.accent}"/>`),
    enter(0, sys(pad + 1, narrow ? 24 : 30, esc(fill(cfg.year.zh)), { size: narrow ? 14 : 16.5, fill: t.sub, family: KAI })),
    enter(0.08, sys(pad + 1, narrow ? 42 : 52, esc(fill(cfg.year.en)), { size: narrow ? 11.5 : 13, fill: t.muted, italic: true })),
    enter(0.3, months.filter((_, i) => i % monthGap === 0 && months[i].x < W - pad - 24).map((m) => sys(m.x, base + 28, m.name, { size: 11.5, fill: t.muted, italic: true })).join('')),
  ];
  return svg(t, W, base + 40, fill(cfg.year.en), body.join(''));
}

// ---------- 6. gallery contact sheet ----------
function gallery(t, mode) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900, pad = narrow ? 10 : 0, gap = narrow ? 8 : 10, inner = W - pad * 2;
  const rows = cfg.photos.rows?.[narrow ? 'narrow' : 'wide'] ?? [photoData.map((_, i) => i)];
  let top = 0, seen = 0;
  const frames = [];
  for (const row of rows) {
    const valid = row.filter((i) => photoData[i]);
    if (!valid.length) continue;
    const h = (inner - gap * (valid.length - 1)) / valid.reduce((sum, i) => sum + photoData[i].w / photoData[i].h, 0);
    let x = pad;
    for (const i of valid) {
      const p = photoData[i], w = (h * p.w) / p.h;
      const frame = `x="${r1(x)}" y="${r1(top)}" width="${r1(w)}" height="${r1(h)}"`;
      frames.push(
        enter(
          r1(0.06 * seen++),
          `<clipPath id="ph${i}"><rect ${frame} rx="5"/></clipPath>` +
            `<image href="${p.uri}" ${frame} preserveAspectRatio="xMidYMid slice" clip-path="url(#ph${i})"/>` +
            `<rect ${frame} rx="5" fill="none" stroke="${t.line}" opacity="0.72"/>`
        )
      );
      x += w + gap;
    }
    top += h + gap;
  }
  const bottom = top - gap;
  const capY = Math.round(bottom) + (narrow ? 24 : 28), moreSize = narrow ? 13.5 : 15;
  const moreY = narrow && cfg.photos.more ? capY + 22 : capY;
  const body = [
    `<style>${motion(ENTER, '.in')}</style>`,
    ...frames,
    enter(
      0.28,
      set(pad, capY, cfg.photos.caption, { size: narrow ? 13 : 14.5, font: 'kai', fill: t.sub, spacing: 1 }) +
        (cfg.photos.more
          ? set(W - pad - 12, moreY, cfg.photos.more, { size: moreSize, font: 'italic', fill: t.accent, anchor: 'end' }) +
            `<path transform="translate(${W - pad - 7} ${moreY - 2})" d="M0 0L6 -6M1.6 -6H6V-1.6" fill="none" stroke="${t.accent}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
          : '')
    ),
  ];
  return svg(t, W, moreY + 14, photoData.map((p) => p.alt).filter(Boolean).join(' · ') || cfg.photos.caption, body.join(''));
}

// ---------- 7. footer colophon ----------
function footer(t, mode) {
  const narrow = mode === 'narrow';
  const W = narrow ? 420 : 900;
  const quoteY = 72;
  const quoteSize = narrow ? 15.5 : 18;
  const quoteW = typeWidth(cfg.footer.quote, { size: quoteSize, font: 'kai', spacing: 1.5 });
  const sigSize = narrow ? 30 : 36;
  const sigText = `${cfg.name}`;
  const sigW = typeWidth(sigText, { size: sigSize, font: 'italic' });
  const sigY = quoteY + 52;
  const bandY = Math.round(sigY + 34), bandH = narrow ? 102 : 128;
  const viewW = narrow ? 880 : 1440, viewX = narrow ? 120 : 0, viewH = (viewW * bandH) / W;

  const starFlower = (x, y, r, delay) =>
    `<path class="tw" style="animation-delay:${-delay}s" transform="translate(${r1(x)} ${r1(y)})" d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="${t.accent}" opacity="0.72"/>`;
  const left = W / 2 - quoteW / 2, right = W / 2 + quoteW / 2;

  const sealSize = narrow ? 17 : 19, sealX = W / 2 + sigW / 2 + 12, sealY = sigY - sealSize + 2, red = '#c95c68';
  const seal = cfg.footer.seal
    ? `<g transform="rotate(-4 ${r1(sealX + sealSize / 2)} ${r1(sealY + sealSize / 2)})" opacity="0.94">` +
      `<rect x="${r1(sealX)}" y="${r1(sealY)}" width="${sealSize}" height="${sealSize}" rx="2" fill="none" stroke="${red}" stroke-width="1.2"/>` +
      set(sealX + sealSize / 2, sealY + sealSize / 2 + sealSize * 0.26, cfg.footer.seal, { size: sealSize * 0.68, font: 'kai', fill: red, anchor: 'middle' }) +
      `</g>`
    : '';

  const css = motion(
    '@keyframes flDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.fl{stroke-dasharray:1 1.2;animation:flDraw 1.4s .25s ease-out both}' +
    '@keyframes ry{to{transform:rotate(360deg)}}.ry{transform-box:fill-box;transform-origin:center;animation:ry 46s linear infinite}' +
    RIDGE_CSS + twinkle(0.25) + ENTER,
    '.fl,.ry,.sm,.hkGlow,.tw,.in'
  );

  const fk = sigW / 166;
  const body = [
    `<style>${css}</style>`,
    astrolabeBadge(t, W / 2, 26, 13),
    starFlower(left - 18, quoteY - 6, 4.6, 0.2) + starFlower(left - 30, quoteY - 1, 2.8, 1.4) +
      starFlower(right + 14, quoteY - 6, 4.2, 2.2) + starFlower(right + 25, quoteY - 12, 2.6, 3.1),
    set(W / 2, quoteY, cfg.footer.quote, { size: quoteSize, font: 'kai', fill: t.sub, anchor: 'middle', spacing: 1.5 }),
    set(W / 2, sigY, sigText, { size: sigSize, font: 'italic', fill: t.text, anchor: 'middle' }),
    `<path class="fl" pathLength="1" transform="translate(${r1(W / 2 - sigW / 2)} ${r1(sigY + 1)}) scale(${r1(fk * 100) / 100} 0.75)" d="${HAMAL_FLOURISH}" fill="none" stroke="${t.accent}" stroke-width="1.8" stroke-linecap="round" opacity="0.78"/>`,
    seal,
    cfg.footer.caption
      ? sys(W / 2, r1(sigY + 22), esc(fill(cfg.footer.caption)), { size: narrow ? 8.5 : 9.5, fill: t.muted, anchor: 'middle', spacing: 1.6 })
      : '',
    `<defs><linearGradient id="fade"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.06" stop-color="#fff"/><stop offset="0.94" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="edge" maskUnits="userSpaceOnUse" x="0" y="${bandY}" width="${W}" height="${bandH}"><rect x="0" y="${bandY}" width="${W}" height="${bandH}" fill="url(#fade)"/></mask></defs>`,
    enter(0.2, `<g mask="url(#edge)"><svg x="0" y="${bandY}" width="${W}" height="${bandH}" viewBox="${viewX} ${r1(260 - viewH)} ${viewW} ${r1(viewH)}" preserveAspectRatio="none">${dayNight(mode, harborRidge(false), harborRidge(true))}</svg></g>`),
  ];
  return svg(t, W, bandY + bandH, `${cfg.footer.quote} — ${cfg.name}`, body.join(''));
}

// ---------- 8. pill chips ----------
function chip(t, text, { plain = false } = {}) {
  const size = 14.5, font = plain ? 'kai' : 'italic';
  const textW = typeWidth(text, { size, font });
  const w = Math.ceil(textW + (plain ? 10 : 24)), h = 26;
  const body =
    (plain ? '' : `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${(h - 1) / 2}" fill="none" stroke="${t.line}"/>`) +
    set(plain ? 0 : 12, 17.5, text, { size, font, fill: plain ? t.muted : t.sub });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(text)}"><title>${esc(text)}</title>${body}</svg>\n`;
}

// ---------- emit assets ----------
const pinOnly = process.argv.includes('--pin');
const assets = new URL('assets/', root);
if (!pinOnly) {
  await rm(assets, { recursive: true, force: true });
  await mkdir(assets, { recursive: true });
}
let files = 0;
const seen = createHash('sha1');
async function emit(name, draw, which = ['light', 'dark', 'narrow']) {
  for (const mode of which) {
    const file = new URL(`${name}-${mode}.svg`, assets);
    const content = pinOnly ? await readFile(file, 'utf8') : draw(modes[mode], mode);
    if (!pinOnly) await writeFile(file, content);
    seen.update(`${name}-${mode}\n${content}`);
    files++;
  }
}

if (portraitUri) await emit('portrait', portrait);
await emit('hero', hero);
await emit('label-works', (t, mode) => label(t, mode, cfg.labels.works.zh, cfg.labels.works.en, true));
for (const [i, item] of cfg.works.entries()) await emit(`work-${slug(item.repo.split('/')[1])}`, (t, mode) => work(t, mode, item, i));
await emit('label-year', (t, mode) => label(t, mode, cfg.labels.year.zh, cfg.labels.year.en, false));
await emit('year', year);
if (photoData.length) {
  await emit('label-gallery', (t, mode) => label(t, mode, cfg.labels.gallery.zh, cfg.labels.gallery.en, true));
  await emit('gallery', gallery);
}
await emit('footer', footer);

const themed = ['light', 'dark'];
await emit('chip--more', (t) => chip(t, cfg.labels.more, { plain: true }), themed);
for (const entry of cfg.more || []) {
  const lbl = typeof entry === 'string' ? entry.split('/')[1] : entry.label;
  await emit(`chip-${slug(lbl)}`, (t) => chip(t, lbl), themed);
}

// ---------- write README.md ----------
const readmePath = new URL('README.md', root);
const before = await readFile(readmePath, 'utf8').catch(() => '');
const digest = seen.digest('hex').slice(0, 16);
let ref = (before.match(/\/([0-9a-f]{40})\/assets\//) || [])[1] || 'main';
let pinnedFor = (before.match(/<!-- images: ([0-9a-f]+) -->/) || [])[1] || '';
if (pinOnly && pinnedFor !== digest) {
  ref = execSync('git rev-parse HEAD', { cwd: fileURLToPath(root), encoding: 'utf8' }).trim();
  pinnedFor = digest;
}
const RAW = `https://raw.githubusercontent.com/${cfg.user}/${cfg.user}/${ref}/assets`;
const GH = 'https://github.com';
const url = (file) => `${RAW}/${file}.svg`;
const pic = (name, alt) =>
  `<picture><source media="(max-width: 600px)" srcset="${url(`${name}-narrow`)}"><source media="(prefers-color-scheme: dark)" srcset="${url(`${name}-dark`)}"><img src="${url(`${name}-light`)}" alt="${esc(alt)}" width="100%"></picture>`;
const chipPic = (name, alt) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="${url(`${name}-dark`)}"><img src="${url(`${name}-light`)}" alt="${esc(alt)}" height="26"></picture>`;
const link = (href, inner) => `<a href="${href}">${inner}</a>`;
const home = (inner) => (cfg.site?.url ? link(cfg.site.url, inner) : inner);

const also = (cfg.more || []).length
  ? [
      chipPic('chip--more', cfg.labels.more),
      ...cfg.more.map((entry) => {
        const lbl = typeof entry === 'string' ? entry.split('/')[1] : entry.label;
        const href = typeof entry === 'string' ? `${GH}/${entry}` : entry.url;
        return link(href, chipPic(`chip-${slug(lbl)}`, lbl));
      }),
    ].join('\n  ')
  : '';

const readme = `<!-- Generated by scripts/render.mjs from data/config.json. Edit the config, not this file. -->
<!-- images: ${pinnedFor} -->

<p>
  ${portraitUri ? `${home(pic('portrait', `${cfg.name} (${cfg.cnName}) — ${cfg.taglineEn}`))}\n  ` : ''}${home(pic('hero', `${cfg.name} — ${cfg.motto.text} ${cfg.motto.en}`))}
</p>

<p>
  ${pic('label-works', `${cfg.labels.works.zh} · ${cfg.labels.works.en}`)}
${cfg.works.map((p) => `  ${link(p.url || `${GH}/${p.repo}`, pic(`work-${slug(p.repo.split('/')[1])}`, `${p.title || p.repo}: ${p.en || p.zh || ''}`))}`).join('\n')}
</p>
${also ? `\n<p>\n  ${also}\n</p>\n` : ''}
<p>
  ${pic('label-year', `${cfg.labels.year.zh} · ${cfg.labels.year.en}`)}
  ${pic('year', fill(cfg.year.en))}
</p>
${photoData.length ? `\n<p>\n  ${pic('label-gallery', `${cfg.labels.gallery.zh} · ${cfg.labels.gallery.en}`)}\n  ${link(cfg.photos.url || cfg.site?.url, pic('gallery', photoData.map((p) => p.alt).filter(Boolean).join(' · ') || cfg.photos.caption))}\n</p>\n` : ''}
<p>
  ${home(pic('footer', `${cfg.footer.quote} — ${cfg.name}`))}
</p>
`;
await writeFile(readmePath, readme);
console.log(
  pinOnly
    ? `README ${readme === before ? 'already points at the current images' : `now points at ${ref.slice(0, 7)}`}`
    : `rendered ${files} SVGs and README.md · ${season}, moon ${Math.round(moonPhase * 100)}%`
);
