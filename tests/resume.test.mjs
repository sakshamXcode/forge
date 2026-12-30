// The resume and the interview: the notes are read as docs/RESUME_BANK.md promises, answers come back on their day, the interviewer gets
// the honest limits, and nothing of it is reachable while the door is shut. All names and numbers here are invented.
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const state = tmpDir('forge-resume-');
process.env.FORGE_STATE_DIR = state;
process.env.FORGE_NO_NOTIFY = '1';
const X = await import('../server/resume/parse.js');
const R = await import('../server/resume/index.js');
const K = await import('../server/resume/coach.js');
const C = await import('../server/config.js');
const CMD = await import('../server/command.js');
const { addDays, programDate } = await import('../server/schedule.js');
const { writeJSON } = await import('../server/store.js');
C.patchConfig({ repo: path.join(state, 'none') });

const DOC = fs.readFileSync(path.join(ROOT, 'docs', 'RESUME_BANK.md'), 'utf8').replace(/\r\n/g, '\n');
const EXAMPLE = /^````markdown\n([\s\S]*?)^````$/m.exec(DOC)[1];
const SKILLS = `
## B1. Skills
### Languages
#### Python
You use it for the search.
**Q:** What is a generator?
**A:** A function that gives its values one by one.
#### Redis
**Q:** Why Redis here?
**A:** The index has to be shared by two servers.
**Q:** What happens when Redis is empty?
**A:** The index is built again.
#### TypeScript
**Q:** What is a union type?
**A:** One of several types.
`;
const BANK = EXAMPLE.replace('## Glossary', `${SKILLS}\n## Glossary`);
const WORK = '<h2>All</h2><section id="n0"><h3>60% faster search</h3><p class="s">"cutting search time by 60%"</p><p>From <b>10 s</b> to 4 s.</p><table><tr><th>Run</th><th>Seconds</th></tr><tr><td>1</td><td>4 &lt; 5</td></tr></table><h4>If asked</h4><p><b>How often did you measure?</b><br>Fifty times.</p></section>';

/** The smallest Word file: a ZIP with one stored entry. */
function docx(paras) {
  const run = (t, b) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
  const xml = Buffer.from(`<w:document><w:body>${paras.map(([t, o = {}]) => `<w:p ><w:pPr>${o.bullet ? '<w:numPr><w:numId w:val="1"/></w:numPr>' : ''}</w:pPr>${run(t, o.bold)}${o.right ? `<w:r><w:tab/></w:r>${run(o.right)}` : ''}</w:p>`).join('')}</w:body></w:document>`);
  const name = Buffer.from('word/document.xml'); const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(xml.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt32LE(xml.length, 20); dir.writeUInt32LE(xml.length, 24); dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + xml.length, 16);
  return Buffer.concat([local, name, xml, dir, name, end]);
}
const PAPER = docx([['ADA EXAMPLE'], ['Developer | Engineer', { bold: true }], ['ada@example.com'], ['Experience', { bold: true }], ['Developer - Example Shop', { bold: true, right: '2024 - 2026' }],
  ['Rebuilt the product search with a cached index, cutting search time by 60%.', { bullet: true }], ['Technologies: Python | Redis', { bullet: true }]]);
const b64 = (x) => Buffer.from(x).toString('base64');
const bring = (...files) => R.bringIn({ files: files.map(([name, x]) => ({ name, base64: b64(x) })) });
const record = () => JSON.parse(fs.readFileSync(path.join(state, 'resume-practice.json'), 'utf8'));

