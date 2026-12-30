<a href="https://sakshamxcode.github.io"><picture><source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/sakshamXcode/sakshamXcode/main/assets/forge-phone.webp"><img src="https://raw.githubusercontent.com/sakshamXcode/sakshamXcode/main/assets/forge.webp" alt="A toy hammers a day of learning into gold: Forge" width="100%"></picture></a>

# Forge

**A local AI mentor that turns "I want to build X and master the stack behind it" into a daily
Learn → Build → Assess routine — and keeps you honest about it.**

Forge runs on your own machine. Every day it gives you three short lessons, one mission on a real product
you are building (verified by automated checks against your repo), and a three-round assessment
(easy → medium → hard) that unlocks the next day. It tracks a schedule, tells you when you miss a target,
pushes your project to GitHub every night, and puts a persistent Claude Code mentor in a bar on top of every page
that can change the plan, review your code and write upcoming lessons.

The included programme, **Forge 84**, takes a developer from Python + React fundamentals to a production AI
product in 84 days: [StackScout](https://github.com/sakshamXcode/stackscout), an AI job matcher with
evidence for every claim (FastAPI, React 19/TypeScript, Postgres, Redis, Celery, MongoDB, SSE, LLM pipelines,
evals, MCP, Next.js, Docker, CI).

## What you get
| Page | What it does |
|---|---|
| **Today** | Time left, what is still open, and whether you are on track, behind or ahead |
| **Fuel** | Two minutes of short stories before you start: Greek and Hindu mythology, your own photos if you add some |
| **Learn** | 3 lessons a day (Python · React/TS · stack) with runnable code, notes, verified videos and practice; select any text to have it explained |
| **Build** | The day's mission: steps, exact interface contract, **Run the checks** (pytest/Vitest suites, your own tests, files, git, mentor review), commit & push |
| **Assess** | Three gated rounds: MCQ, predict-the-output, fill-in, and code questions run against tests; answers survive a crash, missed questions come back after 1, 3, 7 and 14 days |
| **Plan** | The 84 days as a trip around a globe you can spin, one city for every day |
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
4. **Goals** - target roles, notes, programme length (30 / 60 / 84 days).
5. **Product** - three AI-recommended products that use your whole stack, your own idea, or the bundled sample.
6. **Workspace** - project folder and GitHub (reuse Git's stored login, paste a fine-grained token, or skip).
7. **Build** - Forge writes your profile, designs the roadmap, creates and pushes the repo and writes day 1;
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
