"""Day 35 - Sprint Review 5: ship v0.5 (weekly exam, heaps, export-service resume defence)."""
from _build import md, write_day

write_day({
    "day": 35,
    "week": 5,
    "phase": 3,
    "kind": "review",
    "title": "Sprint Review 5 - ship v0.5",
    "tagline": "Five days ago StackScout answered requests. Now it runs jobs, streams progress and remembers everything it saw.",
    "summary_md": md("""
        Sprint review: consolidate the week (Redis, Celery, MongoDB, SSE and the React side of each), learn heaps for
        top-k problems, and rehearse the background export & email service on your resume until it survives follow-up
        questions. Then cut the release.
        **Ship:** v0.5 - CHANGELOG, a README "Background jobs" section, a 60-second live-ingestion GIF, the week-05 retro
        and the `v0.5` tag on GitHub.
    """),
    "minutes": {"learn": 80, "build": 90, "assess": 40},
    "lessons": [
        {
            "id": "recap",
            "track": "python",
            "title": "Week 5 recap: Redis, Celery, Mongo, SSE",
            "minutes": 30,
            "why_md": md("""
                This week you added four moving parts at once. Interviews and incidents both test the seams between them:
                which store owns which data, what happens when a worker dies, why a progress bar hangs. This page is the
                cheat sheet you re-read before the exam and before any system-design round.
            """),
            "body_md": md("""
                ### The system after week 5
                ```text
                React (lazy routes, TanStack Query, RHF + Zod, Recharts, EventSource)
                  |  JSON / SSE
                FastAPI --+-- Redis db0: cache stackscout:v1:*, pub/sub ingest:<id>, snapshots ingest:<id>:last
                          +-- Postgres: users, jobs (content_hash UNIQUE), saved ...
                          +-- MongoDB: raw_jobs (source + external_id UNIQUE), sources
                Celery worker -- broker Redis db1, results Redis db2  <-- beat: nightly-ingest 02:30 UTC
                ```

                ### Redis (day 29)
                Cache-aside with a TTL on every write; keys = `namespace:version:entity:params`; invalidate with
                `SCAN` + `UNLINK` (never `KEYS`); store JSON, never pickle; fail open **and** fast (catch `redis.RedisError`,
                1 s socket timeouts). Sorted sets rank, sets dedup, lists queue, streams replay, pub/sub fans out.

                ### Celery (days 30-31)
                ```python
                celery_app.conf.update(
                    task_acks_late=True, task_reject_on_worker_lost=True,  # redeliver if a worker dies mid-task
                    worker_prefetch_multiplier=1, task_track_started=True,
                    result_expires=86400, timezone="UTC",
                )
                # tests/conftest.py - no broker, no Redis
                celery_app.conf.update(task_always_eager=True, task_eager_propagates=True,
                                       task_store_eager_result=True, broker_url="memory://",
                                       result_backend="cache+memory://")
                ```
                - States: PENDING (also "unknown id"!), STARTED, PROGRESS (custom), RETRY, SUCCESS, FAILURE.
                - `autoretry_for` + `retry_backoff` + `retry_jitter` + `max_retries` for transient errors only.
                - Canvas: a chain passes each result as the **first** argument of the next signature (`.si()` ignores it);
                  a chord needs a result backend; never call `.get()` inside a task.
                - Exactly **one** beat process. `rate_limit` is per worker, not global. Windows dev worker: `--pool=solo`.

                ### MongoDB (days 32-33)
                ```python
                db.raw_jobs.update_one({"source": s, "external_id": eid},
                                       {"$setOnInsert": doc}, upsert=True)       # insert once, never overwrite
                cursor = await db.raw_jobs.aggregate(pipeline)                   # PyMongo async: aggregate is awaited
                rows = await cursor.to_list()                                    # find() is not awaited, to_list() is
                ```
                One `AsyncMongoClient` per event loop, created in the FastAPI lifespan; `ObjectId` is not JSON (project
                `_id: 0`); `$match` first so it can use an index; `$unwind` drops documents whose array is empty; mongomock
                is great for unit tests but lacks some operators (`$dateTrunc`).

                ### SSE (day 34)
                `text/event-stream`, blank line ends an event, heartbeat comments, `X-Accel-Buffering: no`. Worker
                `SET` snapshot + `PUBLISH` in one pipeline; endpoint **subscribes first**, then reads the snapshot; shield
                async cleanup on disconnect. Client: `addEventListener` for named events, functional updates, `close()` on
                the terminal event and in the effect cleanup.

                ### React side
                `lazy()` at module top level; `refetchInterval: (query) => terminal ? false : 1000` (v5 passes the query);
                error boundaries catch render errors only (not event handlers or async callbacks); RHF + `zodResolver` with
                `z.infer` types and `setError` for server-side errors; Recharts needs a sized parent or `responsive`, and
                time series need zero-filled months.

                ### Mistakes most people make
                | Mistake | Symptom | Fix |
                |---|---|---|
                | No TTL on cache writes | stale data forever, memory grows | `ex=` on every `set` |
                | Treating PENDING as "queued" | UI waits forever on a typo'd id | store task ids; 404 unknown ones |
                | Passing big payloads through the broker | slow, memory-hungry Redis | pass ids, load inside the task |
                | Retrying every exception | a template bug retried 5 times | retry transient errors only |
                | Two beat processes | nightly job runs twice | one beat service |
                | `$setOnInsert` forgotten | re-ingest overwrites `fetched_at` | upsert with `$setOnInsert` |
                | Snapshot read before SUBSCRIBE | bar stuck at 90% | subscribe first |
                | No `close()` on the terminal event | stream replays forever | close + effect cleanup |
                | Error boundary around an `onClick` | errors not caught | `useErrorBoundary` / transitions |
            """),
            "key_points": [
                "Redis: TTL always, SCAN not KEYS, JSON not pickle, fail open and fast",
                "Celery: acks_late + reject_on_worker_lost, retry transient errors only, one beat, --pool=solo on Windows",
                "PENDING also means 'unknown task id'",
                "Chains pass results as the first argument; chords need a result backend; never .get() in a task",
                "Mongo: upsert with $setOnInsert, unique compound index, await aggregate() then to_list()",
                "SSE: subscribe first, then snapshot; heartbeats; close on the terminal event",
                "Error boundaries catch render errors only",
            ],
            "resources": [
                {"title": "Celery - Tasks (retries, states, acks_late)", "url": "https://docs.celeryq.dev/en/stable/userguide/tasks.html", "kind": "docs"},
                {"title": "Celery - Canvas: designing workflows", "url": "https://docs.celeryq.dev/en/stable/userguide/canvas.html", "kind": "docs"},
                {"title": "MongoDB - Aggregation operations", "url": "https://www.mongodb.com/docs/manual/aggregation/", "kind": "docs"},
                {"title": "Redis - Data types", "url": "https://redis.io/docs/latest/develop/data-types/", "kind": "docs"},
                {"title": "MDN - Using server-sent events", "url": "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events", "kind": "docs"},
            ],
            "videos": [
                {"title": "Intro to Celery (Python): Development and Productionizing", "channel": "Nodematic Tutorials", "url": "https://www.youtube.com/watch?v=CytOAWprs1c", "watch": "Use it as a review: retries, chaining and running workers in containers - pause and predict before each step."},
                {"title": "What is a Message Queue?", "channel": "IBM Technology", "url": "https://www.youtube.com/watch?v=xErwDaOc-Gs", "watch": "Whole video - say each concept back in StackScout terms."},
                {"title": "MongoDB in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=-bt_y4Loofg", "minutes": 3, "watch": "Quick refresher before the exam."},
            ],
            "practice_md": md("""
                Without notes, draw the diagram at the top on paper and trace one ingestion end to end: which process does
                each step, which store it touches, and what happens if Redis restarts in the middle. Then check the table of
                mistakes - which ones did you actually hit this week? Put them in your retro.
            """),
        },
        {
            "id": "dsa",
            "track": "stack",
            "title": "DSA 8: heaps & top-k",
            "minutes": 25,
            "why_md": md("""
                "Top k", "k largest", "merge sorted feeds" and "running median" are heap problems, and they come up in
                interviews constantly - and in StackScout: the top skills report, merging job feeds by time, p50 of a
                latency stream. Recognising the pattern turns an O(n log n) sort into O(n log k).
            """),
            "body_md": md("""
                ### What a heap is
                A binary heap is a complete binary tree stored in a list: the children of index `i` live at `2i + 1` and
                `2i + 2`. In a **min-heap** every parent is <= its children, so the smallest item is always `heap[0]`.
                | Operation | heapq | Cost |
                |---|---|---|
                | peek smallest | `heap[0]` | O(1) |
                | push / pop | `heappush(h, x)` / `heappop(h)` | O(log n) |
                | pop then push | `heapreplace(h, x)` | O(log n) |
                | build from a list | `heapify(h)` (in place) | **O(n)** |
                | k largest / smallest | `nlargest(k, it)` / `nsmallest(k, it)` | O(n log k) |
                | merge sorted inputs | `heapq.merge(*its)` (lazy) | O(N log k) |

                ```python
                import heapq
                h = [5, 1, 8, 3]
                heapq.heapify(h)                 # h[0] == 1
                heapq.heappush(h, 0)
                heapq.heappop(h)                 # 0
                heapq.nlargest(2, [5, 1, 8, 3])  # [8, 5]
                list(heapq.merge([1, 4, 9], [2, 3, 10]))   # [1, 2, 3, 4, 9, 10]
                ```
                `heapq` is a **min**-heap. For a max-heap push `-x` and negate when you read (Python 3.14 adds
                `heappush_max`/`heappop_max`; you are on 3.12).

                ### Pattern 1 - k largest with a size-k min-heap
                Keep only the k best seen so far; the smallest of them sits at the top, ready to be evicted:
                ```python
                def k_largest(nums: list[int], k: int) -> list[int]:
                    heap: list[int] = []
                    for x in nums:
                        if len(heap) < k:
                            heapq.heappush(heap, x)
                        elif x > heap[0]:
                            heapq.heapreplace(heap, x)    # pop the smallest, push x
                    return sorted(heap, reverse=True)

                k_largest([5, 1, 8, 3, 9, 2], 3)          # [9, 8, 5]
                ```
                O(n log k) time, O(k) memory - it works on a stream you cannot hold in memory.

                ### Pattern 2 - top-k frequent
                ```python
                from collections import Counter
                counts = Counter(["python", "react", "python", "go", "python", "react"])
                counts.most_common(2)                                     # [('python', 3), ('react', 2)]
                heapq.nlargest(2, counts.items(), key=lambda kv: kv[1])   # same, via a heap
                ```
                For deterministic ties, sort by a tuple key such as `(-count, name)`. Bucket sort by frequency gives O(n).

                ### Pattern 3 - merge k sorted lists
                Push the head of every list as `(value, list_index, position)`; pop the smallest, push that list's next:
                ```python
                def merge_k(lists: list[list[int]]) -> list[int]:
                    heap = [(lst[0], i, 0) for i, lst in enumerate(lists) if lst]
                    heapq.heapify(heap)
                    out = []
                    while heap:
                        val, i, j = heapq.heappop(heap)
                        out.append(val)
                        if j + 1 < len(lists[i]):
                            heapq.heappush(heap, (lists[i][j + 1], i, j + 1))
                    return out
                ```
                O(N log k) for N items in k lists - this is how you merge per-source job feeds by posting time.

                ### Pattern 4 - streaming median with two heaps
                Keep the smaller half in a **max-heap** (`low`, stored negated) and the larger half in a min-heap
                (`high`). Invariants: every item in `low` <= every item in `high`, and `len(low)` equals `len(high)` or is
                one bigger. Add: push into `low`, move `low`'s max to `high`, and if `high` became bigger move its min back.
                Median: the top of `low` (odd count) or the mean of both tops (even). O(log n) add, O(1) median - you will
                write it in the exam.

                ### Gotchas
                - Equal priorities make Python compare the **next** tuple element: `(1, {"id": "a"})` vs
                  `(1, {"id": "b"})` raises `TypeError`. Add a tiebreaker: `(priority, next(counter), item)`.
                - Modifying the list behind `heapq`'s back (sorting, `list.remove`) breaks the heap property.
                - If k is close to n, `sorted()` is simpler and as fast.

                ### Interview angle
                Say the trigger words out loud: "k largest / top k / k closest -> size-k heap; merge sorted -> heap of
                heads; median of a stream -> two heaps; earliest deadline first -> min-heap by time".
            """),
            "key_points": [
                "heapq is a min-heap: heap[0] is the smallest; negate for a max-heap",
                "heapify is O(n); push/pop O(log n); peek O(1)",
                "k largest: size-k min-heap, O(n log k), works on streams",
                "Top-k frequent: Counter + nlargest (or bucket sort for O(n))",
                "Merge k sorted: heap of (value, list_index, position)",
                "Streaming median: max-heap low + min-heap high, rebalance on add",
                "Add a tiebreaker so equal priorities never compare payloads",
            ],
            "resources": [
                {"title": "heapq - Heap queue algorithm", "url": "https://docs.python.org/3/library/heapq.html", "kind": "docs"},
                {"title": "NeetCode - practice roadmap (Heap / Priority Queue)", "url": "https://neetcode.io/roadmap", "kind": "practice"},
                {"title": "LeetCode 347 - Top K Frequent Elements", "url": "https://leetcode.com/problems/top-k-frequent-elements/", "kind": "practice"},
                {"title": "LeetCode 295 - Find Median from Data Stream", "url": "https://leetcode.com/problems/find-median-from-data-stream/", "kind": "practice"},
            ],
            "videos": [
                {"title": "Kth Largest Element in a Stream - Leetcode 703 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=hOjcdrqMoQ8", "watch": "Whole video - the size-k min-heap pattern."},
                {"title": "Merge K Sorted Lists - Leetcode 23 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=q5a5OiGbT6Q", "watch": "Watch the heap explanation; his main solution is divide and conquer - compare both."},
                {"title": "Find Median from Data Stream - Heap & Priority Queue - Leetcode 295", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=itmhHWaHupI", "watch": "Whole video before the exam's running-median question."},
            ],
            "practice_md": md("""
                Solve LeetCode 703 (Kth Largest Element in a Stream) and 347 (Top K Frequent Elements) on paper first, then
                in code, timing yourself: 15 minutes each. Say the complexity out loud before you run anything.
            """),
        },
        {
            "id": "career",
            "track": "career",
            "title": "Resume defence: background export & email service",
            "minutes": 25,
            "why_md": md("""
                Two of your bullets are export systems, and interviewers love them because they hide real engineering:
                async jobs, retries, file storage, email. This lesson gives you a pitch and answers to the follow-ups.
                Describe the architecture only as far as it matches what you actually built - where yours differed, say
                what you did and why.
            """),
            "body_md": md("""
                ### The bullets
                - Intern: *"Built a background export and email service for PDF, Word and HTML reports."*
                - Full-stack: *"Shipped one-click export of AI conversations to PDF, Word, HTML and PowerPoint, and SSO-embedded analytics."*

                ### 60-second pitch (fill the brackets with real facts)
                "Users needed reports as PDF, Word and HTML. Generating them inside the request took [N s] and timed out
                [the gateway / the browser]. I moved export into a background service: the API validates the request,
                stores an export record, enqueues a Celery task on Redis and returns 202 with the export id. A worker
                renders the report once as HTML from a template, converts it to PDF and DOCX, stores the files in
                [storage] and emails the user [a link / an attachment]; the UI tracks status by [polling / SSE]. Result:
                [request time X -> Y, timeouts gone, N exports a week]. In my full-time role I reused the pattern for
                one-click export of AI conversations and added PowerPoint."

                ### Architecture
                ```text
                POST /exports -> validate, INSERT export(status=queued) -> task.delay(export_id) -> 202 {id}
                worker: load data -> render HTML (Jinja2) -> PDF / DOCX / PPTX -> upload -> update record -> email
                client: GET /exports/{id} (poll or SSE) -> download via a short-lived signed URL
                ```
                Three decisions to defend: pass the **id**, not the data, to the task (small messages, fresh data); one
                HTML source for all formats (consistent output); the DB record is the source of truth for status (Celery
                results expire, users want a history, support needs to see where a job stopped).

                ### Lifecycle
                `queued -> rendering -> uploading -> emailing -> done`, plus `failed` (with a reason) and `expired`
                (files removed by cleanup). Every step persists its state, so a retry resumes instead of starting over.

                ### Retries
                | Failure | Kind | Action |
                |---|---|---|
                | provider timeout, 429, 5xx | transient | retry: exponential backoff + jitter, capped |
                | upload timeout | transient | retry |
                | template bug, missing data | permanent | fail fast, alert, no retry |
                | hard bounce | permanent | mark failed, suppress the address |

                ### At-least-once means "dedup the email"
                Redelivery is normal (worker crash, visibility timeout). Re-rendering is harmless - artifacts have
                deterministic keys like `exports/<id>/report.pdf` - but an email cannot be unsent. Claim the send first:
                `UPDATE exports SET email_status='sending' WHERE id=:id AND email_status='pending'`, send only if one row
                changed, then mark `sent`. Exactly-once across a network is not achievable; say you chose at-least-once for
                rendering and at-most-once for email, and why.

                ### Files and email
                Object storage (S3 / Azure Blob / GCS) with **expiring signed URLs** is the default: durable, cheap,
                downloads bypass your API. GridFS is fine if Mongo is already your store (documents cap at 16 MB, GridFS
                chunks files). Never Redis (RAM, eviction). Lifecycle rules or a beat task delete old files. Send through a
                transactional provider rather than raw SMTP, authenticate the domain with **SPF, DKIM and DMARC**, consume
                bounce/complaint webhooks, and prefer a **link** to an attachment - size limits, and base64 adds ~33%.

                ### Follow-ups
                1. **Why not FastAPI `BackgroundTasks`?** They run in the API process after the response: lost on
                   deploy, no retries, CPU-heavy rendering competes with requests. Workers scale and retry independently.
                2. **Worker dies mid-export?** `acks_late` + `reject_on_worker_lost` redeliver; idempotent steps make the
                   re-run safe.
                3. **Duplicate emails?** The conditional claim above.
                4. **How were PDFs made?** Name your tool and one problem you solved (fonts, page breaks, wide tables).
                5. **A 300-page report?** Soft time limit, a separate queue so big jobs do not starve small ones,
                   paginated data loading.
                6. **How does the user know it finished?** Status endpoint (poll/SSE) plus the email; failures show a
                   clear message.
                7. **Are links secure?** Downloads check ownership (no IDOR); signed URLs live minutes or hours; no PII in
                   URLs.
                8. **How did you test it?** Renderers as pure functions, the task in eager mode, a fake email provider,
                   one end-to-end run.
                9. **10x volume?** Dedicated queue with autoscaled workers, reuse identical exports by content hash,
                   alerts on queue depth, p95 job time and failure rate.
                10. **Adding PowerPoint?** One content model, one renderer per format (python-pptx) - a new format is one
                    class.

                ### Numbers, honestly
                Quote only numbers you can explain how you measured; if you never measured, say what you would measure.
                Day 36 builds this pipeline in StackScout - afterwards you can demo it.
            """),
            "key_points": [
                "Pitch: problem (slow in-request export) -> queue + worker -> one HTML source -> storage -> email -> numbers",
                "Pass ids to tasks; the DB record is the source of truth for status",
                "Retry transient failures with backoff + jitter; fail fast on permanent ones",
                "At-least-once execution: claim the email send with a conditional update",
                "Object storage + expiring signed URLs; links beat attachments",
                "SPF, DKIM, DMARC and bounce handling for deliverability",
                "Never claim exactly-once or numbers you cannot explain",
            ],
            "resources": [
                {"title": "Celery - Retrying tasks", "url": "https://docs.celeryq.dev/en/stable/userguide/tasks.html#retrying", "kind": "docs"},
                {"title": "AWS Builders' Library - Making retries safe with idempotent APIs", "url": "https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/", "kind": "article"},
                {"title": "AWS Architecture Blog - Exponential Backoff and Jitter", "url": "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/", "kind": "article"},
                {"title": "Amazon S3 - Sharing objects with presigned URLs", "url": "https://docs.aws.amazon.com/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html", "kind": "docs"},
                {"title": "Google - Email sender guidelines (SPF, DKIM, DMARC)", "url": "https://support.google.com/a/answer/81126", "kind": "docs"},
            ],
            "videos": [
                {"title": "Handling Duplicate Messages (Idempotent Consumers)", "channel": "CodeOpinion", "url": "https://www.youtube.com/watch?v=xeBY8fCWfvU", "watch": "Whole video - the vocabulary for follow-ups 2 and 3."},
                {"title": "What Is Idempotency? Idempotency Keys, Deduplication & Retries Explained", "channel": "The Right Trade-off", "url": "https://www.youtube.com/watch?v=jfHBrweuKRA", "watch": "The parts on idempotency keys and retry-safe operations."},
            ],
            "practice_md": md("""
                Record yourself (phone or Windows Voice Recorder) giving the 60-second pitch with your real numbers, then
                answer follow-ups 2, 3 and 9 without notes. Listen back: cut every "basically", and check that each claim
                is something you actually built or can explain.
            """),
        },
    ],
    "mission": {
        "title": "Release v0.5",
        "goal_md": md("""
            Ship the async week as a release: everything green, the whole stack running in compose, documentation a new
            teammate could follow on Windows, a 60-second GIF of live ingestion, an honest retro, and the `v0.5` tag on
            GitHub.
        """),
        "steps": [
            {"title": "Everything green", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pytest -q
                cd ..\\frontend
                npx vitest run
                npm run build
                ```
                Fix failures before anything else - a release tag on a red build is a lie. Flaky test? Find out why
                (shared state, real network, timing) rather than re-running until it passes.
            """)},
            {"title": "The full stack in compose", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout
                docker compose up -d --build
                docker compose ps
                docker compose logs worker --tail 20
                ```
                Expect `api`, `worker`, `beat`, `redis`, `postgres` and `mongo` running (healthy where a healthcheck
                exists). Inside compose the worker runs on Linux, so the default prefork pool is fine there.
            """)},
            {"title": "README: Background jobs", "detail_md": md("""
                Add a `## Background jobs` section to `README.md` covering:
                - what runs where (a small table: api, worker, beat, redis, postgres, mongo - one line each);
                - running locally on Windows: data services in Docker (`docker compose up -d redis postgres mongo`), the API
                  with uvicorn, the worker with
                  `celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo` (prefork does not work on
                  Windows) and beat with `celery -A stackscout.worker:celery_app beat --loglevel=INFO`;
                - the env vars: `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`, `MONGO_URL`;
                - how to trigger an ingestion and watch it live (UI button or `curl -N .../events`).
            """)},
            {"title": "Record the 60-second GIF", "detail_md": md("""
                Install ScreenToGif (`winget install NickeManarin.ScreenToGif`) or use ShareX. Record about 60 seconds:
                click **Run ingestion**, the progress bar moving live, the success toast, then the Trends chart. Keep it
                around 800 px wide and 10-15 fps so it stays under ~10 MB. Save it as `docs/media/live-ingestion.gif` and
                embed it in the README: `![Live ingestion](docs/media/live-ingestion.gif)`.
            """)},
            {"title": "CHANGELOG 0.5", "detail_md": md("""
                ```markdown
                ## [0.5.0] - 2026-12-XX
                ### Added
                - Redis cache for /api/skills/top (X-Cache), lazy-loaded routes
                - Celery ingestion task + task status API; nightly chord pipeline on beat; dedup by content hash
                - MongoDB raw_jobs + sources admin form (React Hook Form + Zod)
                - Skill demand trend analytics (aggregation) + Recharts chart
                - Live ingestion progress over SSE (Redis pub/sub)
                ### Changed
                - Ingestion runs in the background instead of the request
                ```
                Use today's date and only list what you really shipped.
            """)},
            {"title": "Retro: docs/retro/week-05.md", "detail_md": md("""
                Headings: **Shipped**, **Numbers** (cache hit vs miss ms, entry chunk before/after, ingest duration, jobs
                deduplicated), **What broke and how I found it** (one concrete incident with the debugging steps),
                **What I would do differently**, **Next week**. Real numbers beat adjectives.
            """)},
            {"title": "Rehearse the resume story", "detail_md": md("""
                Do the career lesson's practice: record the 60-second export/email pitch and three follow-up answers. Note
                the one question you answered worst at the bottom of your retro - your mentor will drill it.
            """)},
            {"title": "Tag and push", "detail_md": md("""
                ```bash
                git add -A
                git commit -m "chore(release): v0.5 - async ingestion, live progress"
                git push
                git tag -a v0.5 -m "v0.5 - Redis, Celery, MongoDB, SSE"
                git push origin v0.5
                ```
                Check the tag on GitHub (Code -> Tags). Optional: create a GitHub Release from it with the CHANGELOG text.
            """)},
        ],
        "contracts_md": md("""
            - `python -m pytest -q` passes in `backend/`; `npx vitest run` and `npm run build` pass in `frontend/`.
            - `README.md` has a `## Background jobs` section that explains the services and shows the Windows worker
              command with `--pool=solo`, and it embeds `docs/media/live-ingestion.gif`.
            - `docs/media/live-ingestion.gif` exists (about 60 seconds of live ingestion progress).
            - `CHANGELOG.md` has a heading for version 0.5 listing the week's features.
            - `docs/retro/week-05.md` exists with real numbers and one concrete incident.
            - Git tag `v0.5` exists and is pushed to GitHub.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "CHANGELOG, README, retro and demo GIF exist", "required": True,
             "paths": ["CHANGELOG.md", "README.md", "docs/retro/week-05.md", "docs/media/live-ingestion.gif"]},
            {"id": "changelog", "type": "grep", "label": "CHANGELOG.md has a 0.5 heading", "required": True,
             "path": "CHANGELOG.md", "pattern": "^#+.*0\\.5"},
            {"id": "readme-section", "type": "grep", "label": "README.md has a 'Background jobs' section", "required": True,
             "path": "README.md", "pattern": "^## Background jobs"},
            {"id": "readme-solo", "type": "grep", "label": "README.md shows the Windows worker command (--pool=solo)", "required": True,
             "path": "README.md", "pattern": "--pool[= ]solo"},
            {"id": "readme-gif", "type": "grep", "label": "README.md embeds the live-ingestion GIF", "required": True,
             "path": "README.md", "pattern": "live-ingestion\\.gif"},
            {"id": "backend-tests", "type": "command", "label": "Full backend test suite passes", "required": True,
             "cmd": "python -m pytest -q", "cwd": "backend"},
            {"id": "frontend-tests", "type": "command", "label": "Frontend tests pass", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "frontend-build", "type": "command", "label": "Frontend production build succeeds", "required": True,
             "cmd": "npm run build", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: v0.5 release quality", "required": True,
             "criteria": [
                 "README's Background jobs section lets a newcomer run the stack on Windows: services table, data services in Docker, worker with --pool=solo, beat, the four env vars, and how to watch an ingestion live.",
                 "CHANGELOG 0.5 accurately lists the week's shipped features (cache, Celery task + status API, nightly pipeline with dedup, Mongo raw store + sources form, trend analytics, SSE progress) and nothing that was not built.",
                 "docs/retro/week-05.md contains real measured numbers (at least cache hit vs miss and bundle before/after) and one concrete incident with how it was debugged.",
                 "The GIF shows a real ingestion with live progress from start to done, and the README embeds it.",
                 "Tag v0.5 points at a commit on which the backend and frontend test suites pass.",
             ]},
            {"id": "compose-up", "type": "manual", "label": "docker compose up shows api, worker, beat, redis, postgres and mongo running (healthy where a healthcheck exists)", "required": True},
            {"id": "pitch", "type": "manual", "label": "Recorded the 60-second export & email pitch and answered three follow-up questions out loud", "required": True},
            {"id": "tag", "type": "git", "rule": "tag", "value": "v0.5", "label": "Tag v0.5 pushed", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Create a GitHub Release for v0.5 with the CHANGELOG text and the GIF attached.",
            "Add a `make`-style PowerShell script `scripts/dev.ps1` that starts redis/postgres/mongo in Docker plus the API, worker (--pool=solo) and frontend in separate terminals.",
            "Write `docs/RUNBOOK.md`: what to check when ingestion is stuck (worker logs, queue length with `LLEN`, task state, Redis memory).",
        ],
        "commit_message": "chore(release): v0.5 - async ingestion, live progress",
        "demo_md": md("""
            ```text
            > docker compose ps --format "table {{.Service}}\\t{{.Status}}"
            SERVICE    STATUS
            api        Up 2 minutes
            beat       Up 2 minutes
            mongo      Up 2 minutes (healthy)
            postgres   Up 2 minutes (healthy)
            redis      Up 2 minutes (healthy)
            worker     Up 2 minutes
            > git tag --list "v0.*"
            v0.1
            v0.2
            v0.3
            v0.4
            v0.5
            ```
            The README opens with the live-ingestion GIF: one click, a moving progress bar, a toast, and fresh trend lines.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d35-e1", "type": "mcq", "topic": "stack",
                     "prompt_md": "You call `AsyncResult('not-a-real-task-id', app=celery_app).state`. What do you get?",
                     "options": ["FAILURE", "PENDING", "An exception: unknown task id", "None"], "answer": 1,
                     "explain_md": "Celery cannot distinguish 'queued but not started' from 'never existed', so unknown ids report `PENDING`. That is why APIs should remember which task ids they issued instead of trusting PENDING."},
                    {"id": "d35-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "Which statement about Python's `heapq` is true?",
                     "options": ["It is a max-heap: heap[0] is the largest item", "It is a min-heap: heap[0] is the smallest item", "It keeps the list fully sorted", "It is a balanced binary search tree"], "answer": 1,
                     "explain_md": "`heapq` maintains the min-heap property on a plain list, so only `heap[0]` is guaranteed to be the minimum - the rest is not sorted. For a max-heap, push negated values (or use the 3.14 `*_max` functions)."},
                    {"id": "d35-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "You want MongoDB to insert a raw posting the first time it is seen and **never overwrite** it on later ingests. Which call does that?",
                     "options": ["insert_one(doc)", "replace_one(filter, doc, upsert=True)", "update_one(filter, {'$setOnInsert': doc}, upsert=True)", "update_one(filter, {'$set': doc}, upsert=True)"], "answer": 2,
                     "explain_md": "With `upsert=True`, `$setOnInsert` fields are written only when the upsert inserts; on a match nothing changes. `$set` and `replace_one` overwrite every time; a bare `insert_one` raises `DuplicateKeyError` on the unique index."},
                    {"id": "d35-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "Which error does a React error boundary catch?",
                     "options": ["An exception thrown in an onClick handler", "A rejected promise in a setTimeout callback", "An error thrown while rendering a child, including a lazy() chunk that failed to load", "A failed fetch inside useEffect that you never rethrow"], "answer": 2,
                     "explain_md": "Error boundaries catch errors during rendering (a lazy component whose import rejects throws during render). Event handlers and async callbacks run outside rendering - forward those with `useErrorBoundary().showBoundary` or a transition."},
                    {"id": "d35-e5", "type": "fill", "topic": "stack",
                     "prompt_md": "Complete the command to run a Celery worker on Windows: `celery -A stackscout.worker:celery_app worker --loglevel=INFO ________`",
                     "answers": ["--pool=solo", "--pool solo", "-P solo", "-P=solo", "--pool=threads", "-P threads"], "match": "ci",
                     "explain_md": "The default prefork pool relies on fork semantics Windows lacks. `--pool=solo` runs tasks in the main process (one at a time); `--pool=threads` also works for I/O-bound tasks. In Linux containers, prefork is fine."},
                    {"id": "d35-e6", "type": "mcq", "topic": "career",
                     "prompt_md": "Why does `POST /exports` return **202 Accepted** instead of 200 or 201?",
                     "options": ["202 is faster for browsers", "The request was accepted for processing but the export is not finished yet", "201 is only for databases", "202 tells the client to retry later"], "answer": 1,
                     "explain_md": "202 means 'accepted, processing asynchronously'. The body carries the export/task id the client uses to poll or subscribe. 201 would claim the resource is ready; 'retry later' is what 429/503 with Retry-After mean."},
                    {"id": "d35-e7", "type": "mcq", "topic": "python",
                     "prompt_md": "What is the time complexity of `heapq.heapify(lst)` on a list of n items?",
                     "options": ["O(1)", "O(log n)", "O(n)", "O(n log n)"], "answer": 2,
                     "explain_md": "Bottom-up heap construction is O(n): most nodes are near the leaves and sift down only a short distance. Pushing n items one by one would be O(n log n)."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d35-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import heapq
                        nums = [5, 1, 8, 3, 9, 2]
                        heap = []
                        for n in nums:
                            heapq.heappush(heap, n)
                            if len(heap) > 3:
                                heapq.heappop(heap)
                        print(sorted(heap), heap[0])
                        ```
                     """),
                     "answers": ["[5, 8, 9] 5"],
                     "explain_md": "A min-heap capped at 3 evicts its smallest item whenever it grows past 3, so it ends up holding the 3 largest values. Its top (`heap[0]`) is the smallest of those - the 3rd largest overall."},
                    {"id": "d35-m2", "type": "fill", "topic": "stack",
                     "prompt_md": "`add(x, y)` returns `x + y`. What is the result of `chain(add.s(2, 2), add.s(4), add.s(8))()`? (Give the number.)",
                     "answers": ["16"], "match": "exact",
                     "explain_md": "Each task's result is passed as the **first** argument of the next signature: add(2, 2) = 4, then add(4, 4) = 8, then add(8, 8) = 16. Use `.si()` (immutable) when a step must not receive the previous result."},
                    {"id": "d35-m3", "type": "mcq", "topic": "stack",
                     "prompt_md": "A collection has three documents: `{skills: ['python', 'react']}`, `{skills: ['python']}` and `{skills: []}`. How many documents leave the stage `{'$unwind': '$skills'}`?",
                     "options": ["2", "3", "4", "5"], "answer": 1,
                     "explain_md": "`$unwind` emits one document per array element: 2 + 1 + 0. A document with an empty or missing array disappears unless you pass `preserveNullAndEmptyArrays: true` - a classic reason why counts drop after an unwind."},
                    {"id": "d35-m4", "type": "mcq", "topic": "react",
                     "prompt_md": "After a deploy, users with an old tab open click 'Trends' and the lazy chunk `TrendsPage-OLDHASH.js` returns 404. What does React do, and what should you do?",
                     "options": ["Suspense shows the fallback forever; nothing to do", "The lazy component throws while rendering, so the nearest error boundary shows its fallback; offer a 'Reload' button", "TanStack Query retries the chunk three times automatically", "The browser silently loads the new chunk"], "answer": 1,
                     "explain_md": "A rejected `import()` makes `lazy()` throw during render, which only an error boundary catches. A fallback that offers a full reload (fresh `index.html` with new chunk names) is the standard fix. Suspense handles waiting, not failures."},
                    {"id": "d35-m5", "type": "mcq", "topic": "career",
                     "prompt_md": "Your export task (with `acks_late=True`) sent the email, then the worker was killed before the task finished. What happens next, and what prevents a second email?",
                     "options": ["Nothing - the task is lost", "The task is redelivered and runs again; a persisted, conditionally claimed email_status checked before sending prevents the duplicate", "Celery guarantees exactly-once, so no duplicate is possible", "The broker deletes the message because the email was already sent"], "answer": 1,
                     "explain_md": "Late acknowledgement means the unacknowledged message is redelivered - at-least-once execution. Only your own state (claim `pending -> sending` before sending, `sent` after) stops the side effect repeating. No broker can know an email went out."},
                    {"id": "d35-m6", "type": "mcq", "topic": "mission",
                     "prompt_md": "The trends endpoint returns rows only for months that had postings. On the Recharts line chart, 'rust' jumps straight from March to June. What is wrong and where do you fix it?",
                     "options": ["Recharts bug - switch libraries", "Missing months mean 'no data', so the line interpolates across April-May; zero-fill missing (month, skill) pairs when pivoting the rows", "Add more ticks on the X axis", "Sort the rows by count"], "answer": 1,
                     "explain_md": "A line between March and June implies values in between. If no postings is a real zero, fill zeros in the pivot (`pivotTrend`) so the chart shows the dip. That is a data-shaping problem, not a rendering one."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d35-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `top_k_skills(jobs: list[list[str]], k: int) -> list[tuple[str, int]]`. Each job is a list of
                        skills that may contain duplicates - count a skill **once per job**. Return the k most frequent skills
                        as `(skill, count)`, sorted by count descending, then skill name ascending. Fewer than k distinct
                        skills: return them all. Aim for O(n log k) with `heapq`.

                        `top_k_skills([["python", "react"], ["python", "python", "go"], ["react", "python"]], 2)`
                        -> `[("python", 3), ("react", 2)]`
                     """),
                     "starter": "import heapq\nfrom collections import Counter\n\ndef top_k_skills(jobs: list[list[str]], k: int) -> list[tuple[str, int]]:\n    # your code here\n    return []\n",
                     "tests": [
                         {"name": "example", "code": "assert top_k_skills([['python', 'react'], ['python', 'python', 'go'], ['react', 'python']], 2) == [('python', 3), ('react', 2)]"},
                         {"name": "ties sorted by name", "code": "assert top_k_skills([['b'], ['a'], ['c', 'a']], 3) == [('a', 2), ('b', 1), ('c', 1)]"},
                         {"name": "k larger than distinct skills", "code": "assert top_k_skills([['go', 'rust']], 5) == [('go', 1), ('rust', 1)]"},
                         {"name": "edge cases", "code": "assert top_k_skills([['x']], 0) == []\nassert top_k_skills([], 3) == []"},
                     ],
                     "solution": "import heapq\nfrom collections import Counter\n\ndef top_k_skills(jobs: list[list[str]], k: int) -> list[tuple[str, int]]:\n    counts = Counter()\n    for skills in jobs:\n        counts.update(set(skills))\n    return heapq.nsmallest(k, counts.items(), key=lambda kv: (-kv[1], kv[0]))\n",
                     "explain_md": "`set(skills)` gives once-per-job counting. `nsmallest` with the key `(-count, name)` returns the highest counts first and breaks ties alphabetically, in O(n log k). `Counter.most_common(k)` alone would not order ties by name."},
                    {"id": "d35-h2", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement `RunningMedian` with `add(x)` and `median()`. `median()` returns the median of all numbers
                        added so far as a `float` (mean of the two middle values for an even count), or `None` if nothing was
                        added. Use two heaps: `add` in O(log n), `median` in O(1).

                        Adding 5, 15, 1, 3 gives medians 5.0, 10.0, 5.0, 4.0.
                     """),
                     "starter": "import heapq\n\nclass RunningMedian:\n    def __init__(self):\n        self._low = []    # max-heap (store negatives)\n        self._high = []   # min-heap\n\n    def add(self, x):\n        pass\n\n    def median(self):\n        return None\n",
                     "tests": [
                         {"name": "example", "code": "rm = RunningMedian()\nout = []\nfor v in [5, 15, 1, 3]:\n    rm.add(v)\n    out.append(rm.median())\nassert out == [5.0, 10.0, 5.0, 4.0]"},
                         {"name": "negatives and duplicates", "code": "rm = RunningMedian()\nout = []\nfor v in [7, -2, 9, 4, 4, 100, -50, 3, 8, 1, 0, 6]:\n    rm.add(v)\n    out.append(rm.median())\nassert out == [7.0, 2.5, 7.0, 5.5, 4.0, 5.5, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0]"},
                         {"name": "floats", "code": "rm = RunningMedian()\nout = []\nfor v in [-1.5, 2, -3]:\n    rm.add(v)\n    out.append(rm.median())\nassert out == [-1.5, 0.25, -1.5]"},
                         {"name": "empty", "code": "assert RunningMedian().median() is None"},
                     ],
                     "solution": "import heapq\n\nclass RunningMedian:\n    def __init__(self):\n        self._low = []    # max-heap (store negatives)\n        self._high = []   # min-heap\n\n    def add(self, x):\n        heapq.heappush(self._low, -x)\n        heapq.heappush(self._high, -heapq.heappop(self._low))\n        if len(self._high) > len(self._low):\n            heapq.heappush(self._low, -heapq.heappop(self._high))\n\n    def median(self):\n        if not self._low:\n            return None\n        if len(self._low) > len(self._high):\n            return float(-self._low[0])\n        return (-self._low[0] + self._high[0]) / 2\n",
                     "explain_md": "Routing every new value through `low` and then moving `low`'s maximum to `high` keeps every element of `low` <= every element of `high`; the final rebalance keeps `low` equal or one larger. The median is then just the tops. Sorting on every call would be O(n log n) per median."},
                    {"id": "d35-h3", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Each job feed is a list of `(timestamp, item)` tuples already sorted by timestamp. Write
                        `merge_feeds(feeds: list[list[tuple[int, object]]]) -> list[tuple[int, object]]` that merges them into one
                        list sorted by timestamp. When timestamps tie, the entry from the feed with the **smaller index** comes
                        first. Items may be dicts, which cannot be compared with `<`. Target O(N log k) for k feeds.

                        `merge_feeds([[(1, "hn-1"), (5, "hn-2")], [(2, "gh-1"), (5, "gh-2")]])`
                        -> `[(1, "hn-1"), (2, "gh-1"), (5, "hn-2"), (5, "gh-2")]`
                     """),
                     "starter": "import heapq\n\ndef merge_feeds(feeds):\n    # your code here\n    return []\n",
                     "tests": [
                         {"name": "example with an empty feed", "code": "a = [(1, 'hn-1'), (5, 'hn-2'), (9, 'hn-3')]\nb = [(2, 'gh-1'), (5, 'gh-2')]\nassert merge_feeds([a, b, []]) == [(1, 'hn-1'), (2, 'gh-1'), (5, 'hn-2'), (5, 'gh-2'), (9, 'hn-3')]"},
                         {"name": "ties follow feed order", "code": "a = [(1, 'hn-1'), (5, 'hn-2'), (9, 'hn-3')]\nb = [(2, 'gh-1'), (5, 'gh-2')]\nassert merge_feeds([b, a]) == [(1, 'hn-1'), (2, 'gh-1'), (5, 'gh-2'), (5, 'hn-2'), (9, 'hn-3')]"},
                         {"name": "dict items never compared", "code": "assert merge_feeds([[(3, {'id': 1})], [(3, {'id': 2})]]) == [(3, {'id': 1}), (3, {'id': 2})]"},
                         {"name": "no feeds", "code": "assert merge_feeds([]) == []"},
                     ],
                     "solution": "import heapq\n\ndef merge_feeds(feeds):\n    heap = [(feed[0][0], i, 0) for i, feed in enumerate(feeds) if feed]\n    heapq.heapify(heap)\n    out = []\n    while heap:\n        ts, i, j = heapq.heappop(heap)\n        out.append(feeds[i][j])\n        if j + 1 < len(feeds[i]):\n            heapq.heappush(heap, (feeds[i][j + 1][0], i, j + 1))\n    return out\n",
                     "explain_md": "Heap entries are `(timestamp, feed_index, position)`: ties fall through to the feed index, so the order is deterministic and the dict payload is never compared (pushing `(ts, item)` raises `TypeError` on a tie). `sorted(chain(*feeds), key=...)` also passes because Python's sort is stable, but it is O(N log N) and needs every feed in memory."},
                    {"id": "d35-h4", "type": "mcq", "topic": "career",
                     "prompt_md": "Interviewer: \"A user forwarded your export email to a colleague three days later and the download link returned 403. Bug?\" Which answer is strongest?",
                     "options": ["Yes - signed URLs should never expire", "By design: the email links to an app page; after login and an ownership check the app issues a fresh short-lived signed URL, so a leaked link stops working and nobody needs week-long URLs", "Increase the signed URL expiry to 30 days", "Attach the files instead so links are never needed"], "answer": 1,
                     "explain_md": "Short expiry limits the damage of forwarded or leaked links; a stable app URL that re-checks access gives users a link that works when it should. Long-lived signed URLs are effectively public; attachments hit size limits and cannot be revoked."},
                    {"id": "d35-h5", "type": "mcq", "topic": "stack",
                     "prompt_md": "After scaling to two API containers, someone also started beat inside each (`worker -B`). The nightly ingest now runs twice, yet the jobs table has no duplicates. What is the right conclusion?",
                     "options": ["Fine - content_hash dedup handles it, no action needed", "Dedup hides the data symptom, but you pay double API calls and rate limits; run exactly one beat (a dedicated service) and optionally guard the task with a Redis lock", "Switch beat's timezone to UTC", "Disable the unique constraint so both runs can insert"], "answer": 1,
                     "explain_md": "Beat is a scheduler, not a coordinator: each instance fires every schedule. Idempotent storage saves your data, not your quota or upstream goodwill. One beat process is the rule; a `SET lock NX EX` around `nightly_ingest` is defence in depth."},
                ],
            },
        ],
    },
})
