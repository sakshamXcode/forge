// The learner's resume as something to be ready for: every line with the story behind it, every question somebody could ask about it, and
// what they can answer today. The notes live in state/resume/ (private, never committed); answers and marks in state/resume-practice.json.
import fs from 'node:fs';
import path from 'node:path';
import { statePath, loadConfig } from '../config.js';
import { readJSON, writeJSON, writeFileAtomic } from '../store.js';
import { programDate, addDays } from '../schedule.js';
import { touch, save as saveProgress } from '../progress.js';
import { parseBank, parseWorkings, parseResume, matchLine, cues, plain } from './parse.js';

const DIR = statePath('resume');
const FILES = { bank: 'bank.md', workings: 'workings.html', docx: 'resume.docx', pdf: 'resume.pdf' };
const PRACTICE = statePath('resume-practice.json');
export const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const today = () => programDate();

// ---------------- the notes, read again only when a file changed ----------------
let cache = null; let stamp = '';
const at = (f) => path.join(DIR, FILES[f]);
const mtime = (f) => { try { return fs.statSync(at(f)).mtimeMs; } catch { return 0; } };
export function notes() {
  const now = Object.keys(FILES).map(mtime).join();
  if (cache && now === stamp) return cache;
  const read = (f, parse, none) => { if (!mtime(f)) return none; try { return parse(fs.readFileSync(at(f), f === 'docx' ? undefined : 'utf8')); } catch (e) { console.error(`[resume] ${FILES[f]}: ${e.message}`); return none; } };
  const bank = read('bank', parseBank, null); const numbers = read('workings', parseWorkings, []); const paper = read('docx', parseResume, []);
  const n = { bank, numbers, paper, questions: new Map(), pdf: !!mtime('pdf') };
  if (bank) {
    for (const p of paper) if (p.kind === 'line') p.stories = matchLine(p.text, bank.sections);
    for (const s of bank.sections) {
      for (const q of s.questions) n.questions.set(q.id, q);
      for (const c of s.checks) n.questions.set(c.id, { id: c.id, section: s.id, level: 'explain', q: c.q, a: '', points: c.points, follow: [] });
      s.cues = cues(s.say);
    }
    for (const x of numbers) { // a number belongs to the story whose line quotes it
      const words = plain(x.line).toLowerCase();
      x.story = bank.sections.find((s) => s.lines.some((l) => words.length > 8 && plain(l).toLowerCase().includes(words)))?.id || matchLine(x.line, bank.sections)[0] || null;
      for (const q of x.questions) n.questions.set(q.id, { ...q, section: x.story || 'num' });
    }
  }
  cache = n; stamp = now;
  return n;
}
const need = () => { const n = notes(); if (!n.bank) throw bad('There are no interview notes yet. Add your question bank on the Resume page.', 404); return n; };
const story = (id) => { const s = need().bank.sections.find((x) => x.id === String(id || '').toUpperCase()); if (!s) throw bad('unknown resume line', 404); return s; };

// ---------------- what the learner can answer ----------------
const MARKS = { got: 1, partly: 0.5, again: 0 };
const NEXT = [1, 3, 7, 14, 30]; // days until a question comes back, longer each time it is answered well
const blank = () => ({ marks: {}, said: {}, notes: {}, mocks: [], updates: {} });
const record = () => ({ ...blank(), ...readJSON(PRACTICE, blank) });
const store = (p) => writeJSON(PRACTICE, p);
const did = () => { touch('interview'); saveProgress(); };

