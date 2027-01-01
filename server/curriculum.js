// Loads the roadmap and day files (hot-reloaded on change), applies mentor overrides,
// and synthesises a skeleton day from the roadmap when a day file is missing.
import fs from 'node:fs';
import path from 'node:path';
import { curriculumDir } from './config.js';
import { deepMerge } from './store.js';
import { validateDay } from './schema.js';

const cache = new Map(); // file -> {mtime, data}

function cachedJSON(file) {
  let mtime;
  try { mtime = fs.statSync(file).mtimeMs; } catch { cache.delete(file); return null; }
  const hit = cache.get(file);
  if (hit && hit.mtime === mtime) return hit.data;
  // read-only here: the author script may be writing this file right now, so a broken file is only skipped until it changes
  let data = null;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* unfinished */ }
  cache.set(file, { mtime, data });
  return data;
}

/** Length of the active programme: whatever its roadmap says (84 is the bundled sample, when there is no roadmap to read). */
export const totalDays = () => roadmap()?.days?.length || 84;
const dayFile = (n) => path.join(curriculumDir(), 'days', `day-${String(n).padStart(2, '0')}.json`);
const overrideFile = (n) => path.join(curriculumDir(), 'overrides', `day-${String(n).padStart(2, '0')}.json`);

export function roadmap() {
  return cachedJSON(path.join(curriculumDir(), 'roadmap.json'));
}

export function roadmapDay(n) {
  return roadmap()?.days.find((d) => d.day === n) || null;
}

/** A lesson pack that can really be read: a file a power cut left empty or cut short counts as missing and is written again. */
export function hasDayFile(n) {
  return !!cachedJSON(dayFile(n));
}

/**
 * Full day content (with answers - never send this to the browser as-is).
 * Overrides (curriculum/overrides/day-NN.json) are written by the mentor:
 *   { notes_md, remedial_md, lessons_append: [lesson], extra_questions: {easy|medium|hard: [q]}, patch: {...} }
 */
export function getDay(n) {
  const rm = roadmapDay(n);
  if (!rm) return null;
  let day = cachedJSON(dayFile(n));
  let generated = false;
  if (!day) { day = skeletonDay(rm); generated = true; }
  const ov = cachedJSON(overrideFile(n));
  if (ov) {
    if (ov.patch) day = deepMerge(day, ov.patch);
    day = structuredClone(day);
    if (ov.notes_md) day.mentor_notes_md = ov.notes_md;
    if (ov.remedial_md) day.remedial_md = ov.remedial_md;
    if (Array.isArray(ov.lessons_append)) day.lessons = [...day.lessons, ...ov.lessons_append];
    if (ov.extra_questions && day.assessment) {
      for (const r of day.assessment.rounds) {
        const extra = ov.extra_questions[r.level];
        if (Array.isArray(extra)) r.questions = [...r.questions, ...extra];
      }
    }
  }
  return { ...day, _generated: generated, _hasOverride: !!ov };
}

export function validateDayFile(n) {
  const d = cachedJSON(dayFile(n));
  if (!d) return { errors: ['missing day file'], warnings: [] };
  return validateDay(d, roadmapDay(n));
}

/** Minimal but usable day built only from the roadmap (used if the detailed file does not exist yet). */
function skeletonDay(rm) {
  const lessons = Object.entries(rm.tracks).map(([track, t]) => ({
    id: track,
    track: track === 'python' || track === 'react' || track === 'stack' ? track : 'stack',
    title: t.title,
    minutes: 20,
    why_md: 'This lesson\'s detailed notes are still being prepared by your mentor. Use the focus list and resources below.',
    body_md: `### Focus\n${t.focus.map((f) => `- ${f}`).join('\n')}`,
    key_points: t.focus.slice(0, 6),
    resources: [],
    videos: [{
      title: `YouTube search: ${t.title}`,
      channel: 'YouTube search',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(t.title + ' tutorial')}`,
    }],
    practice_md: 'Write a short summary of what you learned in your own words.',
  }));
  return {
    day: rm.day, week: rm.week, phase: rm.phase, kind: rm.kind,
    title: rm.title,
    tagline: rm.mission.summary,
    summary_md: rm.mission.summary,
    minutes: { learn: 60, build: 75, assess: 20 },
    lessons,
    mission: {
      title: rm.mission.title,
      goal_md: rm.mission.summary,
      steps: [{ title: 'Build it', detail_md: rm.mission.summary }],
      contracts_md: rm.mission.contract || '',
      checks: [
        { id: 'mentor', type: 'mentor', label: 'Mentor review against the mission contract', required: true, criteria: [rm.mission.contract || rm.mission.summary] },
        { id: 'commit', type: 'git', rule: 'commit_today', label: 'Committed today', required: true },
        { id: 'push', type: 'git', rule: 'pushed', label: 'Pushed to GitHub', required: true },
      ],
      stretch: [],
      commit_message: `feat: ${rm.mission.title.toLowerCase()} (day ${rm.day})`,
      demo_md: '',
    },
    assessment: null, // no questions yet: the mentor generates them (or review passes the day)
  };
}
