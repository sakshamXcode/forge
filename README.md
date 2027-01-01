<a href="https://sakshamxcode.github.io"><picture><source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/sakshamXcode/sakshamXcode/main/assets/forge-phone.webp"><img src="https://raw.githubusercontent.com/sakshamXcode/sakshamXcode/main/assets/forge.webp" alt="A toy hammers a day of learning into gold: Forge" width="100%"></picture></a>

# Forge

**Learn to code by writing the code yourself.** AI can build your app in an afternoon. Then it breaks, and you cannot
fix it, because you never learned what is underneath. Forge is for that moment. You name something you want to build,
and for as many days as that takes it teaches you the basics while **you** write it, one real part a day.

**A day with Forge**

1. **Learn.** Three short lessons on what today's part needs, with code you can run and change.
2. **Build.** You write that part in your own editor, in your own project. Forge runs real tests on your files
   (pytest, Vitest, git) and tells you what is still wrong. The mentor gives hints before it gives solutions.
3. **Prove it.** Three rounds of questions, from easy to hard, also with code to write. Pass, and the next day opens.
   What you missed comes back after 1, 3, 7 and 14 days, until it sticks.

**It is for you if** you finished ten tutorials and still freeze in front of an empty file, or if AI writes your code and
you can no longer explain it.

Forge runs on your own machine. It keeps the schedule, tells you when you fall behind, pushes your project to GitHub
every night, and has a Claude Code mentor in a bar on top of every page that can change the plan, review your code and
write the next lessons.

The included programme, **Forge 84**, takes a developer from Python + React fundamentals to a production AI
product in 84 days: **StackScout**, an AI job matcher with
evidence for every claim (FastAPI, React 19/TypeScript, Postgres, Redis, Celery, MongoDB, SSE, LLM pipelines,
evals, MCP, Next.js, Docker, CI).

## How it works

You write the code yourself. Forge checks it, every day.

<a href=".github/flow.svg"><picture><source media="(max-width: 600px)" srcset=".github/flow-phone.svg"><img src=".github/flow.svg" width="100%" alt="How Forge works: Name a project, then Writes the plan, then Learn three basics, then Write the code, then Runs your code, then Tests you, then Next day opens, then Nudges you"></picture></a>

<details><summary>The same steps in words, with the files that do them</summary>

1. **Name a project.** Your level, your hours, your deadline. <sub>you</sub> [`setup.js`](server/setup.js)
2. **Writes the plan.** Claude works out how many days your project needs, 7 to 365, and you can change it. <sub>AI</sub> [`length.js`](server/length.js)
3. **Learn three basics.** Short lessons, code you can run. <sub>you</sub> [`curriculum.js`](server/curriculum.js)
4. **Write the code.** In your own editor, for your own project. <sub>you</sub> [`build.js`](server/build.js)
5. **Runs your code.** Pytest, Vitest and git checks. <sub>check</sub> [`checks.js`](server/checks.js) → step 4 (not yet: a hint)
6. **Tests you.** Easy, medium, hard, also with code to write. <sub>check</sub> [`assess.js`](server/assess.js)
7. **Next day opens.** Misses come back after 1, 3, 7, 14 days. <sub>data</sub> [`progress.js`](server/progress.js) → step 3 (tomorrow)
8. **Nudges you.** Desktop and Telegram, saves to GitHub nightly. <sub>server</sub> [`scheduler.js`](server/scheduler.js)

</details>

## What you get
| Page | What it does |
|---|---|
| **Today** | Time left, what is still open, and whether you are on track, behind or ahead |
| **Fuel** | Two minutes of short stories before you start: Greek and Hindu mythology, your own photos if you add some |
| **Learn** | 3 lessons a day (Python · React/TS · stack) with runnable code, notes, verified videos and practice; select any text to have it explained |
| **Build** | The day's mission: steps, exact interface contract, **Run the checks** (pytest/Vitest suites, your own tests, files, git, mentor review), commit & push |
| **Assess** | Three gated rounds: MCQ, predict-the-output, fill-in, and code questions run against tests; answers survive a crash, missed questions come back after 1, 3, 7 and 14 days |
| **Notes** | Select any passage and keep it: how it works and why you saved it are written down at once, and it stays underlined in the lesson |
| **Plan** | Your days as a trip around a globe you can spin, one city for every day |
| **Progress** | Focus time, score by topic, missed questions and a searchable notebook |
| **Code Map** | How the files of your project use each other |
| **Settings** | Schedule, alerts, AI and usage limits, GitHub, daily jobs |
| **How to** | Guide, guided tour and a help assistant |

The **Mentor bar** on top of every page (Ctrl+K) controls the whole app: ask a question, open a page, take a day
off, change the pace or start a Focus session. Behind it is one persistent Claude Code session.

Daily automation: morning brief, evening nudge, "final call" if the day's target is open, nightly
commit + push, day close with a verdict, a nightly mentor review, and lesson packs written a few days
ahead (paused automatically when your Claude plan's 5-hour window is busy).

## Requirements
- Windows 10/11 (the launcher and notifications are Windows-specific; the server itself is plain Node)
- Node 20+, Python 3.12+, Git
- [Claude Code](https://claude.com/claude-code) signed in, **or** an Anthropic API key
- Optional: a Telegram bot token from @BotFather for phone alerts

## Quick start
```powershell
git clone <this repo> C:\Users\you\Forge
cd C:\Users\you\Forge
npm install
node server\index.js          # then open http://127.0.0.1:8770
```
The first visit opens the **set-up wizard**, which asks for everything Forge needs:
1. **AI engine** - Claude Code (uses your Claude subscription; detected automatically) or an Anthropic API key
   (stored only in `state/secrets.json`; `ant auth login` or `ANTHROPIC_API_KEY` also work). The wizard tests the
   connection before you continue.
2. **About you** - name, experience, hours per day, start date, when your day ends, rest days.
3. **Resume** - PDF, DOCX or text; Claude summarises strengths and the gaps for your goal.
4. **Goals** - target roles and notes.
5. **Product** - three AI-recommended products that use your whole stack, your own idea, or the bundled sample.
6. **Days** - the AI cuts the product into parts and works out how many days you need, 7 to 365. Tell it more, or type
   your own number.
7. **Workspace** - project folder and GitHub (reuse Git's stored login, paste a fine-grained token, or skip).
8. **Build** - Forge writes your profile, designs the roadmap, creates and pushes the repo and writes day 1;
   later days are written each morning, a few days ahead, within a usage/cost cap.

Run it in the background and at logon:
```powershell
powershell -ExecutionPolicy Bypass -File tools\install-tasks.ps1
```

## Make a programme for a different project
1. Write `curriculum/roadmap.json` (the format is the one used here: days → three track topics + a mission
   with an exact contract).
2. Keep `curriculum/AUTHORING.md` as the quality bar; lesson packs are generated from it into
   `curriculum/days/` (ask the mentor, or let the nightly job do it), validated by `npm run validate` and
   link-checked by `npm run links`.
3. Optional: checkpoint test suites in `curriculum/checkpoints/day-NN/` for days you want verified by tests.

## Privacy
Everything personal lives in `state/` (progress, config, profile, mentor chat, logs, tokens), which is never
committed. The server binds to 127.0.0.1 only and rejects cross-site requests. Day packs built from a
personal resume are left out of this public copy and regenerate from your own `state/profile.md`.

## Development
`npm test` (unit, scheduler and API tests) · `npm run validate` · `npm run links` ·
`node tools/run_checkpoint.mjs day-NN <repo>`

## Licence
MIT — built by Saksham Singh ([@sakshamXcode](https://github.com/sakshamXcode)).
