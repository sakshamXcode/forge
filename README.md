# Forge

**A local AI mentor that turns "I want to build X and master the stack behind it" into a daily
Learn → Build → Assess routine — and keeps you honest about it.**

Forge runs on your own machine. Every day it gives you three short lessons, one mission on a real product
you are building (verified by automated checks against your repo), and a three-round assessment
(easy → medium → hard) that unlocks the next day. It tracks a schedule, tells you when you miss a target,
pushes your project to GitHub every night, and puts a persistent Claude Code mentor behind an admin chat
that can change the plan, review your code and write upcoming lessons.

The included programme, **Forge 84**, takes a developer from Python + React fundamentals to a production AI
product in 84 days: [StackScout](https://github.com/sakshamXcode/stackscout), an AI job matcher with
evidence for every claim (FastAPI, React 19/TypeScript, Postgres, Redis, Celery, MongoDB, SSE, LLM pipelines,
evals, MCP, Next.js, Docker, CI).

## What you get
| Page | What it does |
|---|---|
| **Today** | Day N of 84, schedule status (on track / behind / ahead), streak, what is still missing |
| **Learn** | 3 lessons a day (Python · React/TS · stack): why it matters, the lesson, cheat sheet, verified videos, docs, practice |
| **Build** | The day's mission: steps, exact interface contract, **Run checks** (pytest/Vitest checkpoint suites, your own tests, files, git, mentor review), commit & push |
| **Assess** | Three gated rounds drawn from question pools: MCQ, predict-the-output, fill-in, and code questions run against tests; cooldown on failure; spaced-repetition warm-ups |
| **Plan** | All 84 days, phases, projected dates |
| **Mentor & Admin** | Chat with one persistent Claude Code session (never forked), pace/pauses/re-baseline, Telegram alerts, GitHub sync, jobs, logs |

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