test('the example in the documentation is read completely', () => {
  const b = X.parseBank(EXAMPLE); const s = b.sections[0];
  assert.equal(b.version, 'v3'); assert.equal(b.updated, '5 March 2026'); assert.match(b.overview, /How the parts fit together/);
  assert.deepEqual(b.groups.map((g) => [g.id, g.title]), [['A', 'Shop work']]);
  assert.deepEqual([s.id, s.title, s.lines.length], ['A1', 'Product search', 1]);
  assert.match(s.say, /^The search was slow/);
  assert.deepEqual(s.questions.map((q) => q.level), ['warm', 'deep', 'attack']);
  assert.deepEqual(s.questions[0].follow, [{ q: 'How did you find out?', a: 'I measured the query with EXPLAIN.' }]);
  assert.deepEqual(s.checks[0].points, ['what is stored', 'when it is renewed', 'what happens when it is empty']);
  assert.deepEqual(b.careful[0].sections, ['A1']); assert.deepEqual(b.retired, ['10x faster', 'used by thousands']);
  assert.equal(b.glossary[0].term, 'Index');
});
test('headings inside code are not headings, Windows line ends do not matter, broken notes do not break anything', () => {
  const t = '## A1. One\n> Did it.\n\n### How it works\n```python\n# A comment\n## A2. Not a story\nprint(1)\n```\n### Interview questions\n**Q:** Why? **A:** Because. **Follow-up:** And then? Nothing.\n**Q:** Who?\n**Guidance:** Say it honestly.\n';
  for (const x of [t, t.replace(/\n/g, '\r\n')]) {
    const [s, more] = X.parseBank(x).sections; assert.equal(more, undefined); assert.match(s.parts[0].md, /Not a story/);
    assert.deepEqual(s.questions.map((q) => [q.q, q.a, q.guidance, q.follow.length]), [['Why?', 'Because.', false, 1], ['Who?', 'Say it honestly.', true, 0]]);
  }
  for (const x of ['', '# Title', '## A1. Empty', '```\n## A1. Open code', '**Q:** lost']) assert.doesNotThrow(() => X.parseBank(x));
  assert.throws(() => X.parseResume(Buffer.from('not a zip')), /not a Word document/);
});
test('a question keeps its id when only its answer or its formatting changes', () => {
  assert.equal(X.questionId('A1', 'Why **Redis**?'), X.questionId('A1', 'why  Redis?')); assert.notEqual(X.questionId('A1', 'Why?'), X.questionId('A2', 'Why?'));
});
test('without notes every page has an answer, and practice says what is missing', () => {
  assert.equal(R.view().ready, false); assert.deepEqual(R.brief(), { ready: false }); assert.equal(R.lookUp('A1'), null); assert.deepEqual(R.forLessons([{ id: 'x', title: 'Python' }]), {});
  assert.throws(() => R.practice({ mode: 'today' }), (e) => e.status === 404 && /Resume page/.test(e.message));
});

