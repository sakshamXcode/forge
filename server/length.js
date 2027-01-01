// How many days a programme has: as many as the project needs. The AI cuts the product into parts and says how many learning days
// each part takes for this learner; Forge adds them up and puts the review days in. There is no standard length anywhere.
export const MIN_DAYS = 7;
export const MAX_DAYS = 365;
export const MAX_LEARN = 312; // the most learning days that still fit into MAX_DAYS once the reviews are in

/** Learning days -> days of the programme: every 7th day is a review, and the last day always is one. */
export const withReviews = (learn) => learn + Math.ceil(learn / 6);

/** A number of days somebody typed, or null when it is not one Forge can plan. */
export function readDays(v) {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return Number.isInteger(n) && n >= MIN_DAYS && n <= MAX_DAYS ? n : null;
}

export const LENGTH_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['parts', 'why', 'later'],
  properties: {
    parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'builds', 'days'], properties: { title: { type: 'string' }, builds: { type: 'string' }, days: { type: 'integer' } } } },
    why: { type: 'string' }, later: { type: 'string' },
  },
};

/** What the estimate was made for. When one of these changes, the number is out of date. */
export const lengthKey = (d) => JSON.stringify([d.product?.mode, d.product?.idea?.name, d.product?.idea?.problem, d.hoursPerDay || 2, d.experience || '', d.goals || [], d.goalNotes || '', d.analysis?.summary || '']);

export function lengthPrompt(d, note = '') {
  const a = d.analysis;
  return [
    'Work out how many days this learner needs to build this product and to learn everything it takes. Any number can be right: a small tool may take two weeks, a large platform most of a year.',
    `Learner: ${d.role || a?.current_role || 'developer'}, experience: ${d.experience || 'unknown'}, about ${d.hoursPerDay || 2} hours a day. Goals: ${(d.goals || []).join(', ') || '-'}. Notes: ${d.goalNotes || '-'}.`,
    a ? `From the resume: level ${a.level}; skills: ${(a.skills || []).join(', ')}; gaps for the goal: ${(a.gaps || []).join('; ')}.` : '',
    `Product: ${JSON.stringify(d.product?.idea || {})}`,
    'One day is three short lessons, one piece of the product that automatic tests can check, and a round of questions.',
    'Cut the product into parts in the order they have to be built, from the first version that runs to one a stranger can use (tests, deployment and documentation included), with interview preparation for the goal near the end. For each part: title (2-5 words), builds (one sentence: what exists afterwards), days (learning days for THIS learner: fewer for what they already know, more for what is new to them).',
    `Count learning days only, Forge adds the review days itself. Do not round to a familiar number such as 30, 60, 84, 90 or 100, do not pad and do not squeeze. At most ${MAX_LEARN} learning days in total.`,
    'why: two short sentences to the learner, in plain English, about what makes it this long. later: one sentence about what is better left for after the programme, or an empty string.',
    note ? `The learner adds: "${note}". Follow this. If it means fewer days than the whole product needs, keep the parts that matter most and name the rest in "later".` : '',
  ].filter(Boolean).join('\n');
}

/** The AI's answer -> the plan Forge keeps. Throws when there is nothing usable in it. */
export function toPlan(data, d, note = '') {
  const parts = (data?.parts || []).filter((p) => p?.title && Number(p.days) >= 1).map((p) => ({ title: String(p.title), builds: String(p.builds || ''), days: Math.round(Number(p.days)) }));
  if (!parts.length) throw new Error('The AI sent no usable estimate. Try again, or type your own number of days.');
  const sum = parts.reduce((n, p) => n + p.days, 0);
  const learn = Math.min(MAX_LEARN, Math.max(MIN_DAYS - 1, sum));
  return { days: withReviews(learn), learn, parts, why: String(data.why || ''), later: String(data.later || ''), capped: sum > MAX_LEARN, note, for: lengthKey(d) };
}

/** The sentences about the length in the order for the roadmap. */
export function lengthRules(d) {
  const p = d.plan;
  const n = d.length;
  const parts = p?.parts?.length ? `The estimate behind it, part by part: ${p.parts.map((x) => `${x.title} (${x.days} learning days: ${x.builds})`).join('; ')}.` : '';
  if (d.lengthBy === 'own' && p && n < p.days) return `${parts} That was ${p.days} days, but the learner chose ${n}. Build the parts that matter most, make them work completely, and leave the rest out. Say what is left out in program.later (one or two sentences).`;
  if (d.lengthBy === 'own' && p && n > p.days) return `${parts} That was ${p.days} days, but the learner chose ${n}. Use the extra days for more practice and depth on the same product, not for filler.`;
  return `${parts}${p?.later ? ` Left for after the programme: ${p.later} Put that in program.later.` : ''}`.trim();
}