export function mark({ id, mark: m, answer, score, via }) {
  const q = need().questions.get(String(id || ''));
  if (!q) throw bad('unknown question', 404);
  if (!(m in MARKS)) throw bad('mark must be got, partly or again');
  const p = record(); const old = p.marks[id] || { box: 0, n: 0 }; const day = today();
  const again = old.day === day; // a second try on the same day corrects the mark, it does not climb another step
  const base = again ? old.was ?? 0 : old.box;
  const box = m === 'got' ? Math.min(NEXT.length, base + 1) : m === 'partly' ? Math.max(0, base - 1) : 0;
  p.marks[id] = { mark: m, box, was: base, n: old.n + 1, day, at: new Date().toISOString(), due: addDays(day, NEXT[Math.max(0, box - 1)]),
    ...(answer !== undefined ? { answer: String(answer).slice(0, 6000) } : old.answer ? { answer: old.answer } : {}), ...(Number.isFinite(score) ? { score, via: via || 'mentor' } : {}) };
  store(p); did();
  return { id, ...p.marks[id], story: q.section !== 'num' ? ready(q.section, p) : null };
}
export function said({ id, seconds, got, of }) {
  const s = story(id); const p = record(); const n = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
  (p.said[s.id] ||= []).push({ at: new Date().toISOString(), day: today(), seconds: n(seconds, 3600), got: n(got, 40), of: n(of, 40) });
  p.said[s.id] = p.said[s.id].slice(-12); store(p); did();
  return { said: p.said[s.id], story: ready(s.id, p) };
}
export function note({ id, text }) {
  const s = story(id); const p = record(); const t = String(text || '').slice(0, 20000);
  if (t.trim()) p.notes[s.id] = { text: t, at: new Date().toISOString() }; else delete p.notes[s.id];
  store(p);
  return { saved: true };
}
/** Something that changed after the notes were written, or that they get wrong. Shown above everything else in that story. */
export function update({ id, text }) {
  const s = story(id); const p = record(); const t = String(text || '').trim().slice(0, 4000);
  if (t) p.updates[s.id] = { text: t, at: new Date().toISOString() }; else delete p.updates[s.id];
  store(p);
  return { saved: true };
}

const ofStory = (n, id) => [...n.questions.values()].filter((q) => q.section === id);
/** How ready a story is: the share of its questions that were answered well the last time. */
export function ready(id, p = record()) {
  const n = need(); const list = ofStory(n, id); const day = today();
  let sum = 0; let seen = 0; let due = 0; let got = 0;
  for (const q of list) { const m = p.marks[q.id]; if (!m) continue; seen += 1; sum += MARKS[m.mark]; if (m.mark === 'got') got += 1; if (m.due <= day) due += 1; }
  const part = list.length ? sum / list.length : 0; const times = (p.said[id] || []).length;
  return { total: list.length, seen, got, due, part, said: times, lastSaid: p.said[id]?.at(-1) || null, state: part >= 0.7 && (times || !n.bank.sections.find((s) => s.id === id)?.say) ? 'ready' : seen || times ? 'learning' : 'new' };
}
const isStory = (s) => s.lines.length > 0;
/** The line of the day: the one begun and not finished, else the next one in the order of the resume. */
function lineOfTheDay(n, p) {
  const order = [...new Set(n.paper.flatMap((x) => x.stories || []))]; const all = n.bank.sections.filter(isStory).map((s) => s.id);
  const list = [...order, ...all.filter((x) => !order.includes(x))].map((id) => ({ id, r: ready(id, p) })).filter((x) => x.r.state !== 'ready');
  return (list.find((x) => x.r.state === 'learning') || list[0] || { id: all[0] }).id;
}

