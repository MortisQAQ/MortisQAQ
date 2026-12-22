// Collects local AI coding-agent token usage & active models from:
//   - Antigravity CLI / IDE (~/.gemini/antigravity-cli & ~/.gemini/antigravity)
//   - OpenAI Codex CLI (~/.codex/sessions)
//   - Claude Code (~/.claude/projects)
// Inspired by junhoyeo/tokscale & Javis603/token-monitor.
// Writes ONLY aggregated counts & model names to data/usage.json (never prompts or paths).
// Usage: node scripts/usage.mjs
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url);
const home = homedir();
const nowSec = Math.floor(Date.now() / 1000);
const DAY = 86400;
const cutoff30 = nowSec - 30 * DAY;
const cutoff7 = nowSec - 7 * DAY;

// Minimal protobuf wire reader for Antigravity gen_metadata / trajectory_metadata_blob.
function parsePb(buf) {
  const out = [];
  let i = 0;
  const n = buf.length;
  while (i < n) {
    let tag = 0, shift = 0;
    while (i < n) {
      const b = buf[i++];
      tag |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
    }
    const fnum = tag >>> 3, wtype = tag & 7;
    if (wtype === 0) {
      let v = 0n, s = 0n;
      while (i < n) {
        const b = buf[i++];
        v |= BigInt(b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7n;
      }
      out.push([fnum, 0, Number(v)]);
    } else if (wtype === 2) {
      let ln = 0, s = 0;
      while (i < n) {
        const b = buf[i++];
        ln |= (b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7;
      }
      out.push([fnum, 2, buf.subarray(i, i + ln)]);
      i += ln;
    } else if (wtype === 1) {
      i += 8;
    } else if (wtype === 5) {
      i += 4;
    } else {
      break;
    }
  }
  return out;
}

function normalizeModel(raw) {
  if (!raw) return 'Unknown';
  const s = String(raw).trim();
  const low = s.toLowerCase();
  if (low.includes('neon')) return 'Gemini 4 Neon';
  if (low.includes('hydrogen')) return 'Gemini 4 Hydrogen';
  if (low.includes('helium')) return 'Gemini 4 Helium';
  if (low.includes('carbon')) return 'Gemini 4 Carbon';
  if (low.includes('gemini-3') || low.includes('gemini 3')) return 'Gemini 3';
  if (low === 'gpt-6.2-astra') return 'GPT-6.2 Astra';
  if (low === 'gpt-6.2-sol') return 'GPT-6.2 Sol';
  if (low === 'codex-auto-review') return 'Codex Review';
  if (low.includes('deepseek')) return 'DeepSeek V4 Pro';
  if (low.includes('claude')) return s.replace(/-\d{8}$/, '');
  return s.replace(/\s*\((High|Medium|Low|XHigh|Orchestrator)\)\s*/gi, '').trim();
}

async function walkJsonl(dir) {
  const found = [];
  if (!existsSync(dir)) return found;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try { entries = await readdir(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile() && e.name.endsWith('.jsonl')) found.push(full);
    }
  }
  return found;
}

const byDay = new Map();
const dayKey = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);
const addDay = (sec, tok) => {
  if (sec < cutoff30) return;
  const k = dayKey(sec);
  byDay.set(k, (byDay.get(k) || 0) + tok);
};

const models30 = new Map();
const modelsAll = new Map();
const clients30 = new Map();
const breakdown30 = { input: 0, output: 0, cache: 0 };
let total30 = 0, total7 = 0, totalAll = 0;

function record({ client, model, tokens, input = 0, output = 0, cache = 0, ts }) {
  if (!tokens || tokens <= 0) return;
  const fam = normalizeModel(model);
  totalAll += tokens;
  modelsAll.set(fam, (modelsAll.get(fam) || 0) + tokens);
  if (ts >= cutoff30) {
    total30 += tokens;
    models30.set(fam, (models30.get(fam) || 0) + tokens);
    clients30.set(client, (clients30.get(client) || 0) + tokens);
    breakdown30.input += input;
    breakdown30.output += output;
    breakdown30.cache += cache;
    addDay(ts, tokens);
  }
  if (ts >= cutoff7) total7 += tokens;
}

