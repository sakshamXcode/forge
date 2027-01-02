// Sends files: pages and scripts are checked for a newer version on every load (ETag, 304 without a body when nothing changed),
// fonts, pictures and vendor code come from the browser's cache, and videos can be read in parts (Range) so they can seek.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { PUBLIC } from './config.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json', '.vtt': 'text/vtt; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
};
export const CACHE = {
  check: 'no-cache', // keep a copy, but ask every time whether it is still the current one
  picture: 'max-age=3600, stale-while-revalidate=604800',
  library: 'max-age=604800, stale-while-revalidate=2592000', // fonts and vendor code: they only change with npm install
  fixed: 'max-age=31536000, immutable', // the address contains the version (?v=...)
};
/** On every answer: only Forge's own pages may use it. */
export const SAFE = { 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'same-origin' };

/** A path inside `root`, or null when it would leave it. */
export function inside(root, rel) {
  if (rel.includes('\0')) return null;
  const file = path.join(root, rel);
  return file.startsWith(root + path.sep) ? file : null;
}

const same = (header, tag) => header.split(',').some((t) => t.trim().replace(/^W\//, '') === tag || t.trim() === '*');

export async function sendFile(req, res, file, cache = CACHE.check) {
  let st = null;
  try { st = file && await fs.promises.stat(file); } catch { /* not there */ }
  if (!st?.isFile()) { res.writeHead(404, { ...SAFE, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.end('not found'); return; }
  const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
  const head = { ...SAFE, 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': cache, etag, 'accept-ranges': 'bytes' };
  if (req.headers['if-none-match'] && same(req.headers['if-none-match'], etag)) { res.writeHead(304, { ...SAFE, etag, 'cache-control': cache }); res.end(); return; }

  let start = 0;
  let end = st.size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); // one range; anything else gets the whole file
  if (range && (range[1] || range[2]) && (!req.headers['if-range'] || req.headers['if-range'] === etag)) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); } else start = Math.max(0, st.size - Number(range[2]));
    if (start > end || start >= st.size) { res.writeHead(416, { ...SAFE, 'content-range': `bytes */${st.size}` }); res.end(); return; }
    status = 206;
    head['content-range'] = `bytes ${start}-${end}/${st.size}`;
  }
  const length = end - start + 1;
  if (req.method === 'HEAD' || length <= 0) { res.writeHead(status, { ...head, 'content-length': Math.max(0, length) }); res.end(); return; }
  if (status === 200 && st.size < 1_000_000) {
    let data;
    try { data = await fs.promises.readFile(file); } catch { res.writeHead(404, SAFE); res.end(); return; }
    res.writeHead(200, { ...head, 'content-length': data.length });
    res.end(data);
    return;
  }
  res.writeHead(status, { ...head, 'content-length': length });
  pipeline(fs.createReadStream(file, { start, end }), res, () => {}); // closes the file too when the page stops listening half-way (every seek does)
}

// ---------------- the version of the pages ----------------
let build = { at: 0, id: '' };
/** Changes whenever a file in public/ changes. Looked up at most every 3 s; while files are still being written the old value stays. */
export function buildId(now = Date.now()) {
  if (now - build.at < 3000) return build.id;
  const hash = crypto.createHash('sha1');
  let newest = 0;
  try {
    for (const e of fs.readdirSync(PUBLIC, { withFileTypes: true, recursive: true }).filter((x) => x.isFile()).map((x) => path.join(x.parentPath || x.path, x.name)).sort()) {
      const st = fs.statSync(e);
      newest = Math.max(newest, st.mtimeMs);
      hash.update(`${path.relative(PUBLIC, e)}|${st.size}|${st.mtimeMs}\n`);
    }
  } catch { return build.id; } // a file vanished while looking: next time
  const id = hash.digest('hex').slice(0, 10);
  build = { at: now, id: build.id && id !== build.id && now - newest < 1500 ? build.id : id };
  return build.id;
}
