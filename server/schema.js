// Shared schema checks for curriculum day files (used by the server and tools/validate.mjs).
import { MAX_DAYS } from './length.js';

export const TRACKS = ['python', 'react', 'stack', 'career'];
export const QUESTION_TYPES = ['mcq', 'multi', 'output', 'fill', 'code'];
export const CHECK_TYPES = ['files', 'pytest', 'vitest', 'command', 'git', 'grep', 'mentor', 'manual'];
export const GIT_RULES = ['commit_today', 'pushed', 'tag', 'branch_exists', 'min_commits'];
export const LEVELS = ['easy', 'medium', 'hard'];
const MIN_POOL = { easy: 5, medium: 4, hard: 3 };
const ASK = { easy: 4, medium: 3, hard: 2 };

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isInteger(v);

export function isVideoUrl(url) {
  return /^https:\/\/(www\.)?youtube\.com\/(watch\?v=[\w-]{11}|playlist\?list=[\w-]+|results\?search_query=.+)/.test(url)
    || /^https:\/\/youtu\.be\/[\w-]{11}/.test(url);
}

/**
 * Validate a day object. Returns {errors: string[], warnings: string[]}.
 * @param {object} d day file content
 * @param {object} [rm] matching roadmap day entry
 */
export function validateDay(d, rm) {
  const errors = [];
  const warnings = [];
  const E = (m) => errors.push(m);
  const W = (m) => warnings.push(m);

  if (!d || typeof d !== 'object') { E('day file is not an object'); return { errors, warnings }; }
  if (!isInt(d.day) || d.day < 1 || d.day > MAX_DAYS) E(`day must be an integer 1..${MAX_DAYS}`);
  if (rm && d.day !== rm.day) E(`day ${d.day} does not match roadmap day ${rm.day}`);
  if (!isInt(d.week)) E('week must be an integer');
  if (rm && d.week !== rm.week) E(`week ${d.week} != roadmap week ${rm.week}`);
  if (!['learn', 'review'].includes(d.kind)) E('kind must be "learn" or "review"');
  if (rm && d.kind !== rm.kind) E(`kind ${d.kind} != roadmap kind ${rm.kind}`);
  for (const k of ['title', 'tagline', 'summary_md']) if (!isStr(d[k])) E(`missing ${k}`);
  if (!d.minutes || !isInt(d.minutes.learn) || !isInt(d.minutes.build) || !isInt(d.minutes.assess)) {
    E('minutes must be {learn:int, build:int, assess:int}');
  } else {
    const total = d.minutes.learn + d.minutes.build + d.minutes.assess;
    if (total < 90 || total > 300) W(`total minutes ${total} outside 90..300`);
  }

  // lessons
  if (!Array.isArray(d.lessons) || d.lessons.length !== 3) E('lessons must be an array of exactly 3');
  const lessonIds = new Set();
  (d.lessons || []).forEach((l, i) => {
    const p = `lessons[${i}]`;
    if (!isStr(l.id)) E(`${p}.id missing`);
    else if (lessonIds.has(l.id)) E(`${p}.id duplicate "${l.id}"`);
    else lessonIds.add(l.id);
    if (!TRACKS.includes(l.track)) E(`${p}.track must be one of ${TRACKS.join('/')}`);
    for (const k of ['title', 'why_md', 'body_md', 'practice_md']) if (!isStr(l[k])) E(`${p}.${k} missing`);
    if (!isInt(l.minutes) || l.minutes < 5 || l.minutes > 90) E(`${p}.minutes must be 5..90`);
    if (isStr(l.body_md) && l.body_md.length < 900) W(`${p}.body_md is short (${l.body_md.length} chars) - aim for a real lesson`);
    if (isStr(l.body_md) && !/```/.test(l.body_md) && l.track !== 'career') W(`${p}.body_md has no code block`);
    if (!Array.isArray(l.key_points) || l.key_points.length < 3 || l.key_points.length > 8) E(`${p}.key_points must have 3..8 items`);
    if (!Array.isArray(l.resources) || l.resources.length < 1 || l.resources.length > 5) E(`${p}.resources must have 1..5 items`);
    (l.resources || []).forEach((r, j) => {
      if (!isStr(r.title) || !/^https?:\/\//.test(r.url || '')) E(`${p}.resources[${j}] needs title and http(s) url`);
      if (!['docs', 'article', 'course', 'practice', 'tool', 'book'].includes(r.kind)) E(`${p}.resources[${j}].kind invalid`);
    });
    if (!Array.isArray(l.videos) || l.videos.length < 1 || l.videos.length > 3) E(`${p}.videos must have 1..3 items`);
    (l.videos || []).forEach((v, j) => {
      if (!isStr(v.title) || !isStr(v.channel)) E(`${p}.videos[${j}] needs title and channel`);
      if (!isVideoUrl(v.url || '')) E(`${p}.videos[${j}].url must be a YouTube watch/playlist/search URL`);
      if (v.minutes !== undefined && (!isInt(v.minutes) || v.minutes < 1)) E(`${p}.videos[${j}].minutes must be a positive int`);
    });
  });

  // mission
  const m = d.mission;
  if (!m || typeof m !== 'object') E('mission missing');
  else {
    for (const k of ['title', 'goal_md', 'contracts_md', 'commit_message', 'demo_md']) if (!isStr(m[k])) E(`mission.${k} missing`);
    if (!Array.isArray(m.steps) || m.steps.length < 3 || m.steps.length > 10) E('mission.steps must have 3..10 items');
    (m.steps || []).forEach((s, i) => { if (!isStr(s.title) || !isStr(s.detail_md)) E(`mission.steps[${i}] needs title and detail_md`); });
    if (!Array.isArray(m.stretch)) E('mission.stretch must be an array (may be empty)');
    if (!Array.isArray(m.checks) || m.checks.length < 2) E('mission.checks must have at least 2 checks');
    const ids = new Set();
    (m.checks || []).forEach((c, i) => {
      const p = `mission.checks[${i}]`;
      if (!isStr(c.id)) E(`${p}.id missing`); else if (ids.has(c.id)) E(`${p}.id duplicate`); else ids.add(c.id);
      if (!CHECK_TYPES.includes(c.type)) E(`${p}.type must be one of ${CHECK_TYPES.join('/')}`);
      if (!isStr(c.label)) E(`${p}.label missing`);
      if (typeof c.required !== 'boolean') E(`${p}.required must be boolean`);
      if (c.type === 'files' && (!Array.isArray(c.paths) || !c.paths.length)) E(`${p} files check needs paths[]`);
      if ((c.type === 'pytest' || c.type === 'vitest') && !/^day-\d{2,3}$/.test(c.suite || '')) E(`${p} needs suite "day-NN"`);
      if (c.type === 'command' && (!isStr(c.cmd) || !isStr(c.cwd))) E(`${p} command check needs cmd and cwd`);
      if (c.type === 'git' && !GIT_RULES.includes(c.rule)) E(`${p} git rule must be one of ${GIT_RULES.join('/')}`);
      if (c.type === 'git' && (c.rule === 'tag' || c.rule === 'branch_exists' || c.rule === 'min_commits') && c.value === undefined) E(`${p} git ${c.rule} needs value`);
      if (c.type === 'grep' && (!isStr(c.path) || !isStr(c.pattern))) E(`${p} grep check needs path and pattern`);
      if (c.type === 'grep' && isStr(c.pattern)) { try { new RegExp(c.pattern, 'm'); } catch { E(`${p} grep pattern is not a valid RegExp`); } }
    });
    if (m.checks && !m.checks.some((c) => c.type === 'git' && c.rule === 'pushed')) W('mission has no git "pushed" check');
  }

  // assessment
  const a = d.assessment;
  if (!a || !Array.isArray(a.rounds) || a.rounds.length !== 3) E('assessment.rounds must have exactly 3 rounds');
  else {
    a.rounds.forEach((r, i) => {
      const lvl = LEVELS[i];
      const p = `assessment.rounds[${i}]`;
      if (r.level !== lvl) E(`${p}.level must be "${lvl}"`);
      if (r.ask !== ASK[lvl]) E(`${p}.ask must be ${ASK[lvl]}`);
      if (typeof r.pass !== 'number' || r.pass <= 0 || r.pass > 1) E(`${p}.pass must be a fraction in (0,1]`);
      if (!Array.isArray(r.questions) || r.questions.length < MIN_POOL[lvl]) E(`${p}.questions needs at least ${MIN_POOL[lvl]} questions (pool)`);
      if (lvl === 'hard' && Array.isArray(r.questions) && !r.questions.some((q) => q.type === 'code')) W(`${p} (hard) has no code question`);
      (r.questions || []).forEach((q, j) => validateQuestion(q, `${p}.questions[${j}]`, E, W));
    });
  }
  return { errors, warnings };
}

export function validateQuestion(q, p, E, W) {
  if (!isStr(q.id)) E(`${p}.id missing`);
  if (!QUESTION_TYPES.includes(q.type)) { E(`${p}.type must be one of ${QUESTION_TYPES.join('/')}`); return; }
  if (!isStr(q.prompt_md)) E(`${p}.prompt_md missing`);
  if (!isStr(q.explain_md)) E(`${p}.explain_md missing`);
  if (!TRACKS.concat(['mission']).includes(q.topic)) E(`${p}.topic must be python/react/stack/career/mission`);
  if (q.type === 'mcq' || q.type === 'multi') {
    if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 6) E(`${p}.options must have 3..6 items`);
    else {
      const uniq = new Set(q.options.map((o) => String(o).trim()));
      if (uniq.size !== q.options.length) E(`${p}.options contain duplicates`);
    }
    if (q.type === 'mcq' && (!isInt(q.answer) || q.answer < 0 || q.answer >= (q.options || []).length)) E(`${p}.answer must be an option index`);
    if (q.type === 'multi') {
      if (!Array.isArray(q.answers) || q.answers.length < 1) E(`${p}.answers must list correct option indexes`);
      else if (q.answers.some((x) => !isInt(x) || x < 0 || x >= (q.options || []).length)) E(`${p}.answers has an invalid index`);
    }
  }
  if (q.type === 'output' || q.type === 'fill') {
    if (!Array.isArray(q.answers) || !q.answers.length || !q.answers.every((x) => typeof x === 'string')) E(`${p}.answers must be a non-empty string array`);
    if (q.type === 'fill' && q.match && !['exact', 'ci', 'regex'].includes(q.match)) E(`${p}.match must be exact/ci/regex`);
    if (q.type === 'fill' && q.match === 'regex') (q.answers || []).forEach((x) => { try { new RegExp(x); } catch { E(`${p}.answers regex invalid: ${x}`); } });
  }
  if (q.type === 'code') {
    if (!['python', 'javascript'].includes(q.lang)) E(`${p}.lang must be python or javascript`);
    if (typeof q.starter !== 'string') E(`${p}.starter missing`);
    if (!isStr(q.solution)) E(`${p}.solution missing`);
    if (!Array.isArray(q.tests) || q.tests.length < 2) E(`${p}.tests needs at least 2 tests`);
    (q.tests || []).forEach((t, k) => { if (!isStr(t.name) || !isStr(t.code)) E(`${p}.tests[${k}] needs name and code`); });
  }
}

/** Strip answers/solutions before sending a question to the browser. */
export function publicQuestion(q) {
  const base = { id: q.id, type: q.type, prompt_md: q.prompt_md, topic: q.topic };
  if (q.type === 'mcq' || q.type === 'multi') base.options = q.options;
  if (q.type === 'multi') base.select = (q.answers || []).length;
  if (q.type === 'code') {
    base.lang = q.lang;
    base.starter = q.starter;
    base.tests = (q.tests || []).map((t) => ({ name: t.name, code: t.code }));
  }
  return base;
}