// ---------- 1. Antigravity CLI & IDE ----------
const agySeen = new Set();
for (const sub of ['antigravity-cli', 'antigravity']) {
  const convDir = join(home, '.gemini', sub, 'conversations');
  if (!existsSync(convDir)) continue;
  const files = (await readdir(convDir)).filter((f) => f.endsWith('.db'));
  for (const f of files) {
    const full = join(convDir, f);
    let mtimeSec = nowSec;
    try { mtimeSec = Math.floor((await stat(full)).mtimeMs / 1000); } catch { continue; }
    let db;
    try {
      db = new DatabaseSync(full, { readOnly: true });
      const rows = db.prepare('SELECT data FROM gen_metadata').all();
      let sessTs = mtimeSec;
      try {
        const tmb = db.prepare('SELECT data FROM trajectory_metadata_blob LIMIT 1').get();
        if (tmb?.data instanceof Uint8Array) {
          for (const [fn, wt, val] of parsePb(tmb.data)) {
            if (fn === 2 && wt === 2) {
              for (const [sfn, swt, sval] of parsePb(val)) {
                if (sfn === 1 && swt === 0 && sval > 1700000000 && sval < 1950000000) sessTs = sval;
              }
            }
          }
        }
      } catch { /* optional */ }
      db.close();

      const fileModels = [];
      const entries = [];
      for (const row of rows) {
        if (!(row.data instanceof Uint8Array)) continue;
        for (const [fn, wt, val] of parsePb(row.data)) {
          if (fn !== 1 || wt !== 2) continue;
          let rmodel = '', dlabel = '', usage = null, ts = sessTs;
          for (const [cfn, cwt, cval] of parsePb(val)) {
            if (cfn === 19 && cwt === 2) rmodel = Buffer.from(cval).toString('utf8');
            else if (cfn === 21 && cwt === 2) dlabel = Buffer.from(cval).toString('utf8');
            else if (cfn === 4 && cwt === 2) {
              const u = {};
              for (const [ufn, uwt, uval] of parsePb(cval)) {
                if (uwt === 0) u[ufn] = uval;
                else if (ufn === 11 && uwt === 2) u.rid = Buffer.from(uval).toString('utf8');
              }
              usage = u;
            } else if (cfn === 9 && cwt === 2) {
              for (const [tfn, twt, tval] of parsePb(cval)) {
                if (tfn === 4 && twt === 2) {
                  for (const [xfn, xwt, xval] of parsePb(tval)) {
                    if (xfn === 1 && xwt === 0 && xval > 1700000000 && xval < 1950000000) ts = xval;
                  }
                }
              }
            }
          }
          if (dlabel || rmodel) fileModels.push(dlabel || rmodel);
          if (usage) entries.push([dlabel || rmodel, usage, ts]);
        }
      }
      const fallback = fileModels[0] || 'Antigravity';
      for (const [m, u, ts] of entries) {
        if (u.rid) {
          if (agySeen.has(u.rid)) continue;
          agySeen.add(u.rid);
        }
        const inp = u[2] || 0;
        const outp = u[3] || ((u[9] || 0) + (u[10] || 0));
        const cache = (u[4] || 0) + (u[5] || 0);
        record({ client: 'Antigravity', model: m || fallback, tokens: inp + outp + cache, input: inp, output: outp, cache, ts });
      }
    } catch {
      try { db?.close(); } catch { /* ignore */ }
    }
  }
}

// ---------- 2. OpenAI Codex CLI ----------
for (const file of await walkJsonl(join(home, '.codex', 'sessions'))) {
  let mtimeSec = nowSec;
  try { mtimeSec = Math.floor((await stat(file)).mtimeMs / 1000); } catch { continue; }
  const text = await readFile(file, 'utf8').catch(() => '');
  let curModel = 'Codex';
  let last = null;
  for (const line of text.split('\n')) {
    if (!line.includes('"model"') && !line.includes('"token_count"')) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const p = obj.payload || {};
    if (obj.type === 'turn_context' && p.model) curModel = p.model;
    else if (p.type === 'thread_settings_applied' && p.thread_settings?.model) curModel = p.thread_settings.model;
    else if (obj.type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage) {
      const tu = p.info.total_token_usage;
      if (!last || (tu.total_tokens || 0) >= (last.total_tokens || 0)) last = tu;
    }
  }
  if (last?.total_tokens > 0) {
    const cached = last.cached_input_tokens || 0;
    const inp = Math.max(0, (last.input_tokens || 0) - cached);
    const outp = last.output_tokens || 0;
    record({ client: 'Codex', model: curModel, tokens: last.total_tokens, input: inp, output: outp, cache: cached, ts: mtimeSec });
  }
}

// ---------- 3. Claude Code ----------
for (const file of await walkJsonl(join(home, '.claude', 'projects'))) {
  let mtimeSec = nowSec;
  try { mtimeSec = Math.floor((await stat(file)).mtimeMs / 1000); } catch { continue; }
  const text = await readFile(file, 'utf8').catch(() => '');
  const seen = new Set();
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"')) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const msg = obj.message || {};
    const u = msg.usage;
    if (!u || !msg.model || msg.model === '<synthetic>') continue;
    if (msg.id && seen.has(msg.id)) continue;
    if (msg.id) seen.add(msg.id);
    const inp = u.input_tokens || 0;
    const outp = u.output_tokens || 0;
    const cache = (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    const ts = obj.timestamp ? Math.floor(Date.parse(obj.timestamp) / 1000) || mtimeSec : mtimeSec;
    record({ client: 'Claude Code', model: msg.model, tokens: inp + outp + cache, input: inp, output: outp, cache, ts });
  }
}

// Build ordered 30-day daily series
const daily = [];
for (let i = 29; i >= 0; i--) {
  const k = dayKey(nowSec - i * DAY);
  daily.push({ date: k, tokens: byDay.get(k) || 0 });
}

const sortEntries = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, tokens]) => ({ name, tokens }));
const out = {
  updated: new Date().toISOString(),
  windowDays: 30,
  total30,
  total7,
  totalAll,
  breakdown30,
  clients: sortEntries(clients30),
  models: sortEntries(models30).slice(0, 6),
  daily,
};

await writeFile(new URL('data/usage.json', root), `${JSON.stringify(out, null, 2)}\n`);
console.log(`usage: 30d ${(total30 / 1e9).toFixed(2)}B · 7d ${(total7 / 1e6).toFixed(1)}M · models: ${out.models.map((m) => m.name).join(', ')}`);
