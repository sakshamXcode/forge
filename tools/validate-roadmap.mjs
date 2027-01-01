#!/usr/bin/env node
// Validate a programme roadmap.   node tools/validate-roadmap.mjs <programDir>   (default: active programme)
import fs from 'node:fs';
import path from 'node:path';
import { curriculumDir } from '../server/config.js';
import { MIN_DAYS, MAX_DAYS } from '../server/length.js';

export function validateRoadmap(rm) {
  const errors = [];
  const E = (m) => errors.push(m);
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  const p = rm?.program;
  if (!p) { E('missing "program"'); return errors; }
  for (const k of ['name', 'product', 'tagline', 'daily_shape', 'product_pitch']) if (!str(p[k])) E(`program.${k} missing`);
  if (!Number.isInteger(p.days) || p.days < MIN_DAYS || p.days > MAX_DAYS) E(`program.days must be an integer ${MIN_DAYS}..${MAX_DAYS}`);
  if (!Array.isArray(p.problems) || p.problems.length < 2) E('program.problems needs at least 2 entries');
  if (p.track_labels && !['python', 'react', 'stack'].every((k) => str(p.track_labels[k]))) E('program.track_labels needs python, react and stack labels');
  if (!Array.isArray(rm.phases) || rm.phases.length < 2) E('phases needs at least 2 entries');
  (rm.phases || []).forEach((ph, i) => { if (!str(ph.title) || !str(ph.goal) || !Array.isArray(ph.weeks) || !ph.weeks.length) E(`phases[${i}] needs title, goal, weeks[]`); });
  if (!str(rm.repo_layout)) E('repo_layout missing');
  if (!Array.isArray(rm.days)) { E('days must be an array'); return errors; }
  if (rm.days.length !== p.days) E(`days has ${rm.days.length} entries but program.days is ${p.days}`);
  rm.days.forEach((d, i) => {
    const at = `days[${i}]`;
    if (d.day !== i + 1) E(`${at}.day must be ${i + 1}`);
    if (!Number.isInteger(d.week) || d.week !== Math.floor(i / 7) + 1) E(`${at}.week must be ${Math.floor(i / 7) + 1}`);
    if (!['learn', 'review'].includes(d.kind)) E(`${at}.kind must be learn or review`);
    if ((i + 1) % 7 === 0 && d.kind !== 'review') E(`${at} (day ${i + 1}) should be a review day`);
    if (!str(d.title)) E(`${at}.title missing`);
    for (const k of ['python', 'react', 'stack']) {
      const t = d.tracks?.[k];
      if (!t || !str(t.title) || !Array.isArray(t.focus) || t.focus.length < 1) E(`${at}.tracks.${k} needs title and focus[]`);
    }
    if (!d.mission || !str(d.mission.title) || !str(d.mission.summary)) E(`${at}.mission needs title and summary`);
    if (d.kind === 'learn' && !str(d.mission?.contract)) E(`${at}.mission.contract missing (exact files / functions / endpoints the checks will verify)`);
  });
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('validate-roadmap.mjs')) {
  const dir = path.resolve(process.argv[2] || curriculumDir());
  let rm;
  try { rm = JSON.parse(fs.readFileSync(path.join(dir, 'roadmap.json'), 'utf8')); } catch (e) { console.log(`ERROR cannot read ${dir}/roadmap.json: ${e.message}`); process.exit(1); }
  const errors = validateRoadmap(rm);
  for (const e of errors.slice(0, 60)) console.log(`ERROR ${e}`);
  console.log(`roadmap: ${errors.length} error(s), ${rm.days?.length || 0} days`);
  process.exit(errors.length ? 1 : 0);
}
