// The Mentor bar's brain. Direct commands ("open plan", "pace 0.75", "take tomorrow off") are handled here instantly and
// for free; everything else goes to Claude with what is on the learner's screen. Claude drives the app through uiCommand().
import { loadConfig, patchConfig } from './config.js';
import * as S from './schedule.js';
import * as P from './progress.js';
import * as F from './focus.js';

const PAGES = {
  '/': 'Today', '/fuel': 'Fuel', '/learn': 'Learn', '/build': 'Build', '/assess': 'Assess', '/plan': 'Plan', '/codemap': 'Code Map', '/progress': 'Progress', '/settings': 'Settings', '/howto': 'How to',
};
const WORDS = [
  [/^(today|home|dashboard|main page|today page)$/, '/'], [/^fuel$/, '/fuel'], [/^(learn|lessons?|today'?s lessons?|learning)$/, '/learn'],
  [/^(build|mission|today'?s mission|project)$/, '/build'], [/^(assess|assessments?|tests?|quiz(?:zes)?|rounds?|exam)$/, '/assess'],
  [/^(plan|roadmap|programme|program|schedule overview|calendar)$/, '/plan'], [/^(code ?map|map|graph)$/, '/codemap'],
  [/^(progress|insights?|stats|statistics|analytics)$/, '/progress'], [/^(notes|notebook)$/, '/progress#notes'], [/^(weak spots?|weaknesses|strengths?)$/, '/progress#topics'],
  [/^(settings|admin|preferences|config)$/, '/settings'], [/^(schedule|pauses|pace settings|schedule settings)$/, '/settings#schedule'], [/^(alerts?|telegram|notifications?)(?: settings)?$/, '/settings#notify'],
  [/^(github|git)(?: settings)?$/, '/settings#github'], [/^(changes|publish(?:ing)?|change queue)$/, '/settings#changes'], [/^(ai|engine|model)(?: settings)?$/, '/settings#ai'],
  [/^(jobs)$/, '/settings#jobs'], [/^(logs?|system)$/, '/settings#system'], [/^(how ?to|guide|help|manual|tutorial video|tutorial)$/, '/howto'],
];

// ---------------- app control: what the bar, or Claude via POST /api/ui, may ask the page to do ----------------
const clean = (s, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
export function uiCommand(c = {}) {
  const fail = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
  switch (c.action) {
    case 'open': {
      const to = String(c.to || '');
      const base = to.split(/[?#]/)[0];
      if (!PAGES[base] || to.includes('//')) fail(`"to" must be one of ${Object.keys(PAGES).join(', ')} (with an optional ?query or #tab)`);
      return { action: 'open', to: to.slice(0, 200) };
    }
    case 'focus': return { action: 'focus', minutes: Math.min(180, Math.max(1, Number(c.minutes) || 25)), label: clean(c.label, 120) };
    case 'focus-stop': case 'tour': case 'refresh': case 'search': return { action: c.action };
    case 'fuel': return { action: 'fuel', deck: clean(c.deck || 'today', 40) };
    case 'theme': return ['light', 'dark', 'system'].includes(c.value) ? { action: 'theme', value: c.value } : fail('theme value must be light, dark or system');
    case 'toast': return { action: 'toast', text: clean(c.text) || fail('text needed') };
    case 'highlight': return { action: 'highlight', target: clean(c.target, 120) || fail('target needed (a CSS selector)'), text: clean(c.text) };
    default: return fail('unknown action. Use open, focus, focus-stop, fuel, theme, tour, toast, highlight or refresh');
  }
}

// ---------------- instant commands ----------------
const finishText = () => { const t = S.scheduleStatus(P.completedCount()); return t.projectedFinish ? S.fmtDate(t.projectedFinish) : 'not set'; };
const stagePath = (vm) => { const e = vm.day?.eval; return !e || !e.learn.ok ? '/learn' : !e.build.ok ? '/build' : !e.complete ? '/assess' : '/plan'; };
const stageText = (vm) => {
  const e = vm.day?.eval;
  if (!e) return 'Open today\u2019s lesson.';
  if (!e.learn.ok) return `Finish today\u2019s lessons: ${e.learn.done} of ${e.learn.total} done.`;
  if (!e.build.ok) return `Lessons are done. Now the mission: ${e.build.passed} of ${e.build.total} checks pass.`;
  if (!e.complete) return `The mission passes. Take round ${Math.min(3, e.assess.passed + 1)} of 3 to qualify.`;
  return `Day ${vm.currentDay} is complete. Anything more puts you ahead.`;
};
const hoursLeft = (vm) => { const now = new Date(); const end = new Date(now); end.setHours(vm.schedule.dayStartHour, 0, 0, 0); if (end <= now) end.setDate(end.getDate() + 1); const m = Math.round((end - now) / 60000); return `${Math.floor(m / 60)}h ${m % 60}m`; };

export function setPace(p) {
  const old = loadConfig().schedule.pace;
  patchConfig({ schedule: { pace: p } });
  return { reply: `Pace is now **${p}\u00d7** (it was ${old}\u00d7). You finish around **${finishText()}**.`, ui: [{ action: 'refresh' }], undo: { label: `Back to ${old}\u00d7`, text: `pace ${old}` } };
}

/** Returns {reply, ui, undo?, run?} for a direct command, or null when it needs Claude. Only whole-sentence matches count. */
export function instant(raw, vm, api = {}) {
  let t = String(raw).toLowerCase().replace(/[\u2019]/g, "'").replace(/[.!?,]+$/g, '').replace(/\s+/g, ' ').trim();
  if (t.length > 90) return null;
  t = t.replace(/^(?:hey |ok |okay |yo )?(?:forge|mentor)?[, ]*(?:please |pls |can you |could you |will you |i want to |i want you to |i'd like to |let'?s |lets |just )*/, '').replace(/ (?:please|pls|for me|now)$/, '').trim();
  let m;
  const open = (to, reply) => ({ reply: reply || `Opening **${PAGES[to.split(/[?#]/)[0]]}**.`, ui: [{ action: 'open', to }] });

  // navigation
  if ((m = t.match(/^(?:open|go to|goto|show me|show|take me to|switch to|bring up|launch|see)?\s*(?:the |my )?(?:(learn|build|assess|lessons?|mission) )?day (\d{1,3})(?: lessons?)?$/))) {
    const page = /build|mission/.test(m[1] || '') ? '/build' : m[1] === 'assess' ? '/assess' : '/learn';
    return open(`${page}?day=${Number(m[2])}`, `Opening day ${Number(m[2])}.`);
  }
  if ((m = t.match(/^(?:(?:open|go to|goto|go back to|show me|show|take me to|switch to|bring up|launch|see) )?(?:the |my )?(.+?)(?: page| tab| screen)?$/))) {
    const hit = WORDS.find(([re]) => re.test(m[1]));
    if (hit) return open(hit[1]);
  }
  // look and feel
  if ((m = t.match(/^(?:turn on |switch to |use |go |enable |make it )?(dark|light|white|system)(?: mode| theme)?$/))) {
    const v = m[1] === 'white' ? 'light' : m[1];
    return { reply: `${v[0].toUpperCase()}${v.slice(1)} theme on.`, ui: [{ action: 'theme', value: v }] };
  }
  if (/^(?:start |take |replay |show me )?(?:the |a )?(?:guided )?tour$/.test(t)) return { reply: 'Starting the tour.', ui: [{ action: 'tour' }] };
  // fuel
  if (/^(?:motivate me|inspire me|fuel me(?: up)?|(?:play|start|give me|show me|i need) (?:some |today's |my )?(?:fuel|motivation|inspiration|stories|a story))$/.test(t)) return { reply: 'Here\u2019s your fuel.', ui: [{ action: 'fuel', deck: 'today' }] };
  if ((m = t.match(/^(?:play|tell me|give me|show me|read me)\s*(?:some |a |the |me )*(bhagavad gita|gita|mahabharata|ramayana|upanishads?|greek|hindu)(?: stories| story| verses?| myths?| mythology)?$/))) {
    const deck = { gita: 'Bhagavad Gita', 'bhagavad gita': 'Bhagavad Gita', mahabharata: 'Mahabharata', ramayana: 'Ramayana', upanishad: 'Upanishads', upanishads: 'Upanishads', greek: 'Greek', hindu: 'Hindu' }[m[1]];
    return { reply: `Playing ${deck === 'Greek' ? 'the Greek stories' : deck === 'Hindu' ? 'the Hindu epics' : `the ${deck}`}.`, ui: [{ action: 'fuel', deck }] };
  }
  // focus
  if ((m = t.match(/^(?:start |begin |enter |go into |do )?(?:a |an )?(?:(\d{1,3}) ?(?:m|min|mins|minutes?|minute) (?:of )?)?(?:focus|deep work|pomodoro)(?: mode| session| timer| block)?(?: (?:for )?(\d{1,3}) ?(?:m|min|mins|minutes?)?)?$/)) || (m = t.match(/^focus (?:for )?(\d{1,3})$/))) {
    const min = Number(m[1] || m[2]) || 25;
    return { reply: `**${min} minutes.** Phone away. I\u2019ll keep the time.`, ui: [{ action: 'focus', minutes: min }] };
  }
  if (/^(?:stop|end|finish|exit|quit|cancel) (?:the |my )?(?:focus|focus mode|focus session|session|timer|focus timer)$/.test(t)) { const s = F.finish(false); return { reply: `Session ended. ${s.today.minutes} focused minutes today.`, ui: [{ action: 'focus-stop' }, { action: 'refresh' }] }; }
  if (/^start (?:the |my )?(?:study )?timer$/.test(t)) { P.timer('start'); F.watch(); return { reply: 'Study timer running.', ui: [{ action: 'refresh' }] }; }
  // schedule
  if ((m = t.match(/^(?:set |change |make |put )?(?:the |my )?pace (?:to |at |= ?)?(\d(?:\.\d{1,2})?) ?x?$/))) {
    const p = Number(m[1]);
    if (p >= 0.25 && p <= 1.5) return setPace(p);
    return null; // unusual pace: Claude explains the trade-off first
  }
  if (/^(?:slow down|slower|go slower|slow it down|make it slower)$/.test(t)) { const p = Math.max(0.25, loadConfig().schedule.pace - 0.25); return setPace(p); }
  if (/^(?:speed up|faster|go faster|speed it up|make it faster)$/.test(t)) { const p = loadConfig().schedule.pace + 0.25; return p <= 1.5 ? setPace(p) : null; }
  if ((m = t.match(/^(?:pause|skip|take|rest|i'm off|i am off|i'm busy|i am busy)\s*(?:for )?(today|tomorrow)(?: off)?$/)) || (m = t.match(/^(?:take )?(?:a )?(?:day off|rest day|break) (today|tomorrow)$/))) {
    const d = m[1] === 'today' ? S.programDate() : S.addDays(S.programDate(), 1);
    if (S.isPaused(d)) return { reply: `${S.fmtDate(d)} is already off.`, ui: [] };
    api.pause?.({ from: d, to: d, reason: 'day off' });
    return { reply: `**${S.fmtDate(d)}** is off. No target, no guilt. You finish around **${finishText()}**.`, ui: [{ action: 'refresh' }], undo: { label: 'Undo', text: `resume ${m[1]}` } };
  }
  if ((m = t.match(/^(?:resume|unpause|cancel (?:the )?(?:pause|day off)(?: for)?)(?: (today|tomorrow))?$/))) {
    const d = m[1] === 'tomorrow' ? S.addDays(S.programDate(), 1) : S.programDate();
    if (!S.isPaused(d)) return { reply: `${S.fmtDate(d)} isn\u2019t paused.`, ui: [] };
    api.unpause?.(d);
    return { reply: `**${S.fmtDate(d)}** is a study day again.`, ui: [{ action: 'refresh' }] };
  }
  // answers straight from the state
  if (/^(?:status|where am i|how am i doing|how is it going|am i on track|what'?s my status|give me a status)$/.test(t)) {
    const st = vm.today;
    const word = { on_track: 'on track', done_today: 'done for today', ahead: `${st.ahead} day(s) ahead`, behind: `**${st.behind} day(s) behind**`, not_started: 'not started yet', graduated: 'finished' }[st.state] || st.state;
    return { reply: `Day **${vm.currentDay} of ${vm.total}**, ${word}. Streak ${vm.streak}. ${stageText(vm)} ${hoursLeft(vm)} left today. Finish around **${finishText()}**.`, ui: [], links: [{ label: 'Continue', to: stagePath(vm) }] };
  }
  if (/^(?:what(?:'s| is) next|what (?:should|do|shall|can) i do(?: next| today)?|next|what now)$/.test(t)) return { reply: stageText(vm), ui: [], links: [{ label: 'Go there', to: stagePath(vm) }] };
  if (/^(?:start|continue|begin|go|resume work|start (?:studying|learning|working|today|my day)|continue (?:studying|learning|working))$/.test(t)) return open(stagePath(vm), stageText(vm));
  if (/^(?:how (?:much|long) (?:time )?(?:is |do i have )?(?:left|remaining)(?: today)?|time left|when does (?:the|my) day (?:end|close))$/.test(t)) return { reply: `**${hoursLeft(vm)}** until day ${vm.currentDay} is judged at ${String(vm.schedule.dayStartHour).padStart(2, '0')}:00.`, ui: [] };
  if (/^(?:when (?:will|do) i finish|finish date|when is the (?:end|finish))$/.test(t)) return { reply: `At ${vm.schedule.pace}\u00d7 you finish around **${finishText()}**.`, ui: [] };
  // work
  if (/^(?:run|start|do) (?:the |my |today's )?(?:build )?(?:checks?|tests)$/.test(t)) return open('/build?run=1', 'Running today\u2019s checks.');
  if (/^(?:start|take|begin|do) (?:the |my )?(?:next |easy |medium |hard )?(?:round|quiz|test|assessment|exam)$/.test(t)) return open('/assess?start=1', 'Here\u2019s your next round. Good luck.');
  if (/^(?:commit and push|commit & push|push|push (?:my )?(?:code|work|changes|to github)|sync|save my work)$/.test(t)) return { reply: 'Committing and pushing your project\u2026', ui: [], run: 'sync' };
  return null;
}

/** One line telling Claude what the learner is looking at. */
export function screenContext({ page, title, lesson, selection } = {}, recent = []) {
  const bits = [`page ${clean(page, 60) || '/'}`];
  if (title) bits.push(`heading "${clean(title, 120)}"`);
  if (lesson) bits.push(`reading "${clean(lesson, 120)}"`);
  if (selection) bits.push(`selected text: "${clean(selection, 900)}"`);
  if (recent.length) bits.push(`commands already done instantly: ${recent.map((r) => clean(r, 60)).join(' / ')}`);
  return `[On screen: ${bits.join(' | ')}]`;
}