test('files are checked before anything is replaced, and the version before is kept', () => {
  const r = bring(['notes.md', BANK], ['numbers.html', WORK], ['cv.docx', PAPER], ['cv.pdf', '%PDF-1.7 x']);
  assert.equal(r.files.length, 4); assert.equal(r.version, 'v3');
  const v = R.view(); assert.equal(v.ready, true); assert.equal(v.stories.length, 1); assert.equal(v.totals.questions, 3 + 1 + 4 + 1); assert.deepEqual(v.skills.map((s) => s.name), ['Python', 'Redis', 'TypeScript']);
  assert.deepEqual(v.paper.map((p) => p.kind), ['name', 'sub', 'contact', 'head', 'job', 'line', 'line']); assert.deepEqual(v.paper[5].stories, ['A1']); assert.deepEqual(v.paper[6].stories, []); assert.equal(v.paper[4].right, '2024 - 2026');
  assert.equal(v.numbers[0].story, 'A1'); assert.equal(v.numbers[0].asks, 1); assert.match(R.number('n0').md, /\| 1 \| 4 < 5 \|/);
  const bank = fs.readFileSync(path.join(state, 'resume', 'bank.md'), 'utf8');
  assert.throws(() => bring(['new.md', BANK.replace('v3', 'v4')], ['cv.docx', 'broken']), /not a Word document/);
  assert.throws(() => bring(['new.md', '# nothing in it']), /RESUME_BANK/); assert.throws(() => bring(['x.exe', 'x']), /question bank/); assert.throws(() => bring(['x.pdf', 'x']), /not a PDF/); assert.throws(() => R.bringIn({ files: [] }), /at least one/);
  assert.equal(fs.readFileSync(path.join(state, 'resume', 'bank.md'), 'utf8'), bank, 'a broken file changes nothing');
});
test('an answer comes back after 1, 3, 7, 14 and 30 days; a missed one tomorrow; the same day counts once', () => {
  const id = R.practice({ mode: 'line', id: 'a1' }).items[0].id; const day = programDate(); const due = [];
  const older = () => { const p = record(); p.marks[id].day = addDays(day, -1); writeJSON(path.join(state, 'resume-practice.json'), p); };
  for (let i = 0; i < 6; i += 1) { const m = R.mark({ id, mark: 'got', answer: 'mine' }); due.push(m.due); older(); }
  assert.deepEqual(due, [1, 3, 7, 14, 30, 30].map((n) => addDays(day, n)));
  assert.equal(R.mark({ id, mark: 'again' }).due, addDays(day, 1)); assert.equal(R.mark({ id, mark: 'got' }).due, addDays(day, 30), 'corrected on the same day');
  assert.equal(record().marks[id].answer, 'mine', 'the last written answer stays');
  assert.throws(() => R.mark({ id, mark: 'great' }), /got, partly or again/); assert.throws(() => R.mark({ id: 'x', mark: 'got' }), (e) => e.status === 404); assert.throws(() => R.mark({ id: '__proto__', mark: 'got' }), (e) => e.status === 404);
});
test('a new version of the notes keeps the marks of every question that is still there', () => {
  const id = X.questionId('A1', 'When is the cache out of date?'); R.mark({ id, mark: 'partly' });
  const r = bring(['v4.md', BANK.replace('resume-version: v3', 'resume-version: v4').replace('For at most a minute, because ...', 'For at most ten seconds.')]);
  assert.equal(r.before, 'v3'); assert.equal(r.version, 'v4'); assert.equal(r.added, 0);
  const q = R.full('A1').questions.find((x) => x.id === id); assert.equal(q.last.mark, 'partly'); assert.equal(q.a, 'For at most ten seconds.');
  assert.match(fs.readFileSync(path.join(state, 'resume', 'old', 'bank.md'), 'utf8'), /resume-version: v3/);
});
test('every kind of practice asks what it promises', () => {
  const ids = (o) => R.practice(o).items.map((x) => x.id);
  assert.ok(ids({ mode: 'today' }).length >= 3); assert.equal(new Set(ids({ mode: 'today' })).size, ids({ mode: 'today' }).length);
  assert.deepEqual(R.practice({ mode: 'numbers' }).items.map((x) => x.q), ['How often did you measure?']);
  assert.deepEqual(R.practice({ mode: 'skill', id: 'Redis' }).items.length, 2); assert.throws(() => R.practice({ mode: 'skill', id: 'Cobol' }), /unknown skill/);
  assert.deepEqual(R.practice({ mode: 'missed' }).items.map((x) => x.q), ['When is the cache out of date?']);
  assert.ok(R.practice({ mode: 'search', text: 'explain' }).items.length >= 1 || R.practice({ mode: 'search', text: 'redis' }).items.length === 2);
  assert.equal(R.practice({ mode: 'say' }).items[0].cues.length > 0, true); assert.throws(() => R.practice({ mode: 'x' }), /unknown kind/);
  for (const [minutes, most] of [[15, 6], [30, 12], [45, 18], [999, 12]]) { const m = R.practice({ mode: 'mock', minutes, role: 'backend' }); assert.ok(m.items.length > 2 && m.items.length <= most); assert.match(m.items[0].q, /yourself/i); assert.equal(new Set(m.items.map((x) => x.id)).size, m.items.length); }
});
test('a line is ready only after its questions and after it was said aloud', () => {
  for (const q of R.full('A1').questions) R.mark({ id: q.id, mark: 'got' });
  assert.equal(R.ready('A1').state, 'learning'); R.said({ id: 'A1', seconds: 55, got: 4, of: 5 }); assert.equal(R.ready('A1').state, 'ready'); assert.equal(R.view().totals.ready, 1);
});
test('the Mentor reads one part at a time, with what is newer and what needs care on top', () => {
  R.update({ id: 'A1', text: 'It went live on 5 March.' });
  const t = R.text('A1', 'questions'); assert.match(t, /Newer than the notes: It went live/); assert.match(t, /Handle with care:\n- "cut search time/); assert.match(t, /Q \(attack/); assert.doesNotMatch(t, /I \.\.\./);
  assert.throws(() => R.text('A1', 'secrets'), /part must be one of/); assert.throws(() => R.text('Z9'), (e) => e.status === 404);
  R.note({ id: 'A1', text: 'my way' }); assert.equal(R.full('A1').note, 'my way'); R.note({ id: 'A1', text: ' ' }); assert.equal(R.full('A1').note, '');
});
test('plain commands open the right practice; what is not certain is left to Claude', () => {
  const vm = { currentDay: 3, total: 84, tonight: {}, today: {}, schedule: {} }; const to = (t) => CMD.instant(t, vm)?.ui?.[0]?.to;
  const cases = { 'open my resume': '/resume', 'open interview': '/interview', commits: '/commits', 'attack my numbers': '/interview?mode=numbers', 'interview me': '/interview?mode=today', 'every line in one minute': '/interview?mode=say', 'explain my last commit': '/commits',
    'mock interview 30 minutes backend': '/interview?mode=mock&minutes=30&role=backend', 'start a 45 minute mock interview': '/interview?mode=mock&minutes=45&role=fullstack', 'teach me A1': '/resume?line=A1', 'grill me on a1': '/interview?mode=line&id=A1', 'practise redis': '/interview?mode=skill&id=Redis' };
  for (const [t, want] of Object.entries(cases)) assert.equal(to(t), want, t);
  for (const t of ['teach me closures', 'grill me on kubernetes', 'interview me like a rude manager', 'why is my resume so long']) assert.equal(to(t), undefined, t);
});

// ---------------- the interviewer ----------------
let server; let seen = []; let reply = {};
before(async () => {
  server = http.createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
    seen.push(JSON.parse(body)); res.writeHead(reply.error ? 400 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply.error ? { type: 'error', error: { type: 'invalid_request_error', message: reply.error } } : { id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: JSON.stringify(reply.data) }], usage: { input_tokens: 1, output_tokens: 1 } }));
  }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const claude = () => { C.writeSecrets({ anthropicApiKey: 'sk-test' }); C.patchConfig({ ai: { provider: 'anthropic-api' } }); seen = []; };

