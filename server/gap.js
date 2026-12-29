// The small difference between a typed answer and the right one: a space, a bracket, a quote, a capital letter.
// Found letter by letter and explained without Claude, so it is there at once and also when Claude's limit is used up.
const LONG = 600; // characters: longer answers are left to the Mentor
const NAME = { ' ': 'a space', '\n': 'a line break', '\t': 'a tab', ',': 'a comma', ':': 'a colon', ';': 'a semicolon', '.': 'a full stop', "'": 'a single quote (\')', '"': 'a double quote (")', '`': 'a backtick (`)' };
const KIND = [['line', /\n/], ['space', /[ \t]/], ['bracket', /[[\](){}]/], ['quote', /['"`]/], ['sign', /[,:;.]/]];

/** Both texts in one list of steps: {same} is in both, {yours, right} is where they part. */
function steps(a, b) {
  const w = b.length + 1; const t = new Uint16Array((a.length + 1) * w); // t: how many characters the two rests have in common
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = []; let i = 0; let j = 0;
  const part = () => { if (!out.length || out.at(-1).same != null) out.push({ yours: '', right: '' }); return out.at(-1); };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { if (out.at(-1)?.same != null) out.at(-1).same += a[i]; else out.push({ same: a[i] }); i++; j++; } else if (j >= b.length || (i < a.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) part().yours += a[i++];
    else part().right += b[j++];
  }
  return out;
}

/** What kind of slip a difference is, or null when a value itself is different: a digit, a sign of a number, a word. */
function kindsOf({ yours, right }, before) {
  if (yours && yours.length === right.length && yours.toLowerCase() === right.toLowerCase()) return ['case'];
  const all = yours + right;
  if (/^[a-z_]{1,2}$/i.test(all) && !/\s/.test(all)) return ['letter'];
  if (/[^\s[\](){}'"`,:;.]/.test(all) || (all.includes('.') && /\d$/.test(before))) return null;
  return KIND.filter(([, re]) => re.test(right || yours)).map(([k]) => k); // what belongs there says why it matters
}

const named = (c, bare) => NAME[c] || (/[a-z_]/i.test(c) ? `a letter ${c}` : bare ? c : `the bracket ${c}`);
const say = (s, bare) => [...new Set(s)].map((c) => named(c, bare)).join(' and ');
const size = (s) => `a ${s === s.toUpperCase() ? 'capital' : 'small'} ${s}`;
const sentence = ({ yours, right }) => (!yours ? `${say(right)} is missing` : !right ? `${say(yours)} is extra`
  : yours.toLowerCase() === right.toLowerCase() ? `you wrote ${size(yours)} where ${size(right)} belongs` : `you wrote ${say(yours, true)} where ${say(right, true)} belongs`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function why(kind, right, prompt) {
  const js = /```(js|javascript|jsx|ts|typescript)\b/.test(prompt); const json = /JSON\.stringify|json\.dumps/.test(prompt);
  return {
    space: `A space is a character like any other: the program prints it in exactly this place.${!js && !json && /[[({].*, /s.test(right) ? ' Python puts one after every comma when it prints a list, a tuple or a dictionary.' : js && json && /[,:]/.test(right) && !/[,:] /.test(right) ? ' JSON.stringify writes none after commas and colons.' : ''}`,
    line: 'What stands on one line and what on the next is part of the output.',
    bracket: js ? '[ ] is an array, { } is an object: another bracket is another kind of value.' : '[ ] is a list, ( ) is a tuple, { } is a dictionary or a set: another bracket is another kind of value.',
    quote: `Quotes tell text from numbers: "2" is text, 2 is a number. ${js || json ? 'JSON always has double quotes.' : 'Inside a list or a dictionary Python prints them, normally as single quotes.'}`,
    sign: 'Commas, colons and full stops are printed characters too: they show where one value ends and the next begins.',
    case: 'Capital letters count: for a program, True and true are two different words.',
    letter: 'A program reads a name letter by letter, so one different letter is another name.',
  }[kind];
}

/**
 * The difference between what was typed and the nearest right answer, when it is a small one; otherwise null.
 * {yours, right}: the two texts as [text, isDifferent] pieces, {what}: the differences in words, {why}: why a program minds.
 */
export function smallGap(given, answers, prompt = '') {
  let best = null;
  for (const answer of answers) {
    if (!given || given === answer || given.length > LONG || answer.length > LONG) continue;
    const list = steps(given, answer); const kinds = new Set(); let ok = true; let size = 0; let letters = 0; let before = '';
    for (const s of list) {
      if (s.same != null) { before = s.same; continue; }
      const k = kindsOf(s, before); size += s.yours.length + s.right.length;
      if (!k) { ok = false; break; }
      k.forEach((x) => kinds.add(x)); if (k[0] === 'letter') letters += 1;
    }
    if (!ok || letters > 1 || (letters && answer.length < 5) || !list.some((s) => s.same?.trim())) continue;
    if (!best || size < best.size) best = { size, list, kinds: [...kinds], answer };
  }
  if (!best) return null;
  const parts = best.list.filter((s) => s.same == null); const times = new Map();
  for (const p of parts) times.set(sentence(p), (times.get(sentence(p)) || 0) + 1);
  const what = [...times].map(([t, k]) => `${cap(t)}${k > 1 ? `, ${k === 2 ? 'twice' : `${k} times`}` : ''}.`);
  return {
    yours: best.list.map((s) => (s.same != null ? [s.same, false] : [s.yours, true])).filter(([t]) => t),
    right: best.list.map((s) => (s.same != null ? [s.same, false] : [s.right, true])).filter(([t]) => t),
    what: what.length > 4 ? [...what.slice(0, 3), `And ${what.length - 3} more.`] : what,
    why: best.kinds.map((k) => why(k, best.answer, prompt)),
  };
}
