// The Mentor bar: direct commands are understood without AI, everything else is left for Claude; app control is validated.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FORGE_STATE_DIR = tmpDir('forge-cmd-');
const CMD = await import('../server/command.js');
const F = await import('../server/focus.js');
const { loadConfig } = await import('../server/config.js');
const ev = (l, b, a) => ({ learn: { ok: l, done: 1, total: 3 }, build: { ok: b, passed: 1, total: 4 }, assess: { passed: a, total: 3 }, complete: false });
const part = (kind, to, done = 1, total = 3) => ({ kind, to, done, total, label: 'Go', detail: 'Lists', minutes: 20 });
const night = (next, state = 'open') => ({ state, day: 3, title: 'Dicts', finished: 2, closesAt: new Date(Date.now() + 5400000).toISOString(), minutes: 95, parts: [next], next });
const vm = { currentDay: 3, total: 84, streak: 2, tonight: night(part('learn', '/learn#lesson-py')), today: { state: 'on_track', behind: 0, ahead: 0 }, schedule: { dayStartHour: 4, pace: 1 }, day: { eval: ev(false, false, 0) } };
const go = (t, v = vm, api) => CMD.instant(t, v, api);

test('navigation in many phrasings', () => {
  const cases = { 'open the plan': '/plan', 'Go to settings': '/settings', 'show me my lessons': '/learn', 'please open code map': '/codemap', 'learn': '/learn', 'take me to day 12': '/learn?day=12', 'open build day 4': '/build?day=4', 'telegram settings': '/settings#notify', 'show me my progress': '/progress', 'my notes': '/notes', 'open my notebook': '/notes', "let's go to the plan page": '/plan' };
  for (const [t, to] of Object.entries(cases)) assert.equal(go(t)?.ui[0]?.to, to, t);
});
test('focus, fuel, theme, checks and rounds', () => {
  assert.deepEqual(go('focus for 50 minutes').ui[0], { action: 'focus', minutes: 50 });
  assert.deepEqual(go('start a 25 minute focus session').ui[0], { action: 'focus', minutes: 25 });
  assert.equal(go('motivate me').ui[0].deck, 'today');
  assert.equal(go('play the greek stories').ui[0].deck, 'Greek');
  assert.equal(go('dark mode').ui[0].value, 'dark');
  assert.equal(go('run the checks').ui[0].to, '/build?run=1');
  assert.equal(go('start the next round').ui[0].to, '/assess?start=1');
  assert.equal(go('commit and push').run, 'sync');
});
test('continue goes to the right stage', () => {
  assert.equal(go("let's go").ui[0].to, '/learn#lesson-py');
  assert.equal(go('continue', { ...vm, tonight: night(part('build', '/build')) }).ui[0].to, '/build');
  assert.equal(go('continue', { ...vm, tonight: night(part('assess', '/assess')) }).ui[0].to, '/assess');
});
test('it knows when the evening is over, and answers "what now" itself', () => {
  assert.match(go('what now').reply, /Lists/);
  assert.match(go("what's next", { ...vm, tonight: night(part('learn', '/learn', 0), 'done') }).reply, /Day 2 is done/);
  assert.match(go('how much time is left', { ...vm, tonight: night(part('learn', '/learn', 0), 'done') }).reply, /done for tonight/);
  assert.match(go('open day 90').reply, /84 days/);
  assert.equal(go('focus for an hour').ui[0].minutes, 60);
  const calls = []; go('take friday off', vm, { pause: (p) => calls.push(p) });
  assert.equal(new Date(`${calls[0].from}T12:00:00`).getDay(), 5);
});
test('pace changes apply with an undo; risky ones go to Claude', () => {
  const r = go('set the pace to 0.75');
  assert.equal(loadConfig().schedule.pace, 0.75);
  assert.equal(r.undo.text, 'pace 1');
  go(r.undo.text);
  assert.equal(loadConfig().schedule.pace, 1);
  assert.equal(go('pace 3'), null);
});
test('days off call the schedule and can be undone', () => {
  const calls = [];
  const r = go('take tomorrow off', vm, { pause: (p) => calls.push(p) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].from, calls[0].to);
  assert.equal(r.undo.text, 'resume tomorrow');
});
test('real questions are never swallowed', () => {
  for (const t of ['explain venv like I am five', 'why does my build check fail', 'what should I learn before day 12 and why', 'open the plan and move the react lessons earlier', 'I am tired, plan my evening', 'pause from 25 december to 28 december', 'delete my progress', 'make the plan page blue']) assert.equal(go(t), null, t);
});
test('app control accepts only known pages and actions', () => {
  assert.equal(CMD.uiCommand({ action: 'open', to: '/learn?day=2' }).to, '/learn?day=2');
  for (const to of ['https://evil.example', '//evil.example', '/api/config', '/state/secrets.json', 'javascript:alert(1)']) assert.throws(() => CMD.uiCommand({ action: 'open', to }), to);
  assert.throws(() => CMD.uiCommand({ action: 'eval', code: '1' }));
  assert.equal(CMD.uiCommand({ action: 'focus', minutes: 9999 }).minutes, 180);
});
test('focus sessions pause, resume, extend and only log real work', () => {
  assert.equal(F.start({ minutes: 25, label: 'x' }).active.minutes, 25);
  assert.equal(F.pause().active.paused, true);
  assert.equal(F.resume().active.paused, false);
  assert.equal(F.extend(5).active.minutes, 30);
  assert.equal(F.finish(false).today.sessions, 0); // under a minute = misclick
});
