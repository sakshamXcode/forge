"""Day 29 - Redis & code splitting. (Phase 3 opener: Redis joins the stack.)"""
from _build import md, write_day

write_day({
    "day": 29,
    "week": 5,
    "phase": 3,
    "kind": "learn",
    "title": "Redis & code splitting",
    "tagline": "The fastest query is the one you never run - and the fastest JavaScript is the chunk you never download.",
    "summary_md": md("""
        Phase 3 starts: StackScout becomes an async system, and Redis is its backbone (cache today, Celery broker
        tomorrow, pub/sub on day 34). You learn cache-aside with TTLs and safe invalidation, the Redis data structures
        startups actually use, and route-level code splitting in React.
        **Ship:** Redis in `compose.yaml`, a cached `GET /api/skills/top` with an `X-Cache` header, lazy routes, and
        before/after bundle numbers in `docs/PERF.md`.
    """),
    "minutes": {"learn": 65, "build": 85, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Redis with redis-py: caching",
            "minutes": 25,
            "why_md": md("""
                Redis sits in front of almost every startup database: it answers in well under a millisecond, while
                your aggregate SQL query takes tens of milliseconds and gets slower as data grows. `GET /api/skills/top`
                runs a `GROUP BY` over every job on every dashboard load - today you put a cache-aside layer in front
                of it that can never take the site down.
            """),
            "body_md": md("""
                ### 1. Connect
                ```powershell
                docker compose up -d redis                      # after mission step 1
                docker compose exec redis redis-cli ping        # PONG
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pip install redis fakeredis
                ```
                ```python
                import redis

                r = redis.Redis.from_url(
                    "redis://localhost:6379/0",
                    decode_responses=True,       # str instead of bytes
                    socket_connect_timeout=1,    # fail fast when Redis is down
                    socket_timeout=1,
                )
                r.ping()                                # True
                r.set("greeting", "hello", ex=60)       # SET greeting hello EX 60
                r.get("greeting")                       # 'hello'  (None if missing or expired)
                r.ttl("greeting")                       # 60..1;  -1 = no expiry, -2 = no such key
                ```
                The client keeps a **connection pool**: create it once per process (module level or `lru_cache`),
                never per request.

                ### 2. Strings, hashes and TTL
                | Command | redis-py | Use |
                |---|---|---|
                | `SET k v EX 300` | `r.set(k, v, ex=300)` | cached JSON blob with TTL |
                | `INCR k` | `r.incr(k)` | counters (atomic) |
                | `EXPIRE k 60` / `TTL k` | `r.expire(k, 60)` / `r.ttl(k)` | add / inspect expiry |
                | `HSET k f v` / `HGETALL k` | `r.hset(k, mapping={...})` / `r.hgetall(k)` | small objects, partial updates |
                | `UNLINK k1 k2` | `r.unlink(k1, k2)` | delete without blocking (DEL frees memory inline) |

                ### 3. Cache-aside (lazy loading)
                The application owns the cache: **read cache -> on a miss read the database -> write the cache with a
                TTL -> return**. The database stays the source of truth.
                ```python
                import json

                def company_profile(r: redis.Redis, company_id: int) -> dict:
                    key = f"stackscout:v1:company:{company_id}"
                    cached = r.get(key)
                    if cached is not None:                 # hit
                        return json.loads(cached)
                    profile = load_company_from_db(company_id)   # miss: slow path
                    r.set(key, json.dumps(profile), ex=600)
                    return profile
                ```
                Your mission generalises this into `get_or_set(r, key, ttl, compute)` that also reports hit/miss.

                ### 4. Keys and invalidation
                - **Key = namespace : version : entity : every parameter that changes the answer** -
                  `stackscout:v1:skills:top:10`. Forget a parameter (`n`, or the user id on a per-user endpoint) and
                  you serve one request's answer to another. That is a data leak, not just a stale value.
                - **TTL is the safety net**; explicit invalidation keeps data fresh: delete the key when the
                  underlying data changes, delete by prefix (SCAN + UNLINK), or bump the version (`v1` -> `v2`).
                - **Never `KEYS *` in production** - it is O(N) and blocks the single-threaded server. Use `SCAN`:
                ```python
                for key in r.scan_iter(match="stackscout:v1:skills:*", count=500):
                    r.unlink(key)
                ```
                - **Stampede**: a hot key expires and 500 requests recompute it at once. Fixes: a short lock
                  (`r.set("lock:" + key, "1", nx=True, ex=10)`), serving the stale value while one worker refreshes,
                  or adding random jitter to TTLs so keys do not all expire together.

                ### 5. Serialisation
                Store JSON: it is portable, debuggable in `redis-cli` and safe. JSON has no tuples or datetimes:
                a tuple comes back as a list, so use `json.dumps(value, default=str)` or Pydantic
                (`model.model_dump_json()` / `Model.model_validate_json(raw)`). **Never `pickle` data you read back from
                a shared cache** - unpickling attacker-controlled bytes is remote code execution.

                ### 6. Fail open
                A cache is an optimisation. If Redis is down, serve from the database and log a warning:
                ```python
                try:
                    cached = r.get(key)
                except redis.RedisError as exc:   # ConnectionError, TimeoutError, ...
                    log.warning("cache unavailable", extra={"key": key, "error": str(exc)})
                    return compute(), False
                ```
                Without short socket timeouts a dead Redis adds seconds to every request even though you catch the
                error - fail **fast** as well as open.

                ### Interview angle
                "How do you keep a cache consistent?" Name the strategy (cache-aside + TTL + delete-on-write), the
                failure modes (stale reads between write and delete, stampedes, leaking per-user data through a bad
                key) and how you measured it (hit rate, p95 before/after).
            """),
            "key_points": [
                "Cache-aside: read cache, on miss read DB and write cache with a TTL",
                "Keys include a namespace, a version and every parameter that changes the result",
                "Always set a TTL; invalidate explicitly on writes (DEL, SCAN+UNLINK or version bump)",
                "Never KEYS in production - use SCAN",
                "Store JSON, never pickle; tuples come back as lists",
                "Fail open and fast: catch redis.RedisError and use short socket timeouts",
                "One client (connection pool) per process, not per request",
            ],
            "resources": [
                {"title": "redis-py documentation", "url": "https://redis.readthedocs.io/en/stable/", "kind": "docs"},
                {"title": "Redis docs - Python client guide (redis-py)", "url": "https://redis.io/docs/latest/develop/clients/redis-py/", "kind": "docs"},
                {"title": "Redis commands reference", "url": "https://redis.io/docs/latest/commands/", "kind": "docs"},
                {"title": "AWS - Caching strategies (lazy loading vs write-through)", "url": "https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html", "kind": "article"},
                {"title": "fakeredis - in-memory Redis for tests", "url": "https://fakeredis.readthedocs.io/en/latest/", "kind": "tool"},
            ],
            "videos": [
                {"title": "Redis in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=G1rOthIU-uo", "minutes": 3, "watch": "Whole video - the mental model."},
                {"title": "Redis Crash Course", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=jgpVdJB2sKQ", "watch": "The caching section (second half) shows cache-aside end to end; skip the install part, you use Docker."},
                {"title": "Cache Systems Every Developer Should Know", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=dGAgxozNWFE", "watch": "Whole video - where caches sit and the eviction/expiry vocabulary interviewers use."},
            ],
            "practice_md": md("""
                With Redis running, open `python` in the venv and time it: `time.perf_counter()` around
                `r.get("missing")` vs around your `/api/skills/top` query function. Then `r.set("demo", "1", ex=5)`,
                print `r.ttl("demo")` every second until it returns `-2`.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Code splitting & bundle size",
            "minutes": 20,
            "why_md": md("""
                JavaScript is the most expensive byte on the web: it must be downloaded, parsed, compiled and executed
                before the page responds. Startups ship admin pages, charts and editors that most visitors never open -
                route-level splitting keeps them out of the first load. Today you measure, split, and measure again.
            """),
            "body_md": md("""
                ### 1. Dynamic import = a split point
                `import("./pages/TrendsPage")` returns a Promise and tells the bundler "put this module (and what only
                it uses) in a separate chunk". `React.lazy` turns that Promise into a component:
                ```tsx
                import { lazy, Suspense } from "react";
                import { Route, Routes } from "react-router";
                import JobsPage from "./pages/JobsPage";            // eager: the landing route

                const JobDetailPage = lazy(() => import("./pages/JobDetailPage"));
                const MePage = lazy(() => import("./pages/MePage"));
                // named export? map it to default:
                const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));

                export default function AppRoutes() {
                  return (
                    <Suspense fallback={<p role="status" className="p-6">Loading...</p>}>
                      <Routes>
                        <Route path="/" element={<JobsPage />} />
                        <Route path="/jobs/:id" element={<JobDetailPage />} />
                        <Route path="/me" element={<MePage />} />
                        <Route path="/login" element={<LoginPage />} />
                      </Routes>
                    </Suspense>
                  );
                }
                ```
                Put `<Suspense>` **inside** your layout (around the `<Outlet />` or `<Routes>`), so the header and nav
                stay on screen while a chunk loads. (React Router's data-mode routers also accept a `lazy` property on a
                route object - same idea, the router loads the module.)

                ### 2. Measure before you cut
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm run build
                ```
                Vite prints every output file with its raw and gzip size:
                ```text
                dist/assets/index-C3d9efgh.js      412.31 kB | gzip: 131.02 kB
                dist/assets/MePage-D1x2y3z4.js      18.40 kB | gzip:   6.12 kB
                ```
                The number that matters for first load is the **entry chunk** (`index-*.js`) plus what it imports
                statically. Gzip (or brotli) is what actually travels over the network.

                ### 3. See what is inside: rollup-plugin-visualizer
                ```powershell
                npm install -D rollup-plugin-visualizer
                ```
                ```ts
                // vite.config.ts
                import { defineConfig } from "vite";
                import react from "@vitejs/plugin-react";
                import tailwindcss from "@tailwindcss/vite";
                import { visualizer } from "rollup-plugin-visualizer";

                export default defineConfig({
                  plugins: [
                    react(),
                    tailwindcss(),
                    visualizer({ filename: "stats.html", gzipSize: true, brotliSize: true }), // keep it last
                  ],
                });
                ```
                `npm run build` now writes `frontend/stats.html` - a treemap of every module by size. Look for the
                giants (chart libraries, date libraries, icon packs imported whole). Add `stats.html` to `.gitignore`.
                The plugin works with Vite's Rollup-compatible plugin API, including the Rolldown-based Vite 8.

                ### 4. Prefetch on intent
                A split chunk costs one extra round trip when the user navigates. Hide it by starting the download
                when they show intent:
                ```tsx
                const loadTrends = () => import("./pages/TrendsPage");
                const TrendsPage = lazy(loadTrends);
                <Link to="/trends" onMouseEnter={loadTrends} onFocus={loadTrends}>Trends</Link>
                ```
                The module cache makes the second `import()` free.

                ### Gotchas
                - **`lazy()` inside a component** creates a new component type on every render: the subtree remounts,
                  state is lost and the chunk is re-requested. Always call `lazy` at module top level.
                - **Splitting tiny components** adds requests and loading flashes for no gain - split routes and heavy
                  widgets (charts, editors), not buttons.
                - **Stale chunks after a deploy**: an open tab may request `MePage-OLDHASH.js` that no longer exists.
                  The import rejects; on day 31 your error boundary catches it and offers a reload.

                ### Interview angle
                Your resume says you cut an admin portal from 1.9 MB to 333 kB. Be ready to say how you **measured**
                (build output + visualizer, gzip numbers), **what** you split (routes, heavy chart code) and what you
                checked afterwards (no waterfalls, Lighthouse, zero functional regressions).
            """),
            "key_points": [
                "`import()` creates a split point; `React.lazy` + `<Suspense>` render it",
                "Call `lazy` at module top level, never inside a component",
                "Keep the landing route eager; lazy-load secondary routes and heavy widgets",
                "Measure the entry chunk's gzip size with `npm run build` before and after",
                "rollup-plugin-visualizer shows what is inside each chunk",
                "Prefetch chunks on hover/focus to hide the extra round trip",
            ],
            "resources": [
                {"title": "react.dev - lazy", "url": "https://react.dev/reference/react/lazy", "kind": "docs"},
                {"title": "react.dev - Suspense", "url": "https://react.dev/reference/react/Suspense", "kind": "docs"},
                {"title": "Vite - Building for production", "url": "https://vite.dev/guide/build", "kind": "docs"},
                {"title": "rollup-plugin-visualizer (GitHub)", "url": "https://github.com/btd/rollup-plugin-visualizer", "kind": "tool"},
                {"title": "web.dev - Reduce JavaScript payloads with code splitting", "url": "https://web.dev/articles/reduce-javascript-payloads-with-code-splitting", "kind": "article"},
            ],
            "videos": [
                {"title": "React.lazy - Code Splitting Your React App", "channel": "Covalence", "url": "https://www.youtube.com/watch?v=Uj8vTPUxXHI", "watch": "Whole video - lazy + Suspense in practice."},
                {"title": "Real-World React Performance: Code Splitting, Lazy Loading & Beyond", "channel": "Akilesh Rao", "url": "https://www.youtube.com/watch?v=MYV2NU3UaJE", "watch": "The parts on dynamic imports with Vite and reading bundle analysis."},
                {"title": "Vite in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=KCrXgy8qtjM", "minutes": 3, "watch": "Refresher on what Vite does at build time."},
            ],
            "practice_md": md("""
                Before touching the mission: run `npm run build` and copy the size of the biggest `.js` file. Then
                temporarily add `import "recharts";` to `main.tsx`, rebuild and see how much one careless import costs.
                Revert it.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Redis data structures & use cases",
            "minutes": 20,
            "why_md": md("""
                Redis is not "a key-value cache" - it is a server of data structures, and each one maps to a classic
                backend problem: queues, leaderboards, dedup sets, rate limiters, event streams, fan-out. This week
                StackScout uses lists (Celery's queue), sets, sorted sets, pub/sub and TTLs; knowing which to reach for
                is a standard system-design question.
            """),
            "body_md": md("""
                ### The toolbox
                | Structure | Commands | StackScout use |
                |---|---|---|
                | String | `SET/GET/INCR/EXPIRE` | cached JSON, counters, locks (`SET NX EX`) |
                | Hash | `HSET/HGET/HGETALL` | a job's hot fields, per-user settings |
                | List | `LPUSH/RPOP/BRPOP` | simple FIFO queues - Celery's Redis broker uses lists |
                | Set | `SADD/SISMEMBER/SCARD` | "have we seen job hn-123?" dedup |
                | Sorted set | `ZINCRBY/ZRANGE ... REV/ZREMRANGEBYSCORE` | top skills, sliding-window rate limits (day 38) |
                | Stream | `XADD/XRANGE/XREADGROUP` | durable event log with consumer groups |
                | Pub/Sub | `PUBLISH/SUBSCRIBE` | live progress fan-out to SSE clients (day 34) |

                ```python
                import redis
                r = redis.Redis.from_url("redis://localhost:6379/0", decode_responses=True)

                for skill in ["python", "react", "python", "fastapi", "python"]:
                    r.zincrby("skills:demand", 1, skill)
                r.zrange("skills:demand", 0, 2, desc=True, withscores=True)
                # [('python', 3.0), ('react', 1.0), ('fastapi', 1.0)]  (REV orders ties by member, descending)

                r.sadd("seen:hn", "hn-1", "hn-2")      # 2 (new members added)
                r.sadd("seen:hn", "hn-2")              # 0 (already there)

                r.lpush("queue", "job-1", "job-2")     # producer
                r.brpop(["queue"], timeout=5)          # ('queue', 'job-1') - consumer blocks up to 5 s

                r.xadd("ingest:events", {"type": "progress", "done": "3"})   # '1767225600000-0' style id
                ```

                ### Pub/Sub vs Streams vs Lists
                - **Pub/Sub** is fire-and-forget: a message goes to whoever is subscribed *right now*; nothing is
                  stored. Perfect for live progress (a missed tick is fine), wrong for work that must not be lost.
                - **Lists** are a queue: one consumer pops each item. If the consumer crashes after popping, the item
                  is gone - that is why Celery adds acknowledgements on top (day 30).
                - **Streams** keep history, support consumer groups and acknowledgements (`XACK`) - Kafka-like
                  semantics inside Redis.

                ### Rate limiting preview
                Fixed window in five lines (the sliding window with a sorted set comes on day 38):
                ```python
                def allow(r: redis.Redis, user: str, limit: int, window: int, now: float) -> bool:
                    key = f"rl:{user}:{int(now // window)}"   # one counter per window
                    count = r.incr(key)
                    if count == 1:
                        r.expire(key, window)                  # counter disappears with its window
                    return count <= limit
                ```
                Weakness: a burst at 0:59 and another at 1:00 lets through 2 x limit within two seconds.

                ### Redis in compose
                ```yaml
                services:
                  redis:
                    image: redis:8-alpine
                    ports: ["6379:6379"]
                    healthcheck:
                      test: ["CMD", "redis-cli", "ping"]
                      interval: 5s
                      timeout: 3s
                      retries: 10
                  api:
                    environment:
                      REDIS_URL: redis://redis:6379/0     # service name, not localhost, inside compose
                    depends_on:
                      redis:
                        condition: service_healthy
                ```

                ### Production facts interviewers probe
                - Commands run **one at a time** on a single thread, so each command is atomic; group several with
                  `MULTI/EXEC` (redis-py `pipeline(transaction=True)`) or a Lua script.
                - **Memory policy is per instance**: `allkeys-lru` is right for a pure cache, but on an instance that also
                  holds Celery queues it may evict your tasks - brokers want `noeviction`. Logical DBs (`/0`, `/1`)
                  share memory and policy; they only separate key names.
                - Persistence: RDB snapshots and/or AOF. A cache can lose everything; a broker should not.
                - Licensing: Redis 8 is available under AGPLv3 again (alongside RSALv2/SSPL); **Valkey** is the
                  BSD-licensed Linux Foundation fork - both speak the same protocol and work with redis-py.
            """),
            "key_points": [
                "Sorted sets for rankings and time windows; sets for dedup; lists for simple queues",
                "Pub/Sub stores nothing - only live subscribers get messages",
                "Streams add history, consumer groups and acks",
                "Each command is atomic; use MULTI/EXEC pipelines or Lua for multi-step atomicity",
                "Inside compose use the service name (redis://redis:6379/0), not localhost",
                "allkeys-lru suits a pure cache; a broker needs noeviction",
            ],
            "resources": [
                {"title": "Redis data types overview", "url": "https://redis.io/docs/latest/develop/data-types/", "kind": "docs"},
                {"title": "Redis Pub/Sub", "url": "https://redis.io/docs/latest/develop/pubsub/", "kind": "docs"},
                {"title": "Redis Streams introduction", "url": "https://redis.io/docs/latest/develop/data-types/streams/", "kind": "docs"},
                {"title": "Key eviction policies", "url": "https://redis.io/docs/latest/develop/reference/eviction/", "kind": "docs"},
                {"title": "Docker docs - Compose file: services and healthcheck", "url": "https://docs.docker.com/reference/compose-file/services/", "kind": "docs"},
            ],
            "videos": [
                {"title": "Redis Course - In-Memory Database Tutorial", "channel": "freeCodeCamp.org", "url": "https://www.youtube.com/watch?v=XCsS_NVAa1g", "watch": "Use the chapters: data types (lists, sets, sorted sets, hashes) and pub/sub."},
                {"title": "Ultimate Docker Compose Tutorial", "channel": "TechWorld with Nana", "url": "https://www.youtube.com/watch?v=SXwC9fSwct8", "watch": "Refresher on services, depends_on and healthchecks before you edit compose.yaml."},
            ],
            "practice_md": md("""
                In `docker compose exec redis redis-cli`: build a top-3 leaderboard with `ZINCRBY`, read it with
                `ZRANGE skills:demand 0 2 REV WITHSCORES`, then open a second terminal with `SUBSCRIBE demo` and
                `PUBLISH demo hello` from the first. Publish again after closing the subscriber - where did it go?
            """),
        },
    ],
    "mission": {
        "title": "Cache hot endpoints + lazy routes",
        "goal_md": md("""
            Put Redis into the dev stack, cache `GET /api/skills/top` with cache-aside + TTL (logged hits/misses and
            an `X-Cache` header), invalidate it when jobs change, and split the frontend bundle by route - with
            numbers before and after in `docs/PERF.md`.
        """),
        "steps": [
            {"title": "Add Redis to compose", "detail_md": md("""
                In `compose.yaml` add a `redis` service (`image: redis:8-alpine`, port `6379:6379`, healthcheck
                `["CMD", "redis-cli", "ping"]`) and give `api` the env var `REDIS_URL: redis://redis:6379/0` plus
                `depends_on: redis: condition: service_healthy` (see the stack lesson). Then:
                ```powershell
                cd C:\\Users\\you\\StackScout
                docker compose up -d redis
                docker compose ps                     # redis ... (healthy)
                docker compose exec redis redis-cli ping
                ```
            """)},
            {"title": "Dependencies and settings", "detail_md": md("""
                ```powershell
                cd backend
                .venv\\Scripts\\Activate.ps1
                python -m pip install redis fakeredis
                ```
                Add `redis` to your runtime dependencies and `fakeredis` to dev/test dependencies (wherever you keep
                them since day 12). In your `Settings` class (day 19) add
                `redis_url: str = "redis://localhost:6379/0"` and `cache_ttl_seconds: int = 300` - pydantic-settings
                maps them to the env vars `REDIS_URL` and `CACHE_TTL_SECONDS`. Locally you talk to `localhost`; inside
                compose to `redis`.
            """)},
            {"title": "Write backend/stackscout/cache.py", "detail_md": md("""
                ```python
                def get_redis() -> redis.Redis: ...            # one cached client; decode_responses=True; 1 s timeouts
                def cache_key(*parts: object, version: str = "v1") -> str: ...
                def get_or_set(r: redis.Redis, key: str, ttl: int, compute: Callable[[], T]) -> tuple[T, bool]: ...
                def invalidate_prefix(r: redis.Redis, prefix: str) -> int: ...
                ```
                Hints: decorate `get_redis` with `functools.lru_cache` so the pool is created once; `get_or_set` reads
                with `r.get`, returns `(json.loads(cached), True)` on a hit, otherwise computes, writes
                `r.set(key, json.dumps(value), ex=ttl)` and returns `(value, False)`. Wrap **both** Redis calls in
                `try/except redis.RedisError` and fall back to `compute()`. Log `"cache hit"` / `"cache miss"` with
                `extra={"key": key}`. `invalidate_prefix` uses `scan_iter(match=prefix + "*")` and `unlink`.
            """)},
            {"title": "Cache GET /api/skills/top", "detail_md": md("""
                Inject the client and the response in the skills router:
                ```python
                @router.get("/top")
                def top_skills(
                    response: Response,
                    r: Annotated[redis.Redis, Depends(get_redis)],
                    db: Annotated[Session, Depends(get_db)],
                    n: int = Query(10, ge=1, le=50),
                ) -> list[SkillCount]:
                    value, hit = get_or_set(r, cache_key("skills", "top", n), settings.cache_ttl_seconds,
                                            lambda: [...your existing query, as JSON-ready dicts...])
                    response.headers["X-Cache"] = "HIT" if hit else "MISS"
                    return value
                ```
                The response shape stays `[{"skill": str, "count": int}]` - only the speed changes.
            """)},
            {"title": "Invalidate on write", "detail_md": md("""
                Wherever jobs are inserted or deleted (your ingest save step from day 22, any seed/import command), call
                `invalidate_prefix(get_redis(), "stackscout:v1:skills:")` after the transaction commits - not before,
                or a concurrent request can re-cache the old answer. The TTL still bounds staleness if you miss a
                path.
            """)},
            {"title": "Tests with fakeredis", "detail_md": md("""
                Create `backend/tests/test_cache.py` with at least five tests, no real Redis needed:
                1. `cache_key("skills", "top", 10) == "stackscout:v1:skills:top:10"`;
                2. miss then hit with a `fakeredis.FakeRedis(decode_responses=True)` - `compute` runs once;
                3. a TTL is set (`0 < r.ttl(key) <= ttl`);
                4. a stub client whose `get`/`set` raise `redis.ConnectionError` still returns `(compute(), False)`;
                5. the endpoint returns `X-Cache: MISS` then `HIT` with `app.dependency_overrides[get_redis] = lambda: fake`.
                ```powershell
                python -m pytest -q tests/test_cache.py
                ```
            """)},
            {"title": "Split the frontend by route", "detail_md": md("""
                1. `npm run build` and write down the entry chunk size (raw + gzip) - this is **before**.
                2. `npm install -D rollup-plugin-visualizer`, add it to `vite.config.ts`, add `stats.html` to
                   `.gitignore`, build and open `frontend/stats.html`.
                3. Turn every route except the landing/jobs list into `lazy(() => import(...))` at module top level and
                   wrap the routes in `<Suspense>` inside your layout.
                4. Build again - **after**. Prefetch one route on hover if you like.
            """)},
            {"title": "Record the numbers", "detail_md": md("""
                Append to `docs/PERF.md`:
                ```markdown
                ## Bundle size (day 29)
                | Build | Entry chunk (raw) | Entry chunk (gzip) | Chunks |
                |---|---|---|---|
                | Before (no splitting) | 412.3 kB | 131.0 kB | 1 |
                | After (lazy routes)   | ...      | ...      | ... |

                ## Cache (day 29)
                GET /api/skills/top: miss ~__ ms, hit ~__ ms (curl -w "%{time_total}").
                ```
                Use your real numbers.
            """)},
            {"title": "Try it, commit and push", "detail_md": md("""
                ```bash
                curl -s -o /dev/null -D - "http://localhost:8000/api/skills/top?n=5" | grep -i x-cache   # MISS
                curl -s -o /dev/null -D - "http://localhost:8000/api/skills/top?n=5" | grep -i x-cache   # HIT
                docker compose exec redis redis-cli TTL stackscout:v1:skills:top:5
                git add -A
                git commit -m "feat(cache): redis cache-aside for top skills + lazy routes (day 29)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **Config:** `Settings.redis_url` (env `REDIS_URL`, default `redis://localhost:6379/0`) and
            `Settings.cache_ttl_seconds` (env `CACHE_TTL_SECONDS`, default `300`). `compose.yaml` has a `redis` service
            (`redis:8-alpine`, healthcheck `redis-cli ping`); `api` receives `REDIS_URL=redis://redis:6379/0`.

            **`backend/stackscout/cache.py`**
            - `get_redis() -> redis.Redis` - one cached client built from `settings.redis_url` with
              `decode_responses=True`; usable as a FastAPI dependency (tests override it).
            - `cache_key(*parts, version="v1") -> str` - `"stackscout:" + version + ":" + ":".join(str(p) for p in parts)`;
              `cache_key("skills", "top", 10) == "stackscout:v1:skills:top:10"`.
            - `get_or_set(r, key, ttl, compute) -> tuple[value, bool]` - JSON-serialised cache-aside; the bool is `True`
              on a hit; every write has `ex=ttl`; any `redis.RedisError` falls back to `(compute(), False)` and logs a
              warning; hits and misses are logged with the key.
            - `invalidate_prefix(r, prefix) -> int` - deletes all keys starting with `prefix` using `SCAN` (never
              `KEYS`) and returns how many were deleted.

            **API:** `GET /api/skills/top?n=10` keeps its shape `[{"skill": str, "count": int}]`, is cached under
            `cache_key("skills", "top", n)` and sets the header `X-Cache: HIT` or `X-Cache: MISS`. Inserting jobs
            invalidates the prefix `stackscout:v1:skills:`.

            **Frontend:** at least two routes are loaded with `React.lazy` inside a `<Suspense>` boundary; the landing
            route stays eager. `docs/PERF.md` contains a `## Bundle size (day 29)` section with before/after sizes.

            **Tests:** `backend/tests/test_cache.py` (fakeredis, no running Redis required).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Cache module, tests, compose and PERF.md exist", "required": True,
             "paths": ["backend/stackscout/cache.py", "backend/tests/test_cache.py", "compose.yaml", "docs/PERF.md"]},
            {"id": "compose-redis", "type": "grep", "label": "compose.yaml defines a redis service", "required": True,
             "path": "compose.yaml", "pattern": "^\\s+redis:\\s*$"},
            {"id": "get-or-set", "type": "grep", "label": "cache.py defines get_or_set()", "required": True,
             "path": "backend/stackscout/cache.py", "pattern": "def get_or_set\\("},
            {"id": "fail-open", "type": "grep", "label": "cache.py handles redis.RedisError (fail open)", "required": True,
             "path": "backend/stackscout/cache.py", "pattern": "RedisError"},
            {"id": "perf-bundle", "type": "grep", "label": "docs/PERF.md has the bundle-size section", "required": True,
             "path": "docs/PERF.md", "pattern": "^## Bundle size"},
            {"id": "tests", "type": "command", "label": "Your cache tests pass (fakeredis)", "required": True,
             "cmd": "python -m pytest -q tests/test_cache.py", "cwd": "backend"},
            {"id": "build", "type": "command", "label": "Frontend production build succeeds", "required": True,
             "cmd": "npm run build", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: caching and code splitting", "required": True,
             "criteria": [
                 "get_or_set JSON-serialises values, sets a TTL on every write and catches redis.RedisError on both read and write so a Redis outage falls back to the database; the client uses short socket timeouts.",
                 "The /api/skills/top cache key includes every parameter that changes the response (at least n) under the stackscout:v1: namespace, and nothing in the code base calls KEYS (invalidation uses SCAN).",
                 "Code paths that insert or delete jobs call invalidate_prefix for the skills cache after the commit.",
                 "Hits and misses are logged and exposed as X-Cache; tests cover miss->hit, TTL, fail-open and invalidation with fakeredis.",
                 "At least two routes use React.lazy at module top level inside a Suspense boundary (landing route eager), and docs/PERF.md records real before/after entry-chunk sizes including gzip.",
             ]},
            {"id": "redis-up", "type": "manual", "label": "docker compose ps shows redis (healthy) and two curl calls show X-Cache: MISS then HIT", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Stampede protection: take `r.set('lock:' + key, '1', nx=True, ex=10)` before recomputing; other requests briefly wait or serve the stale value.",
            "Add +/-10% random jitter to TTLs so a batch of keys written together does not expire together.",
            "Cache `GET /api/jobs/{id}` and invalidate the single key when that job changes.",
            "Add an `analyze` npm script that builds and opens `stats.html`, and prefetch the most-used lazy route on hover.",
        ],
        "commit_message": "feat(cache): redis cache-aside for top skills + lazy routes (day 29)",
        "demo_md": md("""
            ```text
            > curl -s -D - "http://localhost:8000/api/skills/top?n=3" -o NUL | findstr /i x-cache
            x-cache: MISS
            > curl -s -D - "http://localhost:8000/api/skills/top?n=3" -o NUL | findstr /i x-cache
            x-cache: HIT
            > docker compose exec redis redis-cli TTL stackscout:v1:skills:top:3
            (integer) 291
            ```
            `npm run build` now prints one small entry chunk plus a chunk per lazy page.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d29-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "A key exists in Redis but was written without an expiry. What does `r.ttl(key)` return?",
                     "options": ["-2", "-1", "0", "None"], "answer": 1,
                     "explain_md": "`TTL` returns `-1` for a key with no expiry and `-2` for a key that does not exist. `0`/`None` are never returned for an existing persistent key - which is exactly why every cache write should pass `ex=`."},
                    {"id": "d29-e2", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which Redis data structure is the natural fit for \"the 10 most-demanded skills, updated incrementally as jobs arrive\"?",
                     "options": ["List", "Set", "Sorted set", "Hash"], "answer": 2,
                     "explain_md": "A sorted set keeps members ordered by score: `ZINCRBY skills:demand 1 python` updates a count in O(log n) and `ZRANGE ... REV` returns the top N. A set has no scores; a list has no ordering by value."},
                    {"id": "d29-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "`const Trends = lazy(() => import('./pages/Trends'))` - what must `./pages/Trends` provide?",
                     "options": ["A named export called Trends", "A default export that is a React component", "A loader function", "An index.html file"], "answer": 1,
                     "explain_md": "`React.lazy` expects the Promise to resolve to a module whose `default` export is a component. For a named export, map it: `import('./x').then(m => ({ default: m.Trends }))`."},
                    {"id": "d29-e4", "type": "mcq", "topic": "python",
                     "prompt_md": "In the cache-aside pattern, who writes a value into the cache?",
                     "options": ["The database, through a trigger", "The application, after a cache miss reads the database", "Redis itself, when the key expires", "The client browser"], "answer": 1,
                     "explain_md": "Cache-aside (lazy loading) means the application checks the cache, and on a miss reads the source of truth and populates the cache with a TTL. Write-through would instead update the cache on every database write."},
                    {"id": "d29-e5", "type": "fill", "topic": "stack",
                     "prompt_md": "Which Redis command iterates over keys incrementally and is safe to use in production instead of `KEYS pattern`?",
                     "answers": ["SCAN", "scan_iter", "SCAN cursor"], "match": "ci",
                     "explain_md": "`SCAN` walks the keyspace in small batches with a cursor (redis-py: `scan_iter`). `KEYS` is O(N) in one blocking call and can freeze a busy single-threaded Redis."},
                    {"id": "d29-e6", "type": "multi", "topic": "python",
                     "prompt_md": "`GET /api/skills/top?n=10` returns the same answer for every user. Select all that apply - which belong in its cache key?",
                     "options": ["The value of n", "A namespace and version such as stackscout:v1", "The current user's id", "The request timestamp"], "answers": [0, 1],
                     "explain_md": "Include every input that changes the result (`n`) plus a namespace/version so you can invalidate by prefix or bump. Adding the user id would fragment a global cache into one copy per user; a timestamp would make every key unique, so nothing would ever hit."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d29-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import json
                        store = {}

                        def get_or_set(key, compute):
                            if key in store:
                                return json.loads(store[key]), True
                            value = compute()
                            store[key] = json.dumps(value)
                            return value, False

                        print(get_or_set("k", lambda: (1, 2)))
                        print(get_or_set("k", lambda: (1, 2)))
                        ```
                     """),
                     "answers": ["((1, 2), False)\n([1, 2], True)"],
                     "explain_md": "The miss returns the freshly computed tuple. The hit returns what JSON gave back - JSON has no tuple type, so it becomes a list. Cached and uncached paths returning different types is a classic source of 'works on the first request only' bugs; normalise values (or use Pydantic) before caching."},
                    {"id": "d29-m2", "type": "mcq", "topic": "python",
                     "prompt_md": "Redis is down. Your endpoint wraps `r.get` in `try/except redis.RedisError` and falls back to the database, yet each request now takes several seconds. What is the most likely cause?",
                     "options": ["The except block re-raises the error", "The client has no short connect/socket timeout, so each call waits for the network to give up", "JSON decoding is slow", "FastAPI retries failed dependencies automatically"], "answer": 1,
                     "explain_md": "Failing open only helps if you also fail fast. Without `socket_connect_timeout`/`socket_timeout`, every request waits for the OS-level connect timeout before the exception is raised. Set ~1 s timeouts (and consider a circuit breaker)."},
                    {"id": "d29-m3", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What is wrong with this component?

                        ```tsx
                        function Dashboard() {
                          const Chart = lazy(() => import("./Chart"));
                          const [range, setRange] = useState("30d");
                          return <Suspense fallback={<Spinner />}><Chart range={range} /></Suspense>;
                        }
                        ```
                     """),
                     "options": ["Nothing - this is the recommended pattern", "lazy() runs on every render, creating a new component type, so Chart remounts and loses its state", "Suspense cannot wrap lazy components", "Dynamic imports only work in vite.config.ts"], "answer": 1,
                     "explain_md": "Each render calls `lazy` again and returns a brand-new component type, so React unmounts the old `Chart` and mounts a new one (state lost, fallback flashes). Declare `const Chart = lazy(...)` at module top level."},
                    {"id": "d29-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "One Redis instance serves both as your cache and as the Celery broker. Why is `maxmemory-policy allkeys-lru` dangerous here?",
                     "options": ["LRU makes every command O(n)", "Under memory pressure Redis may evict queued Celery task messages along with cache keys", "LRU disables TTLs", "Celery cannot connect to an LRU instance"], "answer": 1,
                     "explain_md": "`allkeys-lru` may evict any key, including the lists holding pending tasks - silently losing work. Brokers want `noeviction`. Logical DB numbers do not help: memory and eviction policy are per instance, so separate instances (or a policy that only evicts keys with TTLs, `volatile-lru`) are the fix."},
                    {"id": "d29-m5", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        def cache_key(*parts, version="v1"):
                            return f"stackscout:{version}:" + ":".join(str(p) for p in parts)

                        print(cache_key("skills", "top", 10))
                        print(cache_key("jobs", None, version="v2"))
                        ```
                     """),
                     "answers": ["stackscout:v1:skills:top:10\nstackscout:v2:jobs:None"],
                     "explain_md": "`str(None)` is `'None'`, so a missing parameter silently becomes part of the key. Validate inputs before building keys - otherwise `None` and the string `'None'` collide."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d29-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement an in-memory `TTLCache` with an injectable clock (`now` is a number of seconds):

                        - `set(key, value, ttl, now)` stores the value; it expires when `now >= set_time + ttl`.
                        - `get(key, now)` returns the value, or `None` if missing/expired (expired entries are **deleted** on access).
                        - `get_or_set(key, ttl, compute, now)` returns `(value, True)` on a hit, otherwise calls `compute()`
                          once, stores the result and returns `(value, False)`. A cached `None` is still a hit.
                        - `len(cache)` is the number of stored entries.

                        ```python
                        c = TTLCache(); c.set("a", 1, ttl=10, now=0)
                        c.get("a", now=9)   # 1
                        c.get("a", now=10)  # None (and the entry is gone)
                        ```
                     """),
                     "starter": "class TTLCache:\n    def __init__(self):\n        self._data = {}\n\n    def set(self, key, value, ttl, now):\n        pass\n\n    def get(self, key, now):\n        pass\n\n    def get_or_set(self, key, ttl, compute, now):\n        pass\n\n    def __len__(self):\n        return len(self._data)\n",
                     "tests": [
                         {"name": "get before and at expiry", "code": "c = TTLCache()\nc.set('a', 1, 10, 0)\nassert c.get('a', 9) == 1\nassert c.get('a', 10) is None"},
                         {"name": "expired entries are purged on access", "code": "c = TTLCache()\nc.set('a', 1, 5, 0)\nc.set('b', 2, 50, 0)\nc.get('a', 6)\nassert len(c) == 1"},
                         {"name": "compute runs only on misses", "code": "c = TTLCache()\ncalls = []\ndef compute():\n    calls.append(1)\n    return 'v'\nassert c.get_or_set('k', 10, compute, 0) == ('v', False)\nassert c.get_or_set('k', 10, compute, 5) == ('v', True)\nassert c.get_or_set('k', 10, compute, 10) == ('v', False)\nassert len(calls) == 2"},
                         {"name": "a cached None is a hit", "code": "c = TTLCache()\ncalls = []\ndef compute():\n    calls.append(1)\n    return None\nassert c.get_or_set('n', 10, compute, 0) == (None, False)\nassert c.get_or_set('n', 10, compute, 1) == (None, True)\nassert len(calls) == 1"},
                     ],
                     "solution": "class TTLCache:\n    def __init__(self):\n        self._data = {}\n\n    def set(self, key, value, ttl, now):\n        self._data[key] = (value, now + ttl)\n\n    def _live(self, key, now):\n        item = self._data.get(key)\n        if item is None:\n            return None\n        if now >= item[1]:\n            del self._data[key]\n            return None\n        return item\n\n    def get(self, key, now):\n        item = self._live(key, now)\n        return None if item is None else item[0]\n\n    def get_or_set(self, key, ttl, compute, now):\n        item = self._live(key, now)\n        if item is not None:\n            return item[0], True\n        value = compute()\n        self.set(key, value, ttl, now)\n        return value, False\n\n    def __len__(self):\n        return len(self._data)\n",
                     "explain_md": "Store `(value, expires_at)` so presence and value are separate - that is what lets a cached `None` count as a hit (a plain `get(...) is None` check cannot). Expiry uses `>=` so a TTL of 10 set at 0 is dead at exactly 10, matching Redis semantics. Injecting `now` makes time-based code testable without sleeping."},
                    {"id": "d29-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        You want PERF.md numbers straight from the build log. Vite prints lines such as:

                        ```text
                        dist/index.html                   0.46 kB │ gzip:   0.30 kB
                        dist/assets/index-BX12abcd.css   18.20 kB │ gzip:   4.10 kB
                        dist/assets/index-C3d9efgh.js   412.31 kB │ gzip: 131.02 kB
                        dist/assets/TrendsPage-D1x.js    95.50 kB │ gzip:  28.75 kB
                        ```

                        Write `jsTotals(output)` returning `{ files, kb, gzipKb }` for **`.js` files only**; sums are rounded
                        to 2 decimals. Sizes may contain thousands separators (`1,024.00 kB`). Ignore every other line.
                        For the log above: `{ files: 2, kb: 507.81, gzipKb: 159.77 }`.
                     """),
                     "starter": "function jsTotals(output) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "sample log", "code": "const log = 'dist/index.html                   0.46 kB \u2502 gzip:   0.30 kB\\ndist/assets/index-BX12abcd.css   18.20 kB \u2502 gzip:   4.10 kB\\ndist/assets/index-C3d9efgh.js   412.31 kB \u2502 gzip: 131.02 kB\\ndist/assets/TrendsPage-D1x.js    95.50 kB \u2502 gzip:  28.75 kB';\nassert.deepStrictEqual(jsTotals(log), { files: 2, kb: 507.81, gzipKb: 159.77 });"},
                         {"name": "thousands separators", "code": "const log = 'dist/assets/vendor-x.js  1,024.00 kB \u2502 gzip: 300.50 kB\\nvite v8 building for production...';\nassert.deepStrictEqual(jsTotals(log), { files: 1, kb: 1024, gzipKb: 300.5 });"},
                         {"name": "no js files", "code": "assert.deepStrictEqual(jsTotals('dist/index.html  0.46 kB \u2502 gzip: 0.30 kB'), { files: 0, kb: 0, gzipKb: 0 });"},
                     ],
                     "solution": "function jsTotals(output) {\n  const re = /^\\s*(\\S+\\.js)\\s+([\\d,.]+)\\s*kB\\s*\\S*\\s*gzip:\\s*([\\d,.]+)\\s*kB/;\n  let files = 0;\n  let kb = 0;\n  let gzipKb = 0;\n  for (const line of output.split(/\\r?\\n/)) {\n    const m = line.match(re);\n    if (!m) continue;\n    files += 1;\n    kb += Number(m[2].replace(/,/g, ''));\n    gzipKb += Number(m[3].replace(/,/g, ''));\n  }\n  const round = (x) => Math.round(x * 100) / 100;\n  return { files, kb: round(kb), gzipKb: round(gzipKb) };\n}\n",
                     "explain_md": "Parse line by line with one anchored regex: the file name must end in `.js`, then the raw size, then `gzip:` and the gzip size. Strip commas before `Number(...)` (`Number('1,024.00')` is `NaN`), and round only at the end - `412.31 + 95.5` is `507.80999999999995` in floating point."},
                    {"id": "d29-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "At 09:00 the cached `/api/skills/top` key expires while 2,000 dashboards are open; all of them miss at once and Postgres CPU hits 100% for a minute. Which change fixes the root cause?",
                     "options": ["Double the TTL", "Single-flight the recompute: the first miss takes a short `SET lock NX EX` and recomputes while others wait briefly or get the stale value", "Remove the cache so load is steady", "Increase the database connection pool"], "answer": 1,
                     "explain_md": "This is a cache stampede (dogpile). A longer TTL only moves the cliff; a bigger pool lets even more queries pile onto the database. Single-flight recomputation (a lock, or serving stale while one worker refreshes early) turns 2,000 recomputes into one. TTL jitter helps when many keys expire together."},
                    {"id": "d29-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "After a deploy, users report seeing *someone else's* job matches on `/api/me/matches`. The code caches the response under `stackscout:v1:matches` for 5 minutes. What is the correct fix?",
                     "options": ["Lower the TTL to 30 seconds", "Include the user id in the key (stackscout:v1:matches:user:<id>) and invalidate that key when the user's data changes", "Disable decode_responses", "Use pickle instead of JSON"], "answer": 1,
                     "explain_md": "The key omits an input that changes the result - the user - so the first user's answer is served to everyone. A shorter TTL shrinks the window but still leaks data. Per-user keys plus targeted invalidation fix it; pickle would add a security hole on top."},
                ],
            },
        ],
    },
})
