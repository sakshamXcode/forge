"""Day 40 - Performance engineering: profile, fix, prove it under load."""
from _build import md, write_day

LOCUST_HEADER = "Type,Name,Request Count,Failure Count,Median Response Time,Average Response Time,Min Response Time,Max Response Time,Average Content Size,Requests/s,Failures/s,50%,66%,75%,80%,90%,95%,98%,99%,99.9%,99.99%,100%"

write_day({
    "day": 40,
    "week": 6,
    "phase": 3,
    "kind": "learn",
    "title": "Performance engineering",
    "tagline": "Fast is a number: measure it, find the one hot spot, fix it, prove it.",
    "summary_md": md("""
        Today you stop guessing about speed. You profile Python with cProfile, py-spy and pyinstrument, learn the
        async mistakes that stall every request, measure the frontend with Lighthouse and the web-vitals library, and
        load-test the API with Locust the honest way.
        **Ship:** `backend/loadtest/locustfile.py`, before/after Locust CSVs in `docs/perf/`, one real fix to the
        slowest endpoint guarded by a query-count test, `frontend/src/lib/vitals.ts`, and the numbers in `docs/PERF.md`.
    """),
    "minutes": {"learn": 65, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Profiling Python",
            "minutes": 25,
            "why_md": md("""
                "Make it faster" is a weekly request at a startup, and guessing burns days: the slow part is rarely where
                you think. A profiler points at the exact function. Today you profile StackScout's slowest endpoint (the
                worst p95 from your day-37 `/api/metrics`), fix the real cause and keep it fixed with a test - the same
                loop behind your resume's 22.6 s -> 3.6 s latency cut.
            """),
            "body_md": md("""
                ### 1. Pick the target with data
                Start from `GET /api/metrics` (day 37): sort routes by `p95_ms` and take the worst one users actually hit.
                Profile **one** endpoint at a time, with realistic data (1,000+ jobs), never an empty dev database.

                ### 2. cProfile: exact calls, deterministic
                ```python
                # backend/scripts/profile_endpoint.py
                import cProfile
                import pstats

                from fastapi.testclient import TestClient
                from stackscout.api.main import app

                client = TestClient(app)
                client.headers["Authorization"] = "Bearer <a dev token>"
                client.get("/api/jobs?limit=20")              # warm-up: imports, connection pool

                with cProfile.Profile() as pr:                # context-manager form (3.8+)
                    for _ in range(50):
                        client.get("/api/jobs?limit=20")
                pr.dump_stats("docs/perf/jobs.prof")
                pstats.Stats(pr).strip_dirs().sort_stats(pstats.SortKey.CUMULATIVE).print_stats(15)
                ```
                On Python 3.12+ cProfile is built on `sys.monitoring` and records calls from every thread, so the
                endpoint code that TestClient runs in worker threads shows up. Real output from an N+1 list endpoint:
                ```text
                   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
                       30    0.008    0.000    1.250    0.042 jobs.py:46(list_jobs)
                      600    0.002    0.000    1.103    0.002 attributes.py:1093(_fire_loader_callables)
                      600    0.053    0.000    1.078    0.002 strategies.py:1040(_emit_lazyload)
                      630    0.025    0.000    0.736    0.001 session.py:2283(_execute_internal)
                ```
                `cumtime` = time inside the function **including** callees (where the time goes); `tottime` = time in
                its own body (what is hot). 600 lazy loads for 30 requests is 20 per request: one query per job - the
                N+1 from day 26. Visualise the dump with `python -m pip install snakeviz` then
                `snakeviz docs\\perf\\jobs.prof`.

                ### 3. Sampling profilers: py-spy and pyinstrument
                cProfile hooks every call, which slows tiny functions and can skew results. Sampling profilers look at the
                stack ~100 times a second instead - low overhead, safe on a server under load:
                ```powershell
                python -m pip install py-spy pyinstrument
                py-spy record -o docs\\perf\\api.svg -- python -m uvicorn stackscout.api.main:app --port 8000
                # run Locust in another terminal, then Ctrl+C -> flame graph (width = time)
                py-spy top --pid 12345            # live 'top' of a running process
                pyinstrument -r html -o docs\\perf\\jobs.html scripts\\profile_endpoint.py
                ```
                On Windows, attaching py-spy to an already-running PID may need an Administrator terminal; launching the
                server through `py-spy record -- ...` avoids that. pyinstrument prints a readable call tree and
                understands `async`/`await`.

                ### 4. Async pitfall: one blocking call stalls everyone
                An `async def` endpoint runs **on** the event loop. A blocking call inside it freezes every other request:
                ```python
                import asyncio, time

                async def blocking():  time.sleep(0.2)                       # blocks the loop
                async def proper():    await asyncio.sleep(0.2)              # yields to the loop
                async def offloaded(): await asyncio.to_thread(time.sleep, 0.2)

                # 5 concurrent calls each:  blocking 1.01 s   proper 0.21 s   offloaded 0.21 s
                ```
                | Inside `async def` | Fix |
                |---|---|
                | `requests.get`, sync `redis.Redis`, sync DB session | `httpx.AsyncClient`, `redis.asyncio`, `AsyncMongoClient` |
                | a sync library you cannot replace | `await asyncio.to_thread(fn, *args)` |
                | the whole handler is sync code | declare it `def` - FastAPI runs it in a threadpool |
                | CPU-heavy work (PDFs, parsing) | Celery (day 30) or a process pool |

                Set `PYTHONASYNCIODEBUG=1` in development and asyncio logs every callback that holds the loop longer
                than 100 ms.

                ### 5. The fixes that usually win
                | Symptom in the profile | Fix |
                |---|---|
                | many identical small queries | `selectinload(Job.skills)` / `joinedload` |
                | one slow query | `EXPLAIN ANALYZE`, add an index (Alembic migration) |
                | the same computation every request | cache it (day 29) or `functools.lru_cache` |
                | row-by-row inserts | one `session.execute(insert(Job), rows)` |
                | huge responses | paginate, return fewer fields |

                ### Gotchas
                - Profiling `--reload` or debug-logging servers measures the tooling, not your code.
                - The first request pays imports and connection setup - warm up first.
                - Profilers find *where*; only a wall-clock or load-test number proves *how much* you gained.

                ### Interview angle
                "How did you cut that latency?" Hypothesis -> profile (tool, what it showed) -> one change -> p95 before and
                after under the same load -> a guard so it cannot regress.
            """),
            "key_points": [
                "Profile the endpoint with the worst p95 that users actually hit, on realistic data",
                "cumtime = including callees (where time goes); tottime = own body (what is hot)",
                "`with cProfile.Profile() as pr:` + pstats sort by cumulative; snakeviz to visualise",
                "py-spy/pyinstrument sample the stack: low overhead, fine under load",
                "A blocking call inside async def stalls every request - use async clients, asyncio.to_thread or a plain def endpoint",
                "Most wins: N+1 -> selectinload, missing index, caching, bulk inserts",
            ],
            "resources": [
                {"title": "The Python Profilers (cProfile, pstats)", "url": "https://docs.python.org/3/library/profile.html", "kind": "docs"},
                {"title": "py-spy - sampling profiler for Python", "url": "https://github.com/benfred/py-spy", "kind": "tool"},
                {"title": "pyinstrument documentation", "url": "https://pyinstrument.readthedocs.io/en/latest/", "kind": "tool"},
                {"title": "asyncio - Developing with asyncio (debug mode, blocking code)", "url": "https://docs.python.org/3/library/asyncio-dev.html", "kind": "docs"},
                {"title": "FastAPI - Concurrency and async / await", "url": "https://fastapi.tiangolo.com/async/", "kind": "docs"},
            ],
            "videos": [
                {"title": "pretty python profiling (intermediate) anthony explains #016", "channel": "anthonywritescode", "url": "https://www.youtube.com/watch?v=ey_P64E34g0", "watch": "Whole video - cProfile output into a visual call graph."},
                {"title": "Diagnose slow Python code. (Feat. async/await)", "channel": "mCoding", "url": "https://www.youtube.com/watch?v=m_a0fN48Alw", "watch": "Whole video - profiling plus the async blocking trap in one go."},
                {"title": "Python - Snakeviz", "channel": "R3ap3rPy", "url": "https://www.youtube.com/watch?v=qhb7cehwChc", "watch": "Short demo of reading a .prof file in snakeviz."},
            ],
            "practice_md": md("""
                Copy the five-line async demo from section 4 into `scratch/day40_async.py`, wrap it in
                `asyncio.run(...)` with `asyncio.gather` of five calls and time each variant with `time.perf_counter()`.
                Then run it with `$env:PYTHONASYNCIODEBUG = "1"` and find the slow-callback warning.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Web Vitals & Lighthouse",
            "minutes": 20,
            "why_md": md("""
                Users judge speed by what they see and feel, and Google ranks pages on the same signals. The Core Web
                Vitals turn "it feels slow" into three numbers you can track and fix. Today you take Lighthouse numbers
                for StackScout's production build and wire the web-vitals library so real sessions report them too.
            """),
            "body_md": md("""
                ### 1. The three Core Web Vitals (judged at the 75th percentile of page loads)
                | Metric | Measures | Good | Poor |
                |---|---|---|---|
                | **LCP** Largest Contentful Paint | when the main content appears | <= 2.5 s | > 4 s |
                | **INP** Interaction to Next Paint | how fast the page reacts to clicks/keys | <= 200 ms | > 500 ms |
                | **CLS** Cumulative Layout Shift | how much things jump around | <= 0.1 | > 0.25 |

                INP replaced FID as a Core Web Vital in March 2024. Anything between "good" and "poor" is "needs improvement".

                ### 2. Lab vs field
                - **Lab** (Lighthouse): one scripted load on a throttled device - repeatable, great for before/after.
                  A navigation run has no user input, so it reports **TBT** (Total Blocking Time) as the INP proxy.
                - **Field** (RUM): real users on real devices via the `web-vitals` library or Chrome's CrUX data. This is
                  what Google uses. Lab tells you why, field tells you whether users suffer.

                ### 3. Run Lighthouse on the real build
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm run build
                npm run preview          # http://localhost:4173 - minified production bundle
                ```
                Chrome incognito -> DevTools -> **Lighthouse** -> Mode *Navigation*, Device *Mobile*, Category
                *Performance* -> Analyze. Run it three times and keep the median. Never measure `npm run dev`: it serves
                unbundled modules plus the HMR client, so the numbers say nothing about production. CLI alternative:
                `npx lighthouse http://localhost:4173 --only-categories=performance --view`.

                ### 4. Field data with web-vitals
                ```ts
                // frontend/src/lib/vitals.ts
                import { onCLS, onINP, onLCP, type Metric } from "web-vitals";

                export function reportWebVitals(report: (metric: Metric) => void): void {
                  onCLS(report);
                  onINP(report);
                  onLCP(report);
                }

                export function sendToApi(metric: Metric): void {
                  const body = JSON.stringify({ name: metric.name, value: metric.value, rating: metric.rating, id: metric.id });
                  // sendBeacon survives page unload; a JSON Blob keeps the content type FastAPI expects
                  navigator.sendBeacon("/api/vitals", new Blob([body], { type: "application/json" }));
                }
                ```
                Call `reportWebVitals(import.meta.env.DEV ? console.log : sendToApi)` once in `main.tsx`. Each `onX`
                registers observers for the page's lifetime - call them once, not inside components. CLS and INP are
                final only when the page is hidden, which is why the beacon matters.

                ### 5. Fixes by metric
                **LCP** - ship less JS before first paint (day 29 lazy routes), cache the API call that fills the page
                (day 29), make the LCP image fast and never lazy-load it:
                ```tsx
                <img src={heroUrl} alt="" width={1200} height={600} fetchPriority="high" />
                <img src={logoUrl} alt={`${company} logo`} width={48} height={48} loading="lazy" decoding="async" />
                ```
                **INP** - keep event handlers short: debounce the filter (day 12), wrap expensive re-renders in
                `startTransition`, virtualise long lists (day 27), move heavy work off the main thread.

                **CLS** - give every image and embed `width`/`height` (or CSS `aspect-ratio`), reserve space for async
                content with same-size skeletons, never insert banners above existing content, and load fonts with:
                ```css
                @font-face {
                  font-family: "Inter";
                  src: url("/fonts/inter.woff2") format("woff2");
                  font-display: swap;
                }
                ```

                ### Gotchas
                - Browser extensions and a warm cache distort Lighthouse - incognito, three runs, median.
                - A lazily loaded hero image delays LCP; `loading="lazy"` is for below-the-fold content.
                - Lighthouse cannot measure INP on page load; check it with the web-vitals log while clicking around.

                ### Interview angle
                "Your LCP is 4.1 s - what do you do?" Find the LCP element in the Lighthouse report, check what it waits
                for (JS bundle, API data, image bytes), fix the biggest wait, confirm in lab, then watch field p75.
            """),
            "key_points": [
                "LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1, judged at the 75th percentile",
                "Lab (Lighthouse) explains, field (web-vitals/CrUX) decides",
                "Measure `npm run build && npm run preview`, never the dev server; median of 3 runs",
                "web-vitals: call onLCP/onINP/onCLS once; send with navigator.sendBeacon",
                "Images: width/height always, fetchPriority=high for the LCP image, loading=lazy below the fold",
                "font-display: swap and reserved space for async content prevent layout shift",
            ],
            "resources": [
                {"title": "web.dev - Web Vitals", "url": "https://web.dev/articles/vitals", "kind": "docs"},
                {"title": "web-vitals library (GitHub)", "url": "https://github.com/GoogleChrome/web-vitals", "kind": "tool"},
                {"title": "Chrome for Developers - Lighthouse overview", "url": "https://developer.chrome.com/docs/lighthouse/overview", "kind": "docs"},
                {"title": "web.dev - Optimize Largest Contentful Paint", "url": "https://web.dev/articles/optimize-lcp", "kind": "article"},
                {"title": "web.dev - Optimize Cumulative Layout Shift", "url": "https://web.dev/articles/optimize-cls", "kind": "article"},
            ],
            "videos": [
                {"title": "Web Vitals Explained", "channel": "Syntax", "url": "https://www.youtube.com/watch?v=KY6Cr6t-cuA", "watch": "Whole episode - LCP, CLS and INP with practical fixes."},
                {"title": "Core Web Vitals | How to Optimize Core Web Vitals: LCP, INP and CLS", "channel": "Decipher Motion Media", "url": "https://www.youtube.com/watch?v=9P-RDex9Wpg", "watch": "Use it as a checklist of fixes per metric."},
            ],
            "practice_md": md("""
                Run Lighthouse once against `npm run dev` and once against `npm run preview` and compare the Performance
                score and LCP. Then open the report's "Largest Contentful Paint element" diagnostic and write down which
                element it is on your jobs page.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Load testing",
            "minutes": 20,
            "why_md": md("""
                A profile shows where one request spends time; a load test shows what happens when 50 users arrive at
                once - pools run dry, the GIL saturates, p95 explodes long before the average moves. Startups ask for
                numbers ("can this survive our launch?"), and today you produce honest ones with Locust.
            """),
            "body_md": md("""
                ### 1. What to report
                - **Throughput**: requests per second (RPS) the system completes.
                - **Latency percentiles**: p50 (typical), p95 and p99 (the users who complain). Averages hide the tail.
                - **Error rate**: failures/s and status codes (timeouts, 5xx, 429).
                - **Saturation**: CPU per process, DB CPU and connections, pool waits - this tells you *why*.

                ### 2. Locust: users as Python code
                ```python
                # backend/loadtest/locustfile.py
                import random
                from locust import HttpUser, between, task

                class StackScoutUser(HttpUser):
                    wait_time = between(0.5, 2)                 # think time per simulated user

                    def on_start(self) -> None:                 # runs once per user
                        r = self.client.post("/api/auth/login", json={"email": "...", "password": "..."})
                        self.client.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
                        self.job_ids = [j["id"] for j in self.client.get("/api/jobs?limit=50", name="/api/jobs").json()["items"]]

                    @task(5)                                    # weight: 5x as often as weight-1 tasks
                    def list_jobs(self) -> None:
                        self.client.get("/api/jobs?limit=20", name="/api/jobs")

                    @task(2)
                    def job_detail(self) -> None:
                        self.client.get(f"/api/jobs/{random.choice(self.job_ids)}", name="/api/jobs/[id]")
                ```
                `name=` groups URLs into one stats row - without it every job id becomes its own line.

                ### 3. Run it headless and keep the evidence
                ```powershell
                python -m pip install locust
                locust -f backend\\loadtest\\locustfile.py --headless -u 50 -r 10 -t 2m `
                  --host http://localhost:8000 --csv docs\\perf\\before --only-summary --html docs\\perf\\before.html
                ```
                `-u` users, `-r` users spawned per second, `-t` run time. `--csv docs\\perf\\before` writes
                `before_stats.csv` (one row per name plus `Aggregated`, with `Requests/s`, `Failure Count`, `50%`, `95%`,
                `99%` columns), `before_stats_history.csv`, `before_failures.csv` and `before_exceptions.csv`. Without
                `--headless`, Locust serves a live dashboard on http://localhost:8089.

                **k6** is the popular alternative: a single binary (`winget install k6 --source winget`) running
                JavaScript scenarios, with pass/fail thresholds such as `http_req_duration: ["p(95)<300"]` and
                open-model executors like `constant-arrival-rate`.

                ### 4. Doing it honestly
                - **Identical settings** before and after: users, spawn rate, duration, data volume, machine, server
                  flags (no `--reload`, same worker count, log level `warning`).
                - **Warm up** (30 s) and discard it; **run three times**, report the median.
                - **Coordinated omission**: Locust users wait for each response, so a slow server receives fewer
                  requests and the tail looks better than reality. Open-model tools (k6 arrival-rate) keep sending.
                - **Little's law**: requests in flight = throughput x latency. 200 RPS at 250 ms means ~50 concurrent
                  requests - more than your 10-connection DB pool can serve at once.
                - Load generator and server on one laptop compete for CPU - note it in the report.

                ### 5. Find the bottleneck
                | Observation under load | Likely bottleneck |
                |---|---|
                | API process at 100% of one core | CPU/GIL - serialisation, Python loops; add workers or fix code |
                | DB CPU high, slow-query log busy | queries/indexes, N+1 |
                | errors like `QueuePool limit ... reached, connection timed out` | DB connection pool too small or connections held too long |
                | nothing saturated but latency high | waiting on network, an external API or a lock |
                | sudden 429s | your own rate limiter (day 38) - exempt the test user or raise limits |

                ### Interview angle
                "How do you know it got faster?" Same load profile, p95 and RPS before/after with error rate, three runs,
                and the resource that was saturated before and is not now.
            """),
            "key_points": [
                "Report RPS, p50/p95/p99 and error rate - never just the average",
                "Locust: HttpUser, wait_time, weighted @task, on_start login, name= to group URLs",
                "Headless: --headless -u -r -t --host --csv (stats, history, failures, exceptions files)",
                "Identical settings, warm-up, three runs, median - or the comparison is meaningless",
                "Little's law: in-flight = throughput x latency; compare it with pool sizes",
                "Closed-loop generators under-report tail latency (coordinated omission)",
            ],
            "resources": [
                {"title": "Locust documentation - Quick start", "url": "https://docs.locust.io/en/stable/quickstart.html", "kind": "docs"},
                {"title": "Locust - Writing a locustfile", "url": "https://docs.locust.io/en/stable/writing-a-locustfile.html", "kind": "docs"},
                {"title": "Locust - Retrieve test statistics in CSV format", "url": "https://docs.locust.io/en/stable/retrieving-stats.html", "kind": "docs"},
                {"title": "Grafana k6 documentation", "url": "https://grafana.com/docs/k6/latest/", "kind": "docs"},
            ],
            "videos": [
                {"title": "Load testing with Python and Locust by Lars Holmberg", "channel": "PyCon Sweden", "url": "https://www.youtube.com/watch?v=G03B4ZM93bs", "watch": "Whole talk - by Locust's maintainer, including how to read the numbers."},
                {"title": "What are P50, P95, P99? - Backend Performance 101", "channel": "Kamran Ahmed", "url": "https://www.youtube.com/watch?v=9rlGSahksLQ", "watch": "Whole video - why percentiles, not averages."},
            ],
            "practice_md": md("""
                Start your API, run `locust -f backend\\loadtest\\locustfile.py` without `--headless`, open
                http://localhost:8089 and ramp from 5 to 100 users. Watch the charts and note the user count where p95
                starts climbing faster than RPS - that knee is your current capacity.
            """),
        },
    ],
    "mission": {
        "title": "Make it measurably faster",
        "goal_md": md("""
            Load-test StackScout with Locust, profile the endpoint with the worst p95, fix the real cause, prove the gain
            with an identical second run, and lock it in with a query-count guard test. Add web-vitals reporting and
            Lighthouse numbers for the frontend. Everything lands in `docs/PERF.md`.
        """),
        "steps": [
            {"title": "Prepare a production-like run", "detail_md": md("""
                - Seed at least 1,000 jobs (your ingestion or a seed script) - small tables hide N+1s and missing indexes.
                - Create a dedicated load-test user and set `RATE_LIMIT_ENABLED=false` for the run (day 38) or exempt
                  that user, otherwise you load-test your rate limiter.
                - Start the API without the reloader:
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pip install locust snakeviz py-spy
                python -m uvicorn stackscout.api.main:app --port 8000 --workers 1 --log-level warning
                ```
            """)},
            {"title": "Write backend/loadtest/locustfile.py", "detail_md": md("""
                One `HttpUser` subclass with `wait_time = between(0.5, 2)`, an `on_start` that logs in and stores the
                bearer token in `self.client.headers`, and weighted tasks that mirror real use:
                `GET /api/jobs?limit=20` (weight 5), `GET /api/jobs/{id}` (2, `name="/api/jobs/[id]"`),
                `GET /api/skills/top?n=10` (2) and `GET /api/analytics/skills-trend?skills=python,react` (1).
                Read the credentials from environment variables, never hard-code a real password.
            """)},
            {"title": "Baseline run", "detail_md": md("""
                Warm up for 30 s (a throwaway run), then from `backend/` (Locust does not create folders):
                ```powershell
                mkdir ..\\docs\\perf -Force
                locust -f loadtest\\locustfile.py --headless -u 50 -r 10 -t 2m --host http://localhost:8000 `
                  --csv ..\\docs\\perf\\before --only-summary
                ```
                Repeat three times and keep the median run's CSVs. Note RPS, p50, p95, p99 and failures from the
                `Aggregated` row and per endpoint, and compare with `GET /api/metrics` (day 37).
            """)},
            {"title": "Profile the slowest endpoint", "detail_md": md("""
                Take the endpoint with the worst p95. Either write `backend/scripts/profile_endpoint.py` (TestClient,
                warm-up call, 50 calls inside `with cProfile.Profile() as pr`, `pr.dump_stats("../docs/perf/<name>.prof")`)
                and open it with `snakeviz`, or run the server under
                `py-spy record -o ..\\docs\\perf\\api.svg -- python -m uvicorn stackscout.api.main:app --port 8000`
                while Locust runs. Write down the hot path in one sentence before you change anything.
            """)},
            {"title": "Fix the root cause - one change", "detail_md": md("""
                Typical findings: lazy-loaded skills per job (add `.options(selectinload(Job.skills))`), a filter or
                sort without an index (Alembic migration adding it), repeated computation per request (cache it), a
                blocking call inside `async def` (async client, `asyncio.to_thread`, or make the endpoint `def`).
                Change one thing so the before/after difference has one explanation.
            """)},
            {"title": "Guard it: backend/tests/test_perf_guards.py", "detail_md": md("""
                ```python
                @contextmanager
                def count_queries(engine: Engine) -> Iterator[list[str]]:
                    statements: list[str] = []
                    def on_execute(conn, cursor, statement, parameters, context, executemany):
                        statements.append(statement)
                    event.listen(engine, "before_cursor_execute", on_execute)
                    try:
                        yield statements
                    finally:
                        event.remove(engine, "before_cursor_execute", on_execute)
                ```
                Use the test engine from your day-20 fixtures, seed ~30 jobs with skills, then assert that
                `GET /api/jobs?limit=20` runs the **same** number of queries as `limit=5` (no growth with page size) and
                no more than a small constant. Print the statements in the assertion message so a failure explains itself.
            """)},
            {"title": "After run with identical settings", "detail_md": md("""
                Restart the server the same way, warm up, and repeat the exact command with
                `--csv ..\\docs\\perf\\after`. Same users, spawn rate, duration, data and machine - otherwise the
                comparison is invalid.
            """)},
            {"title": "Frontend: web-vitals + Lighthouse", "detail_md": md("""
                `npm install web-vitals`, create `frontend/src/lib/vitals.ts` exporting
                `reportWebVitals(report: (metric: Metric) => void)` that registers `onLCP`, `onINP` and `onCLS` once,
                and call it from `main.tsx` (console in dev). Then `npm run build && npm run preview` and record the
                median of three Lighthouse runs (Performance score, LCP, TBT, CLS). Fix one thing if you can (image
                `width`/`height`, `fetchPriority`, a lazy route) and record again.
            """)},
            {"title": "Write docs/PERF.md and push", "detail_md": md("""
                ```markdown
                ## Load test (day 40)
                Settings: Locust 50 users, spawn 10/s, 2 min, 1,200 jobs, uvicorn 1 worker, same laptop, median of 3 runs.
                | Endpoint | RPS before | RPS after | p50 | p95 before | p95 after | p99 | Failures |
                |---|---|---|---|---|---|---|---|
                Root cause: ... (profile: docs/perf/jobs.prof). Fix: ... Guard: tests/test_perf_guards.py.

                ## Lighthouse (day 40)
                | Build | Performance | LCP | TBT | CLS |
                ```
                ```bash
                git add -A
                git commit -m "perf: fix slowest endpoint, locust before/after, web vitals (day 40)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/loadtest/locustfile.py`** - one `locust.HttpUser` subclass with `wait_time = between(...)`, an
            `on_start` that logs in, and weighted `@task`s for `/api/jobs`, `/api/jobs/{id}` (grouped as
            `name="/api/jobs/[id]"`), `/api/skills/top` and `/api/analytics/skills-trend`. Credentials come from env vars.

            **Evidence:** `docs/perf/before_stats.csv` and `docs/perf/after_stats.csv` (plus the other Locust CSVs) from
            two headless runs with identical settings.

            **`docs/PERF.md`** gains `## Load test (day 40)`: the settings, a before/after table with RPS, p50, p95, p99
            and failures (aggregate + the fixed endpoint), the root cause, the fix and the profile used; and Lighthouse
            numbers (Performance, LCP, TBT, CLS) for the production build.

            **`backend/tests/test_perf_guards.py`** - a `count_queries(engine)` helper built on
            `sqlalchemy.event.listen(engine, "before_cursor_execute", ...)`; a test proving `GET /api/jobs` runs the same
            small number of queries for `limit=5` and `limit=20`.

            **`frontend/src/lib/vitals.ts`** - `reportWebVitals(report: (metric: Metric) => void): void` registering
            `onLCP`, `onINP` and `onCLS` from `web-vitals`; called once from `main.tsx`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Locustfile, guard test, vitals module and Locust CSVs exist", "required": True,
             "paths": ["backend/loadtest/locustfile.py", "backend/tests/test_perf_guards.py", "frontend/src/lib/vitals.ts",
                       "docs/PERF.md", "docs/perf/before_stats.csv", "docs/perf/after_stats.csv"]},
            {"id": "locust-user", "type": "grep", "label": "locustfile defines an HttpUser", "required": True,
             "path": "backend/loadtest/locustfile.py", "pattern": "class \\w+\\(HttpUser\\)"},
            {"id": "query-counter", "type": "grep", "label": "Guard test counts queries with a SQLAlchemy event", "required": True,
             "path": "backend/tests/test_perf_guards.py", "pattern": "before_cursor_execute"},
            {"id": "vitals-inp", "type": "grep", "label": "vitals.ts reports INP", "required": True,
             "path": "frontend/src/lib/vitals.ts", "pattern": "onINP"},
            {"id": "perf-section", "type": "grep", "label": "PERF.md has the day-40 load-test section", "required": True,
             "path": "docs/PERF.md", "pattern": "^## Load test"},
            {"id": "perf-p95", "type": "grep", "label": "PERF.md reports p95", "required": True,
             "path": "docs/PERF.md", "pattern": "p95"},
            {"id": "perf-lighthouse", "type": "grep", "label": "PERF.md records Lighthouse numbers", "required": True,
             "path": "docs/PERF.md", "pattern": "[Ll]ighthouse"},
            {"id": "tests", "type": "command", "label": "Your query-count guard passes", "required": True,
             "cmd": "python -m pytest -q tests/test_perf_guards.py", "cwd": "backend"},
            {"id": "build", "type": "command", "label": "Frontend production build succeeds", "required": True,
             "cmd": "npm run build", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: performance work", "required": True,
             "criteria": [
                 "The before and after Locust runs use identical settings (users, spawn rate, duration, data size, server flags) and PERF.md states them; numbers come from the committed CSVs.",
                 "PERF.md names the endpoint that was slowest by p95, the profiling evidence (cProfile/snakeviz, py-spy or pyinstrument output) and the root cause in one or two sentences.",
                 "Exactly one focused code change explains the improvement (eager loading, index migration, cache, or removing a blocking call), and the after run shows a real p95 and/or RPS gain without new failures.",
                 "test_perf_guards.py counts SQL statements via a before_cursor_execute listener and fails if GET /api/jobs issues more queries for a bigger page.",
                 "vitals.ts registers onLCP/onINP/onCLS once (not inside a component) and PERF.md records Lighthouse numbers measured on npm run preview, not the dev server.",
             ]},
            {"id": "locust-runs", "type": "manual", "label": "Ran Locust headless before and after against uvicorn without --reload, same settings, warm-up discarded", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add `POST /api/vitals` storing web-vitals samples (Redis list or a table) and show their p75 per metric on the ops dashboard.",
            "Re-run the test with k6's `constant-arrival-rate` executor at a fixed 100 RPS and compare the tail latency with Locust's closed-loop numbers.",
            "Find the knee: ramp Locust from 10 to 200 users and record the user count where p95 crosses 500 ms.",
            "Run uvicorn with 2 and 4 workers and explain the RPS change in PERF.md (CPU-bound or DB-bound?).",
        ],
        "commit_message": "perf: fix slowest endpoint, locust before/after, web vitals (day 40)",
        "demo_md": md("""
            ```text
            > python -m pytest -q tests/test_perf_guards.py
            ..                                                       [100%]
            > type ..\\docs\\perf\\after_stats.csv | findstr Aggregated
            ,Aggregated,9120,0,38,52.4,9,610,1830.2,75.9,0.0,38,45,51,56,80,120,190,260,540,610,610
            ```
            PERF.md: `GET /api/jobs` p95 640 ms -> 120 ms at 50 users after replacing per-job lazy loads with
            `selectinload` (21 queries -> 2 per request).
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d40-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "In `pstats`, which sort key ranks functions by time spent **including** the functions they call?",
                     "options": ["tottime", "cumulative", "ncalls", "filename"], "answer": 1,
                     "explain_md": "`cumulative` (cumtime) includes callees, so it shows where the time goes from the top down. `tottime` counts only the function's own body - useful for finding the hot leaf, but a slow endpoint wrapper would look cheap there."},
                    {"id": "d40-e2", "type": "mcq", "topic": "react",
                     "prompt_md": "Which Core Web Vital measures how quickly the page responds to clicks, taps and key presses (it replaced FID in 2024)?",
                     "options": ["LCP", "CLS", "INP", "TTFB"], "answer": 2,
                     "explain_md": "INP (Interaction to Next Paint) measures the delay from user input to the next frame across the visit. LCP measures loading of the main content, CLS visual stability, and TTFB is a server timing, not a Core Web Vital."},
                    {"id": "d40-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "What does `locust ... --headless -u 50 -r 10 -t 2m` mean?",
                     "options": ["50 requests per second for 10 minutes", "50 concurrent users, spawned at 10 users per second, running for 2 minutes", "50 workers with 10 threads each", "Retry failed requests 10 times for 2 minutes"], "answer": 1,
                     "explain_md": "`-u` is the number of simulated users, `-r` the spawn rate (users started per second) and `-t` the run time. RPS is an outcome of users x their behaviour, not a setting in Locust's default user model."},
                    {"id": "d40-e4", "type": "fill", "topic": "react",
                     "prompt_md": "A page has \"good\" LCP when the 75th percentile is at most ____ seconds.",
                     "answers": ["2.5", "2.5s", "2.5 s", "2500 ms", "2500ms"], "match": "ci",
                     "explain_md": "LCP is good at <= 2.5 s and poor above 4 s, measured at p75 of page loads. INP is good at <= 200 ms and CLS at <= 0.1."},
                    {"id": "d40-e5", "type": "mcq", "topic": "python",
                     "prompt_md": "Which tool can sample a Python process that is already running, without changing its code or restarting it?",
                     "options": ["cProfile", "py-spy", "pytest", "timeit"], "answer": 1,
                     "explain_md": "py-spy reads the target process's memory and samples its stacks (`py-spy top --pid N` or `record`). cProfile must be enabled inside the program, and timeit only times snippets you write."},
                    {"id": "d40-e6", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that apply - which practices make a before/after load-test comparison trustworthy?",
                     "options": ["Identical users, spawn rate, duration and data volume in both runs", "A warm-up period that is discarded", "Several runs per side, reporting the median", "Running the after test against the dev server with --reload for faster iteration", "Lowering the user count in the after run to match the new capacity"], "answers": [0, 1, 2],
                     "explain_md": "Comparisons are only valid when everything but the code change is held constant, cold-start effects are excluded and noise is averaged out. A reloading dev server or a different load profile changes the experiment itself."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d40-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import asyncio, time

                        async def handler(i, log):
                            log.append(f"start {i}")
                            time.sleep(0.01)
                            log.append(f"end {i}")

                        async def main():
                            log = []
                            await asyncio.gather(handler(1, log), handler(2, log))
                            print(" | ".join(log))

                        asyncio.run(main())
                        ```
                     """),
                     "answers": ["start 1 | end 1 | start 2 | end 2"],
                     "explain_md": "`time.sleep` never yields to the event loop, so handler 1 runs start-to-end before handler 2 even starts - no concurrency at all. With `await asyncio.sleep(0.01)` you would see `start 1 | start 2 | end 1 | end 2`. In a FastAPI `async def` endpoint, the same blocking call freezes every other request."},
                    {"id": "d40-m2", "type": "fill", "topic": "stack",
                     "prompt_md": "Your API serves 200 requests per second with an average latency of 250 ms. By Little's law, about how many requests are in flight at any moment? (a number)",
                     "answers": ["50", "~50", "about 50"], "match": "ci",
                     "explain_md": "L = lambda x W = 200 req/s x 0.25 s = 50. If your DB pool only has 10 connections and every request needs one, 40 requests are always queueing - latency will grow until something gives."},
                    {"id": "d40-m3", "type": "fill", "topic": "python",
                     "prompt_md": md("""
                        `Job.skills` is a default (lazy) relationship. How many SELECT statements does this run when the
                        page contains 20 jobs?

                        ```python
                        jobs = session.scalars(select(Job).limit(20)).all()
                        payload = [{"id": j.id, "skills": [s.name for s in j.skills]} for j in jobs]
                        ```
                     """),
                     "answers": ["21"], "match": "ci",
                     "explain_md": "One query for the jobs plus one lazy load per job when `j.skills` is first touched: 1 + 20 = 21 - the N+1 pattern. `select(Job).options(selectinload(Job.skills))` turns it into 2 queries regardless of page size, which is exactly what your guard test asserts."},
                    {"id": "d40-m4", "type": "mcq", "topic": "react",
                     "prompt_md": "Lighthouse reports CLS 0.31 on the jobs page: company logos load and push the job titles down. Which change fixes it most directly?",
                     "options": ["Add loading=\"lazy\" to the logos", "Give each <img> explicit width and height (or a CSS aspect-ratio) so space is reserved before it loads", "Increase the server's cache TTL", "Convert the page to a lazy route"], "answer": 1,
                     "explain_md": "Layout shift happens when content arrives without reserved space. Explicit dimensions let the browser lay out the box before the bytes arrive. Lazy loading can even make the shift later and more noticeable; caching and code splitting address loading time, not stability."},
                    {"id": "d40-m5", "type": "mcq", "topic": "stack",
                     "prompt_md": "Your Locust stats table has 1,200 separate rows like `GET /api/jobs/hn-4411`, `GET /api/jobs/hn-4412`, ... each with a few requests. What is the fix?",
                     "options": ["Run fewer users", "Pass name=\"/api/jobs/[id]\" to self.client.get so all detail requests share one stats row", "Use --only-summary", "Switch to k6"], "answer": 1,
                     "explain_md": "Locust groups statistics by request name, which defaults to the URL. The `name=` argument groups dynamic URLs, giving one row with meaningful percentiles. `--only-summary` just hides the periodic printout."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d40-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Build an N+1 detector for captured SQL. Implement `find_n_plus_one(statements, threshold=5)`:

                        1. Normalise each statement: replace single-quoted string literals (`'...'`, where `''` is an escaped
                           quote) with `?`, then replace standalone numbers (`42`, `3.5`) with `?` - digits inside identifiers
                           like `t1` stay - then collapse whitespace runs to one space and strip.
                        2. Count identical normalised statements.
                        3. Return `[(normalised_sql, count)]` for counts `>= threshold`, sorted by count descending, then SQL
                           ascending.

                        `find_n_plus_one(["SELECT * FROM jobs"] + [f"SELECT * FROM skills WHERE job_id = {i}" for i in range(20)])`
                        returns `[("SELECT * FROM skills WHERE job_id = ?", 20)]`.
                     """),
                     "starter": "def find_n_plus_one(statements, threshold=5):\n    # your code here\n    return []\n",
                     "tests": [
                         {"name": "classic N+1", "code": "stmts = ['SELECT * FROM jobs LIMIT 20'] + [f'SELECT * FROM skills WHERE job_id = {i}' for i in range(20)]\nassert find_n_plus_one(stmts) == [('SELECT * FROM skills WHERE job_id = ?', 20)]"},
                         {"name": "strings and whitespace normalise", "code": "stmts = [\"SELECT id FROM jobs WHERE company = 'Acme'\", \"SELECT  id FROM jobs\\nWHERE company = 'O''Brien Labs'\"] * 3\nassert find_n_plus_one(stmts, threshold=6) == [(\"SELECT id FROM jobs WHERE company = ?\", 6)]"},
                         {"name": "identifiers keep their digits", "code": "stmts = [f'SELECT t1.id FROM jobs t1 WHERE t1.score > {i}.5' for i in range(5)]\nassert find_n_plus_one(stmts) == [('SELECT t1.id FROM jobs t1 WHERE t1.score > ?', 5)]"},
                         {"name": "threshold and ordering", "code": "a = [f'SELECT name FROM skills WHERE id = {i}' for i in range(6)]\nb = [f'SELECT title FROM jobs WHERE id = {i}' for i in range(6)]\nc = [f'SELECT * FROM users WHERE id = {i}' for i in range(4)]\nd = [f'SELECT * FROM alerts WHERE id = {i}' for i in range(9)]\nassert find_n_plus_one(a + b + c + d) == [('SELECT * FROM alerts WHERE id = ?', 9), ('SELECT name FROM skills WHERE id = ?', 6), ('SELECT title FROM jobs WHERE id = ?', 6)]"},
                     ],
                     "solution": r'''import re
from collections import Counter

_STRING = re.compile(r"'(?:[^']|'')*'")
_NUMBER = re.compile(r"\b\d+(?:\.\d+)?\b")
_SPACE = re.compile(r"\s+")


def normalise(sql):
    sql = _STRING.sub("?", sql)
    sql = _NUMBER.sub("?", sql)
    return _SPACE.sub(" ", sql).strip()


def find_n_plus_one(statements, threshold=5):
    counts = Counter(normalise(s) for s in statements)
    hits = [(sql, n) for sql, n in counts.items() if n >= threshold]
    return sorted(hits, key=lambda item: (-item[1], item[0]))
''',
                     "explain_md": "Replace strings before numbers so digits inside literals disappear with the literal. `\\b\\d+` needs a word boundary, which does not exist between `t` and `1`, so identifiers survive. A `Counter` gives the repetition counts and the sort key `(-count, sql)` yields descending counts with alphabetical ties. This is how tools like Django Debug Toolbar flag 'similar queries'."},
                    {"id": "d40-h2", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Compare two Locust runs from their `*_stats.csv` contents. Implement
                        `compare_runs(before: str, after: str, name: str = "Aggregated") -> dict` using the standard `csv` module:

                        - find the row whose `Name` column equals `name` in each file;
                        - return `{"rps": [b, a], "p95": [b, a], "failures": [b, a], "p95_change_pct": x}` where rps is
                          `Requests/s` rounded to 1 decimal, p95 is the `95%` column as an int, failures is `Failure Count` as an
                          int, and `p95_change_pct = round((p95_after - p95_before) / p95_before * 100, 1)`;
                        - raise `ValueError` if the row is missing in either file or its `95%` is `N/A`.

                        The header is Locust's real one: `""" + LOCUST_HEADER + """`.
                     """),
                     "starter": "import csv\nimport io\n\ndef compare_runs(before, after, name='Aggregated'):\n    # your code here\n    return {}\n",
                     "tests": [
                         {"name": "aggregated row", "code": "H = '" + LOCUST_HEADER + "'\nb = '\\n'.join([H, 'GET,/api/jobs,2000,10,200,260.1,20,2600,1800,33.2,0.2,200,240,280,320,520,980,1500,1900,2500,2600,2600', ',Aggregated,3000,12,180,240.5,15,2600,210,49.8,0.2,180,220,260,300,480,950,1400,1900,2500,2600,2600'])\na = '\\n'.join([H, 'GET,/api/jobs,3100,0,55,70.3,9,900,1800,51.6,0.0,55,65,75,85,110,170,240,380,800,900,900', ',Aggregated,4500,0,60,75.2,10,900,210,74.6,0.0,60,70,80,90,120,180,260,400,800,900,900'])\nassert compare_runs(b, a) == {'rps': [49.8, 74.6], 'p95': [950, 180], 'failures': [12, 0], 'p95_change_pct': -81.1}"},
                         {"name": "named endpoint row", "code": "H = '" + LOCUST_HEADER + "'\nb = '\\n'.join([H, 'GET,/api/jobs,2000,10,200,260.1,20,2600,1800,33.24,0.2,200,240,280,320,520,980,1500,1900,2500,2600,2600'])\na = '\\n'.join([H, 'GET,/api/jobs,3100,0,55,70.3,9,900,1800,51.66,0.0,55,65,75,85,110,170,240,380,800,900,900'])\nassert compare_runs(b, a, '/api/jobs') == {'rps': [33.2, 51.7], 'p95': [980, 170], 'failures': [10, 0], 'p95_change_pct': -82.7}"},
                         {"name": "missing row raises", "code": "H = '" + LOCUST_HEADER + "'\nb = '\\n'.join([H, ',Aggregated,0,0,0,0.0,0,0,0,0.0,0.0,N/A,N/A,N/A,N/A,N/A,N/A,N/A,N/A,N/A,N/A,N/A'])\ntry:\n    compare_runs(b, b)\n    raise AssertionError('expected ValueError for N/A')\nexcept ValueError:\n    pass\ntry:\n    compare_runs(b, b, '/nope')\n    raise AssertionError('expected ValueError for a missing row')\nexcept ValueError:\n    pass"},
                     ],
                     "solution": "import csv\nimport io\n\n\ndef _row(text, name):\n    for row in csv.DictReader(io.StringIO(text)):\n        if row['Name'] == name:\n            if row['95%'] == 'N/A':\n                raise ValueError(f'no data for {name}')\n            return row\n    raise ValueError(f'row {name!r} not found')\n\n\ndef compare_runs(before, after, name='Aggregated'):\n    b, a = _row(before, name), _row(after, name)\n    p95 = [int(b['95%']), int(a['95%'])]\n    return {\n        'rps': [round(float(b['Requests/s']), 1), round(float(a['Requests/s']), 1)],\n        'p95': p95,\n        'failures': [int(b['Failure Count']), int(a['Failure Count'])],\n        'p95_change_pct': round((p95[1] - p95[0]) / p95[0] * 100, 1),\n    }\n",
                     "explain_md": "`csv.DictReader` keys each row by the header, so you can address `Requests/s` and `95%` by name instead of by fragile column index. Validating `N/A` matters: a run with zero requests still writes an `Aggregated` row, and silently comparing it would produce nonsense (or a ZeroDivisionError)."},
                    {"id": "d40-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Summarise web-vitals samples collected from real users. Implement `summarizeVitals(samples)` where each
                        sample is `{ name, value }`:

                        - only `LCP`, `INP` and `CLS` count (ignore other names);
                        - per metric compute the **p75** by nearest rank: sort values ascending (numerically!), take index
                          `Math.ceil(0.75 * n) - 1`;
                        - rate it with thresholds `LCP [2500, 4000]`, `INP [200, 500]`, `CLS [0.1, 0.25]`: `<= good` ->
                          `'good'`, `<= poor` -> `'needs-improvement'`, otherwise `'poor'`;
                        - return `{ LCP: { p75, rating }, ... }` with only the metrics that had samples.

                        `summarizeVitals([{name:'LCP', value: 900}, {name:'LCP', value: 3000}, {name:'LCP', value: 1200}, {name:'LCP', value: 2600}])`
                        returns `{ LCP: { p75: 2600, rating: 'needs-improvement' } }`.
                     """),
                     "starter": "function summarizeVitals(samples) {\n  // your code here\n  return {};\n}\n",
                     "tests": [
                         {"name": "numeric sort, not string sort", "code": "assert.deepStrictEqual(summarizeVitals([{ name: 'LCP', value: 900 }, { name: 'LCP', value: 3000 }, { name: 'LCP', value: 1200 }, { name: 'LCP', value: 2600 }]), { LCP: { p75: 2600, rating: 'needs-improvement' } });"},
                         {"name": "several metrics and boundaries", "code": "const s = [80, 120, 600].map((v) => ({ name: 'INP', value: v })).concat([0.02, 0.05, 0.1, 0.3].map((v) => ({ name: 'CLS', value: v })));\nassert.deepStrictEqual(summarizeVitals(s), { INP: { p75: 600, rating: 'poor' }, CLS: { p75: 0.1, rating: 'good' } });"},
                         {"name": "unknown metrics ignored", "code": "assert.deepStrictEqual(summarizeVitals([{ name: 'FID', value: 50 }, { name: 'TTFB', value: 900 }]), {});\nassert.deepStrictEqual(summarizeVitals([]), {});"},
                     ],
                     "solution": "const THRESHOLDS = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] };\n\nfunction summarizeVitals(samples) {\n  const groups = {};\n  for (const { name, value } of samples) {\n    if (!Object.hasOwn(THRESHOLDS, name)) continue;\n    (groups[name] ||= []).push(value);\n  }\n  const out = {};\n  for (const [name, values] of Object.entries(groups)) {\n    values.sort((a, b) => a - b);\n    const p75 = values[Math.ceil(0.75 * values.length) - 1];\n    const [good, poor] = THRESHOLDS[name];\n    const rating = p75 <= good ? 'good' : p75 <= poor ? 'needs-improvement' : 'poor';\n    out[name] = { p75, rating };\n  }\n  return out;\n}\n",
                     "explain_md": "`Array.prototype.sort()` without a comparator sorts as strings, so `[900, 3000, 1200, 2600]` becomes `[1200, 2600, 3000, 900]` and the p75 would be 3000 ('poor') - always pass `(a, b) => a - b`. Nearest rank returns a real observed value, and `Object.hasOwn` avoids treating inherited names like `toString` as metrics. Thresholds are inclusive on the good side, matching web-vitals."},
                    {"id": "d40-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "You changed `GET /api/jobs/{id}/similar` from `def` to `async def` to \"make it faster\" but kept a `requests.get(...)` call to an external enrichment API inside. Under 50 users, p95 jumps from 180 ms to 2.4 s while CPU stays at 15%. What happened and what is the right fix?",
                     "options": ["Async endpoints are slower in general - revert all endpoints to def", "The blocking requests.get now runs on the event loop and serialises every request; use httpx.AsyncClient (or asyncio.to_thread), or keep the endpoint def so it runs in the threadpool", "The CPU is the bottleneck - add uvicorn workers", "requests has no timeout by default - add timeout=30 and the latency will drop"], "answer": 1,
                     "explain_md": "A sync `def` endpoint runs in FastAPI's threadpool, so the blocking call only ties up one thread. In `async def` it runs on the event loop and every other request waits behind it - low CPU plus exploding latency is the signature. Async is only faster when everything inside awaits. A timeout is good hygiene but does not stop the blocking; more workers only multiplies the stalled loops."},
                ],
            },
        ],
    },
})