// ---------------- what to practise ----------------
const RANK = { warm: 0, explain: 1, deep: 2, attack: 3 };
const pub = (q, p) => { const m = p.marks[q.id]; return { ...q, last: m ? { mark: m.mark, at: m.at, answer: m.answer, due: m.due, score: m.score } : null }; };
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** The best questions of a set: due ones first, then new ones from easy to hard, then the weakest. */
function best(list, p, n) {
  const day = today(); const m = (q) => p.marks[q.id];
  const due = list.filter((q) => m(q) && m(q).due <= day).sort((a, b) => MARKS[m(a).mark] - MARKS[m(b).mark] || m(a).due.localeCompare(m(b).due));
  const fresh = list.filter((q) => !m(q)).sort((a, b) => RANK[a.level] - RANK[b.level]);
  const rest = list.filter((q) => m(q) && m(q).due > day && m(q).mark !== 'got').sort((a, b) => MARKS[m(a).mark] - MARKS[m(b).mark]);
  return [...due, ...fresh, ...rest, ...list.filter((q) => m(q)?.mark === 'got' && m(q).due > day)].slice(0, n);
}
export const FIELDS = {
  fullstack: { name: 'Full stack', re: null },
  backend: { name: 'Backend', re: /fastapi|celery|redis|mongo|queue|endpoint|\bapi\b|database|worker|index\b|sql/gi },
  frontend: { name: 'Frontend', re: /\breact\b|typescript|browser|component|\bcss\b|render|bundle|tanstack|redux|screen/gi },
  ai: { name: 'AI engineer', re: /\bllm\b|\brag\b|\bjudge\b|prompt|embedding|\bmodel\b|retriev|evaluat|benchmark/gi },
};
/** How much of a story is about a field, per thousand words, so that a backend interview asks about backend work. */
const weight = (s, re) => { const t = `${s.title} ${s.title} ${s.say} ${s.parts.filter((x) => ['how', 'why'].includes(x.key)).map((x) => x.md).join(' ')}`; return (1000 * (t.match(re) || []).length) / Math.max(200, t.split(/\s+/).length); };

