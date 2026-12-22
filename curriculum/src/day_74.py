"""Day 74 - Take-home simulation."""
from _build import md, write_day

write_day({
    "day": 74,
    "week": 11,
    "phase": 5,
    "kind": "learn",
    "title": "Take-home simulation",
    "tagline": "A take-home is graded on judgement under a clock - scope, tests, a clear PR - not on feature count.",
    "summary_md": md("""
        Many startups replace whiteboard rounds with a 2-4 hour take-home or a paid trial task. Today you
        rehearse one for real: a company watchlist with alerts, built end to end - API, UI, tests, pull
        request - in **150 minutes on the clock**. The three lessons are short briefings; read them before you
        start the timer.
        **Ship:** a merged PR `feat/watchlist` with tests and an honest time log in its description.
    """),
    "minutes": {"learn": 20, "build": 150, "assess": 10},
    "lessons": [
        {
            "id": "backend-takehome",
            "track": "python",
            "title": "Timed backend take-home",
            "minutes": 8,
            "why_md": md("""
                Reviewers of a take-home read your PR description first, your tests second and your code third.
                The candidates who win are the ones who scoped hard, tested the core and explained their decisions -
                exactly what you will do for the watchlist in the next 150 minutes.
            """),
            "body_md": md("""
                ### What graders actually score (in this order)
                1. **Does the core work?** The happy path plus two or three edge cases, runnable in one command.
                2. **Tests** of the behaviour that matters - not coverage theatre.
                3. **Decisions** - a short README/PR section saying what you chose and why.
                4. **Code clarity** - names, layering, no dead code.
                5. **Scope control** - a cut list shows judgement; gold plating shows the opposite.

                ### The 150-minute plan
                | Minutes | Do | Done when |
                |---|---|---|
                | 0-10 | Read the brief twice; write scope, API and cut list | PR description draft exists |
                | 10-25 | Branch, migration, service tests first | tests fail for the right reason |
                | 25-60 | Service + routes | service and API tests green |
                | 60-75 | Alert hook on ingestion | its test is green |
                | 75-115 | UI: states first, then the happy path | component test green |
                | 115-135 | Edge cases, run every suite | all green |
                | 135-150 | PR: decisions, time log, how to test; merge | PR merged |

                ### Scoping in ten minutes
                ```markdown
                ## Scope
                User story: as a job seeker I watch companies so I hear about their new roles first.
                In:  add / list / remove watched companies; alert on new roles via the existing webhook sender; UI panel.
                Out: email channel, keyword filters per company, watchlist pagination, digest integration.
                Assumptions: names match case-insensitively after trimming; a user watches at most ~50 companies.
                API: POST /api/watchlist, GET /api/watchlist, DELETE /api/watchlist/{company}
                ```
                Writing the cut list first is what stops scope creep at minute 90.

                ### Tests first, at the seam you built on day 72
                ```python
                from stackscout.services.watchlist import WatchlistService, normalize_company, watchers_for

                def test_add_normalises_and_is_idempotent():
                    svc = WatchlistService(InMemoryWatchlistRepository(), InMemoryJobRepository([]))
                    item, created = svc.add(user_id=1, company="  Acme   Labs ")
                    again, created_again = svc.add(user_id=1, company="acme labs")
                    assert item.company == "acme labs" and created and not created_again

                def test_watchers_for_matches_case_insensitively():
                    jobs = [{"id": "j1", "company": "ACME Labs"}, {"id": "j2", "company": "Zeta"}]
                    assert watchers_for(jobs, {7: {"acme labs"}}) == {7: ["j1"]}
                ```
                Service tests with in-memory repositories run in milliseconds and need no Docker - so you can run
                them every few minutes without breaking flow.

                ### The README (or PR) of decisions
                ```markdown
                ## Decisions
                - POST is idempotent: 201 when created, 200 when already watched (unique user_id+company).
                - Alerts reuse the day-39 webhook sender; one alert per (user, job), enforced by a unique key.
                ## Not done (and why)
                - Email channel: out of scope for 150 minutes; the sender interface allows adding it.
                ## Time log (budget 150 min)
                | Block | Planned | Actual |
                ```

                ### Time-boxing rules
                - Commit every ~30 minutes on the branch (squash on merge).
                - Stuck for 10 minutes? Write the problem down, cut or simplify, move on.
                - At minute 120 stop adding features: make what exists solid and documented.
                - A working, tested subset beats a complete feature nobody can run.

                ### Interview angle
                The debrief always asks "what would you do with more time?" - your cut list is a prepared,
                prioritised answer.
            """),
            "key_points": [
                "Graders read: does it run, tests, decisions, clarity, scope control",
                "Spend the first 10 minutes on scope, API and a cut list",
                "Write service tests first at the in-memory seam - fast feedback without Docker",
                "Commit every ~30 minutes; at minute 120 stop adding features",
                "Document decisions, what is not done and an honest time log",
            ],
            "resources": [
                {"title": "FastAPI - Testing", "url": "https://fastapi.tiangolo.com/tutorial/testing/", "kind": "docs"},
                {"title": "FastAPI - Testing Dependencies with Overrides", "url": "https://fastapi.tiangolo.com/advanced/testing-dependencies/", "kind": "docs"},
                {"title": "FastAPI - Handling Errors", "url": "https://fastapi.tiangolo.com/tutorial/handling-errors/", "kind": "docs"},
            ],
            "videos": [
                {"title": "How to ACE the Take Home Interview Project", "channel": "AlgosWithMichael", "url": "https://www.youtube.com/watch?v=DU0LAeq0Uc8", "minutes": 8, "watch": "Whole video - before you start the clock."},
                {"title": "Mastering API Testing with FastAPI: Databases, Dependencies, and More!", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=9gC3Ot0LoUQ", "minutes": 25, "watch": "Later: the dependency-override sections."},
            ],
            "practice_md": md("""
                Before starting the clock, write the Scope block above for the watchlist in your own words -
                especially the Out list. Paste it as the first section of your PR description draft.
            """),
        },
        {
            "id": "frontend-takehome",
            "track": "react",
            "title": "Timed frontend take-home",
            "minutes": 7,
            "why_md": md("""
                Frontend take-homes fail on unhandled states (a blank screen while loading, a silent error) far more
                often than on styling. Reusing what you have and enumerating states first gets you a robust panel in
                the 40 minutes the plan allows.
            """),
            "body_md": md("""
                ### Scaffold fast: reuse, never install
                Your app already has shadcn/ui components, a TanStack Query client, an authenticated fetch helper
                and Testing Library. A take-home is not the moment to add a form library or a new state manager.
                One component file, one test file.

                ### States first
                Write every branch before any styling:
                ```tsx
                export default function Watchlist() {
                  const qc = useQueryClient();
                  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["watchlist"], queryFn: fetchWatchlist });
                  const add = useMutation({
                    mutationFn: addCompany,
                    onSuccess: () => qc.invalidateQueries({ queryKey: ["watchlist"] }),
                  });

                  if (isPending) return <p role="status">Loading watchlist...</p>;
                  if (isError) return <p role="alert">Could not load your watchlist. <button onClick={() => refetch()}>Retry</button></p>;
                  return (
                    <section aria-labelledby="watchlist-title">
                      <h2 id="watchlist-title">Watched companies</h2>
                      <form action={(fd) => add.mutate(String(fd.get("company") ?? ""))}>
                        <label htmlFor="company">Company</label>
                        <input id="company" name="company" required />
                        <button disabled={add.isPending}>{add.isPending ? "Adding..." : "Watch"}</button>
                      </form>
                      {add.isError && <p role="alert">{add.error.message}</p>}
                      {data.length === 0
                        ? <p>No companies yet - add one above.</p>
                        : <ul>{data.map((w) => <li key={w.company}>{w.company} - {w.open_roles} open</li>)}</ul>}
                    </section>
                  );
                }
                ```
                Loading, error with retry, empty, list, mutation pending, mutation error: six states, all visible
                in the first draft. React 19's `<form action={fn}>` hands you the `FormData` and resets the form.

                ### Test the behaviour, not the markup
                ```tsx
                function renderWithClient(ui: React.ReactElement) {
                  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
                  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
                }

                it("adds a company", async () => {
                  const user = userEvent.setup();
                  renderWithClient(<Watchlist />);
                  await user.type(await screen.findByLabelText("Company"), "Acme");
                  await user.click(screen.getByRole("button", { name: "Watch" }));
                  expect(await screen.findByText(/acme/i)).toBeInTheDocument();
                });
                ```
                Mock `fetch` (or the API module) with `vi.fn`/`vi.spyOn`, and make the mocked list change after the
                POST so the invalidation is exercised.

                ### Polish last (only if time remains)
                Focus returns to the input after adding; buttons disabled while pending; a "Remove" button with an
                accessible name per row (`aria-label={`Remove ${w.company}`}`); one-column layout on mobile. Skip
                animations and custom design entirely.

                ### Gotchas
                - A test QueryClient without `retry: false` retries failures three times with backoff - error-state
                  tests time out.
                - Asserting before the async render finishes: use `findBy...` or `waitFor`, not `getBy...`.
                - Keys by index in a list the user edits - use the company name.
            """),
            "key_points": [
                "Reuse existing components and data hooks; install nothing during a take-home",
                "Enumerate loading, error, empty, success, pending and mutation-error states first",
                "Test behaviour with Testing Library; findBy for async UI",
                "Test QueryClient: retry false, or error tests time out",
                "Polish (focus, a11y labels, layout) only after everything works",
            ],
            "resources": [
                {"title": "TanStack Query - Mutations", "url": "https://tanstack.com/query/latest/docs/framework/react/guides/mutations", "kind": "docs"},
                {"title": "TanStack Query - Testing", "url": "https://tanstack.com/query/latest/docs/framework/react/guides/testing", "kind": "docs"},
                {"title": "Testing Library - About Queries", "url": "https://testing-library.com/docs/queries/about", "kind": "docs"},
                {"title": "react.dev - <form> (actions)", "url": "https://react.dev/reference/react-dom/components/form", "kind": "docs"},
            ],
            "videos": [
                {"title": "React JS Interview Questions ( Like Button - GreatFrontEnd ) - Frontend Coding Interview Experience", "channel": "RoadsideCoder", "url": "https://www.youtube.com/watch?v=umBMs-m0JMw", "minutes": 14, "watch": "Watch how states are handled under time pressure."},
                {"title": "Learn React Query In 50 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=r8Dg0KVnfMA", "minutes": 50, "watch": "Reference only: the mutation and invalidation chapters."},
            ],
            "practice_md": md("""
                On paper, list the six states of the Watchlist panel and the exact text each one shows. Five minutes,
                then start the clock.
            """),
        },
        {
            "id": "code-review",
            "track": "stack",
            "title": "Code review skills",
            "minutes": 5,
            "why_md": md("""
                At a startup you review code daily and your PRs are your public record. Some interview loops even
                include a "review this PR" round. Today's PR - with its description and self-review - is the
                artefact you would show.
            """),
            "body_md": md("""
                ### What to look for, in order
                1. **Correctness** - does it do what the description says? Edge cases, error paths, races.
                2. **Security and data** - authorisation on every endpoint, injection, secrets, PII in logs.
                3. **Tests** - would they fail if the feature broke? Do they test behaviour?
                4. **Design** - right layer, duplication, naming, future change cost.
                5. **Style** - last, and mostly automated (ruff, eslint, prettier).

                ### Giving feedback that lands
                Label comments (Conventional Comments) and say whether they block:
                ```text
                issue (blocking): watchers_for() is called inside the request; with 3 retries x 10 s per webhook
                  this can hold the request for 30 s. Could the hook enqueue a Celery task instead?
                suggestion (non-blocking): normalize_company is duplicated in the router - import it from the service?
                question: is a 200 on duplicate POST intended? The PR says 201 always.
                nit: typo in "recieved".
                praise: the in-memory repository made these tests really fast to read.
                ```
                Explain the why, ask rather than command, offer an alternative, and approve with nits when nothing
                blocks. Review the code, never the person.

                ### Receiving feedback
                Assume good intent; answer every comment ("done in abc123" or "keeping it because..."); push fixes
                as new commits so the reviewer sees what changed; move long debates to a call and write the outcome
                back in the PR.

                ### A PR description reviewers love
                ```markdown
                ## What
                Watch companies and get alerted when they post new roles.
                ## Why
                Users want to follow specific startups, not only skills.
                ## How
                - WatchlistService + repository (tests without a DB)
                - POST/GET/DELETE /api/watchlist; ingestion hook enqueues alerts via the webhook sender
                - Watchlist panel with loading / error / empty states
                ## Decisions
                - Names normalised (trim, collapse spaces, lowercase); unique (user_id, company)
                ## How to test
                1. python -m pytest -q tests/test_watchlist.py   2. npx vitest run src/components/Watchlist.test.tsx
                ## Time log (budget 150 min)
                | Block | Planned | Actual |
                ## Not done / next
                ```

                ### Size and self-review
                PRs under ~400 changed lines get real reviews; larger ones get rubber stamps - split by layer if
                needed. Before requesting review, read your own diff in GitHub's "Files changed" tab: remove debug
                prints, check names, confirm tests run. AI review bots are a useful first pass; you still own the result.

                ### Interview angle
                Some loops hand you a 200-line PR and 30 minutes: "review this". Read the description first, then
                skim the tests to learn the intent, then the code. Say your findings in review order - correctness
                and security first - and label each as blocking or not. Ending with one genuine praise and one
                question shows you review like a teammate, not a gatekeeper.
            """),
            "key_points": [
                "Review order: correctness, security, tests, design, style",
                "Label comments (issue/suggestion/question/nit/praise) and mark blocking ones",
                "Explain why, ask instead of command, review code not people",
                "PR description: what, why, how, decisions, how to test, time log, not done",
                "Self-review your diff before asking others; keep PRs small",
            ],
            "resources": [
                {"title": "Google Engineering Practices - How to do a code review", "url": "https://google.github.io/eng-practices/review/reviewer/", "kind": "docs"},
                {"title": "Google Engineering Practices - The CL author's guide", "url": "https://google.github.io/eng-practices/review/developer/", "kind": "docs"},
                {"title": "Conventional Comments", "url": "https://conventionalcomments.org/", "kind": "docs"},
                {"title": "GitHub Docs - Creating a pull request template", "url": "https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository", "kind": "docs"},
            ],
            "videos": [
                {"title": "How to Review a Pull Request Like a Senior Developer", "channel": "Matt Stauffer", "url": "https://www.youtube.com/watch?v=LheeJPkdCu8", "minutes": 15, "watch": "After the take-home, while you review your own PR."},
                {"title": "Code Review Best Practices For Software Engineers", "channel": "Clément Mihailescu", "url": "https://www.youtube.com/watch?v=1Ge__2Yx_XQ", "minutes": 15, "watch": "Optional."},
            ],
            "practice_md": md("""
                After merging, leave three labelled review comments on your own PR as if a teammate wrote it: one
                issue, one suggestion, one praise. Resolve the issue in a follow-up commit or record it under
                "Not done / next".
            """),
        },
    ],
    "mission": {
        "title": "Company watchlist in 2.5 hours",
        "goal_md": md("""
            Build "watch companies and get alerted on new roles" end to end - migration, service, API, alert hook,
            UI and tests - on a branch, and land it through a pull request with a decisions section and a real time
            log. Budget: **150 minutes** from the first line of scope to the merge. Log the truth if you overrun;
            the honest log is part of the exercise.
        """),
        "steps": [
            {"title": "0:00 - Start the clock and scope (10 min)", "detail_md": md("""
                Note the start time. Write the Scope block (story, in, out, assumptions, API) into a PR description
                draft (for example `scratch/watchlist-pr.md` - `scratch/` is git-ignored). Re-read the contract
                below once; it is your brief.
            """)},
            {"title": "0:10 - Branch, table, failing tests (15 min)", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout && git switch -c feat/watchlist
                ```
                Add the `watchlist` model and an Alembic revision (`alembic revision --autogenerate -m "watchlist"`,
                then read the generated file). Write `backend/tests/test_watchlist.py` first: normalisation,
                idempotent add, remove of an unwatched company, `watchers_for` matching and an API test that
                overrides the service dependency.
            """)},
            {"title": "0:25 - Service and routes (35 min)", "detail_md": md("""
                `backend/stackscout/services/watchlist.py`: `normalize_company`, `watchers_for` (pure) and
                `WatchlistService` on a repository Protocol with SQL and in-memory implementations (the day-72
                pattern). Router: `backend/stackscout/api/routers/watchlist.py`, authenticated with your
                `get_current_user`. Tricky line - one function decides 201 vs 200:
                ```python
                item, created = service.add(user.id, body.company)
                response.status_code = 201 if created else 200
                ```
            """)},
            {"title": "1:00 - Alert hook (15 min)", "detail_md": md("""
                Where ingestion stores new jobs, collect them and enqueue one Celery task that loads all watchlists,
                calls `watchers_for(new_jobs, watchlists)` and sends through the day-39 webhook sender. Make it
                idempotent: a `watch_alerts(user_id, job_id)` unique key, or skip jobs already alerted.
            """)},
            {"title": "1:15 - UI, states first (40 min)", "detail_md": md("""
                `frontend/src/components/Watchlist.tsx` (default export) with loading, error + Retry, empty, list
                (company, open roles, a Remove button), add form labelled "Company" with a "Watch" button. Link it
                from your nav or the `/me` page. Then `Watchlist.test.tsx`: add a company and remove one with a
                mocked API.
            """)},
            {"title": "1:55 - Harden (20 min)", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend;  python -m pytest -q tests/test_watchlist.py; python -m pytest -q -m "not integration"
                cd ..\\frontend;  npx vitest run src/components/Watchlist.test.tsx; npm run build
                ```
                Try the edge cases by hand: blank name, duplicate with different case, DELETE of an unwatched
                company, request without a token.
            """)},
            {"title": "2:15 - Pull request and merge (15 min)", "detail_md": md("""
                ```bash
                git push -u origin feat/watchlist
                gh pr create --title "feat: company watchlist with new-role alerts" --body-file scratch/watchlist-pr.md
                ```
                The body has `## Decisions`, `## Time log` (planned vs actual per block) and `## How to test`.
                Self-review "Files changed", then squash-merge on GitHub (or `gh pr merge --squash`) and update main:
                ```bash
                git switch main && git pull
                ```
                Stop the clock and fill in the final actual time.
            """)},
        ],
        "contracts_md": md("""
            **API** (authenticated; 401 without a token)
            - `POST /api/watchlist` `{"company": str}` -> **201** `{"company": str, "created_at": str, "open_roles": int}`
              when newly added, **200** with the same shape when already watched; blank after trimming -> 422.
            - `GET /api/watchlist` -> 200 `[{"company", "created_at", "open_roles"}]` sorted by company.
            - `DELETE /api/watchlist/{company}` -> 204; not watched -> 404. The path value is normalised too.

            **Data:** table `watchlist(id, user_id, company, created_at)` with a unique `(user_id, company)`;
            Alembic migration included.

            **`backend/stackscout/services/watchlist.py`**
            - `normalize_company(name: str) -> str` - trim, collapse inner whitespace, lowercase.
            - `watchers_for(new_jobs: list[dict], watchlists: dict[int, set[str]]) -> dict[int, list[str]]` - pure;
              `new_jobs` have `id` and `company`; `watchlists` hold normalised names; returns sorted unique job ids
              per user who watches a new job's normalised company; users without matches are omitted.
            - `WatchlistService(repo, jobs)` with `add(user_id, company) -> tuple[WatchItem, bool]` (`bool` = newly
              created; `ValueError` when blank), `remove(user_id, company) -> None` (raises `NotFound`),
              `list_for_user(user_id)` - over a repository Protocol with SQL and in-memory implementations.

            **Alerts:** new jobs from ingestion are matched with `watchers_for`; delivery reuses the day-39 webhook
            sender in a Celery task; a user is alerted about a job at most once.

            **Frontend:** `frontend/src/components/Watchlist.tsx` (default export): input labelled "Company", button
            "Watch", one "Remove" button per company, loading / error / empty states. `Watchlist.test.tsx` covers
            adding and removing.

            **Process:** branch `feat/watchlist`, PR description with `## Decisions`, `## Time log` and
            `## How to test`, merged into `main`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Service, tests and the Watchlist component exist", "required": True,
             "paths": ["backend/stackscout/services/watchlist.py", "backend/tests/test_watchlist.py",
                       "frontend/src/components/Watchlist.tsx", "frontend/src/components/Watchlist.test.tsx"]},
            {"id": "api-tests", "type": "command", "label": "Watchlist backend tests pass", "required": True,
             "cmd": "python -m pytest -q tests/test_watchlist.py", "cwd": "backend"},
            {"id": "ui-tests", "type": "command", "label": "Watchlist component tests pass", "required": True,
             "cmd": "npx vitest run src/components/Watchlist.test.tsx", "cwd": "frontend"},
            {"id": "branch", "type": "git", "rule": "branch_exists", "value": "feat/watchlist", "label": "Work happened on feat/watchlist", "required": False},
            {"id": "pr", "type": "manual", "label": "PR merged on GitHub with Decisions, Time log and How to test in its description", "required": True},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: take-home quality", "required": True,
             "criteria": [
                 "Endpoints match the contract: POST 201 on create and 200 when already watched, GET sorted with open_roles, DELETE 204/404, all requiring auth.",
                 "Company names are normalised in one function used on write, delete and alert matching; a unique (user_id, company) constraint prevents duplicates.",
                 "New-role alerts run in a background task that reuses the existing webhook sender and never alerts the same user about the same job twice.",
                 "test_watchlist.py covers the service without a database plus at least one API test; Watchlist.test.tsx covers add and remove with all async assertions awaited.",
                 "The PR description has Decisions, a realistic Time log against the 150-minute budget, How to test and a Not done/next list.",
             ]},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "main is up to date and pushed", "required": True},
        ],
        "stretch": [
            "Show a 'new' badge on companies with roles posted since your last visit.",
            "Include watched companies in the weekly digest (day 61).",
            "Ask a friend - or the Forge mentor - to review the PR with Conventional Comments and address every comment.",
        ],
        "commit_message": "feat: company watchlist with new-role alerts (day 74)",
        "demo_md": md("""
            ```text
            > python -m pytest -q tests/test_watchlist.py
            ........                                                             [100%]
            8 passed in 0.38s
            ```
            PR #NN "feat: company watchlist with new-role alerts" - merged. Time log: 158 min (budget 150;
            alert hook overran by 8 min - noted under Not done/next).
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d74-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "You start a 2.5-hour take-home. What should the first 10 minutes produce?",
                     "options": ["A complete database schema for every future feature", "A written scope: story, API sketch, assumptions and a cut list", "A polished UI mock-up", "A new project scaffold with a different framework"], "answer": 1,
                     "explain_md": "Scope and a cut list keep the remaining 140 minutes focused and give you the answer to \"what would you do with more time?\". Designing everything up front, polishing first or changing frameworks burns the clock."},
                    {"id": "d74-e2", "type": "multi", "topic": "react",
                     "prompt_md": "Select all that apply: which states should an async list panel handle before you style it?",
                     "options": ["Loading", "Error (with a way to retry)", "Empty", "Success with data", "Hover animation"], "answers": [0, 1, 2, 3],
                     "explain_md": "Loading, error, empty and success are behaviour - a missing one is a blank or broken screen. Animations are polish and come last, if at all."},
                    {"id": "d74-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "In Conventional Comments, which label marks a trivial, non-blocking style remark?",
                     "options": ["issue:", "nit:", "question:", "praise:"], "answer": 1,
                     "explain_md": "`nit:` signals a minor preference the author may ignore. `issue:` is a problem (often blocking), `question:` asks for clarification, `praise:` highlights something good."},
                    {"id": "d74-e4", "type": "mcq", "topic": "python",
                     "prompt_md": "What is the conventional status code for a successful `DELETE /api/watchlist/{company}` that returns no body?",
                     "options": ["200 OK", "201 Created", "204 No Content", "202 Accepted"], "answer": 2,
                     "explain_md": "204 means success with an intentionally empty body. 201 is for creation; 202 means accepted for later processing."},
                    {"id": "d74-e5", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that apply: what belongs in a good PR description?",
                     "options": ["What changed and why", "How to test it", "Decisions and trade-offs", "The full diff pasted again"], "answers": [0, 1, 2],
                     "explain_md": "Reviewers need intent, a test recipe and the reasoning behind choices. The diff is already in the PR - pasting it adds noise."},
                    {"id": "d74-e6", "type": "mcq", "topic": "mission",
                     "prompt_md": "A user POSTs `{\"company\": \"Acme\"}` to `/api/watchlist` twice. Per today's contract, what happens the second time?",
                     "options": ["422 because it is a duplicate", "201 and a second row", "200 with the existing item, no new row (unique user_id + company)", "409 Conflict"], "answer": 2,
                     "explain_md": "The contract makes POST idempotent: 201 when created, 200 when it already exists. The unique constraint guarantees no duplicate rows even under concurrent requests."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d74-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        def norm(c): return " ".join(c.split()).lower()
                        watch = {norm(c) for c in ["Acme ", "acme", "  ACME  Labs", "Nimbus"]}
                        print(sorted(watch))
                        ```
                     """),
                     "answers": ["['acme', 'acme labs', 'nimbus']"],
                     "explain_md": "`split()` with no argument drops leading/trailing whitespace and collapses runs, so \"Acme \" and \"acme\" both become \"acme\" and \"  ACME  Labs\" becomes \"acme labs\". The set keeps three names."},
                    {"id": "d74-m2", "type": "mcq", "topic": "react",
                     "prompt_md": "`expect(screen.getByText(\"acme\")).toBeInTheDocument()` fails right after clicking Watch, although the app works in the browser. Most likely fix?",
                     "options": ["Use fireEvent instead of userEvent", "await screen.findByText(...) (or waitFor) because the list updates asynchronously after the mutation", "Wrap the test in act() manually", "Increase the Vitest timeout"], "answer": 1,
                     "explain_md": "The new item appears only after the POST resolves and the query refetches. `findBy...` retries until it appears (or times out); `getBy...` checks once, immediately."},
                    {"id": "d74-m3", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which review comment is most useful?",
                     "options": ["\"This is wrong.\"", "\"Why would you do it like this??\"", "\"issue (blocking): DELETE does not check the owner, so any user can remove another user's entry. Could we filter by user_id in remove()?\"", "\"LGTM\" on a PR you did not read"], "answer": 2,
                     "explain_md": "It is labelled, says whether it blocks, explains the concrete risk and proposes a fix. The others are vague, hostile or empty."},
                    {"id": "d74-m4", "type": "mcq", "topic": "python",
                     "prompt_md": "Your watchlist API test passes locally but fails in CI because it tries to reach Postgres. With yesterday's architecture, what is the cleanest fix?",
                     "options": ["Start Postgres in every unit test", "Override get_watchlist_service with a service built on the in-memory repository via app.dependency_overrides", "Skip the test in CI", "Mock SQLAlchemy's Session class"], "answer": 1,
                     "explain_md": "The service depends on a repository Protocol, so the API test can inject an in-memory implementation. Real-database behaviour belongs in the marked integration tests."},
                    {"id": "d74-m5", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        What does this print?

                        ```js
                        function view({ isLoading, error, items }) {
                          if (isLoading) return "loading";
                          if (error) return "error";
                          if (items.length === 0) return "empty";
                          return `list:${items.length}`;
                        }
                        console.log(view({ isLoading: false, error: null, items: [] }), view({ isLoading: false, error: "x", items: [1] }));
                        ```
                     """),
                     "answers": ["empty error"],
                     "explain_md": "The checks run in order: the first call has no error and no items (\"empty\"); the second has an error, which wins even though items exist. The order of state checks is a product decision - here errors beat stale data."},
                    {"id": "d74-m6", "type": "mcq", "topic": "react",
                     "prompt_md": "Your test for the panel's error state times out, although the mocked fetch rejects immediately. What is the most likely cause?",
                     "options": ["Testing Library cannot render error states", "The test QueryClient uses the default retry (3 attempts with backoff); set retry: false in tests", "userEvent is too slow", "The component needs an ErrorBoundary"], "answer": 1,
                     "explain_md": "TanStack Query retries failed queries three times with exponential backoff before showing an error. Test clients should disable retries so the error state appears at once."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d74-h1", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        Implement the pure alert-matching function from today's contract:

                        ```python
                        def watchers_for(new_jobs: list[dict], watchlists: dict[int, set[str]]) -> dict[int, list[str]]
                        ```
                        - `new_jobs`: dicts with `id` and `company` (raw text);
                        - `watchlists`: user id -> set of watched companies, **already normalised** (lowercase, single spaces);
                        - normalise each job's company the same way (`" ".join(c.split()).lower()`);
                        - return, for every user with at least one match, the **sorted, unique** matching job ids.

                        `watchers_for([{"id": "j1", "company": "ACME  Labs"}], {7: {"acme labs"}, 8: {"zeta"}})` -> `{7: ["j1"]}`
                     """),
                     "starter": md("""
                        def watchers_for(new_jobs, watchlists):
                            return {}
                     """),
                     "tests": [
                         {"name": "basic match", "code": "jobs = [{'id': 'j1', 'company': 'Acme'}, {'id': 'j2', 'company': 'Nimbus'}]\nassert watchers_for(jobs, {1: {'acme'}, 2: {'zeta'}}) == {1: ['j1']}"},
                         {"name": "normalises job companies", "code": "jobs = [{'id': 'j9', 'company': '  ACME   Labs '}]\nassert watchers_for(jobs, {3: {'acme labs'}}) == {3: ['j9']}"},
                         {"name": "unique and sorted ids", "code": "jobs = [{'id': 'j3', 'company': 'acme'}, {'id': 'j1', 'company': 'Acme'}, {'id': 'j3', 'company': 'ACME'}]\nassert watchers_for(jobs, {5: {'acme'}}) == {5: ['j1', 'j3']}"},
                         {"name": "several users and several companies", "code": "jobs = [{'id': 'a', 'company': 'Acme'}, {'id': 'b', 'company': 'Zeta'}]\nassert watchers_for(jobs, {1: {'acme', 'zeta'}, 2: {'acme'}, 3: set()}) == {1: ['a', 'b'], 2: ['a']}"},
                         {"name": "nothing new", "code": "assert watchers_for([], {1: {'acme'}}) == {}"},
                     ],
                     "solution": md("""
                        def watchers_for(new_jobs, watchlists):
                            by_company: dict[str, set[str]] = {}
                            for job in new_jobs:
                                key = " ".join(job["company"].split()).lower()
                                by_company.setdefault(key, set()).add(job["id"])
                            result = {}
                            for user_id, companies in watchlists.items():
                                ids: set[str] = set()
                                for company in companies:
                                    ids |= by_company.get(company, set())
                                if ids:
                                    result[user_id] = sorted(ids)
                            return result
                     """),
                     "explain_md": "Index the new jobs by normalised company once (O(jobs)), then each user's lookup is O(companies watched) instead of scanning every job per user. Sets remove duplicate job ids; sorting makes the output deterministic for tests and logs."},
                    {"id": "d74-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write the Watchlist panel's optimistic reducer. It must **never mutate** `state`.

                        State: `{ items: [{ company, pending }], error }`. Company names are normalised:
                        trim, collapse inner whitespace, lowercase.
                        - `{ type: "add", company }` - if the normalised name is empty or already present, return
                          `state` itself (same object); else append `{ company, pending: true }` and set `error: null`.
                        - `{ type: "confirm", company }` - set `pending: false` on that item.
                        - `{ type: "fail", company, message }` - remove that item if it is pending; set `error: message`.
                        - `{ type: "remove", company }` - remove that item.
                        - any other action - return `state` itself.
                     """),
                     "starter": md("""
                        function watchlistReducer(state, action) {
                          if (action.type === "add") {
                            state.items.push({ company: action.company, pending: true }); // mutates!
                          }
                          return state;
                        }
                     """),
                     "tests": [
                         {"name": "add normalises without mutating", "code": "const s0 = { items: [], error: 'old' };\nconst s1 = watchlistReducer(s0, { type: 'add', company: '  Acme   Labs ' });\nassert.deepStrictEqual(s1, { items: [{ company: 'acme labs', pending: true }], error: null });\nassert.deepStrictEqual(s0, { items: [], error: 'old' });"},
                         {"name": "duplicate or blank add returns the same state", "code": "const s = { items: [{ company: 'acme', pending: false }], error: null };\nassert.strictEqual(watchlistReducer(s, { type: 'add', company: 'ACME' }), s);\nassert.strictEqual(watchlistReducer(s, { type: 'add', company: '   ' }), s);"},
                         {"name": "confirm clears pending", "code": "const s = { items: [{ company: 'acme', pending: true }], error: null };\nassert.deepStrictEqual(watchlistReducer(s, { type: 'confirm', company: 'Acme' }).items, [{ company: 'acme', pending: false }]);"},
                         {"name": "fail rolls back and reports", "code": "const s = { items: [{ company: 'zeta', pending: false }, { company: 'acme', pending: true }], error: null };\nassert.deepStrictEqual(watchlistReducer(s, { type: 'fail', company: 'acme', message: 'Server error' }), { items: [{ company: 'zeta', pending: false }], error: 'Server error' });"},
                         {"name": "remove and unknown actions", "code": "const s = { items: [{ company: 'acme', pending: false }, { company: 'zeta', pending: false }], error: null };\nassert.deepStrictEqual(watchlistReducer(s, { type: 'remove', company: 'Zeta' }).items, [{ company: 'acme', pending: false }]);\nassert.strictEqual(watchlistReducer(s, { type: 'noop' }), s);"},
                     ],
                     "solution": md("""
                        const norm = (c) => c.trim().split(/\\s+/).join(" ").toLowerCase();

                        function watchlistReducer(state, action) {
                          switch (action.type) {
                            case "add": {
                              const company = norm(action.company);
                              if (!company || state.items.some((i) => i.company === company)) return state;
                              return { items: [...state.items, { company, pending: true }], error: null };
                            }
                            case "confirm": {
                              const company = norm(action.company);
                              return { ...state, items: state.items.map((i) => (i.company === company ? { ...i, pending: false } : i)) };
                            }
                            case "fail": {
                              const company = norm(action.company);
                              return { items: state.items.filter((i) => !(i.company === company && i.pending)), error: action.message };
                            }
                            case "remove": {
                              const company = norm(action.company);
                              return { ...state, items: state.items.filter((i) => i.company !== company) };
                            }
                            default:
                              return state;
                          }
                        }
                     """),
                     "explain_md": "Every branch builds new arrays/objects (`[...]`, `map`, `filter`, spread), so React sees a new reference and the old state stays valid for rollback. Returning the SAME object when nothing changes lets React skip the re-render. The rollback only removes the item if it is still pending - a confirmed item must not disappear because of a late failure."},
                    {"id": "d74-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "You are reviewing a PR whose POST /api/watchlist handler calls the webhook sender synchronously for every matching job, with 3 retries and a 10-second timeout each. What is the right blocking comment?",
                     "options": ["nit: rename the variable", "issue (blocking): the request can hang for up to 30 s per job and fail on a slow webhook - enqueue a background task and return immediately", "praise: retries are great", "question: why not 5 retries?"], "answer": 1,
                     "explain_md": "Slow, failure-prone side effects do not belong on the request path: they tie up workers and turn a third-party outage into your outage. A background task (Celery) with retries keeps the API fast and isolates failures."},
                    {"id": "d74-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "Minute 120 of 150: the API and tests are done, the UI is half finished, there is no PR description. What is the best move?",
                     "options": ["Keep building the UI until it is perfect, even if you overrun by an hour", "Stop adding features: make the existing UI states work, run all suites, write Decisions/Not done/Time log, submit on time", "Delete the UI and submit only the backend without explanation", "Start a refactor to make the code prettier"], "answer": 1,
                     "explain_md": "Graders value a working, tested, well-explained subset delivered on time. The Not done section turns the missing parts into evidence of judgement instead of a silent gap."},
                ],
            },
        ],
    },
})
