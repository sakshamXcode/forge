// What the learner's own record says: focused time, strength by topic, what is coming back for review, and every note.
import * as P from './progress.js';
import * as F from './focus.js';
import * as REV from './revision.js';
import { getDay } from './curriculum.js';
import { findQuestion } from './assess.js';
import { brief } from './pointers.js';
import { brief as doubts } from './memory.js';
import { statePath } from './config.js';
import { readJSON } from './store.js';
import { programDate, addDays, isActive } from './schedule.js';

const plain = (s, n) => String(s || '').replace(/```[\s\S]*?```/g, ' [code] ').replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim().replace(new RegExp(`^(.{${n}}).+$`), '$1\u2026');

/** What the learner typed under the lessons, newest first. */
export function ownNotes() {
  const notes = [];
  for (const [day, byLesson] of Object.entries(readJSON(statePath('notes.json'), () => ({})))) {
    const lessons = getDay(Number(day))?.lessons || [];
    for (const [id, note] of Object.entries(byLesson)) notes.push({ day: Number(day), lesson: id, title: lessons.find((l) => l.id === id)?.title || id, text: note.text, at: note.at });
  }
  return notes.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export function insights() {
  const p = P.snapshot();
  const today = programDate();
  const running = P.timerInfo();
  const start = P.cfg().schedule.startDate;

  const focus = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((date) => ({
    date, minutes: Math.round((date === today ? running.todayMs : p.focus[date] || 0) / 60000), off: date >= start && !isActive(date),
  }));

  const topics = new Map();
  const missed = [];
  let answered = 0; let firstTry = 0; let roundsPassed = 0;
  for (const [n, rec] of Object.entries(p.days)) {
    for (const [level, rr] of Object.entries(rec.rounds || {})) {
      const done = (rr.attempts || []).filter((a) => a.submittedAt);
      if (done.some((a) => a.passed)) { roundsPassed += 1; if (done[0].passed) firstTry += 1; }
      for (const a of done) for (const r of a.results || []) {
        answered += 1;
        const found = findQuestion(r.qid);
        const q = found?.q;
        const key = q?.topic || 'other';
        const t = topics.get(key) || { topic: key, asked: 0, score: 0 };
        t.asked += 1; t.score += Number(r.score ?? (r.correct ? 1 : 0));
        topics.set(key, t);
        if (!r.correct) missed.push({ qid: r.qid, day: found?.day || Number(n), level, at: a.submittedAt, topic: key, prompt: plain(q?.prompt_md, 150) });
      }
    }
  }
  const seen = new Set();
  const recentMissed = missed.sort((a, b) => String(b.at).localeCompare(String(a.at))).filter((m) => !seen.has(m.qid) && seen.add(m.qid)).slice(0, 8);

  const srs = p.srs || [];
  const review = { due: srs.filter((s) => s.due <= today).length, upcoming: Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).map((date) => ({ date, count: srs.filter((s) => s.due === date).length })) };

  const notes = ownNotes();

  const lessonsDone = Object.values(p.days).reduce((t, d) => t + Object.values(d.lessons || {}).filter(Boolean).length, 0);
  const sessions = F.status();
  return {
    totals: { days: P.completedCount(), lessons: lessonsDone, answered, roundsPassed, firstTry, focusMinutes: Math.round((Object.values(p.focus).reduce((a, b) => a + b, 0) + (running.running ? Date.now() - running.since : 0)) / 60000), notes: notes.length },
    focus, sessions: sessions.recent.slice(0, 8), review, door: REV.recent(), missed: recentMissed, notes, marked: brief(), doubts: doubts(),
    topics: [...topics.values()].map((t) => ({ ...t, percent: Math.round((100 * t.score) / t.asked) })).sort((a, b) => a.percent - b.percent || b.asked - a.asked),
  };
}
