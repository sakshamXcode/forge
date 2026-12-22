# Forge curriculum - authoring guide

You are writing day files for a **Forge programme**: a day-by-day plan that takes one learner from
fundamentals to building a production-grade product (see the active `roadmap.json` -> `program`; the bundled
sample is Forge 84 / StackScout). Content is served by a local web app with three pages per day:
**Learn** (3 lessons), **Build** (one mission on the learner's product repo, verified by automated checks) and
**Assess** (3 gated rounds: easy -> medium -> hard).

The three lesson slots keep the keys `python`, `react` and `stack`; when `program.track_labels` exists they
mean what it says (e.g. Java backend / Angular frontend / stack) - write the lesson for that meaning, in that
technology.

## The learner
- **Read `state/profile.md` first** - who the learner is, their machine, schedule, style and resume (use the
  resume for resume-defence / STAR lessons; never invent achievements). If it is missing, assume a working
  developer on Windows 11 with Python 3.12 and Node, studying ~2 hours a day.
- Teach from first principles **quickly**, then go deeper: how it works, gotchas, production practice,
  what interviewers ask. No fluff, no motivational filler. Every lesson connects to today's mission.

## Files to read first
1. `curriculum/roadmap.json` - your days: titles, the three track topics + focus bullets, the mission and its
   contract. Follow it. Do not edit it.
2. `curriculum/src/day_01.py` and `curriculum/days/day-01.json` - **the gold standard**. Match its depth,
   structure, tone and formatting.
3. `server/schema.js` - the exact validation rules (`validateDay`, `validateQuestion`).
4. `curriculum/video_bank.json` - 211 YouTube videos already verified to exist (exact titles/channels).

## How to write a day
Create `curriculum/src/day_NN.py` (copy the pattern of `day_01.py`: `from _build import md, write_day`) and run
it to produce `curriculum/days/day-NN.json`. Python triple-quoted strings avoid JSON escaping problems.
Remember: inside a normal (non-raw) Python string `\\` becomes `\`, so write Windows paths as `C:\\Users\\...`
and regex `\\s` when you want the reader to see `\s`.

Then validate - **all three must be clean before you move on**:
```
python curriculum/src/day_NN.py
node tools/validate.mjs --days N-N          # schema + runs every code question's solution and starter
node tools/verify_links.mjs --days N-N --fix  # checks videos via YouTube oEmbed (fixes titles) + resource URLs
```
`ERROR` lines must be fixed. `warn` lines should be fixed when reasonable (a 403 on a famous docs site is fine).

## Day file shape (see day-01 for a complete example)
- `day, week, phase, kind ("learn"|"review"), title, tagline, summary_md`
- `minutes: {learn, build, assess}` - total 120-180 on learn days, may be up to 240 on review days.
- `lessons`: exactly 3, in roadmap order (python slot, react slot, stack slot). Each lesson:
  - `id` (short slug, unique in the day), `track` (python|react|stack|career), `title` (use the roadmap title),
    `minutes` (5-90)
  - `why_md` - 2-4 sentences: why startups care + how today's mission uses it.
  - `body_md` - the actual lesson, **2,500-6,000 characters**, `###` sections, several runnable code blocks,
    tables where useful, the 2-3 gotchas that bite people, one interview angle. Code must be correct and
    modern. Windows commands when commands are shown.
  - `key_points` 3-8 one-liners (cheat sheet), `practice_md` (5-10 minute hands-on exercise, ungraded).
  - `resources` 1-5 `{title, url, kind}` - kind in docs|article|course|practice|tool|book. Official docs first.
  - `videos` 1-3 `{title, channel, url, minutes?, watch?}` - `watch` tells the learner which part to watch.
- `mission`: `title, goal_md, steps[3-10]{title, detail_md}, contracts_md, checks[], stretch[], commit_message, demo_md`.
- `assessment.rounds`: exactly 3 - `{level:"easy", ask:4, pass:0.75}` (pool >= 5),
  `{level:"medium", ask:3, pass:0.67}` (pool >= 4), `{level:"hard", ask:2, pass:0.6}` (pool >= 3, include >= 1 code question).

## Missions and checks
The learner's repo is the `repo` path in `state/config.json` (e.g. `C:\Users\you\my-product`; layout in `roadmap.json` -> `repo_layout`). Missions build on
each other - reference what earlier days created, and keep the roadmap contract **exact** in `contracts_md`
(file paths, function signatures, endpoint shapes), because checks and later days rely on it.
Steps must be concrete: files to create, commands to run (PowerShell or Git Bash), hints rather than full
solutions (show signatures, the tricky line, or pseudo-code - the learner must still write the code).
Scope a mission to 60-90 minutes; put extras in `stretch`.

Check types (`server/checks.js` runs them; every check needs `id, type, label, required`):
- `{"type":"files","paths":["backend/..."]}` - files exist (paths relative to the repo root).
- `{"type":"pytest","suite":"day-NN"}` / `{"type":"vitest","suite":"day-NN"}` - Forge's own checkpoint tests in
  `curriculum/checkpoints/day-NN/` (pytest: `test_*.py`; vitest: `*.test.tsx`). **Only days 1-14 use these.**
- `{"type":"command","cmd":"python -m pytest -q","cwd":"backend"}` - runs through cmd.exe in that folder with
  `backend/.venv/Scripts` first on PATH; passes on exit code 0. Use for the learner's own tests, builds, linters
  (`npx vitest run`, `npm run build`, `python -m mypy stackscout`, ...). Do not require running servers,
  Docker daemons or API keys inside a command check - those belong in `mentor` or `manual` checks.
- `{"type":"grep","path":"README.md","pattern":"^## Usage"}` - a file matches a JS RegExp (multiline).
- `{"type":"git","rule":"commit_today"}`, `{"type":"git","rule":"pushed"}` - **every mission has both, required**.
  Review days add `{"type":"git","rule":"tag","value":"v0.N"}`. Also `branch_exists` (value = regex) and `min_commits`.
- `{"type":"mentor","label":"...","required":true,"criteria":["...","..."]}` - Claude (the mentor) reviews the
  diff against 3-6 concrete, checkable criteria. **Days 15+ must have one, required.**
- `{"type":"manual","label":"..."}` - self-attested (e.g. "Opened and merged a PR on GitHub", "Docker Desktop installed").

## Questions
- IDs: `dNN-e1..`, `dNN-m1..`, `dNN-h1..` (NN = two-digit day). Every question has `id, type, topic
  (python|react|stack|career|mission), prompt_md, explain_md`.
- Mix topics across the three lessons and the mission in every round. Difficulty must really climb:
  easy = recall/recognition, medium = predict/apply/debug small snippets, hard = write code or reason about a
  realistic production scenario.
- Types:
  - `mcq` - `options` (3-6, plausible distractors, no "all of the above"), `answer` = index.
  - `multi` - `options`, `answers` = list of indexes (say "Select all that apply" in the prompt).
  - `output` - "What does this print?" `answers` = accepted outputs (compared after trimming each line and the
    whole text). Must be deterministic. For JavaScript print strings/numbers/booleans or `JSON.stringify(...)`,
    never raw arrays/objects (Node's formatting of `[ 1, 2 ]` is a trap). Multi-line output: use `\n`.
  - `fill` - `answers` list, `match`: `ci` (default, case-insensitive trimmed), `exact` or `regex`.
  - `code` - `lang` python|javascript, `starter` (must FAIL the tests), `solution` (must PASS), `tests` (>= 3 is
    best) `[{name, code}]`. Python tests use `assert`; JavaScript tests use `assert.strictEqual` /
    `assert.deepStrictEqual` (Node's `assert` is injected; tests may use `await`). Code runs offline, standard
    library only, < 4 s, no files or network. Prompts state the exact signature and 1-2 examples.
- `explain_md` teaches: why the right answer is right and why the tempting wrong one is wrong.

## Videos and resources
- Prefer `video_bank.json`. You may add other videos you are confident about; `verify_links.mjs --fix` checks
  every one against YouTube and rewrites title/channel to the real values - replace anything reported DEAD.
- If no specific video fits, use a search URL: `https://www.youtube.com/results?search_query=fastapi+dependency+injection+tutorial`
  with `title: "YouTube search: FastAPI dependency injection"` and `channel: "YouTube search"`. Each lesson
  should have at least one specific (non-search) video when the bank or your verified knowledge allows.
- Official docs first: docs.python.org, react.dev, developer.mozilla.org, typescriptlang.org, fastapi.tiangolo.com,
  docs.pydantic.dev, docs.sqlalchemy.org, alembic.sqlalchemy.org, tanstack.com, redux-toolkit.js.org,
  reactrouter.com, tailwindcss.com, recharts.org, vitest.dev, testing-library.com, playwright.dev, nextjs.org,
  docs.celeryq.dev, redis.io/docs, www.mongodb.com/docs, www.postgresql.org/docs, docs.docker.com,
  docs.github.com, modelcontextprotocol.io, ai.google.dev, platform.openai.com/docs, docs.anthropic.com,
  neetcode.io, leetcode.com. No 404s (the link checker catches them).

## Modern stack (December 2026)
Python 3.12+, FastAPI, Pydantic v2 (`field_validator`/`model_validator`, `model_dump`), SQLAlchemy 2.x
(`select()`, `Mapped[]`), Alembic, Celery 5 (`--pool=solo` on Windows), redis-py, PyMongo 4 async
(`AsyncMongoClient`; Motor is deprecated), httpx, pytest; React 19 (Actions, `useActionState`, `useOptimistic`,
`use`), Vite (current major), TypeScript (current major - check `npx tsc -v`), React Router v7, TanStack Query v5, Redux Toolkit 2, Tailwind CSS v4
(`@import "tailwindcss"` + `@tailwindcss/vite`), Recharts, Vitest + Testing Library, Playwright, Next.js App
Router (15/16), Docker Compose v2 (`docker compose`, `compose.yaml`), GitHub Actions, MCP Python SDK
(`FastMCP`). Never teach deprecated APIs (Create React App, Pydantic v1 validators, SQLAlchemy `session.query`
as the main style, Tailwind v3-only config) except to warn about them.
AI days: default provider is the Gemini API free tier (`GEMINI_API_KEY` from ai.google.dev); OpenAI/Anthropic
optional; always a `FakeProvider` for tests; keys only via environment variables.

## Review days (7, 14, 21, ...)
Lessons follow the roadmap's three tracks (recap, DSA, resume defence - use track `career` for resume defence).
The recap lesson is a dense cheat-sheet of the week with the mistakes most people make. The mission is a
release: CHANGELOG entry, README update, `docs/retro/week-NN.md`, tag `v0.N` pushed (git `tag` check), plus
`commit_today` and `pushed`. The assessment is a **weekly exam**: new questions (not copies) spanning the whole
week, slightly harder than a normal day.

## Rules
- Only write your assigned days (plus, if assigned, their checkpoint suites and reference code). Do not edit
  `roadmap.json`, `server/`, `tools/` or other days. If the roadmap looks wrong, say so in your final report.
- Accuracy over volume: every code sample must run; every claim must be true for current versions.
- Final report (short): days written, validation result per day, unverifiable links, concerns.
