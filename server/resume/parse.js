// Reads the learner's interview notes: a question bank (Markdown), a page with the working behind every number (HTML) and the resume itself
// (DOCX). Everything here is a pure function of the text; docs/RESUME_BANK.md describes the format.
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

const lf = (s) => String(s ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const plain = (s) => oneLine(String(s ?? '').replace(/\*\*|`/g, ''));
/** The same question keeps its id, and with it its history, in every later version of the notes. */
export const questionId = (section, text) => `${section}-${createHash('sha1').update(plain(text).toLowerCase()).digest('hex').slice(0, 8)}`;

// ---------------- Markdown outline ----------------
/** Headings outside code blocks: [{line, level, title}] */
function headings(lines) {
  const out = []; let fence = null;
  lines.forEach((l, line) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1];
    if (f) { if (!fence) fence = f; else if (f[0] === fence[0] && f.length >= fence.length) fence = null; return; }
    const h = !fence && /^(#{1,6})\s+(.*?)\s*#*$/.exec(l);
    if (h) out.push({ line, level: h[1].length, title: h[2] });
  });
  return out;
}
const PARTS = [
  ['say', /^in one minute/i], ['basics', /^background/i], ['how', /^how it works/i], ['build', /^build it/i], ['where', /^where it was in the code/i], ['why', /^why it was built/i],
  ['wrong', /^what went wrong/i], ['numbers', /^numbers/i], ['mine', /^my part/i], ['limits', /^honest limits/i], ['questions', /^interview questions/i], ['checks', /^teach-?me checks/i],
];
const LEVELS = { 'warm-up': 'warm', deep: 'deep', attack: 'attack' };

/** "**Q:** ... **A:** ... **Follow-up:** ..." in any layout: on lines of their own or all on one line. */
export function questionsIn(section, text, extra = {}) {
  const out = []; let level = null;
  const re = /^(?:#{3,6}\s+|\*\*)(Warm-up|Deep|Attack)(?:\*\*)?\s*$|\*\*Q:\*\*([\s\S]*?)\*\*(A|Guidance):\*\*([\s\S]*?)(?=\*\*Q:\*\*|^#{1,6}\s|^\*\*(?:Warm-up|Deep|Attack)\*\*\s*$|(?![\s\S]))/gmi;
  for (const m of lf(text).matchAll(re)) {
    if (m[1]) { level = LEVELS[m[1].toLowerCase()]; continue; }
    const [a, ...more] = m[4].split(/\*\*Follow-ups?:\*\*/i).map((x) => x.replace(/\n-{3,}\s*$/, '').trim());
    const q = m[2].trim();
    out.push({
      id: questionId(section, q), section, level: level || 'deep', q, a, guidance: m[3].toLowerCase() === 'guidance',
      follow: more.filter(Boolean).map((f) => { const at = f.search(/\?["\u201d')]*(?=\s|$)/); const cut = at < 0 ? f.length : at + /^\?["\u201d')]*/.exec(f.slice(at))[0].length; return { q: f.slice(0, cut).trim(), a: f.slice(cut).trim() }; }),
      ...extra,
    });
  }
  return out;
}
/** 1. "Explain X." Must include: a; b; c. -> what to say, as a list to tick */
export function checksIn(section, text) {
  return lf(text).split(/^(?=\d+\.\s)/m).map((x) => oneLine(x).match(/^\d+\.\s+["\u201c](.+?)["\u201d]\s*(.*)$/)).filter(Boolean).map(([, q, rest]) => {
    const must = rest.replace(/^(?:must (?:say|include|mention)|needs?)\s*:\s*/i, '').replace(/[\s.-]+$/, '');
    // a comma inside brackets or between digits belongs to the point
    const points = (must.includes(';') ? must.split(';') : must.split(/,(?!\d)(?![^()]*\))/)).map((p) => p.trim().replace(/^and /, '')).filter(Boolean);
    return { id: questionId(`${section}c`, q), section, q, points };
  });
}
const table = (text) => lf(text).split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim())).slice(2);
const topics = (text) => [...String(text).matchAll(/\b([A-Z]\d)\b/g)].map((m) => m[1]);

/** What a speaker may keep in sight while talking: how each sentence of the spoken answer begins. */
export const cues = (say) => plain(say).split(/(?<=[.!?])["\u201d]?\s+(?=[A-Z"\u201c])/).map((x) => x.replace(/^["\u201c]/, '')).filter((x) => x.split(' ').length > 2)
  .map((x) => { const w = x.split(' '); return { cue: `${w.slice(0, w.length > 7 ? 5 : 3).join(' ').replace(/[,;:]$/, '')}\u2026`, full: x }; }).slice(0, 14);
const quoted = (t) => t.split('\n').map((l) => l.replace(/^>\s?/, '')).join('\n').replace(/^["\u201c]|["\u201d]$/g, '').trim();
const says = (t) => t.replace(/^\s*["\u201c]/, '').replace(/["\u201d]\s*(?=\n\s*\n|\s*$)/, '').trim();

export function parseBank(source) {
  const text = lf(source); const lines = text.split('\n'); const H = headings(lines);
  const body = (i, until) => { const next = H.slice(i + 1).find((h) => h.level <= until); return lines.slice(H[i].line + 1, next ? next.line : lines.length).join('\n').trim(); };
  const bank = { version: /resume-version:\s*(\S+?)\s*(?:-->|$)/m.exec(text)?.[1] || /resume (v\d+)/i.exec(text)?.[1] || '', updated: /Updated (\d{1,2} \w+ \d{4})/.exec(text)?.[1] || '', overview: '', glossary: [], careful: [], retired: [], groups: [], sections: [], skills: [] };
  const short = {}; // the contents list has the short names of the groups: - **B. AI quality:** B1 ..., B2 ...

  H.forEach((h, i) => {
    if (h.level === 2 && /whole system/i.test(h.title)) bank.overview = body(i, 2).replace(/\n-{3,}\s*$/, '');
    if (h.level === 2 && /^contents/i.test(h.title)) for (const m of body(i, 2).matchAll(/^- \*\*([A-Z])\.\s*(.+?):?\*\*/gm)) short[m[1]] = m[2];
    if (h.level === 2 && /glossary/i.test(h.title)) bank.glossary = [...body(i, 2).matchAll(/^- \*\*(.+?)\*\*:?\s*([\s\S]*?)(?=^- |(?![\s\S]))/gm)].map((m) => ({ term: m[1].replace(/:$/, ''), text: oneLine(m[2]) }));
    if (h.level === 2 && /handle with care/i.test(h.title)) {
      const t = body(i, 2);
      bank.careful = table(t).map(([wording, behind, say]) => ({ wording, sections: topics(/\(([^()]*)\)\s*$/.exec(wording)?.[1]), quote: plain(/["\u201c](.+?)["\u201d]/.exec(wording)?.[1] || wording), behind: behind || '', say: say || '' }));
      bank.retired = [...(/Do not say them:\**([^\n]*)/i.exec(t)?.[1] || '').matchAll(/["\u201c](.+?)["\u201d]/g)].map((m) => m[1]);
    }
    if (h.level === 1) { const id = /^(?:(?:Section|Part)\s+)?([A-Z])\s*[.:]\s*(.+)$/i.exec(h.title); if (id) bank.groups.push({ id: id[1].toUpperCase(), title: id[2].replace(/\s*\((?:bullets?\s)?[A-Z]\d+(?:,\s*[A-Z]\d+)*\)/g, '').replace(/^\w/, (c) => c.toUpperCase()), text: lines.slice(h.line + 1, (H[i + 1] || { line: lines.length }).line).join('\n').replace(/\n-{3,}\s*$/, '').trim() }); }
  });

  H.forEach((h, i) => {
    const id = h.level === 2 && /^([A-Z]\d+)\.\s+(.+)$/.exec(h.title);
    if (!id) return;
    const end = (H.slice(i + 1).find((x) => x.level <= 2) || { line: lines.length }).line;
    const inside = H.filter((x) => x.line > h.line && x.line < end);
    const intro = lines.slice(h.line + 1, inside.find((x) => x.level === 3)?.line ?? end).join('\n').trim();
    const s = { id: id[1], group: id[1][0], title: id[2], lines: [...intro.matchAll(/(?:^>.*\n?)+/gm)].map((m) => oneLine(quoted(m[0].trim()))), intro: intro.replace(/(?:^>.*\n?)+/gm, '').trim(), parts: [], questions: [], checks: [], runnable: 0 };
    const found = [];
    for (const x of inside.filter((y) => y.level === 3)) {
      const md = body(H.indexOf(x), 3).replace(/\n-{3,}\s*$/, '').trim();
      const key = PARTS.find(([, re]) => re.test(x.title))?.[0] || 'more';
      if (key === 'questions') s.questions.push(...questionsIn(s.id, md));
      else if (key === 'checks') s.checks.push(...checksIn(s.id, md));
      else {
        const inner = questionsIn(s.id, md); // a section made of topics (skills, education) keeps its questions beside each topic
        if (inner.length) {
          for (const t of inside.filter((y) => y.level === 4 && y.line > x.line && y.line < (inside.find((z) => z.level === 3 && z.line > x.line)?.line ?? end))) {
            const all = body(H.indexOf(t), 4); const qs = questionsIn(s.id, all, { topic: t.title });
            if (!qs.length) { s.parts.push({ key, title: t.title, md: all }); continue; }
            found.push({ name: t.title, section: s.id, group: x.title, md: all.slice(0, all.indexOf('**Q:**')).trim(), questions: qs.map((q) => q.id) }); s.questions.push(...qs);
          }
          const known = new Set(s.questions.map((q) => q.id));
          s.questions.push(...inner.filter((q) => !known.has(q.id)));
          const loose = lines.slice(x.line + 1, inside.find((y) => y.line > x.line)?.line ?? end).join('\n'); const upTo = loose.indexOf('**Q:**');
          if ((upTo < 0 ? loose : loose.slice(0, upTo)).trim()) s.parts.push({ key, title: x.title, md: (upTo < 0 ? loose : loose.slice(0, upTo)).trim() });
        } else s.parts.push({ key, title: x.title, md: key === 'say' ? says(md) : md });
      }
      s.runnable += (md.match(/^# RUNNABLE/gm) || []).length;
    }
    // the same question twice in one section would share its history
    s.questions = s.questions.filter((q, k, all) => all.findIndex((y) => y.id === q.id) === k);
    if (found.length > 2) bank.skills.push(...found);
    else for (const t of found) { for (const q of s.questions) if (q.topic === t.name) delete q.topic; if (t.md) s.parts.push({ key: 'more', title: t.name, md: t.md }); }
    s.say = s.parts.find((p) => p.key === 'say')?.md || '';
    bank.sections.push(s);
  });
  bank.groups = [...new Set(bank.sections.map((s) => s.group))].map((id) => { const g = bank.groups.find((x) => x.id === id); return { id, title: short[id] || g?.title || id, text: g?.text || '' }; });
  return bank;
}

// ---------------- the page with the working behind every number ----------------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', times: '\u00d7', minus: '-', hellip: '...' };
const unescape = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(Number(d)) : ENT[n.toLowerCase()] ?? m));
/** The few tags such a page uses, as Markdown. Tables, lists and code keep their shape; anything else keeps its words. */
function toMarkdown(html) {
  const keep = []; const hold = (t) => `\u0000${keep.push(t) - 1}\u0000`;
  const text = (h) => unescape(h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  return unescape(html
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, c) => hold(`\n\n\`\`\`text\n${unescape(c.replace(/<[^>]+>/g, '')).trim()}\n\`\`\`\n\n`))
    .replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, t) => {
      const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => text(c[1]).replace(/\|/g, '\\|')));
      const n = Math.max(1, ...rows.map((r) => r.length)); const row = (r) => `| ${Array.from({ length: n }, (__, k) => r[k] || '').join(' | ')} |`;
      return hold(`\n\n${[row(rows[0] || []), `|${' --- |'.repeat(n)}`, ...rows.slice(1).map(row)].join('\n')}\n\n`);
    })
    .replace(/<summary[^>]*>([\s\S]*?)<\/summary>/gi, (_, t) => `\n\n**${text(t)}**\n\n`)
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, t) => `\n\n#### ${text(t)}\n\n`)
    .replace(/<li[^>]*>/gi, '\n- ').replace(/<br\s*\/?>/gi, '\n\n').replace(/<\/?(?:p|ul|ol|div|details)[^>]*>/gi, '\n\n')
    .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, (_, t) => `**${text(t)}**`).replace(/<[^>]+>/g, ''))
    .replace(/\u0000(\d+)\u0000/g, (_, k) => keep[Number(k)]).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function parseWorkings(source) {
  const html = lf(source); const backed = new Map();
  for (const r of html.matchAll(/<tr><td><a href="#([\w-]+)">[\s\S]*?<\/a><\/td>[\s\S]*?<td>([^<]*)<\/td><\/tr>/g)) backed.set(r[1], unescape(r[2]));
  return [...html.matchAll(/<section id="([\w-]+)"[^>]*>([\s\S]*?)<\/section>/g)].map(([, id, body]) => {
    const title = plain(unescape(/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(body)?.[1].replace(/<[^>]+>/g, '') || id));
    const line = unescape(/<p class="s">([\s\S]*?)<\/p>/.exec(body)?.[1].replace(/<[^>]+>/g, '') || '');
    const rest = body.replace(/<h3[^>]*>[\s\S]*?<\/h3>/, '').replace(/<p class="s">[\s\S]*?<\/p>/, '');
    const [head, ...asked] = rest.split(/<h4[^>]*>If asked<\/h4>/i);
    const questions = [...asked.join('').matchAll(/<b>([\s\S]*?)<\/b>\s*(?:<br\s*\/?>)?([\s\S]*?)(?=<\/p>|<b>|$)/g)].map((m) => ({ q: toMarkdown(m[1]), a: toMarkdown(m[2]) })).filter((x) => x.q && x.a)
      .map((x) => ({ id: questionId(`num-${id}`, x.q), section: 'num', number: id, level: 'attack', q: x.q, a: x.a, follow: [], guidance: false }));
    return { id, title, line: oneLine(/["\u201c]([\s\S]+)["\u201d]/.exec(line)?.[1] || line), backed: backed.get(id) || '', md: toMarkdown(head), questions };
  });
}

