// The Mentor bar's brain. Direct commands ("open plan", "pace 0.75", "take tomorrow off") are handled here instantly and
// for free; everything else goes to Claude with what is on the learner's screen. Claude drives the app through uiCommand().
import { loadConfig, patchConfig } from './config.js';
import * as S from './schedule.js';
import * as P from './progress.js';
import * as F from './focus.js';
import { status as roundsOf } from './assess.js';
import { count } from './words.js';
import { duration } from './tonight.js';
import { lookUp } from './resume/index.js';
import { scrub } from './log.js';

export const PAGES = {
  '/': 'Today', '/fuel': 'Fuel', '/learn': 'Learn', '/build': 'Build', '/assess': 'Assess', '/plan': 'Plan', '/codemap': 'Code Map', '/progress': 'Progress', '/settings': 'Settings', '/howto': 'How to', '/resume': 'Resume', '/interview': 'Interview', '/commits': 'Commits', '/notes': 'Notes', '/memory': 'Memory',
};
const WORDS = [
  [/^(today|home|dashboard|main page|today page)$/, '/'], [/^fuel$/, '/fuel'], [/^(learn|lessons?|today'?s lessons?|learning)$/, '/learn'],
  [/^(build|mission|today'?s mission|project)$/, '/build'], [/^(assess|assessments?|tests?|quiz(?:zes)?|rounds?|exam)$/, '/assess'],
  [/^(plan|roadmap|programme|program|schedule overview|calendar)$/, '/plan'], [/^(code ?map|map|graph)$/, '/codemap'],
  [/^(progress|insights?|stats|statistics|analytics)$/, '/progress'], [/^(?:my )?(?:notes|notebook|pointers|marked (?:text|passages))$/, '/notes'], [/^(?:my )?(?:memory|doubts|what (?:all )?i (?:have )?asked(?: (?:the mentor|you))?)$/, '/memory'], [/^(weak spots?|weaknesses|strengths?)$/, '/progress#topics'],
  [/^(resume|cv|my (?:resume|cv)|every line|resume lines?)$/, '/resume'], [/^(?:resume )?numbers$/, '/resume?view=numbers'], [/^(?:my )?skills$/, '/resume?view=skills'], [/^(interviews?|interview practice|interview questions?)$/, '/interview'], [/^(commits?|commit stories)$/, '/commits'],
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
    case 'code': { // open a file of the project in the editor, mark lines in it and say something about them
      const file = clean(c.file, 300).replace(/\\/g, '/'); if (!file || /^(\/|[a-z]:)/i.test(file) || file.split('/').some((x) => x === '..' || x.toLowerCase() === '.git')) fail('"file" must be a path inside the project');
      const line = Math.max(0, Math.round(Number(c.line)) || 0); return { action: 'code', file, line, to: Math.max(line, Math.round(Number(c.to)) || 0), text: clean(c.text, 400) };
    }
    case 'step': return Number(c.n) >= 1 ? { action: 'step', n: Math.round(Number(c.n)) } : fail('"n" is the number of a step, 1 for the first');
    case 'lesson': return { action: 'lesson', id: clean(c.id, 80) || fail('"id" of the lesson needed'), quote: clean(c.quote, 400), text: clean(c.text, 200) };
    case 'highlight': return { action: 'highlight', target: clean(c.target, 120) || fail('target needed (a CSS selector)'), text: clean(c.text) };
    default: return fail('unknown action. Use open, code, step, lesson, focus, focus-stop, fuel, theme, tour, toast, highlight or refresh');
  }
}

// ---------------- instant commands ----------------
const finishText = () => { const t = S.scheduleStatus(P.completedCount()); return t.projectedFinish ? S.fmtDate(t.projectedFinish) : 'not set'; };
const stagePath = (vm) => vm.tonight.next.to;
const stageText = (vm) => {
  const t = vm.tonight; const p = t.next;
  if (t.state === 'over') return 'You finished the whole programme.';
  if (t.state === 'done') return `Day ${t.finished} is done, and that is all for tonight. Next time: **${t.title}**, about ${duration(t.minutes)}.`;
  if (t.state === 'off') return `Today is off. Day ${t.day} waits for you.`;
  if (p.kind === 'review') return `First, ${count(p.total, 'question')} to review. Then day ${t.day}: **${t.title}**.`;
  if (p.kind === 'learn') return `Next lesson: **${p.detail}** (${p.done} of ${p.total} done).`;
  if (p.kind === 'build') return `Lessons are done. Now the mission: ${p.done} of ${count(p.total, 'check')} pass.`;
  if (p.kind === 'assess') return `The mission passes. Round ${p.done + 1} of 3 is next.`;
  return `Day ${t.day} is done.`;
};
const hoursLeft = (vm) => duration(Math.max(0, Math.round((new Date(vm.tonight.closesAt) - Date.now()) / 60000)));

export function setPace(p) {
  const old = loadConfig().schedule.pace;
  patchConfig({ schedule: { pace: p } });
  return { reply: `Pace is now **${p}\u00d7** (it was ${old}\u00d7). You finish around **${finishText()}**.`, ui: [{ action: 'refresh' }], undo: { label: `Back to ${old}\u00d7`, text: `pace ${old}` } };
}

/** Returns {reply, ui, undo?, run?} for a direct command, or null when it needs Claude. Only whole-sentence matches count. */
export function instant(raw, vm, api = {}) {
  let t = String(raw).toLowerCase().replace(/[\u2019]/g, "'").replace(/[.!?,]+$/g, '').replace(/\s+/g, ' ').trim();
  if (t.length > 90) return null;
  t = t.replace(/^(?:hey |ok |okay |yo )?(?:forge|mentor)?[, ]*(?:please |pls |can you |could you |will you |i want to |i want you to |i'd like to |let'?s |lets |just )*/, '').replace(/(?<!^what) (?:please|pls|for me|now)$/, '').trim();
  let m;
  const open = (to, reply) => ({ reply: reply || `Opening **${PAGES[to.split(/[?#]/)[0]]}**.`, ui: [{ action: 'open', to }] });

  // navigation
  if ((m = t.match(/^(?:open|go to|goto|show me|show|take me to|switch to|bring up|launch|see)?\s*(?:the |my )?(?:(learn|build|assess|lessons?|mission) )?day (\d{1,3})(?: lessons?)?$/))) {
    const page = /build|mission/.test(m[1] || '') ? '/build' : m[1] === 'assess' ? '/assess' : '/learn';
    if (Number(m[2]) < 1 || Number(m[2]) > vm.total) return { reply: `The programme has ${vm.total} days.`, ui: [] };
    return open(`${page}?day=${Number(m[2])}`, `Opening day ${Number(m[2])}.`);
  }
  if ((m = t.match(/^(?:(?:open|go to|goto|go back to|show me|show|take me to|switch to|bring up|launch|see) )?(?:the |my )?(.+?)(?: page| tab| screen)?$/))) {
    const hit = WORDS.find(([re]) => re.test(m[1]));
    if (hit) return open(hit[1]);
  }
  if ((m = raw.trim().match(/^(?:open|show(?: me)?|go to)?\s*(?:the )?(?:file )?([\w./-]*[\w-]\.(?:py|tsx?|jsx?|mjs|json|md|css|html|toml|txt|sql|ya?ml))$/i))) return { reply: `Opening **${m[1]}**.`, ui: [{ action: 'code', file: m[1], line: 0, to: 0, text: '' }] };
  if ((m = t.match(/^(?:open |go to |show me |show )?(?:the )?step (\d{1,2})$/))) return { reply: `Step ${Number(m[1])}.`, ui: [{ action: 'step', n: Number(m[1]) }] };
  // the resume and the interview
  if (/^(?:attack|test|check|challenge) (?:me on )?my numbers$/.test(t)) return open('/interview?mode=numbers', 'Defend your numbers. Say where each one comes from.');
  if ((m = t.match(/^(?:start |begin |do |give me |run )?(?:a |an )?(?:(\d{2}) ?(?:min(?:ute)?s?) )?mock(?: interview)?(?: (?:for |of )?(\d{2}) ?(?:min(?:ute)?s?)?)?(?: (?:for |as )?(?:a |an )?(backend|front ?end|full ?stack|ai)(?: engineer| developer| role)?)?$/))) {
    const len = [15, 30, 45].reduce((a, b) => (Math.abs(b - (Number(m[1] || m[2]) || 30)) < Math.abs(a - (Number(m[1] || m[2]) || 30)) ? b : a)); const role = (m[3] || 'fullstack').replace(' ', '');
    return open(`/interview?mode=mock&minutes=${len}&role=${role}`, `**${len} minutes.** The answers stay hidden until the end.`);
  }
  if (/^(?:quick )?revision of everything$|^(?:say )?every line(?: in (?:one|a) minute)?(?: aloud)?$/.test(t)) return open('/interview?mode=say', 'Every line, one minute each. Speak aloud.');
  if (/^(?:interview me|ask me interview questions?|today'?s (?:interview )?questions|start today'?s five)$/.test(t)) return open('/interview?mode=today', 'Today\u2019s questions.');
  if (/^(?:explain|tell) (?:the |my )?(?:next|last|latest) commit$/.test(t)) return open('/commits', 'Choose a commit, or press **Explain the next one**.');
  if ((m = t.match(/^(teach me|(?:open|show me|read me) (?:the )?story(?: of)?|grill me (?:on|about)|interview me (?:on|about)|practi[cs]e|say) (.+)$/))) {
    const hit = lookUp(m[2]); const reading = /^(?:teach|open|show|read)/.test(m[1]); // anything not certain goes to Claude, as before
    if (hit?.story) return open(reading ? `/resume?line=${hit.story}` : `/interview?mode=line&id=${hit.story}`, `${reading ? 'The story of' : 'Questions about'} **${hit.title}**.`);
    if (hit?.skill && !reading) return open(`/interview?mode=skill&id=${encodeURIComponent(hit.skill)}`, `Questions about **${hit.title}**.`);
  }
  // notes: the window itself saves the marked text, because it knows where it stands
  if (/^(?:add|save|put|keep|note)(?: (?:this|it|that))?(?: down)?(?: (?:to|in|into) (?:my |the )?notes?)?$/.test(t) && /this|it|that|notes?$/.test(t)) {
    return api.marked ? { reply: 'In your notes. I am writing down how it works.', ui: [{ action: 'keep' }], links: [{ label: 'Open Notes', to: '/notes' }] } : { reply: 'Select the text you want to keep first, then say it again. Or press **Add to notes** next to the selection.', ui: [] };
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
  if ((m = t.match(/^focus (?:for )?(?:an|1|one) hour$/))) return { reply: '**60 minutes.** Phone away. I\u2019ll keep the time.', ui: [{ action: 'focus', minutes: 60 }] };
  if (/^(?:take )?(?:a )?(?:5 min(?:ute)?s? )?break$/.test(t)) return { reply: 'Five minutes. Stand up and look at something far away.', ui: [{ action: 'focus', minutes: 5, label: 'Break' }] };
  if ((m = t.match(/^(?:start |begin |enter |go into |do )?(?:a |an )?(?:(\d{1,3}) ?(?:m|min|mins|minutes?|minute) (?:of )?)?(?:focus|deep work|pomodoro)(?: mode| session| timer| block)?(?: (?:for )?(\d{1,3}) ?(?:m|min|mins|minutes?)?)?$/)) || (m = t.match(/^focus (?:for )?(\d{1,3})$/))) {
    const min = Math.min(180, Number(m[1] || m[2]) || 25);
    return { reply: `**${min} minutes.** Phone away. I\u2019ll keep the time.`, ui: [{ action: 'focus', minutes: min }] };
  }
  if (/^(?:stop|end|finish|exit|quit|cancel) (?:the |my )?(?:focus|focus mode|focus session|session|timer|focus timer)$/.test(t)) { const s = F.finish(false); P.timer('stop'); return { reply: `Stopped. ${count(s.today.minutes, 'focused minute')} today.`, ui: [{ action: 'focus-stop' }, { action: 'refresh' }] }; }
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
  if ((m = t.match(/^(?:take |skip |pause |rest )?(?:on )?(?:next |this )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: off)?$/)) && /^(?:take|skip|pause|rest)|off$/.test(t)) {
    const want = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(m[1]);
    let d = S.addDays(S.programDate(), 1); while (S.weekday(d) !== want) d = S.addDays(d, 1);
    if (S.isPaused(d)) return { reply: `${S.fmtDate(d)} is already off.`, ui: [] };
    api.pause?.({ from: d, to: d, reason: 'day off' });
    return { reply: `**${S.fmtDate(d)}** is off. You finish around **${finishText()}**.`, ui: [{ action: 'refresh' }] };
  }
  if ((m = t.match(/^(?:resume|unpause|cancel (?:the )?(?:pause|day off)(?: for)?)(?: (today|tomorrow))?$/))) {
    const d = m[1] === 'tomorrow' ? S.addDays(S.programDate(), 1) : S.programDate();
    if (!S.isPaused(d)) return { reply: `${S.fmtDate(d)} isn\u2019t paused.`, ui: [] };
    const was = S.isPaused(d);
    api.unpause?.(d);
    return { reply: was.to && was.to > d ? `Your pause ends here. You study again from **${S.fmtDate(d)}**.` : `**${S.fmtDate(d)}** is a study day again.`, ui: [{ action: 'refresh' }] };
  }
  // answers straight from the state
  if (/^(?:status|where am i|how am i doing|how is it going|am i on track|what'?s my status|give me a status)$/.test(t)) {
    const st = vm.today;
    const word = { on_track: 'on track', done_today: 'done for today', ahead: `${count(st.ahead, 'day')} ahead`, behind: `**${count(st.behind, 'day')} behind**`, not_started: 'not started yet', graduated: 'finished' }[st.state] || st.state;
    return { reply: `Day **${vm.currentDay} of ${vm.total}**, ${word}. ${count(vm.streak, 'day')} in a row. ${stageText(vm)}${vm.tonight.state === 'open' ? ` The day closes in ${hoursLeft(vm)}.` : ''} Finish around **${finishText()}**.`, ui: [], links: [{ label: vm.tonight.next.label, to: stagePath(vm) }] };
  }
  if (/^(?:what(?:'s| is) next|what (?:should|do|shall|can) i do(?: next| today)?|next|what now)$/.test(t)) return { reply: stageText(vm), ui: [], links: [{ label: vm.tonight.next.label, to: stagePath(vm) }] };
  if (/^(?:start|continue|begin|go|resume work|start (?:studying|learning|working|today|my day)|continue (?:studying|learning|working))$/.test(t)) return open(stagePath(vm), stageText(vm));
  if (/^(?:how (?:much|long) (?:time )?(?:is |do i have )?(?:left|remaining)(?: today)?|time left|when does (?:the|my) day (?:end|close))$/.test(t)) return { reply: `The day closes in **${hoursLeft(vm)}**, at ${String(vm.schedule.dayStartHour).padStart(2, '0')}:00.${vm.tonight.state === 'open' ? ` Day ${vm.currentDay} still takes about ${duration(vm.tonight.minutes)}.` : ' You are done for tonight.'}`, ui: [] };
  if (/^(?:when (?:will|do) i finish|finish date|when is the (?:end|finish))$/.test(t)) return { reply: `At ${vm.schedule.pace}\u00d7 you finish around **${finishText()}**.`, ui: [] };
  // work
  if (/^(?:run|start|do) (?:the |my |today's )?(?:build )?(?:checks?|tests)$/.test(t)) return open('/build?run=1', 'Running today\u2019s checks.');
  if (/^(?:(?:start|take|begin|do|retry|try) (?:the |my )?(?:next |easy |medium |hard )?(?:round(?: \d)?|quiz|test|assessment|exam)(?: again)?|retry)$/.test(t)) {
    const r = roundsOf(vm.currentDay).rounds.find((x) => !x.passed);
    if (!r) return { reply: 'You passed all three rounds of this day.', ui: [] };
    if (r.opensAt) return { ...open('/assess?start=1', `Here\u2019s round ${['easy', 'medium', 'hard'].indexOf(r.level) + 1} again, right now.`), links: [{ label: 'See what I missed first', to: `/assess?missed=${r.level}` }] };
    return open('/assess?start=1', 'Here\u2019s your next round. Good luck.');
  }
  if (/^(?:commit and push|commit & push|push|push (?:my )?(?:code|work|changes|to github)|sync|save my work)$/.test(t)) return { reply: 'Committing and pushing your project\u2026', ui: [], run: 'sync' };
  return null;
}

/** One line telling Claude what the learner is looking at. */
export function screenContext({ page, title, lesson, selection, code } = {}, recent = []) {
  const bits = [`page ${clean(page, 60) || '/'}`];
  if (title) bits.push(`heading "${clean(title, 120)}"`);
  if (lesson) bits.push(`reading "${clean(lesson, 120)}"`);
  if (selection) bits.push(`selected text: "${clean(selection, 900)}"`);
  if (code && typeof code === 'object') { // the editor: the file is saved before the question is sent, so read it from the project
    if (code.step) bits.push(`mission step ${clean(code.step, 140)}`);
    if (code.file) bits.push(`in the editor: ${clean(code.file, 200)}${Number(code.line) ? `, cursor in line ${Number(code.line)}: "${clean(code.at, 160)}"` : ''}`);
    for (const p of (Array.isArray(code.problems) ? code.problems : []).slice(0, 5)) bits.push(`the editor underlines line ${Number(p.line) || 0}: "${clean(p.text, 220)}"`);
    if (code.terminal) bits.push(`last lines of the terminal: "${scrub(clean(String(code.terminal).slice(-1200), 1200))}"`);
  }
  if (recent.length) bits.push(`commands already done instantly: ${recent.map((r) => clean(r, 60)).join(' / ')}`);
  return `[On screen: ${bits.join(' | ')}]`;
}
