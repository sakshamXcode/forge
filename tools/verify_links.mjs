#!/usr/bin/env node
// Verify every YouTube video and resource URL in curriculum day files.
//   node tools/verify_links.mjs [--days 2-14] [--fix] [--no-resources]
// --fix rewrites video title/channel with the exact values reported by YouTube (oEmbed)
// Exit code 1 if any video is dead or any resource returns 404/410.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { curriculumDir } from '../server/config.js';
const DAYS = path.join(process.env.FORGE_PROGRAM_DIR ? path.resolve(process.env.FORGE_PROGRAM_DIR) : curriculumDir(), 'days');
const CACHE_FILE = path.join(ROOT, 'tools', '.linkcache.json');
const args = process.argv.slice(2);
const FIX = args.includes('--fix');
const NO_RES = args.includes('--no-resources');
let range = null;
const di = args.indexOf('--days');
if (di !== -1 && args[di + 1]) {
  const [a, b] = args[di + 1].split('-').map(Number);
  range = [a, b || a];
}
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { cache = {}; }
const saveCache = () => fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1));

async function fetchText(url, ms = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9' }, redirect: 'follow', signal: ctl.signal });
    const text = await r.text();
    return { status: r.status, text };
  } catch (e) {
    return { status: 0, text: '', error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally {
    clearTimeout(t);
  }
}

export async function checkVideo(url) {
  if (/youtube\.com\/results\?search_query=/.test(url)) return { ok: true, kind: 'search' };
  const key = `v:${url}`;
  if (cache[key] && cache[key].ok) return cache[key];
  const o = await fetchText(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
  let res;
  if (o.status === 200) {
    try {
      const j = JSON.parse(o.text);
      res = { ok: true, title: j.title, channel: j.author_name, via: 'oembed' };
    } catch { res = { ok: false, error: 'bad oembed json' }; }
  } else {
    // embedding disabled (401) or other: read the watch page meta tags
    const w = await fetchText(url);
    const title = (w.text.match(/<meta name="title" content="([^"]*)"/) || [])[1];
    const channel = (w.text.match(/"ownerChannelName":"([^"]*)"/) || w.text.match(/<link itemprop="name" content="([^"]*)"/) || [])[1];
    if (w.status === 200 && title) res = { ok: true, title: decode(title), channel: channel ? decode(channel) : undefined, via: 'page' };
    else res = { ok: false, error: `oembed ${o.status || o.error}, page ${w.status || w.error}` };
  }
  cache[key] = res;
  return res;
}

export async function checkResource(url) {
  const key = `r:${url}`;
  if (cache[key] && cache[key].ok) return cache[key];
  const r = await fetchText(url);
  let res;
  if (r.status >= 200 && r.status < 400) res = { ok: true, status: r.status };
  else if ([401, 403, 405, 429, 503, 999].includes(r.status) || r.status === 0) res = { ok: true, soft: true, status: r.status || r.error };
  else res = { ok: false, status: r.status };
  cache[key] = res;
  return res;
}

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\\u0026/g, '&').replace(/\\"/g, '"');
}

async function pool(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dayOf = (f) => Number(f.match(/\d+/)[0]);
  const files = fs.readdirSync(DAYS).filter((f) => /^day-\d{2,3}\.json$/.test(f)).sort((a, b) => dayOf(a) - dayOf(b))
    .filter((f) => { const n = dayOf(f); return !range || (n >= range[0] && n <= range[1]); });
  let dead = 0;
  let soft = 0;
  let fixed = 0;
  for (const f of files) {
    const fp = path.join(DAYS, f);
    const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const lines = [];
    let changed = false;
    const vids = [];
    const ress = [];
    (d.lessons || []).forEach((l) => {
      (l.videos || []).forEach((v) => vids.push({ l, v }));
      (l.resources || []).forEach((r) => ress.push({ l, r }));
    });
    const vr = await pool(vids, 6, ({ v }) => checkVideo(v.url));
    vids.forEach(({ l, v }, i) => {
      const r = vr[i];
      if (!r.ok) { dead++; lines.push(`  DEAD video [${l.id}] ${v.url} (${r.error}) - "${v.title}"`); return; }
      if (r.kind === 'search') return;
      if (FIX && r.title && (v.title !== r.title || (r.channel && v.channel !== r.channel))) {
        v.title = r.title;
        if (r.channel) v.channel = r.channel;
        changed = true;
        fixed++;
      } else if (r.title && v.title !== r.title) {
        lines.push(`  note  [${l.id}] title differs: "${v.title}" vs YouTube "${r.title}" (run with --fix)`);
      }
    });
    if (!NO_RES) {
      const rr = await pool(ress, 6, ({ r }) => checkResource(r.url));
      ress.forEach(({ l, r }, i) => {
        const x = rr[i];
        if (!x.ok) { dead++; lines.push(`  DEAD resource [${l.id}] ${r.url} (HTTP ${x.status})`); }
        else if (x.soft) { soft++; lines.push(`  warn  resource [${l.id}] ${r.url} not verifiable (HTTP ${x.status})`); }
      });
    }
    if (changed) fs.writeFileSync(fp, JSON.stringify(d, null, 2) + '\n');
    if (lines.length) console.log(`\n${f}\n${lines.join('\n')}`);
    saveCache();
  }
  console.log(`\nLinks: ${dead} dead, ${soft} unverifiable, ${fixed} titles fixed.`);
  process.exit(dead ? 1 : 0);
}
