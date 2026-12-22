// Shared helpers for @MortisQAQ (娄宿三 · Hamal) profile SVG renderer.
import { readFileSync } from 'node:fs';

export const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',sans-serif`;
export const SERIF = `Georgia,'Times New Roman','Songti SC',STSong,'Noto Serif CJK SC','Source Han Serif SC',SimSun,serif`;
export const KAI = `Georgia,'Times New Roman','LXGW WenKai','LXGW WenKai GB','Kaiti SC',STKaiti,KaiTi,'AR PL UKai CN','Songti SC',serif`;

// Miku-teal (#39C5BB) calibrated for legible light & dark GitHub backgrounds, plus soft secondary tints.
export const THEMES = {
  light: {
    text: '#1f2328',
    sub: '#57606a',
    muted: '#7d8590',
    line: '#d1d9e0',
    accent: '#159a91',
    accentSoft: '#39c5bb',
    warm: '#d49a47',
    rose: '#cf8299',
  },
  dark: {
    text: '#f0f6fc',
    sub: '#9aa4b2',
    muted: '#768390',
    line: '#30363d',
    accent: '#5ce1d6',
    accentSoft: '#39c5bb',
    warm: '#f2ca7e',
    rose: '#eab0c4',
  },
};

export const STAR =
  'M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const r1 = (n) => Math.round(n * 10) / 10;
export const compact = (n) => (n >= 1e6 ? `${r1(n / 1e6)}m` : n >= 1e3 ? `${r1(n / 1e3)}k` : String(n));
export const thousands = (n) => n.toLocaleString('en-US');

const isWide = (c) =>
  (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xff00 && c <= 0xffef) || (c >= 0x3000 && c <= 0x303f);

function charWidth(ch) {
  if (isWide(ch.codePointAt(0))) return 1.0;
  if (/[mwMW@]/.test(ch)) return 0.84;
  if (/[A-Z]/.test(ch)) return 0.66;
  if (/[il.,:;'|! ]/.test(ch)) return 0.28;
  if (/[fjrt()\[\]]/.test(ch)) return 0.38;
  if (/[a-z0-9]/.test(ch)) return 0.56;
  return 0.6;
}
export const measure = (s, size) => [...String(s)].reduce((w, ch) => w + charWidth(ch), 0) * size;

export function fit(text, size, maxW) {
  if (measure(text, size) <= maxW) return text;
  let cut = [...text];
  while (cut.length && measure(`${cut.join('')}…`, size) > maxW) cut.pop();
  return `${cut.join('').replace(/[\s,.;:·—-]+$/, '')}…`;
}

export function wrap(text, size, maxW, maxLines = 2) {
  const tokens = text.match(/[⺀-鿿＀-￯　-〿]|[^ ⺀-鿿＀-￯　-〿]+| +/g) || [];
  const closing = /^[，。；：、！？）》」]$/;
  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (!line || closing.test(token) || measure((line + token).trimEnd(), size) <= maxW) { line += token; continue; }
    lines.push(line.trim());
    line = token.trim();
  }
  if (line.trim()) lines.push(line.trim());
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), fit(lines.slice(maxLines - 1).join(''), size, maxW)];
}

