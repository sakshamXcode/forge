// How-to page: the user guide (docs/HOWTO.md), the help assistant and the tutorial video (media/).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import * as AI from './ai/index.js';
import { log } from './log.js';

export const MEDIA = path.join(ROOT, 'media');
const DOC = path.join(ROOT, 'docs', 'HOWTO.md');

export function guide() {
  const doc = fs.existsSync(DOC) ? fs.readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n') : '# How to use Forge\n\nThe guide is missing (docs/HOWTO.md).';
  const has = (f) => fs.existsSync(path.join(MEDIA, f));
  let chapters = [];
  try { chapters = JSON.parse(fs.readFileSync(path.join(MEDIA, 'tutorial.chapters.json'), 'utf8')); } catch { /* no video yet */ }
  return {
    doc,
    video: has('tutorial.mp4') ? {
      src: `/media/tutorial.mp4?v=${Math.round(fs.statSync(path.join(MEDIA, 'tutorial.mp4')).mtimeMs)}`,
      poster: has('tutorial.jpg') ? '/media/tutorial.jpg' : null,
      captions: has('tutorial.vtt') ? '/media/tutorial.vtt' : null,
      chapters,
    } : null,
  };
}

const SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'Markdown answer, at most ~150 words, step by step where useful.' },
    links: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, href: { type: 'string' } }, required: ['label', 'href'], additionalProperties: false } },
  },
  required: ['answer', 'links'],
  additionalProperties: false,
};

const PAGES = ['/', '/fuel', '/learn', '/build', '/assess', '/plan', '/codemap', '/progress', '/settings', '/howto', '/setup'];
const okHref = (h) => typeof h === 'string' && PAGES.some((p) => h === p || h.startsWith(`${p}?`) || h.startsWith(`${p}#`)) && !h.includes('//');

let busy = 0;
/** One help answer. Stateless: the page sends the last few turns. No tools - it can only explain. */
export async function ask({ question, history = [], page = '' }, stateSummary = {}) {
  const q = String(question || '').trim().slice(0, 1500);
  if (!q) throw Object.assign(new Error('ask a question'), { status: 400 });
  if (busy >= 2) throw Object.assign(new Error('the helper is still answering - try again in a moment'), { status: 429 });
  busy += 1;
  const t0 = Date.now();
  try {
    const turns = (Array.isArray(history) ? history : []).slice(-6)
      .map((h) => `${h.role === 'user' ? 'User' : 'Helper'}: ${String(h.text || '').slice(0, 1200)}`).join('\n');
    const system = `You are the Forge help assistant on the "How to" page of Forge, a local study system.
Answer questions about how to use Forge, using ONLY the guide below and the user's current state. Be friendly and brief
(at most ~150 words), give numbered steps when there are steps, and name pages and tabs exactly as the guide does.
You cannot change anything yourself: for changes to the plan, pace, pauses or content, tell the user where to do it
or suggest typing it into the Mentor bar at the top of every page. If something is not in the guide, say you are not sure and
suggest asking the Mentor. Never invent features. Never ask for or repeat tokens or keys.
Add 0-3 links to the relevant Forge pages; allowed hrefs: ${PAGES.join(', ')} (Settings tabs: /settings#schedule, /settings#ai,
/settings#notify, /settings#github, /settings#changes, /settings#jobs, /settings#system).

<guide>
${guide().doc}
</guide>

<current_state>
${JSON.stringify(stateSummary)}
</current_state>`;
    const prompt = `${turns ? `Conversation so far:\n${turns}\n\n` : ''}The user is on page "${String(page).slice(0, 40)}" and asks:\n${q}`;
    const { data } = await AI.generateJSON({ system, prompt, schema: SCHEMA, effort: 'low' });
    const links = (data.links || []).filter((l) => okHref(l.href)).slice(0, 3).map((l) => ({ label: String(l.label).slice(0, 60), href: l.href }));
    log('help', `answered in ${Math.round((Date.now() - t0) / 1000)}s`);
    return { answer: String(data.answer || '').slice(0, 4000), links };
  } finally {
    busy -= 1;
  }
}

/** Serve media/ files with Range support so the video can seek. */
export function serveMedia(req, res, pathname) {
  const rel = pathname.replace(/^\/media\//, '');
  const file = path.normalize(path.join(MEDIA, rel));
  if (!file.startsWith(MEDIA + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  const type = { '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  const size = fs.statSync(file).size;
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const head = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
  if (range) {
    let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1);
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); res.end(); return; }
    res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...head, 'content-length': size });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

