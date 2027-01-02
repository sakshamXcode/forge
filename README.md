<picture><source media="(max-width: 600px) and (prefers-reduced-motion: reduce)" srcset=".github/film-phone-still.webp"><source media="(prefers-reduced-motion: reduce)" srcset=".github/film-still.webp"><source media="(max-width: 600px)" srcset=".github/film-phone.webp"><img src=".github/film.webp" width="100%" alt="Forge. What: You name something you want to build. Forge makes a day-by-day plan, you write every part yourself, and real tests check it. Why: AI can build your app in an afternoon. When it breaks you cannot fix it, because you never learned what is underneath. How: 1. Learn what today’s part needs. A short lesson with code you can run: why money is counted in whole paise. 2. Write it yourself, in your editor. No button writes it for you. First idea: just divide. 3. Forge runs real tests on your file. 10000 / 3 is not whole paise. It says what is wrong, not how to fix it. 4. Fix it, and understand why. The paisa that is left over goes to somebody. Now the same tests pass. 5. Show that you got it. Pass the questions and the next day opens. What you miss comes back later."></picture>

# Forge

**Learn to code by writing the code yourself.** AI can build your app in an afternoon. Then it breaks, and you cannot
fix it, because you never learned what is underneath. Forge is for that moment. You name something you want to build,
and for as many days as that takes it teaches you the basics while **you** write it, one real part a day.

**A day with Forge**

1. **Learn.** Three short lessons on what today's part needs, with code you can run and change.
2. **Build.** You write that part yourself, in your own project, right next to the lesson: VS Code's editor and a real
   terminal are part of the page. Every step is explained, and the mentor sees the line you are on and gives hints
   before it gives solutions. Forge runs real tests on your files (pytest, Vitest, git) and tells you what is still wrong.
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

## Who it is for

<picture><source media="(max-width: 600px)" srcset=".github/use-phone.svg"><img src=".github/use.svg" width="100%" alt="Who it is for. Someone who finished ten tutorials and still freezes in front of an empty file. A developer who lets AI write the code and can no longer explain it. A student with one project idea who needs to know what to build first, and what comes after."></picture>

## How it works

You write the code yourself. Forge checks it, every day.

<picture><source media="(max-width: 600px)" srcset=".github/flow-phone.svg"><img src=".github/flow.svg" width="100%" alt="How Forge works: Name a project, then Writes the plan, then Learn three basics, then Write the code, then Runs your code, then Tests you, then Next day opens, then Nudges you. One example, Somebody builds an app that splits a bill: 1. “An app that splits a restaurant bill. I know a little Python, two hours a day.” 2. Claude cuts the idea into small parts and works out how many days you need for them. 3. Today: count money in whole paise, because 0.1 + 0.2 is not exactly 0.3 in a computer. 4. You write it yourself. First idea: just divide the total by the people. 5. Test failed. ₹100 for three is not whole paise, one paisa gets lost. Ask, and you get a hint, not the answer. 6. You give the paisa that is left over to somebody. 7. 3334 + 3333 + 3333 = 10000. All three tests pass. 8. Now questions. One answer is wrong, so you meet that question again tomorrow. 9. Day 2 is there, with the next small part of your app. 10. At night your work is saved to GitHub."></picture>

<details><summary>The same steps in words, with the files that do them</summary>

1. **Name a project.** Your level, your hours, your goal. <sub>you</sub> [`setup.js`](server/setup.js)
2. **Writes the plan.** Claude works out how many days your project needs, 7 to 365, and you can change it. <sub>AI</sub> [`length.js`](server/length.js)
3. **Learn three basics.** Short lessons, code you can run. <sub>you</sub> [`curriculum.js`](server/curriculum.js)
4. **Write the code.** Next to the lesson, with every step explained, in your own project. <sub>you</sub> [`repo.js`](server/repo.js) [`guide.js`](server/guide.js)
5. **Runs your code.** Pytest, Vitest and git checks. <sub>check</sub> [`checks.js`](server/checks.js) → step 4 (not yet: fix it)
6. **Tests you.** Easy, medium, hard, also with code to write. <sub>check</sub> [`assess.js`](server/assess.js)
7. **Next day opens.** Misses come back after 1, 3, 7, 14 days. <sub>data</sub> [`progress.js`](server/progress.js) → step 3 (tomorrow)
8. **Nudges you.** Desktop and Telegram, saves to GitHub nightly. <sub>server</sub> [`scheduler.js`](server/scheduler.js)