export function practice({ mode = 'today', id, minutes, role, text, ids } = {}) {
  const n = need(); const p = record(); const all = [...n.questions.values()];
  const stories = n.bank.sections.filter(isStory); let list = []; let title = ''; let extra = {};
  if (mode === 'today') {
    const day = lineOfTheDay(n, p); const size = loadConfig().resume.perDay; const due = all.filter((q) => p.marks[q.id]?.due <= today());
    const back = best(due, p, Math.ceil(size / 2)); list = [...back, ...best(ofStory(n, day).filter((q) => !back.includes(q)), p, size - back.length)];
    title = 'For today'; extra = { story: day };
  } else if (mode === 'line') { const s = story(id); list = best(ofStory(n, s.id), p, 8); title = s.title; extra = { story: s.id }; }
  else if (mode === 'skill') { const k = n.bank.skills.find((x) => x.name === id); if (!k) throw bad('unknown skill', 404); list = k.questions.map((x) => n.questions.get(x)); title = k.name; }
  else if (mode === 'numbers') { list = best(shuffle(all.filter((q) => q.number)), p, 8); title = 'Attack my numbers'; }
  else if (mode === 'missed') { list = all.filter((q) => ['again', 'partly'].includes(p.marks[q.id]?.mark)).sort((a, b) => MARKS[p.marks[a.id].mark] - MARKS[p.marks[b.id].mark]).slice(0, 12); title = 'What you missed'; }
  else if (mode === 'say') { return { mode, title: 'Every line in one minute', items: stories.map((s) => ({ story: s.id, title: s.title, line: s.lines[0], say: s.say, cues: s.cues, state: ready(s.id, p) })) }; }
  else if (mode === 'pick') { list = (Array.isArray(ids) ? ids : []).slice(0, 40).map((x) => n.questions.get(String(x))).filter(Boolean); title = 'Your choice'; }
  else if (mode === 'search') {
    const words = plain(text).toLowerCase().split(' ').filter((w) => w.length > 1); if (!words.length) throw bad('type a word to search for');
    const hit = (q) => { const a = plain(q.q).toLowerCase(); const b = `${plain(q.a)} ${q.topic || ''}`.toLowerCase(); return words.every((w) => a.includes(w) || b.includes(w)) ? words.reduce((t, w) => t + (a.includes(w) ? 3 : 1), 0) : 0; };
    return { mode, items: all.map((q) => ({ q, s: hit(q) })).filter((x) => x.s).sort((a, b) => b.s - a.s).slice(0, 30).map((x) => pub(x.q, p)), total: all.length };
  } else if (mode === 'mock') {
    const len = [15, 30, 45].includes(Number(minutes)) ? Number(minutes) : 30; const f = FIELDS[role] || FIELDS.fullstack; const size = { 15: 6, 30: 12, 45: 18 }[len];
    const by = shuffle(stories).map((s) => ({ s, w: (f.re ? weight(s, f.re) : 1) * (0.7 + Math.random() * 0.6) })).sort((a, b) => b.w - a.w).slice(0, Math.max(2, Math.round(size / 4))).map((x) => x.s);
    const one = (s, level) => best(shuffle(ofStory(n, s.id).filter((q) => q.level === level && !q.number)), p, 3)[Math.floor(Math.random() * 2)] || ofStory(n, s.id).find((q) => q.level === level);
    const intro = all.find((q) => /introduc/i.test(q.q) && q.level === 'explain') || { id: '', q: 'Tell me about yourself in 60 seconds.', a: '', level: 'warm', section: '', follow: [], points: ['who you are and what you do now', 'one thing you shipped, with a true number', 'what you want next'] };
    const skills = shuffle(n.bank.skills.filter((k) => !f.re || (`${k.name} ${k.md}`.match(f.re) || []).length)).slice(0, Math.max(1, Math.floor(size / 5))).map((k) => n.questions.get(shuffle(k.questions)[0]));
    const nums = shuffle(all.filter((q) => q.number && by.some((s) => s.id === q.section))).slice(0, 1);
    list = [intro, ...by.flatMap((s) => [one(s, 'warm'), one(s, 'deep'), one(s, 'attack')]), ...nums, ...skills].filter(Boolean).filter((q, i, a) => a.findIndex((x) => x.id === q.id) === i).slice(0, size);
    title = `Mock interview, ${len} minutes`; extra = { minutes: len, role: f === FIELDS.fullstack ? 'fullstack' : role, roleName: f.name };
  } else throw bad('unknown kind of practice');
  return { mode, title, ...extra, items: list.map((q) => ({ ...pub(q, p), storyTitle: n.bank.sections.find((s) => s.id === q.section)?.title || '' })) };
}
/** replace: the time of the same interview, saved before the Mentor read it. */
export function saveMock(m, replace) {
  const p = record(); p.mocks = [...p.mocks.filter((x) => x.at !== replace), { at: new Date().toISOString(), ...m }].slice(-30); store(p); did();
  return p.mocks.at(-1);
}

