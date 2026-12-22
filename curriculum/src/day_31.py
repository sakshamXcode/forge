"""Day 31 - Pipelines & schedules."""
from _build import md, write_day

write_day({
    "day": 31,
    "week": 5,
    "phase": 3,
    "kind": "learn",
    "title": "Pipelines & schedules",
    "tagline": "Every night, every source, and never the same job twice.",
    "summary_md": md("""
        Ingestion becomes a real pipeline: per source **fetch -> parse -> store** as a Celery chain, all sources in
        parallel as a chord, kicked off by beat at 02:30 UTC. Duplicates become impossible because every job carries a
        unique content hash enforced by Postgres. On the frontend, failures become recoverable with error boundaries
        and toasts.
        **Ship:** `stackscout/dedup.py`, the pipeline tasks + `nightly_ingest`, a beat schedule and `beat` service,
        `jobs.content_hash` UNIQUE via an Alembic migration, and a tested `ErrorFallback`.
    """),
    "minutes": {"learn": 65, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Celery canvas & beat",
            "minutes": 25,
            "why_md": md("""
                Real background work is rarely one task: it is fetch-then-parse-then-store, fan-out over many sources,
                and "every night at 02:30". Celery's canvas (chain, group, chord) and beat express that without cron
                scripts or tasks waiting on tasks. Tonight's mission turns yesterday's single task into StackScout's
                nightly pipeline.
            """),
            "body_md": md("""
                ### 1. Signatures: a task call you can pass around
                ```python
                sig = fetch_source.s("hn:latest")      # task + args, serialisable, NOT sent yet
                sig.delay()                            # now it is sent
                parse = parse_raw.s("hn:latest")       # a *partial*: one argument still missing
                ```
                In a chain, the parent's return value is **prepended** to the child's arguments: when
                `fetch_source` returns `raw`, the worker calls `parse_raw(raw, "hn:latest")`. That is why
                `parse_raw` takes `(raw, source)` in that order. Need a step that ignores its parent's result?
                Use an **immutable** signature: `notify.si("done")`.

                ### 2. chain, group, chord
                ```python
                from celery import chain, chord, group

                def per_source(spec: str):
                    return chain(fetch_source.s(spec), parse_raw.s(spec), store_jobs.s())
                    # same thing: fetch_source.s(spec) | parse_raw.s(spec) | store_jobs.s()

                def build_pipeline(sources: list[str]):
                    return chord(group(per_source(s) for s in sources), summarize_ingest.s())

                result = build_pipeline(["hn:latest", "greenhouse:vercel"]).apply_async()
                ```
                | Primitive | Runs | Next step receives |
                |---|---|---|
                | `chain(a, b, c)` | one after another | the previous result as first argument |
                | `group(a, b, c)` | in parallel | - (a `GroupResult` of all results) |
                | `chord(group, callback)` | group in parallel, then callback once | a **list** of the group's results |

                A chord needs a **result backend** (Redis is fine): the backend counts finished header tasks and fires
                the callback after the last one. If any header task fails, the callback does not run - so decide
                which failures are *expected* (one board returns 404) and handle them inside the task.

                ### 3. Never wait for a task inside a task
                ```python
                @shared_task
                def bad(spec):
                    raw = fetch_source.delay(spec).get()     # RuntimeError: Never call result.get() within a task!
                ```
                Celery refuses on purpose: with all worker processes blocked waiting for subtasks that need a free
                worker, the pool deadlocks. Express the dependency with a chain or chord callback instead.

                ### 4. Results travel through Redis
                Every return value in a chain is serialised into the result backend and then into the next message.
                Passing 2,000 postings between steps means megabytes of JSON per run. Fine for today's volumes;
                tomorrow raw posts move to MongoDB and you can pass references (source + ids) instead of payloads.

                ### 5. Beat: the scheduler
                ```python
                from celery.schedules import crontab

                celery_app.conf.beat_schedule = {
                    "nightly-ingest": {
                        "task": "stackscout.nightly_ingest",
                        "schedule": crontab(hour=2, minute=30),   # 02:30 every day, in celery_app.conf.timezone
                    },
                }
                ```
                ```powershell
                celery -A stackscout.worker:celery_app beat --loglevel=INFO          # the scheduler
                celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo   # Windows worker
                ```
                - Beat only **sends** messages at the right time; workers execute them.
                - Run **exactly one** beat process per schedule - two beats send every job twice. (Embedding beat in a
                  worker with `-B` is for local tinkering, never production.)
                - Beat stores last-run times in a `celerybeat-schedule` file in its working directory - add
                  `celerybeat-schedule*` to `.gitignore` (with a bind-mounted `backend/` it lands in your repo).

                ### 6. Rate limits and routing
                - `@shared_task(rate_limit="30/m")` is enforced **per worker instance**, not cluster-wide: three
                  workers may start 90 per minute. A true global limit needs shared state (a Redis token bucket, day 38).
                - Routing keeps slow network work away from quick jobs:
                ```python
                celery_app.conf.task_routes = {"stackscout.fetch_source": {"queue": "ingest"}}
                ```
                ```powershell
                celery -A stackscout.worker:celery_app worker -Q ingest,celery --pool=solo
                ```
                Route a task to a queue no worker consumes and it waits silently forever (`PENDING`) - the classic
                routing bug.

                ### Interview angle
                "Walk me through your nightly pipeline." Beat -> `nightly_ingest` -> chord of per-source chains ->
                summary callback. Then the follow-ups: one source down (handled inside `fetch_source`, others continue),
                a worker dying mid-run (late acks + idempotent `store_jobs`), re-running one source by hand
                (`build_pipeline(["lever:acme"]).apply_async()`).
            """),
            "key_points": [
                "A chain prepends the parent's result to the child's args; `.si()` ignores it",
                "chord = group in parallel + one callback that receives the list of results",
                "Chords need a result backend; one failing header task blocks the callback",
                "Never call `.get()` on a subtask inside a task - use chains/chords",
                "Exactly one beat process; it only sends, workers execute",
                "rate_limit is per worker instance; routed queues need a worker with `-Q`",
            ],
            "resources": [
                {"title": "Celery - Canvas: designing work-flows", "url": "https://docs.celeryq.dev/en/stable/userguide/canvas.html", "kind": "docs"},
                {"title": "Celery - Periodic tasks (beat, crontab)", "url": "https://docs.celeryq.dev/en/stable/userguide/periodic-tasks.html", "kind": "docs"},
                {"title": "Celery - Routing tasks", "url": "https://docs.celeryq.dev/en/stable/userguide/routing.html", "kind": "docs"},
                {"title": "Celery - Avoid launching synchronous subtasks", "url": "https://docs.celeryq.dev/en/stable/userguide/tasks.html#avoid-launching-synchronous-subtasks", "kind": "docs"},
            ],
            "videos": [
                {"title": "Painting on a Distributed Canvas: An Advanced Guide to Celery Workflows", "channel": "Next Day Video", "url": "https://www.youtube.com/watch?v=XoMu8vhdc-A", "watch": "The chain/group/chord sections and the pitfalls part."},
                {"title": "Python - Celery - Groups, Chains and Chords", "channel": "R3ap3rPy", "url": "https://www.youtube.com/watch?v=FAkxzuQLMB0", "watch": "Whole video - short, hands-on canvas demo."},
            ],
            "practice_md": md("""
                With a worker running (`--pool=solo`), open `python` in the venv and build
                `chain(add.s(2, 2), add.s(4))` with a throwaway `add` task: predict the result before printing
                `.apply_async().get(timeout=10)`. Then try `add.si(1, 1)` as the second step and explain the difference.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Error boundaries & toasts",
            "minutes": 20,
            "why_md": md("""
                Background work fails in the background: a source is down, a chunk was deleted by a deploy, an API
                returns 500. Users forgive failures they can understand and recover from - an error boundary keeps one
                broken widget from blanking the app, and a toast tells them the nightly run finished or why it did not.
            """),
            "body_md": md("""
                ### 1. What a boundary catches (and what it does not)
                | Caught | Not caught |
                |---|---|
                | errors thrown while **rendering** children (and in their lifecycle) | event handlers (`onClick`) |
                | errors thrown inside React 19 `startTransition` actions | `setTimeout`, promises resolved after render |
                | lazy-component import failures (`React.lazy`) | errors in the boundary itself, SSR |

                For an error from a handler or async code, hand it to the nearest boundary yourself:
                `const { showBoundary } = useErrorBoundary(); ... catch (e) { showBoundary(e); }`.

                ### 2. react-error-boundary (v6)
                ```tsx
                // frontend/src/components/ErrorFallback.tsx
                import { getErrorMessage, type FallbackProps } from "react-error-boundary";

                export default function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
                  return (
                    <div role="alert" className="m-6 rounded border border-red-300 bg-red-50 p-4">
                      <h2 className="font-semibold">Something went wrong</h2>
                      <pre className="whitespace-pre-wrap text-sm">{getErrorMessage(error) ?? "Unknown error"}</pre>
                      <button onClick={resetErrorBoundary} className="mt-2 underline">Try again</button>
                    </div>
                  );
                }
                ```
                In v6 `error` is typed `unknown` (anything can be thrown), so `error.message` does not type-check -
                `getErrorMessage()` handles it. Place the boundary **inside** the layout so the nav survives:
                ```tsx
                const { pathname } = useLocation();
                <ErrorBoundary FallbackComponent={ErrorFallback} resetKeys={[pathname]}>
                  <Suspense fallback={<PageSpinner />}><Outlet /></Suspense>
                </ErrorBoundary>
                ```
                Without `resetKeys`, the boundary keeps showing the fallback even after the user navigates away - its
                state outlives the route. Add smaller boundaries around risky widgets (charts) so one failure stays local.

                ### 3. With TanStack Query
                `useQuery({ ..., throwOnError: true })` (v5 name; `useErrorBoundary` in v4) rethrows query errors
                during render so the boundary shows them; `useSuspenseQuery` always does. To make "Try again"
                actually refetch, reset the failed queries too:
                ```tsx
                const { reset } = useQueryErrorResetBoundary();
                <ErrorBoundary onReset={reset} FallbackComponent={ErrorFallback}>...</ErrorBoundary>
                ```

                ### 4. Stale chunks after a deploy (day 29's lazy routes)
                An open tab requests `MePage-OLDHASH.js`, which the new deploy deleted. Vite fires a
                `vite:preloadError` event on `window` for failed dynamic imports:
                ```ts
                window.addEventListener("vite:preloadError", () => window.location.reload());
                ```
                Serve `index.html` with `Cache-Control: no-cache`, or the reload fetches the old HTML again.

                ### 5. Toasts with sonner
                ```tsx
                import { Toaster, toast } from "sonner";
                <Toaster richColors position="top-right" />            // once, in App or main.tsx

                toast.success(`Ingestion finished: ${result.new} new jobs`, { id: taskId });
                toast.error("Ingestion failed", {
                  id: taskId,
                  description: status.error ?? undefined,
                  action: { label: "Retry", onClick: () => start.mutate(sources) },
                });
                toast.promise(saveSource(values), { loading: "Saving...", success: "Saved", error: (e) => getErrorMessage(e) ?? "Failed" });
                ```
                - Toasts are for **transient, non-blocking** news (a mutation result, a background task finished);
                  boundaries are for "this part of the page cannot render".
                - Fire on **state transitions**, not on every render or poll - passing the same `id` updates one toast
                  instead of stacking ten.
                - Toasts disappear; never put the only copy of important information in one. sonner announces them
                  through a live region, so keep the text short.

                ### Interview angle
                "How do you handle errors in a React app?" Layer it: route-level boundary with reset keys, widget
                boundaries, query errors surfaced via `throwOnError` or inline states, toasts for background results,
                `vite:preloadError` for deploys, and `onError` logging to your error tracker (day 68).
            """),
            "key_points": [
                "Boundaries catch render-time errors, not handlers or async callbacks (use showBoundary for those)",
                "v6: `error` is unknown - use getErrorMessage(error)",
                "Put the boundary inside the layout with `resetKeys={[pathname]}`",
                "`throwOnError` (v5) + `useQueryErrorResetBoundary().reset` makes Try again refetch",
                "`vite:preloadError` -> reload handles deleted chunks after deploys",
                "Toast on state transitions with a stable id; never only-in-a-toast information",
            ],
            "resources": [
                {"title": "react.dev - Catching rendering errors with an error boundary", "url": "https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary", "kind": "docs"},
                {"title": "react-error-boundary (GitHub README)", "url": "https://github.com/bvaughn/react-error-boundary", "kind": "docs"},
                {"title": "TanStack Query - QueryErrorResetBoundary", "url": "https://tanstack.com/query/latest/docs/framework/react/reference/QueryErrorResetBoundary", "kind": "docs"},
                {"title": "Sonner - toast component docs", "url": "https://sonner.emilkowal.ski/", "kind": "docs"},
                {"title": "Vite - Load error handling (vite:preloadError)", "url": "https://vite.dev/guide/build#load-error-handling", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn React Error Boundaries In 7 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=_FuDMEgIy7I", "watch": "Whole video - what boundaries catch and the react-error-boundary API."},
                {"title": "The Only Right Way To Handle Errors in React - No More Error Boundaries", "channel": "CoderOne", "url": "https://www.youtube.com/watch?v=0LpLxEUephc", "watch": "Compares state-based handling, plain boundaries and react-error-boundary; watch the library part."},
            ],
            "practice_md": md("""
                Add a temporary `<Bomb />` component that throws during render to one page. Confirm the nav stays
                visible, the fallback shows the message, navigating away resets it (thanks to `resetKeys`), and that
                throwing inside an `onClick` does **not** reach the boundary until you route it through `showBoundary`.
                Remove the bomb.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Idempotency & retries",
            "minutes": 20,
            "why_md": md("""
                Yesterday you learned that queues deliver at least once; today you make that safe. Idempotency keys,
                content hashes and disciplined retries are what let StackScout re-run a crashed pipeline, retry a flaky
                job board and receive the same posting from two sources without a single duplicate row.
            """),
            "body_md": md("""
                ### 1. Idempotent = safe to repeat
                Doing it twice has the same effect as doing it once. HTTP defines `GET`, `PUT` and `DELETE` as
                idempotent; `POST` is not - which is why payment APIs accept an **`Idempotency-Key`** header:
                ```text
                client  POST /api/exports   Idempotency-Key: 6f1c...   -> server stores (key, user, request hash, response)
                retry   POST /api/exports   Idempotency-Key: 6f1c...   -> server returns the stored response, no second export
                ```
                Server side: a table with `UNIQUE(user_id, key)`. Insert the key first (the unique constraint decides
                who wins a race), do the work, save the response; a replay returns it; the same key with a
                different body is a 409/422.

                ### 2. Content hashing for dedup
                Job posts have no global id: the same role appears on HN and Greenhouse, or is re-posted with a new id.
                Hash a **canonical form** of the fields that define "the same job":
                ```python
                import hashlib
                from stackscout.text import normalize

                def content_hash(job: dict) -> str:
                    canonical = "\\n".join(normalize(job.get(k) or "") for k in ("company", "title", "text"))
                    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()    # 64 hex chars
                ```
                Rules that matter:
                - Canonicalise first (case, whitespace) and **leave out volatile fields** - ids, fetch time,
                  "posted 3 days ago", tracking query strings - or every fetch looks new.
                - The **unique constraint** is the guarantee; a "does it exist?" query first is only an optimisation
                  (two workers can pass the check at the same moment).
                - Changing the canonical form later changes every hash - that is a data migration, plan it.

                ### 3. Insert-or-ignore
                ```python
                from sqlalchemy.dialects.postgresql import insert

                stmt = insert(Job).values(rows).on_conflict_do_nothing(index_elements=["content_hash"])
                session.execute(stmt)
                ```
                Portable alternative (works on the SQLite test DB too): pre-filter known hashes with one
                `select(Job.content_hash).where(Job.content_hash.in_(hashes))`, insert each remaining row inside
                `session.begin_nested()` and count an `IntegrityError` as a duplicate.

                ### 4. Retry only what can succeed later
                | Retry with backoff | Never retry |
                |---|---|
                | timeouts, connection resets | 400 / 422 validation errors |
                | 429 (honour `Retry-After`) | 401 / 403 auth errors |
                | 502 / 503 / 504 | 404 for a board that no longer exists |

                **Exponential backoff with full jitter** (AWS's recommendation) spreads retries out so a thousand
                clients do not hit a recovering service in the same second:
                ```python
                import random

                def full_jitter(attempt: int, base: float = 1.0, cap: float = 30.0) -> float:
                    return random.uniform(0, min(cap, base * 2 ** attempt))
                ```
                Celery's `retry_backoff=True, retry_jitter=True` does exactly this (cap: `retry_backoff_max`, 600 s).
                Always cap the number of attempts.

                ### 5. Poison messages
                A message that fails every time (malformed data, a bug) burns retries forever unless you park it. After
                `max_retries`, record task name, args and traceback somewhere a human looks (a `failed_tasks` table, an
                alert), and make the rest of the pipeline continue without it.

                ### Interview angle
                "How do you prevent duplicate side effects when retries happen?" Natural keys or content hashes behind
                unique constraints, insert-or-ignore/upserts, idempotency keys for client-facing POSTs, retries only
                for transient errors with capped, jittered backoff, and a parking lot for poison messages.
            """),
            "key_points": [
                "Idempotent = repeating has no extra effect; POST needs an Idempotency-Key to get there",
                "Hash a canonical form of identity fields; exclude volatile fields",
                "The unique constraint is the guarantee; pre-checks are optimisations",
                "ON CONFLICT DO NOTHING / savepoint + IntegrityError for insert-or-ignore",
                "Retry transient errors only, with capped exponential backoff and full jitter",
                "Park poison messages after max retries; never retry forever",
            ],
            "resources": [
                {"title": "AWS Architecture Blog - Exponential Backoff And Jitter", "url": "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/", "kind": "article"},
                {"title": "AWS Builders' Library - Making retries safe with idempotent APIs", "url": "https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/", "kind": "article"},
                {"title": "Stripe API - Idempotent requests", "url": "https://docs.stripe.com/api/idempotent_requests", "kind": "docs"},
                {"title": "SQLAlchemy - PostgreSQL INSERT ... ON CONFLICT", "url": "https://docs.sqlalchemy.org/en/20/dialects/postgresql.html#insert-on-conflict-upsert", "kind": "docs"},
            ],
            "videos": [
                {"title": "What Is Idempotency? Idempotency Keys, Deduplication & Retries Explained", "channel": "The Right Trade-off", "url": "https://www.youtube.com/watch?v=jfHBrweuKRA", "watch": "Whole video - keys, dedup and safe retries in one story."},
                {"title": "Retry Logic Done Right: Exponential Backoff + Jitter", "channel": "SystemDR - Scalable System Design ", "url": "https://www.youtube.com/watch?v=zq97PFCftNA", "watch": "Whole video - why jitter matters."},
            ],
            "practice_md": md("""
                In a Python shell, hash two versions of the same posting (extra spaces, different case, a different
                `id` and `fetched_at`) with your `content_hash` - they must match. Then change one word of the text and
                confirm the hash changes. Finally print `[round(full_jitter(a), 2) for a in range(8)]` three times and
                look at the spread.
            """),
        },
    ],
    "mission": {
        "title": "Nightly ingestion pipeline",
        "goal_md": md("""
            Turn ingestion into a scheduled pipeline: for every configured source a chain
            `fetch_source -> parse_raw -> store_jobs`, all sources in parallel as a chord ending in `summarize_ingest`,
            started by beat every night at 02:30 UTC. Every job gets a `content_hash` that Postgres enforces as UNIQUE,
            so re-runs and cross-posted jobs never create duplicates. The frontend gets a route-level error boundary and
            toasts for ingestion results.
        """),
        "steps": [
            {"title": "content_hash in backend/stackscout/dedup.py", "detail_md": md("""
                ```python
                def content_hash(job: dict) -> str: ...
                ```
                sha256 hex of `"\\n".join(normalize(job.get(k) or "") for k in ("company", "title", "text"))` using
                `normalize` from day 1. Same posting with different spacing/case -> same hash; any word changed in the
                text -> different hash; missing fields behave like empty strings.
            """)},
            {"title": "Model + three-step migration", "detail_md": md("""
                In `db/models.py` add `content_hash: Mapped[str] = mapped_column(String(64), unique=True)` to `Job`.
                Then `alembic revision -m "jobs content_hash unique"` and write `upgrade()` by hand:
                1. `op.add_column("jobs", sa.Column("content_hash", sa.String(64), nullable=True))`
                2. backfill with `conn = op.get_bind()`: select `id, company, title, text`, compute each hash with a
                   **copy** of the hash function pasted into the migration (migrations must not change when app code
                   does), keep the first row per hash and delete the others - delete or re-point their `job_skills`/saved
                   rows first or the foreign keys will stop you;
                3. `op.alter_column("jobs", "content_hash", nullable=False)` and
                   `op.create_unique_constraint("uq_jobs_content_hash", "jobs", ["content_hash"])`.
                `downgrade()` drops the constraint and the column. Run `alembic upgrade head` against the compose Postgres.
            """)},
            {"title": "The four pipeline tasks", "detail_md": md("""
                In `tasks/ingest.py` (keep yesterday's `ingest_source`):
                ```python
                @shared_task(bind=True, name="stackscout.fetch_source", autoretry_for=(httpx.TransportError,),
                             retry_backoff=True, retry_jitter=True, max_retries=5, rate_limit="30/m")
                def fetch_source(self, source: str) -> list[dict]: ...
                @shared_task(name="stackscout.parse_raw")
                def parse_raw(raw: list[dict], source: str) -> list[dict]: ...
                @shared_task(name="stackscout.store_jobs")
                def store_jobs(jobs: list[dict]) -> dict: ...
                @shared_task(name="stackscout.summarize_ingest")
                def summarize_ingest(results: list[dict]) -> dict: ...
                ```
                - `fetch_source` reuses the day-22 fetchers for one spec; a 5xx is retried (raise a retryable error), a
                  404 is logged and returns `[]` so one dead board cannot block the chord.
                - `parse_raw` returns dicts with at least `id, title, company, text, source, skills` (sorted list) and
                  `content_hash`.
                - `store_jobs` opens **its own** session (`with SessionLocal() as session:` - tasks never share
                  sessions), skips hashes already in the batch or the DB, inserts the rest (savepoint + `IntegrityError`
                  = duplicate) and returns `{"source", "new", "duplicates", "new_ids"}`. Make yesterday's `run_ingest`
                  store through the same function so manual runs dedupe too.
                - `summarize_ingest` sums the results into `{"sources", "new", "duplicates"}`, logs it, and when
                  `new > 0` calls `invalidate_prefix(get_redis(), "stackscout:v1:skills:")` (day 29).
            """)},
            {"title": "build_pipeline + nightly_ingest + beat", "detail_md": md("""
                ```python
                def build_pipeline(sources: list[str]):
                    return chord(group(chain(fetch_source.s(s), parse_raw.s(s), store_jobs.s()) for s in sources),
                                 summarize_ingest.s())

                @shared_task(name="stackscout.nightly_ingest")
                def nightly_ingest() -> str: ...   # apply the pipeline, return its id
                ```
                Sources come from a new setting `ingest_sources: str = "hn:latest"` (env `INGEST_SOURCES`,
                comma-separated, each validated with `parse_spec`). In `worker.py` add the `beat_schedule` entry
                `"nightly-ingest"` -> task `stackscout.nightly_ingest`, `crontab(hour=2, minute=30)` (timezone is
                already UTC). Add `celerybeat-schedule*` to `.gitignore`.
            """)},
            {"title": "Beat in compose", "detail_md": md("""
                ```yaml
                  beat:
                    <<: *backend
                    command: celery -A stackscout.worker:celery_app beat --loglevel=INFO
                    depends_on:
                      redis: { condition: service_healthy }
                ```
                Exactly one `beat` service - never scale it. Locally on Windows you can run the same command in a third
                terminal next to the worker (`--pool=solo`).
            """)},
            {"title": "Tests: backend/tests/test_pipeline.py", "detail_md": md("""
                Using yesterday's eager fixture and your SQLite test session (monkeypatch the task module's session
                factory to it), cover:
                1. `content_hash` equal for spacing/case variants, different for a changed word, 64 hex chars;
                2. `store_jobs` twice with the same batch -> second call `new == 0`; a batch containing the same job twice
                   stores it once;
                3. `build_pipeline(["hn:latest", "greenhouse:acme"]).apply_async().get()` with `fetch_source`'s fetchers
                   monkeypatched -> the expected `{"sources", "new", "duplicates"}`, and a second run reports `new == 0`;
                4. the beat entry: `celery_app.conf.beat_schedule["nightly-ingest"]["task"] == "stackscout.nightly_ingest"`
                   and its crontab has `hour == {2}` and `minute == {30}`.
                ```powershell
                python -m pytest -q tests/test_pipeline.py
                ```
            """)},
            {"title": "Error boundary + toasts", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm install react-error-boundary sonner
                ```
                - `frontend/src/components/ErrorFallback.tsx`: default export rendering `role="alert"`, the message via
                  `getErrorMessage(error)` and a "Try again" button calling `resetErrorBoundary`.
                - Wrap the layout's `<Outlet />` in `<ErrorBoundary FallbackComponent={ErrorFallback} resetKeys={[pathname]}>`;
                  add the `vite:preloadError` reload listener in `main.tsx`.
                - Mount `<Toaster />` once; in `IngestPanel` toast success/failure **when the task state becomes
                  terminal** (stable `id: taskId`).
                - `frontend/src/components/ErrorFallback.test.tsx`: render a component that throws while a flag is true
                  inside `<ErrorBoundary FallbackComponent={ErrorFallback}>`, assert the alert shows the message, flip
                  the flag, click "Try again" (`fireEvent.click`) and assert the child renders. Silence the expected
                  console noise with `vi.spyOn(console, "error").mockImplementation(() => {})`.
            """)},
            {"title": "Run it twice, commit", "detail_md": md("""
                With worker (`--pool=solo`) and beat running, trigger a run without waiting for 02:30:
                ```powershell
                python -c "from stackscout.tasks.ingest import nightly_ingest; print(nightly_ingest.delay().get(timeout=600))"
                ```
                Run it again: the summary must show `new: 0`. Then:
                ```bash
                git add -A
                git commit -m "feat(pipeline): nightly chord + beat, content-hash dedup, error boundary (day 31)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/dedup.py`** - `content_hash(job: dict) -> str`: SHA-256 hex digest (64 chars) of
            `"\\n".join(normalize(job.get(k) or "") for k in ("company", "title", "text"))` encoded as UTF-8,
            with `normalize` from `stackscout.text`.

            **Database:** `jobs.content_hash` is `String(64)`, NOT NULL, with unique constraint `uq_jobs_content_hash`,
            added by an Alembic revision (add nullable -> backfill + dedupe -> not null + unique).

            **`backend/stackscout/tasks/ingest.py`** (task names in quotes)
            - `fetch_source(source: str) -> list[dict]` - `"stackscout.fetch_source"`; retries transient errors with
              backoff + jitter (max 5); returns `[]` for permanent 4xx such as 404; `rate_limit="30/m"`.
            - `parse_raw(raw: list[dict], source: str) -> list[dict]` - `"stackscout.parse_raw"`; every item has at least
              `id, title, company, text, source, skills` (sorted list) and `content_hash`.
            - `store_jobs(jobs: list[dict]) -> dict` - `"stackscout.store_jobs"`; returns
              `{"source": str, "new": int, "duplicates": int, "new_ids": list[str]}`; deduplicates within the batch and
              against the database; uses its own session.
            - `summarize_ingest(results: list[dict]) -> dict` - `"stackscout.summarize_ingest"`; returns
              `{"sources": int, "new": int, "duplicates": int}`; invalidates `stackscout:v1:skills:` when `new > 0`.
            - `build_pipeline(sources: list[str])` returns
              `chord(group(chain(fetch_source.s(s), parse_raw.s(s), store_jobs.s()) for s in sources), summarize_ingest.s())`.
            - `nightly_ingest() -> str` - `"stackscout.nightly_ingest"`; reads `Settings.ingest_sources`, applies the
              pipeline, returns its id.

            **Config:** `Settings.ingest_sources: str = "hn:latest"` (env `INGEST_SOURCES`, comma-separated specs).
            `celery_app.conf.beat_schedule["nightly-ingest"] = {"task": "stackscout.nightly_ingest", "schedule": crontab(hour=2, minute=30)}`.

            **compose.yaml:** one `beat` service running `celery -A stackscout.worker:celery_app beat --loglevel=INFO`.

            **Frontend:** `frontend/src/components/ErrorFallback.tsx` (default export, `role="alert"`, message +
            "Try again"), used by a route-level `ErrorBoundary` with `resetKeys={[pathname]}`;
            `frontend/src/components/ErrorFallback.test.tsx`; sonner `<Toaster />` mounted once.

            **Tests:** `backend/tests/test_pipeline.py` (eager Celery + SQLite, no broker).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "dedup module, pipeline tests and ErrorFallback files exist", "required": True,
             "paths": ["backend/stackscout/dedup.py", "backend/tests/test_pipeline.py",
                       "frontend/src/components/ErrorFallback.tsx", "frontend/src/components/ErrorFallback.test.tsx"]},
            {"id": "beat-schedule", "type": "grep", "label": "worker.py configures the nightly beat schedule", "required": True,
             "path": "backend/stackscout/worker.py", "pattern": "beat_schedule[\\s\\S]*crontab\\("},
            {"id": "chord", "type": "grep", "label": "tasks/ingest.py builds the pipeline with a chord", "required": True,
             "path": "backend/stackscout/tasks/ingest.py", "pattern": "chord\\("},
            {"id": "model-hash", "type": "grep", "label": "Job model has a content_hash column", "required": True,
             "path": "backend/stackscout/db/models.py", "pattern": "content_hash"},
            {"id": "compose-beat", "type": "grep", "label": "compose.yaml defines a beat service", "required": True,
             "path": "compose.yaml", "pattern": "^\\s+beat:\\s*$"},
            {"id": "tests", "type": "command", "label": "Your pipeline tests pass (eager, SQLite)", "required": True,
             "cmd": "python -m pytest -q tests/test_pipeline.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "Frontend tests pass", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: pipeline, dedup and error handling", "required": True,
             "criteria": [
                 "content_hash hashes the normalised company/title/text only (no ids, timestamps or URLs) and jobs.content_hash is NOT NULL + UNIQUE through an Alembic revision that adds, backfills/dedupes, then constrains.",
                 "build_pipeline is a chord of per-source chains (fetch_source -> parse_raw -> store_jobs) with summarize_ingest as callback; no task calls .get() on another task.",
                 "store_jobs is idempotent: it uses its own session, dedupes within the batch and against the DB, treats IntegrityError as a duplicate and returns new/duplicates/new_ids; running the pipeline twice stores nothing new.",
                 "fetch_source retries only transient failures (timeouts, 5xx) with backoff + jitter and a cap, and turns permanent 4xx into an empty result with a warning so one dead source cannot block the chord.",
                 "beat_schedule runs stackscout.nightly_ingest at 02:30 UTC, compose has exactly one beat service, and celerybeat-schedule files are git-ignored.",
                 "The layout's ErrorBoundary uses ErrorFallback with resetKeys on the pathname, and toasts fire once per terminal ingestion state (stable id), with a passing ErrorFallback test.",
             ]},
            {"id": "pipeline-run", "type": "manual", "label": "Ran worker (Windows: --pool=solo) + beat, triggered nightly_ingest twice - the second summary showed new: 0; alembic upgrade head applied on Postgres", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Route fetch_source to an `ingest` queue (`task_routes`) and run a worker with `-Q ingest,celery`; show in the worker log which queue served it.",
            "Record failed tasks (name, args, traceback, time) from the `task_failure` signal into a failed_tasks table - your dead-letter list.",
            "Add `POST /api/ingest/sources/{spec}/rerun` (admin) that runs build_pipeline for one source.",
            "Use Postgres `insert(...).on_conflict_do_nothing(index_elements=['content_hash'])` in production and keep the portable path for SQLite tests.",
        ],
        "commit_message": "feat(pipeline): nightly chord + beat, content-hash dedup, error boundary (day 31)",
        "demo_md": md("""
            ```text
            > python -c "from stackscout.tasks.ingest import nightly_ingest; print(nightly_ingest.delay().get(timeout=600))"
            7f6d1c2e-...                      # beat would do this at 02:30 UTC
            worker: Task stackscout.summarize_ingest[...] succeeded: {'sources': 3, 'new': 412, 'duplicates': 17}
            > (run again)
            worker: Task stackscout.summarize_ingest[...] succeeded: {'sources': 3, 'new': 0, 'duplicates': 429}
            ```
            In the UI a toast says "Ingestion finished: 412 new jobs"; a crashing page shows the fallback while the nav
            keeps working.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d31-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "`chain(a.s(1), b.s(2)).apply_async()` - `a` returns `10`. Which arguments does `b` receive?",
                     "options": ["(2,)", "(2, 10)", "(10, 2)", "(10,)"], "answer": 2,
                     "explain_md": "A chain prepends the parent's result to the child's arguments, so `b(10, 2)`. That is why `parse_raw(raw, source)` takes the raw data first. Use `b.si(2)` if `b` should ignore the parent's result."},
                    {"id": "d31-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "Which canvas primitive runs tasks in parallel and then calls **one** callback with the list of their results?",
                     "options": ["chain", "group", "chord", "starmap"], "answer": 2,
                     "explain_md": "A chord is a group (the header) plus a callback (the body) that receives the list of header results. A plain group runs in parallel but has no callback; a chain is sequential."},
                    {"id": "d31-e3", "type": "fill", "topic": "python",
                     "prompt_md": "How many `celery beat` processes should run for one schedule?",
                     "answers": ["1", "one", "exactly one", "exactly 1", "single", "a single one"], "match": "ci",
                     "explain_md": "Exactly one. Beat is the clock that sends scheduled messages; two beats send every scheduled task twice. Scale workers, never beat."},
                    {"id": "d31-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "Which of these errors does a React error boundary catch?",
                     "options": ["An error thrown in an onClick handler", "An error thrown while a child component renders", "An error thrown inside a setTimeout callback", "A rejected promise in a useEffect that nobody awaits"], "answer": 1,
                     "explain_md": "Boundaries catch errors thrown during rendering (and lifecycle) of their subtree. Handler and async errors happen outside rendering - pass them to the boundary with `showBoundary(error)` from `useErrorBoundary`."},
                    {"id": "d31-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which HTTP method is **not** idempotent by definition?",
                     "options": ["GET", "PUT", "DELETE", "POST"], "answer": 3,
                     "explain_md": "Repeating a POST may create a second resource or charge twice. GET, PUT and DELETE are idempotent by spec. APIs make POST safe to retry with an `Idempotency-Key` header."},
                    {"id": "d31-e6", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that apply - which failures should a job-board fetch retry with backoff?",
                     "options": ["503 Service Unavailable", "A connection timeout", "429 Too Many Requests", "404 Not Found for a board that was deleted", "400 Bad Request"], "answers": [0, 1, 2],
                     "explain_md": "Transient conditions (503, timeouts, 429 - honouring Retry-After) may succeed later. A 404 for a deleted board or a 400 for a bad request will fail identically every time; retrying only burns workers and quota."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d31-m1", "type": "output", "topic": "mission",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import hashlib

                        def norm(s):
                            return " ".join(s.lower().split())

                        def h(job):
                            canonical = "\\n".join(norm(job.get(k) or "") for k in ("company", "title", "text"))
                            return hashlib.sha256(canonical.encode()).hexdigest()[:8]

                        a = {"company": "Acme", "title": "Python Dev", "text": "FastAPI"}
                        b = {"company": " ACME ", "title": "python   dev", "text": "FastAPI\\n"}
                        c = {"company": "Acme", "title": "Python Dev", "text": "FastAPI", "posted": "2 days ago"}
                        print(h(a) == h(b), h(a) == h(c), len(h({})))
                        ```
                     """),
                     "answers": ["True True 8"],
                     "explain_md": "Normalising case and whitespace makes `a` and `b` identical, and `c`'s extra volatile field is never hashed, so all three are 'the same job'. `h({})` hashes three empty strings joined by newlines - still a valid digest, sliced to 8 characters here."},
                    {"id": "d31-m2", "type": "mcq", "topic": "python",
                     "prompt_md": "To silence `RuntimeError: Never call result.get() within a task!`, a teammate wrote `raw = fetch_source.delay(s).get(disable_sync_subtasks=False)` inside a task. At 02:30 with 4 worker processes, the whole cluster hangs. Why?",
                     "options": ["Redis cannot store results that quickly", "Every worker process blocks waiting for a subtask that sits in the queue because no process is free to run it - pool starvation deadlock", "get() needs a timeout argument to work at all", "Beat sent the task to a different queue"], "answer": 1,
                     "explain_md": "Synchronous subtasks occupy the very workers their subtasks need. Once all processes wait, nothing runs. Celery's guard exists for this reason; express the dependency with a chain or chord callback instead."},
                    {"id": "d31-m3", "type": "mcq", "topic": "python",
                     "prompt_md": "`fetch_source` has `rate_limit=\"10/m\"`. You run 3 worker containers, each with `--concurrency=2`. What is the maximum rate at which fetch_source tasks can start across the cluster?",
                     "options": ["10 per minute", "20 per minute", "30 per minute", "60 per minute"], "answer": 2,
                     "explain_md": "Celery rate limits are enforced per worker instance (node), not cluster-wide and not per process: 3 workers x 10 = 30 per minute. A real global limit needs shared state such as a Redis token bucket."},
                    {"id": "d31-m4", "type": "mcq", "topic": "react",
                     "prompt_md": "The layout wraps `<Outlet />` in `<ErrorBoundary FallbackComponent={ErrorFallback}>` with no other props. A job page crashes while rendering; the user then clicks \"Jobs\" in the (still visible) nav. What happens?",
                     "options": ["The jobs page renders because the route changed", "The fallback stays on screen - the boundary keeps its error state until it is reset; add resetKeys={[pathname]}", "React reloads the whole page", "The nav disappears too"], "answer": 1,
                     "explain_md": "The boundary lives in the layout, which survives navigation, so its `didCatch` state survives too. `resetKeys={[pathname]}` resets it whenever the path changes (or call `resetErrorBoundary`)."},
                    {"id": "d31-m5", "type": "output", "topic": "stack",
                     "prompt_md": md("""
                        Full-jitter backoff draws a random delay between 0 and `min(cap, base * 2 ** attempt)`.
                        What does this print (the upper bounds)?

                        ```python
                        def max_delay(attempt, base=1, cap=30):
                            return min(cap, base * 2 ** attempt)

                        print([max_delay(a) for a in range(7)])
                        print(max_delay(3, base=0.5))
                        ```
                     """),
                     "answers": ["[1, 2, 4, 8, 16, 30, 30]\n4.0"],
                     "explain_md": "The bound doubles per attempt until the cap (2**5 = 32 is capped to 30). With `base=0.5`, attempt 3 gives `0.5 * 8 = 4.0` (a float because base is a float). Full jitter then picks uniformly in `[0, bound]`, which spreads synchronized clients apart."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d31-h1", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        Implement `dedupe_batch(existing, jobs)` - the core of `store_jobs`.

                        - `existing` is a set of content hashes already in the database; `jobs` is a list of dicts with a
                          `"content_hash"` key.
                        - Return `(to_insert, duplicates)`: the jobs to insert (first occurrence of each new hash, in input
                          order) and how many were skipped (already existing **or** repeated within the batch).
                        - Do not mutate `existing` or `jobs`.

                        `dedupe_batch({"h1"}, [{"id": "a", "content_hash": "h1"}, {"id": "c", "content_hash": "h3"}])`
                        -> `([{"id": "c", "content_hash": "h3"}], 1)`
                     """),
                     "starter": "def dedupe_batch(existing, jobs):\n    # your code here\n    return jobs, 0\n",
                     "tests": [
                         {"name": "all new", "code": "jobs = [{'id': 'a', 'content_hash': 'h1'}, {'id': 'b', 'content_hash': 'h2'}]\nassert dedupe_batch(set(), jobs) == (jobs, 0)"},
                         {"name": "repeated within the batch keeps the first", "code": "a = {'id': 'a', 'content_hash': 'h1'}\nb = {'id': 'b', 'content_hash': 'h1'}\nassert dedupe_batch(set(), [a, b]) == ([a], 1)"},
                         {"name": "already in the database", "code": "c = {'id': 'c', 'content_hash': 'h3'}\nassert dedupe_batch({'h1'}, [{'id': 'a', 'content_hash': 'h1'}, c]) == ([c], 1)"},
                         {"name": "inputs are not mutated", "code": "existing = {'h0'}\njobs = [{'id': 'a', 'content_hash': 'h1'}, {'id': 'b', 'content_hash': 'h1'}]\ndedupe_batch(existing, jobs)\nassert existing == {'h0'} and len(jobs) == 2"},
                     ],
                     "solution": "def dedupe_batch(existing, jobs):\n    seen = set()\n    to_insert = []\n    duplicates = 0\n    for job in jobs:\n        h = job[\"content_hash\"]\n        if h in existing or h in seen:\n            duplicates += 1\n            continue\n        seen.add(h)\n        to_insert.append(job)\n    return to_insert, duplicates\n",
                     "explain_md": "Track hashes seen in this batch in a separate set - adding them to `existing` would mutate the caller's data (a classic side-effect bug). Checking both sets catches cross-run and within-batch duplicates in one O(n) pass. In the real task the database's unique constraint stays the final guarantee for races between workers."},
                    {"id": "d31-h2", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Implement `full_jitter_delays(n, base=1.0, cap=30.0, rand=random.random)` returning the `n` retry
                        delays (attempts `0..n-1`) of exponential backoff with **full jitter**:
                        `delay_i = rand() * min(cap, base * 2 ** i)`, each rounded to 3 decimals. Call `rand` exactly once per
                        delay (tests inject a fake).

                        `full_jitter_delays(7, rand=lambda: 0.5)` -> `[0.5, 1.0, 2.0, 4.0, 8.0, 15.0, 15.0]`
                     """),
                     "starter": "import random\n\ndef full_jitter_delays(n, base=1.0, cap=30.0, rand=random.random):\n    # your code here\n    return []\n",
                     "tests": [
                         {"name": "half of each bound", "code": "assert full_jitter_delays(7, rand=lambda: 0.5) == [0.5, 1.0, 2.0, 4.0, 8.0, 15.0, 15.0]"},
                         {"name": "zero jitter", "code": "assert full_jitter_delays(3, rand=lambda: 0.0) == [0.0, 0.0, 0.0]"},
                         {"name": "custom base and cap", "code": "assert full_jitter_delays(4, base=0.25, cap=1.0, rand=lambda: 1.0) == [0.25, 0.5, 1.0, 1.0]"},
                         {"name": "rand called once per delay", "code": "calls = []\ndef fake():\n    calls.append(1)\n    return 0.1\nfull_jitter_delays(5, rand=fake)\nassert len(calls) == 5\nassert full_jitter_delays(0) == []"},
                     ],
                     "solution": "import random\n\ndef full_jitter_delays(n, base=1.0, cap=30.0, rand=random.random):\n    return [round(rand() * min(cap, base * 2 ** i), 3) for i in range(n)]\n",
                     "explain_md": "Compute the capped exponential bound first, then scale it by a uniform random factor - that is 'full jitter', which spreads clients across the whole window instead of clustering them at the bound. Injecting `rand` makes randomized code deterministic in tests; the same trick (injecting a clock or RNG) keeps retry logic testable in production code."},
                    {"id": "d31-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        react-error-boundary resets when `resetKeys` change. Implement its comparison,
                        `hasArrayChanged(a = [], b = [])`: `true` if the lengths differ or any position differs according to
                        `Object.is`, otherwise `false`. Both arguments may be `undefined`.

                        `hasArrayChanged(["/jobs"], ["/jobs"])` -> `false`; `hasArrayChanged([0], [-0])` -> `true`
                     """),
                     "starter": "function hasArrayChanged(a = [], b = []) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "same keys", "code": "assert.strictEqual(hasArrayChanged(['/jobs'], ['/jobs']), false);"},
                         {"name": "length or value change", "code": "assert.strictEqual(hasArrayChanged(['/a'], ['/a', 1]), true);\nassert.strictEqual(hasArrayChanged(['/a', 1], ['/a', 2]), true);"},
                         {"name": "Object.is semantics", "code": "assert.strictEqual(hasArrayChanged([NaN], [NaN]), false);\nassert.strictEqual(hasArrayChanged([0], [-0]), true);"},
                         {"name": "undefined arguments", "code": "assert.strictEqual(hasArrayChanged(undefined, undefined), false);\nassert.strictEqual(hasArrayChanged(undefined, ['/a']), true);"},
                     ],
                     "solution": "function hasArrayChanged(a = [], b = []) {\n  return a.length !== b.length || a.some((item, index) => !Object.is(item, b[index]));\n}\n",
                     "explain_md": "Default parameters turn `undefined` into `[]`. Comparing lengths first catches added/removed keys; `Object.is` is React's equality everywhere (state, deps, keys): unlike `===` it treats `NaN` as equal to itself and `0` as different from `-0`. Because comparison is by identity, pass primitives (a pathname, an id) as reset keys - a new object each render would reset the boundary on every render."},
                    {"id": "d31-h4", "type": "mcq", "topic": "mission",
                     "prompt_md": "Your nightly chord covers 12 sources. One company moved from Lever to Ashby, so its Lever board now returns 404 and `fetch_source` raises `HTTPStatusError`. Result: the summary callback never runs, the skills cache is never invalidated, and nobody notices. What is the best fix?",
                     "options": ["Wrap the chord in try/except inside nightly_ingest", "Handle permanent errors inside fetch_source: log a warning (and alert on repeats) and return [], while transient errors keep raising so autoretry handles them", "Set max_retries=100 on fetch_source", "Replace the chord with one long chain"], "answer": 1,
                     "explain_md": "A chord callback only runs when every header task succeeds. A 404 will never succeed, so retrying (option C) just delays the same failure, and a try/except around `apply_async()` cannot see a failure that happens later on a worker. Classify errors at the source: expected permanent failures become an empty, logged result; transient ones retry. A single chain would also stop at the first failure."},
                ],
            },
        ],
    },
})