test('an answer is judged against the notes, with their limits and the retired claims', async () => {
  claude(); const id = X.questionId('A1', 'Where does the 60% come from?');
  reply = { data: { score: 2.3, right: [], missing: ['the 50 searches'], careful: 'Do not say \\"10x faster\\".', better: 'From 50 searches.', next: 'Which machine?' } };
  const j = await K.judge({ id, answer: 'It is 10x faster', note: 'be strict' }); const sent = JSON.stringify(seen[0]);
  for (const x of ['Retired claims, never to be used: 10x faster; used by thousands', 'Handle with care', 'From 50 searches before and after', 'It is 10x faster', 'be strict']) assert.ok(sent.includes(x), x);
  assert.equal(j.score, 2.5); assert.equal(j.mark.mark, 'partly'); assert.equal(j.careful, 'Do not say "10x faster".', 'marks that were escaped twice are cleaned'); assert.equal(record().marks[id].answer, 'It is 10x faster');
  await assert.rejects(K.judge({ id, answer: ' ' }), /Write your answer first/); await assert.rejects(K.judge({ id: 'x', answer: 'abc' }), (e) => e.status === 404); assert.equal(seen.length, 1, 'nothing was asked for nothing');
  reply = { error: 'your credit balance is too low' }; const before = record().marks[id];
  await assert.rejects(K.judge({ id, answer: 'another try' }), (e) => e.status === 503 && /limit is used up/.test(e.message)); assert.deepEqual(record().marks[id], before, 'a failed request marks nothing');
});
test('a mock interview counts once, whether or not the Mentor reads it', async () => {
  claude(); const items = R.practice({ mode: 'mock', minutes: 15 }).items.map((q, i) => ({ id: q.id, q: q.q, answer: i < 2 ? 'a real answer' : '', seconds: 30 }));
  const a = await K.mock({ items, minutes: 15, role: 'backend', seconds: 400, judged: false }); assert.equal(seen.length, 0); assert.equal(R.view().mocks.length, 1); assert.equal(a.mock.answered, 2);
  reply = { data: { answers: items.slice(0, 2).map((x) => ({ id: x.id || 'intro', score: 4, note: 'shorter' })), strong: ['clear'], weak: ['too long'], hire: 'Maybe.', practise: ['A1'] } };
  const b = await K.mock({ items, minutes: 15, role: 'backend', seconds: 400, replace: a.mock.at }); assert.equal(b.score, 4); assert.equal(R.view().mocks.length, 1); assert.equal(R.view().mocks[0].score, 4);
});