// ---------------- views ----------------
/** One card per story for the pages that show them all. */
const card = (s, p) => ({ id: s.id, group: s.group, title: s.title, lines: s.lines, say: s.say, cues: s.cues, runnable: s.runnable, ready: ready(s.id, p) });
export function view() {
  const n = notes();
  if (!n.bank) return { ready: false, paper: n.paper, pdf: n.pdf };
  const p = record(); const b = n.bank; const day = today(); const all = [...n.questions.values()];
  const marks = all.map((q) => p.marks[q.id]).filter(Boolean); const stories = b.sections.filter(isStory).map((s) => card(s, p));
  return {
    ready: true, version: b.version, updated: b.updated, pdf: n.pdf, paper: n.paper, groups: b.groups.map(({ id, title }) => ({ id, title })), stories,
    more: b.sections.filter((s) => !isStory(s)).map((s) => card(s, p)),
    skills: b.skills.map((k) => ({ name: k.name, group: k.group, section: k.section, total: k.questions.length, got: k.questions.filter((x) => p.marks[x]?.mark === 'got').length })),
    numbers: n.numbers.map(({ id, title, line, backed, story: s, questions }) => ({ id, title, line, backed, story: s, asks: questions.length })), careful: b.careful, retired: b.retired,
    totals: { questions: all.length, seen: marks.length, got: marks.filter((m) => m.mark === 'got').length, due: marks.filter((m) => m.due <= day).length, today: marks.filter((m) => m.day === day).length, ready: stories.filter((s) => s.ready.state === 'ready').length, stories: stories.length },
    next: lineOfTheDay(n, p), perDay: loadConfig().resume.perDay, mocks: p.mocks.slice(-8).reverse(),
  };
}
/** The few numbers other pages and the morning brief show. */
export function brief() {
  const n = notes(); if (!n.bank) return { ready: false };
  const p = record(); const day = today(); const marks = [...n.questions.keys()].map((id) => p.marks[id]).filter(Boolean); const stories = n.bank.sections.filter(isStory).map((s) => ready(s.id, p));
  const line = n.bank.sections.find((s) => s.id === lineOfTheDay(n, p));
  return { ready: true, version: n.bank.version, line: line && { id: line.id, title: line.title, text: line.lines[0] || '', ready: ready(line.id, p) }, due: marks.filter((m) => m.due <= day).length, today: marks.filter((m) => m.day === day).length, perDay: loadConfig().resume.perDay, done: stories.filter((r) => r.state === 'ready').length, stories: stories.length };
}
/** What somebody means by "B2", "the teams bot" or "redis": a story, a skill, or nothing certain. */
export function lookUp(text) {
  const n = notes(); if (!n.bank) return null;
  const t = plain(text).toLowerCase().replace(/^(?:the |my |line |section |story )+/, '').trim(); if (!t) return null;
  const s = n.bank.sections.find((x) => x.id.toLowerCase() === t); if (s) return { story: s.id, title: s.title };
  const k = n.bank.skills.find((x) => names(x).includes(t) || x.name.toLowerCase() === t); if (k) return { skill: k.name, title: k.name };
  const words = t.split(/[^a-z\d.%+#]+/).filter((w) => w.length > 1 && !['and', 'the', 'for', 'with', 'of', 'to'].includes(w)); if (!words.length || t.length < 4) return null;
  const hits = n.bank.sections.filter(isStory).filter((x) => { const own = ` ${x.title.toLowerCase()} `; return words.every((w) => own.includes(w)); });
  return hits.length === 1 ? { story: hits[0].id, title: hits[0].title } : null;
}
export function full(id) {
  const n = need(); const s = story(id); const p = record(); const order = n.bank.sections.map((x) => x.id); const k = order.indexOf(s.id);
  const near = (d) => { const x = n.bank.sections[k + d]; return x ? { id: x.id, title: x.title } : null; };
  return {
    ...card(s, p), intro: s.intro, parts: s.parts.filter((x) => x.key !== 'say'), groupText: n.bank.groups.find((g) => g.id === s.group), questions: ofStory(n, s.id).map((q) => pub(q, p)),
    careful: n.bank.careful.filter((c) => c.sections.includes(s.id)), numbers: n.numbers.filter((x) => x.story === s.id).map(({ questions, ...x }) => x), skills: n.bank.skills.filter((x) => x.section === s.id).map((x) => ({ ...x, got: x.questions.filter((q) => p.marks[q]?.mark === 'got').length })),
    said: p.said[s.id] || [], note: p.notes[s.id]?.text || '', update: p.updates[s.id] || null, previous: near(-1), following: near(1),
  };
}
export const number = (id) => { const x = need().numbers.find((y) => y.id === id); if (!x) throw bad('unknown number', 404); const p = record(); return { ...x, questions: x.questions.map((q) => pub(q, p)) }; };
export const reference = () => { const { bank } = need(); return { overview: bank.overview, glossary: bank.glossary }; };

/** One part of the notes as text, so the Mentor reads a page and not the whole book. */
export function text(id, part) {
  const n = need(); const s = story(id);
  const all = { say: s.say, ...Object.fromEntries(s.parts.filter((x) => x.key !== 'say').map((x) => [x.key, `### ${x.title}\n${x.md}`])), questions: s.questions.map((q) => `Q (${q.level}, ${q.id}): ${q.q}\nA: ${q.a}${q.follow.map((f) => `\nFollow-up: ${f.q} ${f.a}`).join('')}`).join('\n\n'), checks: s.checks.map((c) => `${c.q} -> ${c.points.join('; ')}`).join('\n') };
  const p = record(); const care = n.bank.careful.filter((c) => c.sections.includes(s.id)).map((c) => `- ${c.wording}: ${c.behind} Say: ${c.say}`).join('\n');
  const head = `# ${s.id}. ${s.title}\nResume: ${s.lines.join(' / ') || '(no line of its own)'}${p.updates[s.id] ? `\nNewer than the notes: ${p.updates[s.id].text}` : ''}${care ? `\nHandle with care:\n${care}` : ''}`;
  if (part && !(part in all)) throw bad(`part must be one of ${Object.keys(all).join(', ')}`);
  return `${head}\n\n${part ? all[part] : ['say', 'how', 'why', 'numbers', 'mine', 'limits'].map((k) => all[k]).filter(Boolean).join('\n\n')}`;
}

// ---------------- your work in today's lessons ----------------
const names = (k) => { const base = k.name.replace(/\s*\(.*\)$/, ''); const inner = /\(([^)]+)\)/.exec(k.name)?.[1] || ''; return [...base.split(/,| and | \/ |"/), ...(/^[A-Z][A-Za-z-]{1,12}$/.test(inner) ? [inner] : [])].map((x) => x.trim().toLowerCase()).filter((x) => x.length > 1 && !/^(llm apis|api|full-stack)$/.test(x)); };
const has = (t, w) => new RegExp(`(?<![\\w+#])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w+#])`, 'gi');
/** For each lesson: the skills of the resume it teaches, where the learner used them, and one question to try. */
export function forLessons(lessons) {
  const n = notes(); if (!n.bank) return {};
  const p = record(); const out = {};
  for (const l of lessons || []) {
    const title = `${l.title} `; const body = `${(l.key_points || []).join(' ')} ${l.why_md || ''}`;
    const asked = new Set((l.title.toLowerCase().replace(/^[^:]*:/, '').match(/[a-z\d][a-z\d.%-]{2,}/g) || []).filter((w) => !['and', 'the', 'for', 'with', 'cut'].includes(w)));
    const direct = /resume/i.test(l.title) && n.bank.sections.filter(isStory).map((s) => { const t = new Set(`${s.title} ${s.lines.join(' ')}`.toLowerCase().match(/[a-z\d][a-z\d.%-]{2,}/g)); return { s, k: [...asked].reduce((c, w) => c + (t.has(w) ? (/\d/.test(w) ? 3 : 1) : 0), 0) }; }).sort((a, b) => b.k - a.k).find((x) => x.k > 1)?.s;
    const skills = direct ? [] : n.bank.skills.map((k) => { const w = names(k); const hit = (t) => w.reduce((c, x) => c + (t.match(has(t, x)) || []).length, 0); return { k, s: 6 * hit(title) + hit(body) }; })
      .concat(n.bank.skills.filter((k) => /data structures/i.test(k.name) && /\bdsa\b|big-o/i.test(title)).map((k) => ({ k, s: 9 }))).filter((x) => x.s >= 5).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.k);
    if (!direct && !skills.length) { const base = n.bank.skills.find((k) => k.name.toLowerCase().startsWith({ python: 'python', react: 'react' }[l.track] || '\u0000')); if (base) skills.push(base); }
    if (!direct && !skills.length) continue;
    const used = direct ? [direct] : n.bank.sections.filter(isStory).map((s) => ({ s, k: names(skills[0]).reduce((c, w) => c + (`${s.lines.join(' ')} ${s.lines.join(' ')} ${s.say} ${s.parts.find((x) => x.key === 'how')?.md || ''}`.match(has('', w)) || []).length, 0) })).filter((x) => x.k > 1).sort((a, b) => b.k - a.k).slice(0, 2).map((x) => x.s);
    const pool = direct ? ofStory(n, direct.id) : [...new Set(skills.flatMap((k) => k.questions))].map((x) => n.questions.get(x)).filter(Boolean);
    out[l.id] = { direct: !!direct, skills: skills.map((k) => k.name), stories: used.map((s) => ({ id: s.id, title: s.title })), questions: best(pool, p, 3).map((q) => pub(q, p)), total: pool.length };
  }
  return out;
}

// ---------------- bringing in a new version of the notes ----------------
const KIND = { '.md': 'bank', '.html': 'workings', '.htm': 'workings', '.docx': 'docx', '.pdf': 'pdf' };
export function bringIn({ files } = {}) {
  if (!Array.isArray(files) || !files.length) throw bad('choose at least one file');
  const got = files.slice(0, 8).map((f) => { const kind = KIND[path.extname(String(f?.name || '')).toLowerCase()]; if (!kind) throw bad(`${String(f?.name || 'this file').slice(0, 80)}: use the question bank (.md), the number workings (.html) or the resume (.docx, .pdf)`); return { kind, name: String(f.name), buf: Buffer.from(String(f.base64 || ''), 'base64') }; });
  const before = notes().bank; const out = [];
  for (const f of got) { // everything is read before anything is replaced
    if (!f.buf.length) throw bad(`${f.name} is empty`);
    if (f.kind === 'bank') { const b = parseBank(f.buf.toString('utf8')); if (!b.sections.some((s) => s.questions.length)) throw bad(`${f.name} has no sections with questions that Forge can read. The format is described in docs/RESUME_BANK.md.`); f.said = `${b.version || 'the notes'}: ${b.sections.length} sections, ${b.sections.reduce((t, s) => t + s.questions.length, 0)} questions`; f.bank = b; }
    if (f.kind === 'workings') { const w = parseWorkings(f.buf.toString('utf8')); if (!w.length) throw bad(`${f.name} has no numbers that Forge can read`); f.said = `${w.length} numbers with their working`; }
    if (f.kind === 'docx') { let r; try { r = parseResume(f.buf); } catch (e) { throw bad(`${f.name}: ${e.message}`); } if (!r.some((x) => x.kind === 'line')) throw bad(`${f.name} has no resume lines`); f.said = `the resume, ${r.filter((x) => x.kind === 'line').length} lines`; }
    if (f.kind === 'pdf') { if (f.buf.subarray(0, 5).toString() !== '%PDF-') throw bad(`${f.name} is not a PDF`); f.said = 'the PDF to look at'; }
  }
  fs.mkdirSync(path.join(DIR, 'old'), { recursive: true });
  for (const f of got) {
    if (mtime(f.kind)) fs.copyFileSync(at(f.kind), path.join(DIR, 'old', FILES[f.kind])); // the version before this one stays
    if (f.kind === 'docx' || f.kind === 'pdf') { fs.writeFileSync(`${at(f.kind)}.tmp`, f.buf); fs.renameSync(`${at(f.kind)}.tmp`, at(f.kind)); } else writeFileAtomic(at(f.kind), f.buf.toString('utf8'));
    out.push({ name: f.name, what: f.said });
  }
  cache = null; const n = notes(); const p = record(); const known = Object.keys(p.marks);
  return { files: out, version: n.bank?.version || '', before: before?.version || '', added: before && n.bank ? n.bank.sections.reduce((t, s) => t + s.questions.length, 0) - before.sections.reduce((t, s) => t + s.questions.length, 0) : 0, kept: known.filter((x) => n.questions.has(x)).length, lost: known.filter((x) => !n.questions.has(x)).length };
}
export const pdfFile = () => at('pdf');
