// Tonight, worked out in one place. Today, Fuel, Focus, the Mentor bar and the alerts all print this, so they can never disagree.
import * as P from './progress.js';
import * as S from './schedule.js';
import { getDay } from './curriculum.js';
import { count } from './words.js';

const need = (list) => list.filter((l) => !l.optional);

/** What is left of a day: its parts in order, each with the minutes it still takes. */
export function partsOf(n, reviews = 0) {
  const day = getDay(n); const e = day && P.evaluate(n);
  if (!e) return [];
  const m = day.minutes || {}; const done = P.dayRec(n).lessons || {};
  const share = (part, total) => (total ? Math.round(((m[part] || 0) * Math.max(0, total - e[part].passed)) / total) : 0);
  const next = need(day.lessons || []).find((l) => !done[l.id]);
  const round = (e.assess.rounds || []).findIndex((r) => !r.passed) + 1;
  return [
    ...(reviews ? [{ kind: 'review', done: 0, total: reviews, minutes: reviews, label: `Review ${count(reviews, 'question')}`, detail: 'questions you missed before', to: '/assess#warmup' }] : []),
    { kind: 'learn', done: e.learn.done, total: e.learn.total, ok: e.learn.ok, minutes: need(day.lessons || []).filter((l) => !done[l.id]).reduce((t, l) => t + (l.minutes || 0), 0), label: e.learn.done ? 'Continue learning' : 'Start learning', detail: next?.title || '', to: next ? `/learn#lesson-${next.id}` : '/learn' },
    { kind: 'build', done: e.build.passed, total: e.build.total, ok: e.build.ok, minutes: e.build.ok ? 0 : share('build', e.build.total), label: 'Open the mission', detail: day.mission?.title || '', to: '/build' },
    ...(e.assess.available ? [{ kind: 'assess', done: e.assess.passed, total: 3, ok: e.assess.ok, minutes: share('assess', 3), label: `Take round ${round || 3}`, detail: 'three rounds, easy to hard', to: '/assess' }] : []),
  ];
}

/** state: open (there is work), done (tonight's target is reached), off (a day off), over (the programme is finished). */
export function tonight(reviews = 0, now = new Date()) {
  const st = S.scheduleStatus(P.completedCount(), now);
  const n = P.currentDay(); const parts = partsOf(n, reviews);
  const todo = parts.filter((p) => !p.ok);
  const begun = parts.some((p) => p.kind !== 'review' && p.done > 0); // working ahead, or on a day off
  const state = st.state === 'graduated' ? 'over' : begun ? 'open' : !st.active && st.started ? 'off' : st.remainingToday === 0 && st.started ? 'done' : 'open';
  return {
    state, day: n, title: getDay(n)?.title || '', finished: n - 1,
    closesAt: S.dayStart(S.addDays(st.today, 1)).toISOString(),
    minutes: todo.reduce((t, p) => t + p.minutes, 0),
    parts,
    next: todo[0] || { kind: 'plan', label: 'See what is next', detail: '', to: '/plan' },
  };
}
export const duration = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);