// ---------------- over HTTP ----------------
test('the pages get their data, the PDF is served, and behind the closed door there is nothing of it', async (t) => {
  const PORT = 8960 + Math.floor(Math.random() * 30); const st = tmpDir('forge-resume-http-'); fs.cpSync(path.join(state, 'resume'), path.join(st, 'resume'), { recursive: true });
  fs.writeFileSync(path.join(st, 'config.json'), JSON.stringify({ repo: path.join(st, 'none') })); fs.writeFileSync(path.join(st, 'setup.json'), JSON.stringify({ complete: true, data: { name: 'T' }, recs: [], run: { status: 'idle', steps: [] } }));
  const long = new Date(Date.now() - 9 * 86400000).toISOString(); const rounds = Object.fromEntries(['easy', 'medium', 'hard'].map((l) => [l, { passed: true, passedAt: long, attempts: [] }]));
  const start = async (shut) => {
    fs.writeFileSync(path.join(st, 'progress.json'), JSON.stringify({ version: 1, days: shut ? { 1: { lessons: {}, checks: {}, rounds, completedAt: long } } : {}, srs: [], activity: {} }));
    const srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: st, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' }, stdio: 'ignore' });
    t.after(() => srv.kill()); for (let i = 0; i < 200; i += 1) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) return srv; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 50)); } throw new Error('server did not start');
  };
  const get = (p, o = {}) => fetch(`http://127.0.0.1:${PORT}${p}`, o); const post = (p, b, h = { 'x-forge': '1' }) => get(p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
  const GETS = ['/api/resume', '/api/resume/today', '/api/resume/story/A1', '/api/resume/number/n0', '/api/resume/reference', '/api/resume/text/A1?part=say', '/api/resume/practice?mode=today', '/api/resume/day/1', '/api/commits', '/resume.pdf'];
  let srv = await start(false);
  for (const p of [...GETS, '/resume', '/interview', '/commits']) assert.equal((await get(p)).status, 200, p);
  assert.match((await get('/resume.pdf')).headers.get('content-type'), /pdf/);
  const id = X.questionId('A1', 'What was slow about the old search?');
  assert.equal((await post('/api/resume/mark', { id, mark: 'got' })).status, 200); assert.equal((await post('/api/resume/mark', { id, mark: 'got' }, {})).status, 403, 'only the pages of Forge may write');
  assert.equal((await get('/api/resume/story/Z9')).status, 404); assert.equal((await post('/api/resume/files', { files: [{ name: 'a.md', base64: b64('x') }] })).status, 400);
  assert.equal((await post('/api/resume/files', { files: [{ name: 'big.md', base64: b64(BANK + ' '.repeat(3_000_000)) }] })).status, 200, 'large notes are welcome');
  assert.equal((await post('/api/config', { resume: { perDay: 8 }, commits: { author: 'Ada', repos: [{ path: st }] } })).status, 200); assert.equal((await post('/api/config', { resume: { perDay: 0 } })).status, 400);
  const saved = JSON.parse(fs.readFileSync(path.join(st, 'config.json'), 'utf8')); assert.deepEqual([saved.resume.perDay, saved.commits], [8, { repos: [], author: 'Ada' }]);
  srv.kill(); await new Promise((r) => srv.once('exit', r)); srv = await start(true);
  // a browser window, as the door sees it
  const page = (method, p, b) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { 'sec-fetch-site': 'same-origin', ...(b ? { 'x-forge': '1' } : {}) } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); }); r.on('error', no); r.end(b && JSON.stringify(b)); }); // fetch would not let us set sec-fetch-site
  for (const p of GETS) assert.equal(await page('GET', p), 423, `${p} while the door is shut`);
  assert.equal(await page('POST', '/api/resume/mark', { id, mark: 'got' }), 423);
});