// ---------------- the resume ----------------
/** One file out of a ZIP archive (a .docx is one). */
export function unzip(buf, name) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('this is not a Word document');
  for (let n = buf.readUInt16LE(end + 10), p = buf.readUInt32LE(end + 16); n > 0; n -= 1) {
    const [method, size, full, len, extra, note, at] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt32LE(p + 24), buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    if (buf.toString('utf8', p + 46, p + 46 + len) === name) {
      if (full > 20_000_000) throw new Error('the document is too large');
      const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28); const data = buf.subarray(from, from + size);
      return (method === 0 ? data : inflateRawSync(data, { maxOutputLength: 20_000_000 })).toString('utf8');
    }
    p += 46 + len + extra + note;
  }
  throw new Error(`no ${name} in this document`);
}
/** Paragraphs of a Word resume: [{kind: name|sub|contact|head|job|line|text, runs: [{t, b}], right}] */
export function parseResume(buf) {
  const xml = unzip(buf, 'word/document.xml');
  const paras = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => {
    const runs = []; let right = null;
    for (const [r] of p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)) {
      const b = /<w:b\/>|<w:b w:val="(?:1|true)"\/>/.test(r);
      for (const [tag, text] of r.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)) {
        if (text === undefined && /tab/.test(tag)) { right = ''; continue; }
        let t = unescape(text);
        if (right === null && t.includes('\t')) { const at = t.indexOf('\t'); right = t.slice(at + 1).replace(/\t/g, ' '); t = t.slice(0, at); if (!t) continue; } else if (right !== null) { right += t; continue; }
        else if (runs.length && runs.at(-1).b === b) runs.at(-1).t += t; else runs.push({ t, b });
      }
    }
    return { bullet: /<w:numPr>/.test(p), runs, right: right === null ? null : right.replace(/\s{2,}/g, '  ').trim(), text: oneLine(runs.map((x) => x.t).join('')) };
  }).filter((p) => p.text);
  let headed = false;
  return paras.map((p, i) => {
    const bold = p.runs.every((r) => r.b || !r.t.trim());
    let kind = p.bullet ? 'line' : p.right !== null ? 'job' : 'text';
    if (kind === 'text' && !headed && i < 5) kind = i === 0 ? 'name' : /@|\.com|\+\d/.test(p.text) ? 'contact' : bold && /\|/.test(p.text) ? 'sub' : 'head';
    else if (kind === 'text' && bold && p.text.length < 40) kind = 'head';
    if (kind === 'head') headed = true;
    return { kind, runs: p.runs, right: p.right, text: p.text };
  });
}
/** Which story stands behind a resume line: the notes quote the line, so nearly all of its words are the same. */
export function matchLine(text, sections) {
  const words = (t) => new Set(plain(t).toLowerCase().match(/[a-z\d][a-z\d.+#-]*/g) || []);
  const a = words(text);
  return sections.map((s) => ({ id: s.id, hit: Math.max(0, ...s.lines.map((l) => { const b = words(l); let n = 0; for (const w of a) if (b.has(w)) n += 1; return n / Math.max(a.size, b.size, 1); })) })).filter((x) => x.hit > 0.72).map((x) => x.id);
}
