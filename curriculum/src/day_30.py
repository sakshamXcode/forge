"""Day 30 - Background jobs with Celery."""
from _build import md, write_day

write_day({
    "day": 30,
    "week": 5,
    "phase": 3,
    "kind": "learn",
    "title": "Background jobs with Celery",
    "tagline": "Never make a user wait on work they don't need to watch.",
    "summary_md": md("""
        Ingestion leaves the request/response cycle: the API enqueues a Celery task, a separate worker process does
        the slow work, and the UI polls for progress. You learn Celery's moving parts, what a message queue really
        guarantees (and what it does not), and honest progress UIs with TanStack Query.
        **Ship:** `backend/stackscout/worker.py`, the `ingest_source` task, `POST /api/ingest` + `GET /api/tasks/{id}`,
        a `worker` service in compose and a live progress bar.
    """),
    "minutes": {"learn": 65, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Celery basics",
            "minutes": 25,
            "why_md": md("""
                Every startup backend has work that is too slow, too flaky or too bursty for an HTTP request:
                scraping job boards, LLM calls, exports, emails. Celery with Redis is the most common Python answer
                (it is on your resume - interviewers will dig). Today the multi-source ingestion you wrote on day 22
                becomes a task that survives timeouts, retries itself and reports progress.
            """),
            "body_md": md("""
                ### 1. The moving parts
                ```text
                FastAPI  --delay()-->  broker (Redis db 1, a list per queue)  -->  worker process(es)
                   ^                                                                  |
                   +------ GET /api/tasks/{id} <---- result backend (Redis db 2) <----+  state, progress, result
                ```
                | Piece | Job | StackScout |
                |---|---|---|
                | Producer | serialises a message `{task name, args, id}` and pushes it | the API |
                | Broker | holds messages until a worker takes them | Redis `/1` |
                | Worker | imports your tasks, executes them, acknowledges messages | `celery ... worker` |
                | Result backend | stores state, progress meta and return values | Redis `/2` |

                ### 2. The app
                ```python
                # backend/stackscout/worker.py
                from celery import Celery
                from stackscout.config import get_settings     # your day-19 settings module

                settings = get_settings()
                celery_app = Celery(
                    "stackscout",
                    broker=settings.celery_broker_url,          # redis://localhost:6379/1
                    backend=settings.celery_result_backend,     # redis://localhost:6379/2
                    include=["stackscout.tasks.ingest"],        # modules the worker imports
                )
                celery_app.conf.update(
                    task_serializer="json", result_serializer="json", accept_content=["json"],
                    timezone="UTC", enable_utc=True,
                    task_track_started=True,        # report STARTED, not just PENDING
                    result_expires=24 * 3600,
                    task_acks_late=True, task_reject_on_worker_lost=True,   # see the stack lesson
                    worker_prefetch_multiplier=1,   # long tasks: take one at a time
                )
                celery_app.set_default()
                ```
                **Why `set_default()`:** `@shared_task` resolves the task against the *current* app, and the current
                app is thread-local. FastAPI runs `def` endpoints in a threadpool where no app is current, so without
                this line `ingest_source.delay()` silently uses Celery's fallback app - whose default broker is
                `amqp://guest@localhost:5672` - and fails with "connection refused" although Redis is fine.

                ### 3. Tasks
                ```python
                import httpx
                from celery import shared_task

                @shared_task(
                    bind=True,                               # gives you `self` (the task instance)
                    name="stackscout.ingest_source",         # stable name, independent of module paths
                    autoretry_for=(httpx.TransportError,),   # network blips -> retry automatically
                    retry_backoff=True, retry_jitter=True,   # 1 s, 2 s, 4 s ... randomised
                    max_retries=3,
                )
                def ingest_source(self, sources: list[str]) -> dict:
                    def report(done: int, total: int) -> None:
                        self.update_state(state="PROGRESS", meta={"done": done, "total": total})
                    return run_ingest(sources, on_progress=report)     # plain, testable function
                ```
                `ingest_source.delay(["hn:latest"])` is shorthand for `apply_async(args=[...])`; `apply_async` also
                takes `countdown=`, `eta=`, `queue=`. Manual retry with a delay: `raise self.retry(exc=exc, countdown=30)`.
                Arguments travel as JSON: pass ids and plain data, never ORM objects or open sessions.

                ### 4. States
                | State | Meaning |
                |---|---|
                | `PENDING` | waiting **or unknown** - a typo'd id is also PENDING |
                | `STARTED` | a worker picked it up (only with `task_track_started=True`) |
                | `PROGRESS` | custom state you set with `update_state(meta=...)` |
                | `RETRY` / `FAILURE` / `SUCCESS` / `REVOKED` | as named; results expire after `result_expires` |

                ```python
                from celery.result import AsyncResult
                res = AsyncResult(task_id, app=celery_app)
                res.state      # 'PROGRESS'
                res.info       # {'done': 40, 'total': 120} (meta) - or the exception on FAILURE
                ```

                ### 5. Run a worker on Windows
                ```powershell
                docker compose up -d redis
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo
                ```
                Celery's default **prefork** pool does not work on Windows: use `--pool=solo` (one task at a time) or
                `--pool=threads --concurrency=4`. In the Linux container (compose) prefork is fine. Workers do not
                auto-reload: **restart the worker after every code change** or you are debugging yesterday's code.

                ### 6. Test without a broker
                - Keep tasks thin; test `run_ingest(...)` as a normal function.
                - In `tests/conftest.py` set `CELERY_BROKER_URL=memory://` and `CELERY_RESULT_BACKEND=cache+memory://`
                  **before** importing the app, and a fixture that sets `task_always_eager=True`,
                  `task_eager_propagates=True`, `task_store_eager_result=True`.
                - Eager `.delay()` still round-trips arguments through the JSON serializer (a `set` argument raises
                  `EncodeError` in tests too); `.apply()` or calling the function directly skips that check.
                - Celery keeps one backend instance **per thread**: an eager result stored inside a TestClient request
                  is invisible to the next request. Test `GET /api/tasks/{id}` by monkeypatching `AsyncResult`.

                ### Interview angle
                "Why not FastAPI `BackgroundTasks`?" They run inside the web process after the response: lost on
                restart, no retries, no visibility, and they steal CPU from requests. Fine for a quick email; a
                two-minute ingestion needs a queue and separate workers you can scale and monitor.
            """),
            "key_points": [
                "Producer -> broker -> worker -> result backend; Redis can be both broker and backend (different DBs)",
                "`@shared_task(bind=True, name=...)` + `self.update_state(state='PROGRESS', meta=...)` for progress",
                "PENDING means waiting OR unknown id; enable task_track_started to see STARTED",
                "Call `celery_app.set_default()` so shared tasks resolve to your app in FastAPI's threadpool",
                "Windows: `--pool=solo` (or threads); restart the worker after code changes",
                "Pass JSON-friendly ids, not ORM objects; keep task bodies thin",
                "Tests: memory:// + cache+memory://, task_always_eager, monkeypatch AsyncResult for status endpoints",
            ],
            "resources": [
                {"title": "Celery - First steps with Celery", "url": "https://docs.celeryq.dev/en/stable/getting-started/first-steps-with-celery.html", "kind": "docs"},
                {"title": "Celery - Tasks (states, retries, update_state)", "url": "https://docs.celeryq.dev/en/stable/userguide/tasks.html", "kind": "docs"},
                {"title": "Celery - Using Redis as broker and backend", "url": "https://docs.celeryq.dev/en/stable/getting-started/backends-and-brokers/redis.html", "kind": "docs"},
                {"title": "Celery - Testing with Celery", "url": "https://docs.celeryq.dev/en/stable/userguide/testing.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Intro to Celery (Python): Development and Productionizing", "channel": "Nodematic Tutorials", "url": "https://www.youtube.com/watch?v=CytOAWprs1c", "watch": "Architecture, Redis as broker/backend, chaining and retries; the Kubernetes part is optional."},
                {"title": "Professional Task Queues in Python with Celery, RabbitMQ & Redis", "channel": "NeuralNine", "url": "https://www.youtube.com/watch?v=0gtdUkEzzn4", "watch": "The Redis setup and task-result parts; skip RabbitMQ unless curious."},
            ],
            "practice_md": md("""
                Start Redis and a worker (`--pool=solo`). In a second terminal open `python` in the venv,
                `from stackscout.tasks.ingest import ingest_source`, call `r = ingest_source.delay(["hn:latest"])` and
                print `r.state` every second until it is `SUCCESS`. Then print the state of `AsyncResult("nope", app=celery_app)`.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Progress UI: polling",
            "minutes": 20,
            "why_md": md("""
                A 202 Accepted with a task id is only half a feature: the user needs to see that something is happening,
                how far along it is, and when it is done or failed. Polling is the simplest reliable way to show that;
                tomorrow's error boundaries and day 34's SSE build on this exact panel.
            """),
            "body_md": md("""
                ### 1. Poll with TanStack Query v5
                ```ts
                // frontend/src/hooks/useTaskStatus.ts
                import { useQuery } from "@tanstack/react-query";
                import { apiFetch } from "../api/client";          // your day-15 fetch wrapper
                import { isTerminal, type TaskStatus } from "../lib/tasks";

                export function useTaskStatus(taskId: string | null) {
                  return useQuery({
                    queryKey: ["task", taskId],
                    queryFn: () => apiFetch<TaskStatus>(`/api/tasks/${taskId}`),
                    enabled: taskId !== null,
                    refetchInterval: (query) => (isTerminal(query.state.data?.state) ? false : 1000),
                  });
                }
                ```
                In v5 the `refetchInterval` callback receives the **query** (`query.state.data`), not `(data, query)`
                as in v4 - old tutorials will mislead you. Returning `false` stops the timer.
                `refetchIntervalInBackground` defaults to `false`, so polling pauses while the tab is hidden and resumes
                on focus - usually what you want.

                ### 2. Decide what "done" means in one place
                ```ts
                // frontend/src/lib/tasks.ts
                export type TaskState = "PENDING" | "STARTED" | "PROGRESS" | "RETRY" | "SUCCESS" | "FAILURE" | "REVOKED";
                const TERMINAL: ReadonlySet<TaskState> = new Set<TaskState>(["SUCCESS", "FAILURE", "REVOKED"]);
                export const isTerminal = (s: TaskState | undefined) => s !== undefined && TERMINAL.has(s);
                ```
                Forgetting `FAILURE` or `REVOKED` here is the classic "it polls forever" bug. Back off as the task
                drags on - the callback can read `query.state.dataUpdateCount` (1 s for the first polls, then 2 s, 4 s,
                capped), which keeps a hundred open dashboards from hammering your API.

                ### 3. A progress bar that tells the truth
                ```tsx
                const pct = status?.progress ? progressPercent(status.progress) : undefined;
                <progress value={pct} max={100} aria-label="Ingestion progress" className="w-full" />
                <p aria-live="polite">
                  {status?.state === "PROGRESS" ? `${status.progress?.done} / ${status.progress?.total} stored` : status?.state}
                </p>
                ```
                - Native `<progress>` has the `progressbar` role built in. Without a `value` it renders
                  **indeterminate** - right for `PENDING`/`STARTED` when you do not know the total yet.
                - Show real counts ("42 / 120 stored"), never a fake timer-driven bar.
                - An `aria-live="polite"` region announces state changes to screen readers without stealing focus.
                - Guard `total === 0` - `done / total` is `NaN`.

                ### 4. When it finishes
                ```ts
                const qc = useQueryClient();
                useEffect(() => {
                  if (status?.state === "SUCCESS") {
                    qc.invalidateQueries({ queryKey: ["jobs"] });
                    qc.invalidateQueries({ queryKey: ["skills"] });
                  }
                }, [status?.state, qc]);
                ```
                The new jobs appear without a reload; disable the "Run ingestion" button while a task is running.

                ### 5. Cancel
                - `celery_app.control.revoke(task_id)` broadcasts the id to workers: a task that has **not started**
                  is skipped. A running task keeps running. Revoked ids live in worker memory (lost on restart unless
                  you pass `--statedb`).
                - `revoke(task_id, terminate=True)` kills the **process** running the task - only the prefork,
                  eventlet and gevent pools implement it (`--pool=solo` and threads cannot), and Celery's own docs call
                  it a last resort for admins, never something to call from code.
                - The production pattern is **cooperative**: the API sets a flag, the task checks it between batches.
                ```python
                # API: POST /api/tasks/{task_id}/cancel
                r.set(f"cancel:{task_id}", "1", ex=3600)
                # task, between batches:
                if r.exists(f"cancel:{self.request.id}"):
                    return {"cancelled": True, "stored": stored}
                ```

                ### Interview angle
                "How would you show progress for a long job?" Polling with a backoff and a terminal-state check is
                simple, cache-friendly and survives proxies; SSE (day 34) pushes updates instead. Say when you would
                switch: many clients, sub-second freshness, or streaming tokens.
            """),
            "key_points": [
                "v5: `refetchInterval: (query) => isTerminal(query.state.data?.state) ? false : 1000`",
                "Define terminal states once - SUCCESS, FAILURE and REVOKED all stop polling",
                "`enabled: taskId !== null` - no polling until there is something to poll",
                "Native `<progress>` without value = indeterminate; add an aria-live status line",
                "Invalidate dependent queries when the task succeeds",
                "revoke skips queued tasks only; cooperative cancel flags stop running ones cleanly",
            ],
            "resources": [
                {"title": "TanStack Query - useQuery reference (refetchInterval)", "url": "https://tanstack.com/query/latest/docs/framework/react/reference/useQuery", "kind": "docs"},
                {"title": "TanStack Query - Important Defaults (when and why queries refetch)", "url": "https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults", "kind": "docs"},
                {"title": "MDN - <progress>: the Progress Indicator element", "url": "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/progress", "kind": "docs"},
                {"title": "Celery - Workers guide: revoking tasks", "url": "https://docs.celeryq.dev/en/stable/userguide/workers.html#revoking-tasks", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn React Query In 50 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=r8Dg0KVnfMA", "watch": "Skim the useQuery options part as a refresher; polling is just one more option."},
                {"title": "Polling an API using React Query - React Query tutorial part # 8", "channel": "NadyTheCoder", "url": "https://www.youtube.com/watch?v=Yt3aFl6-_no", "watch": "Whole video - older API: in v5 the refetchInterval callback receives the query object."},
            ],
            "practice_md": md("""
                Write `progressPercent({ done, total })` in `frontend/src/lib/tasks.ts` and a Vitest file next to it
                with four cases: 42/120 -> 35, 0/0 -> 0, `null` -> 0, 130/120 -> 100 (clamped). Run `npx vitest run`.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Message queues",
            "minutes": 20,
            "why_md": md("""
                "What happens if the worker crashes halfway through?" is one of the first follow-ups on any
                Celery/Redis resume bullet. The honest answer depends on acknowledgement timing, visibility timeouts and
                whether your tasks are idempotent - the vocabulary of every queue (Celery, SQS, RabbitMQ, Kafka).
            """),
            "body_md": md("""
                ### Why a queue at all
                - **Decoupling** - the API answers in 20 ms; ingestion takes two minutes somewhere else.
                - **Buffering** - a burst of 500 exports waits in line instead of melting the web servers.
                - **Retries and scaling** - failed work is retried; consumers scale independently of the API.

                ### Delivery guarantees
                | Guarantee | How it happens | Failure mode |
                |---|---|---|
                | At-most-once | ack **before** doing the work | crash mid-task = work lost |
                | At-least-once | ack **after** the work | crash after work, before ack = work done twice |
                | Exactly-once | not achievable end to end over a network | - |

                What teams build is *effectively-once*: **at-least-once delivery + idempotent consumers**. If running a
                task twice has the same effect as running it once, duplicates stop mattering.

                ### Acknowledgements in Celery
                - Default ("early ack"): the worker acks just **before** executing the task -> a crash mid-task loses it.
                - `task_acks_late=True`: ack **after** the task returns -> a crash means redelivery (at-least-once).
                - `task_reject_on_worker_lost=True`: if the child process is killed (OOM, `kill -9`), requeue the
                  message instead of acking it. Combined with a poison message this can loop - cap retries.
                - `worker_prefetch_multiplier=1`: a worker reserves one message at a time, so a long task does not hold
                  others hostage in its local buffer.

                ### The visibility timeout (Redis and SQS)
                Redis has no native acks; kombu emulates them by moving reserved messages to an "unacked" structure. If
                a message is not acked within `visibility_timeout` (**default 3600 s** for the Redis transport) it is
                restored to the queue and delivered **again**. Two consequences that bite in production:
                1. A task that runs longer than an hour is started a second time while the first is still running.
                2. A task scheduled with `countdown`/`eta` more than an hour ahead is held unacked by a worker - and
                   gets redelivered, so it runs twice.
                ```python
                celery_app.conf.broker_transport_options = {"visibility_timeout": 4 * 3600}
                ```
                Raise it above your longest task and longest ETA - and still make tasks idempotent.

                ### Idempotency in practice
                ```python
                # NOT idempotent: a redelivery inserts the same jobs again
                session.add_all(Job(**j) for j in jobs)

                # idempotent: a natural key + "do nothing on conflict"
                stmt = insert(Job).values(rows).on_conflict_do_nothing(index_elements=["content_hash"])
                ```
                Natural keys (source + external id, a content hash - tomorrow's mission), upserts, unique constraints,
                and "check state before acting" (`if export.status == "succeeded": return`) make retries safe.

                ### Dead letters and poison messages
                A message that fails every time (bad data, a bug) is a **poison message**. Retrying it forever wastes
                workers and can block a queue. Mature brokers park it after N attempts: RabbitMQ routes rejected
                messages to a **dead-letter exchange**; SQS has a **redrive policy** to a dead-letter queue. The Redis
                broker has neither - you build it: cap `max_retries`, and on final failure record the task name, args
                and traceback (a `failed_tasks` table or the `task_failure` signal) and alert a human.

                ### Interview angle
                "Can Celery guarantee exactly-once?" - No queue can over an unreliable network. Configure
                at-least-once (`acks_late`, sane visibility timeout), make every task idempotent, cap retries and
                dead-letter the rest. Then name one place where you implemented each piece.
            """),
            "key_points": [
                "At-least-once + idempotent consumers = effectively-once; true exactly-once does not exist end to end",
                "Celery acks on receipt by default; `task_acks_late=True` acks after success",
                "`task_reject_on_worker_lost=True` requeues when the worker process dies",
                "Redis visibility_timeout (default 1 h): longer tasks and far ETAs run twice",
                "Idempotency via natural keys, unique constraints, upserts and state checks",
                "Poison messages need max retries + a dead-letter place (DLX, SQS DLQ, or your own table)",
            ],
            "resources": [
                {"title": "Celery - Configuration: task_acks_late and friends", "url": "https://docs.celeryq.dev/en/stable/userguide/configuration.html#task-acks-late", "kind": "docs"},
                {"title": "Celery - Optimizing (prefetch limits, reserve one task at a time)", "url": "https://docs.celeryq.dev/en/stable/userguide/optimizing.html", "kind": "docs"},
                {"title": "RabbitMQ - Dead Letter Exchanges", "url": "https://www.rabbitmq.com/docs/dlx", "kind": "docs"},
                {"title": "Amazon SQS - Dead-letter queues", "url": "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "What is a Message Queue?", "channel": "IBM Technology", "url": "https://www.youtube.com/watch?v=xErwDaOc-Gs", "watch": "Whole video - producer, queue, consumer vocabulary."},
                {"title": "Handling Duplicate Messages (Idempotent Consumers)", "channel": "CodeOpinion", "url": "https://www.youtube.com/watch?v=xeBY8fCWfvU", "watch": "Whole video - why at-least-once forces idempotency and the patterns that deliver it."},
            ],
            "practice_md": md("""
                With a worker running (`--pool=solo`), start a long ingestion, then kill the worker window mid-task and
                start it again. With `task_acks_late=True` the task is redelivered (after the visibility timeout on
                Redis - temporarily set `broker_transport_options={"visibility_timeout": 60}` to see it within a minute).
                Did any job get stored twice? Write down why or why not - tomorrow's mission fixes it for good.
            """),
        },
    ],
    "mission": {
        "title": "Ingestion as a Celery task",
        "goal_md": md("""
            Move ingestion out of the HTTP request. `POST /api/ingest` enqueues `ingest_source`, a Celery worker runs
            it and reports progress, `GET /api/tasks/{task_id}` exposes the state, and an admin panel polls it into a
            live progress bar. Locally the worker runs with `--pool=solo`; in compose it is its own service.
        """),
        "steps": [
            {"title": "Install Celery and add settings", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pip install "celery[redis]"
                ```
                Add `celery` to your dependencies. In `Settings` add
                `celery_broker_url: str = "redis://localhost:6379/1"` and
                `celery_result_backend: str = "redis://localhost:6379/2"` (env `CELERY_BROKER_URL`,
                `CELERY_RESULT_BACKEND`). Separate DB numbers keep the cache (`/0`) flushable without touching queues.
            """)},
            {"title": "Create backend/stackscout/worker.py", "detail_md": md("""
                Define `celery_app = Celery("stackscout", broker=..., backend=..., include=["stackscout.tasks.ingest"])`,
                apply the conf from the lesson (json serializers, `timezone="UTC"`, `task_track_started=True`,
                `result_expires=86400`, `task_acks_late=True`, `task_reject_on_worker_lost=True`,
                `worker_prefetch_multiplier=1`) and finish with `celery_app.set_default()` - without it a sync FastAPI
                endpoint enqueues through Celery's fallback app and fails with "connection refused".
            """)},
            {"title": "Write the task package", "detail_md": md("""
                Create `backend/stackscout/tasks/__init__.py` (empty) and `backend/stackscout/tasks/ingest.py`:
                ```python
                def parse_spec(spec: str) -> tuple[str, str]: ...        # "greenhouse:vercel" -> ("greenhouse", "vercel")
                def run_ingest(sources: list[str], on_progress: Callable[[int, int], None] | None = None) -> dict: ...

                @shared_task(bind=True, name="stackscout.ingest_source", autoretry_for=(httpx.TransportError,),
                             retry_backoff=True, retry_jitter=True, max_retries=3)
                def ingest_source(self, sources: list[str]) -> dict: ...
                ```
                `parse_spec` raises `ValueError` unless the spec matches `^(hn|greenhouse|lever|ashby):[a-z0-9-]+$`.
                `run_ingest` validates every spec, fetches with your day-22 async code (`asyncio.run(...)` - a Celery
                task is synchronous), stores the records in batches (`batched()` from day 8) and calls
                `on_progress(done, total)` after each batch (once with `(0, total)` first). It returns
                `{"sources": len(sources), "fetched": n, "stored": m}`. The task only wires `self.update_state(state="PROGRESS",
                meta={"done": d, "total": t})` into `on_progress`.
            """)},
            {"title": "Run a real worker", "detail_md": md("""
                ```powershell
                docker compose up -d redis postgres
                celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo
                ```
                (`--pool=solo` because prefork does not run on Windows.) In another terminal:
                ```powershell
                python -c "from stackscout.tasks.ingest import ingest_source; r = ingest_source.delay(['hn:latest']); print(r.id)"
                ```
                The worker log shows `Task stackscout.ingest_source[...] received` and later `succeeded`.
            """)},
            {"title": "Add the API endpoints", "detail_md": md("""
                New router `backend/stackscout/api/routers/tasks.py`, included in `main.py`:
                - `POST /api/ingest` - body `{"sources": [...]}` (1-20 specs, each matching the regex above, else 422),
                  protected by your day-24 admin dependency; returns **202** `{"task_id": ...}` from `ingest_source.delay(...)`.
                - `GET /api/tasks/{task_id}` - `AsyncResult(task_id, app=celery_app)` mapped to
                  `{"task_id", "state", "progress", "result", "error"}`: `progress` = `{"done","total"}` only in `PROGRESS`,
                  `result` only on `SUCCESS`, `error` = `str(res.result)` on `FAILURE`; everything else `null`.
            """)},
            {"title": "Test it - no broker needed", "detail_md": md("""
                In `backend/tests/conftest.py` set `os.environ["CELERY_BROKER_URL"] = "memory://"` and
                `os.environ["CELERY_RESULT_BACKEND"] = "cache+memory://"` **before** anything imports `stackscout`, plus a
                `celery_eager` fixture (`task_always_eager`, `task_eager_propagates`, `task_store_eager_result` = True, reset
                afterwards). `backend/tests/test_ingest_tasks.py` must cover:
                1. `parse_spec` happy path and `ValueError`;
                2. `run_ingest` with fake fetch/store functions (monkeypatch) - returns counts, `on_progress` starts at `(0, total)` and ends at `(total, total)`;
                3. `ingest_source.delay(...)` under `celery_eager` returns the summary;
                4. `POST /api/ingest` -> 202 + task id (monkeypatch `ingest_source.delay`; override the admin dependency) and 422 for `"ftp:x"`;
                5. `GET /api/tasks/{id}` for PENDING, PROGRESS, SUCCESS and FAILURE by monkeypatching `AsyncResult` in the router module.
                ```powershell
                python -m pytest -q tests/test_ingest_tasks.py
                ```
            """)},
            {"title": "Add the worker to compose", "detail_md": md("""
                Give the worker the same build/image, volumes and env as `api` (a YAML anchor such as
                `x-backend: &backend` keeps them in sync - merges are shallow, so a service-level `environment:` replaces
                the anchor's whole map) plus `CELERY_BROKER_URL: redis://redis:6379/1` and
                `CELERY_RESULT_BACKEND: redis://redis:6379/2`:
                ```yaml
                  worker:
                    <<: *backend
                    command: celery -A stackscout.worker:celery_app worker --loglevel=INFO --concurrency=2
                    depends_on:
                      redis: { condition: service_healthy }
                      postgres: { condition: service_healthy }
                ```
                No `--pool=solo` here: the container is Linux, prefork works.
            """)},
            {"title": "Build the progress panel", "detail_md": md("""
                - `frontend/src/lib/tasks.ts`: `TaskState`, `TaskStatus` types, `isTerminal(state)` (SUCCESS, FAILURE,
                  REVOKED) and `progressPercent(progress)` (0 for null or total <= 0, rounded, clamped to 100) +
                  `frontend/src/lib/tasks.test.ts` (Vitest).
                - `frontend/src/hooks/useTaskStatus.ts`: `useTaskStatus(taskId: string | null)` with
                  `enabled: taskId !== null` and a `refetchInterval` **function** that returns `false` on terminal states.
                - `frontend/src/components/IngestPanel.tsx` on an admin route: a "Run ingestion" button (`useMutation`
                  -> POST), disabled while running; a `<progress>` (indeterminate until `progress` arrives); an
                  `aria-live` status line; on SUCCESS invalidate the jobs and skills queries; on FAILURE show the error.
            """)},
            {"title": "End to end, then commit", "detail_md": md("""
                Run API + worker (`--pool=solo`) + `npm run dev`, click "Run ingestion" and watch the bar reach 100%.
                ```bash
                cd C:/Users/you/StackScout
                git add -A
                git commit -m "feat(worker): celery ingestion task + task status API + progress panel (day 30)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **Config:** `Settings.celery_broker_url` (env `CELERY_BROKER_URL`, default `redis://localhost:6379/1`) and
            `Settings.celery_result_backend` (env `CELERY_RESULT_BACKEND`, default `redis://localhost:6379/2`).

            **`backend/stackscout/worker.py`** defines `celery_app = Celery("stackscout", broker=settings.celery_broker_url,
            backend=settings.celery_result_backend, include=["stackscout.tasks.ingest"])` with JSON serializers,
            `timezone="UTC"`, `task_track_started=True`, `result_expires=86400`, `task_acks_late=True`,
            `task_reject_on_worker_lost=True`, `worker_prefetch_multiplier=1`, and calls `celery_app.set_default()`.
            Worker command: `celery -A stackscout.worker:celery_app worker --loglevel=INFO` (+ `--pool=solo` on Windows).

            **`backend/stackscout/tasks/ingest.py`** (package `backend/stackscout/tasks/`)
            - `parse_spec(spec: str) -> tuple[str, str]` - spec `"<kind>:<slug>"` matching `^(hn|greenhouse|lever|ashby):[a-z0-9-]+$`, else `ValueError`.
            - `run_ingest(sources: list[str], on_progress: Callable[[int, int], None] | None = None) -> dict` - returns
              `{"sources": int, "fetched": int, "stored": int}`; calls `on_progress(0, total)` first and
              `on_progress(done, total)` after each stored batch.
            - `ingest_source(self, sources: list[str]) -> dict` - `@shared_task(bind=True, name="stackscout.ingest_source",
              autoretry_for=(httpx.TransportError,), retry_backoff=True, retry_jitter=True, max_retries=3)`; reports
              `update_state(state="PROGRESS", meta={"done": int, "total": int})`; returns the `run_ingest` summary.

            **API**
            - `POST /api/ingest` (admin only) body `{"sources": [spec, ...]}` (1-20 valid specs, else 422) -> **202** `{"task_id": str}`.
            - `GET /api/tasks/{task_id}` -> `{"task_id": str, "state": str, "progress": {"done": int, "total": int} | null,
              "result": object | null, "error": str | null}` (progress only in PROGRESS, result only on SUCCESS,
              error = `str(exception)` on FAILURE). Unknown ids report `PENDING`.

            **compose.yaml:** a `worker` service running the worker command with the api's image/env plus
            `CELERY_BROKER_URL=redis://redis:6379/1` and `CELERY_RESULT_BACKEND=redis://redis:6379/2`.

            **Frontend:** `frontend/src/lib/tasks.ts` exports `isTerminal(state)` and `progressPercent(progress)`
            (tested in `frontend/src/lib/tasks.test.ts`); `frontend/src/hooks/useTaskStatus.ts` exports
            `useTaskStatus(taskId: string | null)`; `frontend/src/components/IngestPanel.tsx` renders the button,
            `<progress>` and status text.

            **Tests:** `backend/tests/test_ingest_tasks.py` (eager Celery, no broker or worker required).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Worker, task package, tests and frontend files exist", "required": True,
             "paths": ["backend/stackscout/worker.py", "backend/stackscout/tasks/__init__.py", "backend/stackscout/tasks/ingest.py",
                       "backend/tests/test_ingest_tasks.py", "frontend/src/lib/tasks.ts", "frontend/src/lib/tasks.test.ts",
                       "frontend/src/hooks/useTaskStatus.ts", "frontend/src/components/IngestPanel.tsx"]},
            {"id": "celery-app", "type": "grep", "label": "worker.py defines celery_app = Celery(...)", "required": True,
             "path": "backend/stackscout/worker.py", "pattern": "celery_app\\s*=\\s*Celery\\("},
            {"id": "task-name", "type": "grep", "label": "ingest_source is registered as stackscout.ingest_source", "required": True,
             "path": "backend/stackscout/tasks/ingest.py", "pattern": "name=[\"']stackscout\\.ingest_source[\"']"},
            {"id": "compose-worker", "type": "grep", "label": "compose.yaml defines a worker service", "required": True,
             "path": "compose.yaml", "pattern": "^\\s+worker:\\s*$"},
            {"id": "refetch-fn", "type": "grep", "label": "useTaskStatus polls with a refetchInterval function", "required": True,
             "path": "frontend/src/hooks/useTaskStatus.ts", "pattern": "refetchInterval:\\s*\\("},
            {"id": "tests", "type": "command", "label": "Your Celery/task API tests pass (eager, no broker)", "required": True,
             "cmd": "python -m pytest -q tests/test_ingest_tasks.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "Frontend tests pass", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: Celery task, status API and progress UI", "required": True,
             "criteria": [
                 "worker.py builds celery_app from settings (broker and result backend on separate Redis DBs), sets json serializers, task_track_started, task_acks_late, task_reject_on_worker_lost, worker_prefetch_multiplier=1, and calls celery_app.set_default().",
                 "The task body is thin: ingest_source only wires update_state(PROGRESS, {done, total}) into run_ingest, which holds the logic, reuses the day-22 fetch code via asyncio.run and passes only JSON-serialisable values.",
                 "POST /api/ingest validates specs (422 on bad ones), is admin-only and returns 202 with task_id; GET /api/tasks/{task_id} maps PENDING/PROGRESS/SUCCESS/FAILURE exactly as in the contract.",
                 "Tests run without Redis or a worker: memory:// and cache+memory:// set before import, eager fixture for the task, AsyncResult monkeypatched for the status endpoint states.",
                 "The frontend stops polling on SUCCESS, FAILURE and REVOKED via a refetchInterval function, shows an indeterminate <progress> until counts arrive, and invalidates the jobs/skills queries on success.",
             ]},
            {"id": "worker-run", "type": "manual", "label": "A real worker (Windows: --pool=solo, or the compose worker) processed an ingestion started from the UI and the progress bar reached 100%", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Cooperative cancel: POST /api/tasks/{task_id}/cancel sets cancel:<id> in Redis (1 h TTL); run_ingest checks it between batches and returns {\"cancelled\": true}.",
            "Back off polling: 1 s for the first 10 polls, then double every 10 polls up to 10 s (use query.state.dataUpdateCount).",
            "Run Flower (`pip install flower`, `celery -A stackscout.worker:celery_app flower`) and watch tasks in its dashboard.",
            "Record the task id, sources and summary of each run in an ingest_runs table for an admin history view.",
        ],
        "commit_message": "feat(worker): celery ingestion task + task status API + progress panel (day 30)",
        "demo_md": md("""
            ```text
            > curl -s -X POST localhost:8000/api/ingest -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" -d '{"sources":["hn:latest"]}'
            {"task_id":"9f0c3c3e-6a51-4d8e-9d0b-3a1f7c2b8e11"}
            > curl -s localhost:8000/api/tasks/9f0c3c3e-6a51-4d8e-9d0b-3a1f7c2b8e11
            {"task_id":"9f0c...","state":"PROGRESS","progress":{"done":150,"total":412},"result":null,"error":null}
            ```
            Worker window: `Task stackscout.ingest_source[9f0c...] succeeded in 41.2s: {'sources': 1, 'fetched': 412, 'stored': 412}`.
            The admin panel's bar fills, then the jobs list refreshes by itself.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d30-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "In a Celery setup, what is the **broker** responsible for?",
                     "options": ["Storing task return values", "Delivering task messages from producers to workers", "Executing the task code", "Rendering the progress bar"], "answer": 1,
                     "explain_md": "The broker (Redis lists here) holds and delivers messages. The *result backend* stores states and return values, and the *worker* runs the code. Mixing up broker and backend is a common interview slip."},
                    {"id": "d30-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "`AsyncResult('no-such-id', app=celery_app).state` returns...",
                     "options": ["UNKNOWN", "FAILURE", "PENDING", "It raises KeyError"], "answer": 2,
                     "explain_md": "Celery cannot tell 'not started yet' from 'never existed' - both are `PENDING`. That is why typo'd ids poll forever unless you add timeouts or keep your own record of created tasks."},
                    {"id": "d30-e3", "type": "fill", "topic": "python",
                     "prompt_md": "Complete the command for running a worker on Windows, where Celery's default prefork pool is not supported:\n\n```powershell\ncelery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=____\n```",
                     "answers": ["solo", "threads"], "match": "ci",
                     "explain_md": "`--pool=solo` runs tasks one at a time in the worker process; `--pool=threads --concurrency=4` also works on Windows. Inside a Linux container the default prefork pool is fine."},
                    {"id": "d30-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "Which TanStack Query option makes a query refetch on a timer?",
                     "options": ["staleTime", "refetchInterval", "gcTime", "retryDelay"], "answer": 1,
                     "explain_md": "`refetchInterval` (a number, `false`, or a function of the query) drives polling. `staleTime` only decides when cached data counts as stale; `gcTime` is how long unused data stays in memory."},
                    {"id": "d30-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "A queue offers **at-least-once** delivery. What must your consumers be able to handle?",
                     "options": ["Messages arriving out of order only", "The same message being processed more than once", "Messages being silently dropped", "Messages larger than 1 MB"], "answer": 1,
                     "explain_md": "At-least-once means no message is lost, at the price of possible duplicates (e.g. a crash after the work but before the ack). Consumers must be idempotent. Dropping messages is the at-most-once failure mode."},
                    {"id": "d30-e6", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that apply - good reasons to move ingestion out of the HTTP request into a Celery task:",
                     "options": ["Proxies and load balancers cut long requests (timeouts)", "Failures can be retried without a user waiting", "Workers can be scaled independently of the API", "The Python code itself executes faster inside a worker"], "answers": [0, 1, 2],
                     "explain_md": "Queues buy you timeouts-free execution, retries and independent scaling. They do not make the code itself faster - the same function runs at the same speed in a worker; it just stops blocking requests."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d30-m1", "type": "mcq", "topic": "python",
                     "prompt_md": md("""
                        `worker.py` creates `celery_app = Celery("stackscout", broker=REDIS_URL, backend=...)` and nothing else.
                        Tasks use `@shared_task`. A sync FastAPI endpoint (`def start_ingest(...)`) calls `ingest_source.delay(...)`.
                        From a plain Python shell `.delay()` works, but through uvicorn the request fails with
                        `kombu.exceptions.OperationalError: ... connection refused` - Redis is up. Why?
                     """),
                     "options": [
                         "Redis rejects connections coming from FastAPI",
                         "@shared_task resolves against the thread's current app; FastAPI runs def endpoints in a threadpool with no current app, so Celery's fallback app (default AMQP broker on localhost) is used - call celery_app.set_default()",
                         ".delay() only works with RabbitMQ; use .apply_async() for Redis",
                         "The task must be imported inside the endpoint function",
                     ], "answer": 1,
                     "explain_md": "Celery's current app is thread-local. `set_as_current` only applies to the thread that created the app; other threads fall back to a default app whose broker is `amqp://guest@localhost:5672`. `celery_app.set_default()` (or binding tasks with `@celery_app.task`) fixes it. `.delay()` is just shorthand for `.apply_async()`."},
                    {"id": "d30-m2", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        Celery's `retry_backoff` (without jitter) waits `min(maximum, factor * 2 ** retries)` seconds. What does this print?

                        ```python
                        def backoff(retries, factor=1, maximum=600):
                            return min(maximum, factor * 2 ** retries)

                        print([backoff(r) for r in range(5)], backoff(12))
                        ```
                     """),
                     "answers": ["[1, 2, 4, 8, 16] 600"],
                     "explain_md": "The delay doubles per retry (1, 2, 4, 8, 16) and is capped by `retry_backoff_max` (600 s default): `2**12 = 4096` becomes 600. With `retry_jitter=True` Celery then picks a random value between 0 and that number, so a crowd of failed tasks does not retry in lockstep."},
                    {"id": "d30-m3", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What is wrong with this polling hook?

                        ```ts
                        useQuery({
                          queryKey: ["task", taskId],
                          queryFn: () => getTask(taskId!),
                          enabled: !!taskId,
                          refetchInterval: (query) => (query.state.data?.state === "SUCCESS" ? false : 1000),
                        });
                        ```
                     """),
                     "options": ["Nothing - it is correct", "It never stops polling for tasks that end in FAILURE or REVOKED", "refetchInterval cannot be a function in v5", "enabled must be a function"], "answer": 1,
                     "explain_md": "Only `SUCCESS` stops the timer, so a failed or revoked task is polled every second forever. Centralise terminal states (`SUCCESS`, `FAILURE`, `REVOKED`) in one `isTerminal()` helper. The function form is exactly the v5 API."},
                    {"id": "d30-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "With the Redis broker, a reminder task was sent with `countdown=2 * 3600` (two hours). It ran twice. Most likely cause?",
                     "options": ["Redis duplicates messages under load", "The worker held the unacked message past the 1-hour visibility timeout, so Redis restored it and another worker reserved it too", "countdown is in minutes", "task_acks_late is incompatible with Redis"], "answer": 1,
                     "explain_md": "ETA/countdown messages are reserved by a worker immediately and held unacked until due. Kombu's Redis transport restores unacked messages after `visibility_timeout` (3600 s by default), so the task is delivered again. Raise the timeout above your longest ETA (or schedule far-future work with beat/a DB) and keep tasks idempotent."},
                    {"id": "d30-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "A task has `acks_late=True` and the worker process is OOM-killed halfway through it. `task_reject_on_worker_lost=True` is set. What happens?",
                     "options": ["The task is marked FAILURE and never runs again", "The message is requeued and the task runs again from the start", "Celery resumes the task from the line where it stopped", "The broker deletes the message"], "answer": 1,
                     "explain_md": "Late acks plus reject-on-worker-lost requeue the message, so the whole task re-runs from the beginning - there is no checkpointing. That is safe only if the task is idempotent (and you cap retries so a task that always OOMs does not loop)."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d30-h1", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        Implement `task_payload(task_id, state, info)` - the pure mapping behind `GET /api/tasks/{task_id}`.
                        It always returns the keys `task_id, state, progress, result, error`:

                        - `PROGRESS`: `progress = {"done": int, "total": int}` read from `info` (a dict; missing keys -> 0;
                          `info=None` -> both 0).
                        - `SUCCESS`: `result = info`.
                        - `FAILURE` and `RETRY`: `error = str(info)` (info is the exception).
                        - `REVOKED`: `error = "revoked"`.
                        - Every other state (`PENDING`, `STARTED`, ...): progress, result and error are `None`.

                        `task_payload("t1", "FAILURE", ValueError("boom"))["error"] == "boom"`
                     """),
                     "starter": "def task_payload(task_id, state, info):\n    # your code here\n    return {\"task_id\": task_id, \"state\": state}\n",
                     "tests": [
                         {"name": "pending is all None", "code": "assert task_payload('t', 'PENDING', None) == {'task_id': 't', 'state': 'PENDING', 'progress': None, 'result': None, 'error': None}"},
                         {"name": "progress with missing total", "code": "assert task_payload('t', 'PROGRESS', {'done': 3})['progress'] == {'done': 3, 'total': 0}\nassert task_payload('t', 'PROGRESS', None)['progress'] == {'done': 0, 'total': 0}"},
                         {"name": "success result", "code": "p = task_payload('t', 'SUCCESS', {'stored': 7})\nassert p['result'] == {'stored': 7} and p['progress'] is None and p['error'] is None"},
                         {"name": "failure and retry errors", "code": "assert task_payload('t', 'FAILURE', ValueError('boom'))['error'] == 'boom'\nassert task_payload('t', 'RETRY', TimeoutError('slow'))['error'] == 'slow'"},
                         {"name": "revoked", "code": "p = task_payload('t', 'REVOKED', None)\nassert p['error'] == 'revoked' and p['result'] is None"},
                     ],
                     "solution": "def task_payload(task_id, state, info):\n    out = {\"task_id\": task_id, \"state\": state, \"progress\": None, \"result\": None, \"error\": None}\n    if state == \"PROGRESS\":\n        meta = info if isinstance(info, dict) else {}\n        out[\"progress\"] = {\"done\": int(meta.get(\"done\", 0)), \"total\": int(meta.get(\"total\", 0))}\n    elif state == \"SUCCESS\":\n        out[\"result\"] = info\n    elif state in (\"FAILURE\", \"RETRY\"):\n        out[\"error\"] = str(info)\n    elif state == \"REVOKED\":\n        out[\"error\"] = \"revoked\"\n    return out\n",
                     "explain_md": "Start from a dict with every key set to `None` so the response shape never changes (the frontend can rely on it), then fill exactly one field per state. Guard `info` with `isinstance(info, dict)` - in Celery `info` is the meta dict for custom states but the exception for FAILURE/RETRY. Keeping this mapping pure makes the endpoint trivial to test for every state."},
                    {"id": "d30-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `nextPollDelay(state, polls)` for a `refetchInterval` function:

                        - returns `false` for the terminal states `"SUCCESS"`, `"FAILURE"`, `"REVOKED"`;
                        - otherwise (including `undefined` - no data yet) returns `1000` while `polls < 10`, then doubles every
                          10 polls (`2000` for 10-19, `4000` for 20-29, ...), capped at `10000`.

                        `nextPollDelay("PROGRESS", 25)` -> `4000`, `nextPollDelay("SUCCESS", 3)` -> `false`.
                     """),
                     "starter": "function nextPollDelay(state, polls) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "terminal states stop polling", "code": "assert.strictEqual(nextPollDelay('SUCCESS', 3), false);\nassert.strictEqual(nextPollDelay('FAILURE', 0), false);\nassert.strictEqual(nextPollDelay('REVOKED', 50), false);"},
                         {"name": "first ten polls every second", "code": "assert.strictEqual(nextPollDelay('PENDING', 0), 1000);\nassert.strictEqual(nextPollDelay('PROGRESS', 9), 1000);\nassert.strictEqual(nextPollDelay(undefined, 0), 1000);"},
                         {"name": "doubling", "code": "assert.strictEqual(nextPollDelay('PROGRESS', 10), 2000);\nassert.strictEqual(nextPollDelay('PROGRESS', 25), 4000);"},
                         {"name": "capped at ten seconds", "code": "assert.strictEqual(nextPollDelay('PROGRESS', 40), 10000);\nassert.strictEqual(nextPollDelay('STARTED', 1000), 10000);"},
                     ],
                     "solution": "function nextPollDelay(state, polls) {\n  if (state === 'SUCCESS' || state === 'FAILURE' || state === 'REVOKED') return false;\n  return Math.min(1000 * 2 ** Math.floor(polls / 10), 10000);\n}\n",
                     "explain_md": "Terminal states first, so nothing else can keep a finished task polling. Then `Math.floor(polls / 10)` counts completed blocks of ten polls and `2 ** n` doubles per block; `Math.min` caps the delay. Exponential backoff keeps long tasks from hammering the API while short ones still feel instant. In the hook: `refetchInterval: (q) => nextPollDelay(q.state.data?.state, q.state.dataUpdateCount)`."},
                    {"id": "d30-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": "During a deploy the worker restarts mid-ingestion; thanks to `task_acks_late` the task runs again from the start, and the jobs table now contains every posting from that run twice. What is the right fix?",
                     "options": ["Turn off task_acks_late so the task is never redelivered", "Make storing idempotent: a natural unique key per posting (e.g. a content hash or source + external id) with insert-or-ignore semantics", "Raise visibility_timeout to 24 hours", "Add time.sleep(5) before storing so deploys finish first"], "answer": 1,
                     "explain_md": "Redelivery is the feature that saved the run; the bug is a non-idempotent write. A unique natural key plus `ON CONFLICT DO NOTHING` (tomorrow's `content_hash`) makes a re-run harmless. Disabling late acks just trades duplicates for lost work; a longer visibility timeout does not stop restarts; sleeping fixes nothing."},
                    {"id": "d30-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "Your test calls `ingest_source.delay(...)` under `task_always_eager=True` and passes. Production then fails with `EncodeError: Object of type set is not JSON serializable`. Which statement is true?",
                     "options": ["Eager mode never serializes arguments, so tests cannot catch this", "With Celery 5, eager .delay() round-trips arguments through the serializer, so the test must have passed a list while production code passes a set - test the real call path", "JSON cannot encode lists either", "The worker uses pickle, the API uses JSON"], "answer": 1,
                     "explain_md": "In Celery 5, `apply_async` in eager mode serializes and deserializes the arguments to catch exactly this mistake (kombu's JSON even round-trips datetime and UUID, but not sets). So the test exercised a different value than production. `.apply()` or calling the function directly skips serialization - another way such bugs slip through. Convert sets to sorted lists before enqueueing."},
                ],
            },
        ],
    },
})