</details>

<details><summary>Why it is built this way, and what happens when something goes wrong</summary>

**What was chosen, and what it costs**

- **Real tests** instead of asking the AI if the code is right: a test gives the same answer twice, and it cannot be talked round. *The price:* Somebody has to trust the tests. So before a code question is used, its solution must pass and its starting code must fail.
- **Plain JSON files** instead of a database: there is one learner on one computer, and files can be read, copied and repaired by hand. *The price:* No queries, and a half-written file would be a disaster. So every save goes to a new file first and then takes the old one's place.
- **Lessons written a few days ahead** instead of all lessons on day one: writing them all at once uses up the AI limit, and the plan can still change. *The price:* It depends on the AI being available. Eight days are kept ready, so a bad day does not stop you.
- **VS Code's editor inside the page** instead of a link to your own one: the step, the lesson, the code and the mentor are in one place, and the mentor knows which line you mean. *The price:* A few more packages, and a file can change in two places at once. So every save says which version it started from, and Forge asks when they differ.
- **Node without a web framework** instead of Express or Next.js: it is a small program for one computer, and every package is one more thing to keep safe. *The price:* Routing and the security checks are written by hand, and they need their own tests.

**When something goes wrong**

- **The power goes out while it is saving.** The old file is still whole. There is also a second copy and a daily backup, and a damaged file is never read as an empty one. [`store.js`](server/store.js)
- **The computer slept through the backup or the nightly review.** It catches up when it wakes, and gives up after three tries. A reminder that is too late is skipped. [`scheduler.js`](server/scheduler.js)
- **The AI writes a bad lesson.** The lesson is thrown out before you see it, the plan's outline is used for that day, and it is written again. [`contentgen.js`](server/contentgen.js)
- **The AI limit is nearly used up.** Lesson writing stops at 60% of the five-hour limit and the mentor at 85%, before it could cost extra money. [`guard.js`](server/guard.js)
- **You change a file in another editor at the same time.** Forge notices, shows both versions and asks which one to keep. A removed file waits in a bin. [`repo.js`](server/repo.js)
- **Another website tries to talk to it.** It refuses. It only listens on your own computer and checks where every request comes from. [`index.js`](server/index.js)

**Tests.** Automated tests for the server and the plan, plus a walk through every page in a real browser.

**Limits.** One learner for each installation. There are no accounts and there is no online version. The mentor and the lessons need a Claude subscription or an Anthropic API key. Automatic checks exist for Python and JavaScript projects. The number of days is the AI's estimate. You can change it. Made and tested on Windows 10 and 11.

**One request, followed step by step through the code.** [Forge with the lid off](https://the-saksham-world.vercel.app/how/#forge)

</details>

## What you get
| Page | What it does |
|---|---|
| **Today** | Time left, what is still open, and whether you are on track, behind or ahead |
| **Fuel** | Two minutes of short stories before you start: Greek and Hindu mythology, your own photos if you add some |
| **Learn and Build** | One page, two views. **Read:** 3 lessons a day (Python · React/TS · stack) with runnable code, notes, verified videos and practice; select any text to have it explained. **Code:** every step of the mission explained in full, your project in VS Code's editor, a real terminal, Git, the mentor beside it, and a small window that opens the exact passage of the lesson a step needs. **Run the checks** runs pytest/Vitest suites, your own tests, files, git and a mentor review |
| **Assess** | Three gated rounds: MCQ, predict-the-output, fill-in, and code questions run against tests; answers survive a crash, missed questions come back after 1, 3, 7 and 14 days |
| **Notes** | Select any passage and keep it: how it works and why you saved it are written down at once, and it stays underlined in the lesson |
| **Memory** | Everything you asked the Mentor, one card per doubt: where it came up, what was unclear, how it was solved and how to remember it. It writes itself |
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