export function sprite(palette, frames, { x = 0, y = 0, s = 1, id = 'sp' } = {}) {
  const distinct = [...new Map(frames.map((f) => [f.rows.join('\n'), f.rows])).values()];
  const indexOf = new Map(distinct.map((rows, i) => [rows.join('\n'), i]));
  const base = distinct[0];
  const h = base.length, w = base[0].length;
  const cleared = base.map((row, j) => [...row].map((ch, i) => ch !== '.' && distinct.some((rows) => rows[j][i] === '.')));

  const draw = (rows, keep) => {
    const byColor = new Map();
    rows.forEach((row, j) => {
      for (let i = 0; i < w;) {
        const ch = row[i];
        if (ch === '.' || !keep(i, j)) { i++; continue; }
        let n = 1;
        while (i + n < w && row[i + n] === ch && keep(i + n, j)) n++;
        byColor.set(ch, `${byColor.get(ch) || ''}M${i} ${j}h${n}v1h-${n}`);
        i += n;
      }
    });
    return [...byColor].map(([ch, d]) => `<path fill="${palette[ch]}" d="${d}"/>`).join('');
  };

  const total = frames.reduce((sum, f) => sum + f.dur, 0);
  const pct = (ms) => `${Math.round((ms / total) * 1e5) / 1e3}%`;
  let css = `.${id}{opacity:0;animation:${total}ms step-end infinite}.${id}0{opacity:1}`;
  let layers = '';
  distinct.forEach((rows, k) => {
    const stops = [];
    let at = 0;
    for (const f of frames) {
      const on = indexOf.get(f.rows.join('\n')) === k ? 1 : 0;
      if (!stops.length || stops.at(-1)[1] !== on) stops.push([at, on]);
      at += f.dur;
    }
    css += `@keyframes ${id}${k}{${stops.map(([ms, on]) => `${pct(ms)}{opacity:${on}}`).join('')}100%{opacity:${stops[0][1]}}}`;
    css += `.${id}${k}{animation-name:${id}${k}}`;
    layers += `<g class="${id} ${id}${k}">${draw(rows, (i, j) => cleared[j][i] || rows[j][i] !== base[j][i])}</g>`;
  });
  css += `@media (prefers-reduced-motion:reduce){.${id}{animation:none}}`;
  const svg = `<g transform="translate(${r1(x)} ${r1(y)}) scale(${Math.round(s * 1e3) / 1e3})" shape-rendering="crispEdges">${draw(base, (i, j) => !cleared[j][i])}${layers}</g>`;
  return { css, svg, w: w * s, h: h * s };
}

// ---------- outlined typography cache ----------
const FONTS = JSON.parse(readFileSync(new URL('../data/glyphs.json', import.meta.url), 'utf8'));
const parsed = new Map();
function glyph(font, ch) {
  const key = font + ch;
  if (!parsed.has(key)) {
    const entry = FONTS[font]?.glyphs[ch];
    parsed.set(key, entry ? {
      advance: entry[0] / FONTS[font].upm,
      scale: 1 / FONTS[font].upm,
      commands: [...entry[1].matchAll(/([MLQCZ])([^MLQCZ]*)/g)].map(([, type, args]) => [type, ...(args ? args.split(' ').map(Number) : [])]),
    } : null);
  }
  return parsed.get(key);
}
function resolve(str, font) {
  const out = [];
  for (const ch of str) {
    const g = glyph(font, ch) || (font !== 'kai' ? glyph('kai', ch) : null);
    if (!g) return null;
    out.push(g);
  }
  return out;
}

export function typeWidth(str, { size, font = 'latin', spacing = 0 }) {
  const glyphs = resolve(String(str), font);
  if (!glyphs) return measure(str, size) + spacing * [...String(str)].length;
  return glyphs.reduce((w, g) => w + g.advance * size + spacing, 0) - (glyphs.length ? spacing : 0);
}

const short = (v) => {
  const s = String(Math.round(v * 10) / 10);
  return s.startsWith('0.') ? s.slice(1) : s.startsWith('-0.') ? `-${s.slice(2)}` : s;
};
const pack = (values) => values.reduce((acc, v) => { const s = short(v); return acc + (acc && !s.startsWith('-') ? ' ' : '') + s; }, '');

export function typePath(x, y, str, { size, font = 'latin', spacing = 0, anchor = 'start' }) {
  const glyphs = resolve(String(str), font);
  if (!glyphs) return null;
  const width = glyphs.reduce((w, g) => w + g.advance * size + spacing, 0) - (glyphs.length ? spacing : 0);
  let pen = anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x;
  const round = (v) => Math.round(v * 10) / 10;
  let d = '', at = [0, 0], start = [0, 0];
  for (const g of glyphs) {
    const k = g.scale * size;
    for (const [type, ...n] of g.commands) {
      if (type === 'Z') { d += 'z'; at = start; continue; }
      const pts = [];
      for (let i = 0; i < n.length; i += 2) pts.push([round(pen + n[i] * k), round(y + n[i + 1] * k)]);
      if (type === 'L' && pts[0][0] === at[0] && pts[0][1] === at[1]) continue;
      d += type.toLowerCase() + pack(pts.flatMap(([px, py]) => [px - at[0], py - at[1]]));
      at = pts.at(-1);
      if (type === 'M') start = at;
    }
    pen += g.advance * size + spacing;
  }
  return { d, width };
}
