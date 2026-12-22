"""Day 38 - Rate limits & optimistic UI."""
from _build import md, write_day

write_day({
    "day": 38,
    "week": 6,
    "phase": 3,
    "kind": "learn",
    "title": "Rate limits & optimistic UI",
    "tagline": "Say no politely, say \"not modified\" cheaply, and make every click feel instant.",
    "summary_md": md("""
        Public APIs get hammered - by bots, by credential stuffers and by your own frontend in a retry loop. Today
        StackScout learns to protect itself with a Redis sliding-window rate limiter that answers `429` with
        `Retry-After`, to skip re-sending unchanged job lists with ETags and `304 Not Modified`, and to make the Save
        button feel instant with React 19's `useOptimistic`.
        **Ship:** `stackscout/ratelimit.py`, `stackscout/api/http_cache.py`, ETags on `GET /api/jobs`, and a
        `useOptimistic` Save button with tests.
    """),
    "minutes": {"learn": 70, "build": 85, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Rate limiting & HTTP caching",
            "minutes": 25,
            "why_md": md("""
                Every startup API gets a rate limiter the week someone scripts the login endpoint or an LLM-backed route
                burns through the monthly budget overnight. HTTP caching is the cheap twin: if the job list has not
                changed, send 0 bytes instead of 200 kB. Today's mission adds both to StackScout, backed by the Redis
                you added on day 29.
            """),
            "body_md": md("""
                ### 1. The contract: 429 + Retry-After
                ```http
                HTTP/1.1 429 Too Many Requests
                Retry-After: 17
                Content-Type: application/json

                {"detail": "Too many requests"}
                ```
                `Retry-After` is either **delay-seconds** (`17`) or an **HTTP-date** (`Wed, 23 Dec 2026 10:00:00 GMT`).
                Well-behaved clients (and tomorrow's webhook sender) wait that long. Do not use `400`/`503` for
                throttling - `429` tells the caller exactly what happened.

                ### 2. Sliding-window log in Redis
                One sorted set per caller and scope; each member is one accepted request, scored by its timestamp.
                ```python
                import time, uuid
                import redis

                r = redis.Redis.from_url("redis://localhost:6379/0", decode_responses=True)
                key, limit, window = "rl:login:ip:203.0.113.7", 5, 60
                now = time.time()
                member = f"{now:.6f}:{uuid.uuid4().hex[:8]}"   # unique, even for identical timestamps

                pipe = r.pipeline(transaction=True)               # MULTI ... EXEC, runs as one block
                pipe.zremrangebyscore(key, 0, now - window)       # forget hits older than the window
                pipe.zadd(key, {member: now})                     # record this hit
                pipe.zcard(key)                                   # hits inside the window
                pipe.expire(key, window)                          # idle callers clean themselves up
                _, _, count, _ = pipe.execute()
                allowed = count <= limit
                ```
                Two details decide whether it works in production:
                - **Remove rejected hits** (`r.zrem(key, member)`), or a client that keeps retrying stays blocked forever.
                - **Retry-After from the oldest hit**: `ceil(oldest_score + window - now)`, read with
                  `r.zrange(key, 0, 0, withscores=True)`; never less than 1.

                The decision happens in Python after `EXEC`, so under a race it can briefly reject a request that would
                have fit - it never lets more than `limit` through. For exact atomicity move the logic into a Lua script
                (`r.register_script(...)`); fakeredis only runs Lua with `pip install "fakeredis[lua]"`.

                ### 3. Fail open or fail closed?
                | Endpoint | If Redis is down | Why |
                |---|---|---|
                | `GET /api/jobs` | fail **open** (log + allow) | availability beats strictness |
                | `POST /api/auth/login` | open + alert, or a small in-process fallback limiter | brute force is the threat |
                | LLM-backed routes (phase 4) | fail **closed** | every request costs money |

                ### 4. Who is "the client"?
                Authenticated: the **user id** (or API key) - stable and fair. Anonymous: the **IP**. Behind a proxy
                every request arrives from the proxy, so the real IP is in `X-Forwarded-For` - but any client can send
                that header. Let uvicorn rewrite `request.client` only for your own proxy (`--proxy-headers
                --forwarded-allow-ips=<proxy ip>`) and never parse the header yourself. For login, limit per IP **and**
                per attempted username.

                ### 5. HTTP caching vocabulary
                | Header | Meaning |
                |---|---|
                | `Cache-Control: max-age=60` | fresh for 60 s - reuse without asking |
                | `no-cache` | may be stored, but **must revalidate** before every use |
                | `no-store` | never store (tokens, PII) |
                | `private` / `public` | only the browser may store / shared caches (CDN) may store |
                | `ETag: "a1b2..."` | fingerprint of this exact representation |

                ### 6. ETag -> If-None-Match -> 304
                ```python
                import hashlib, json
                from fastapi import Request, Response

                @router.get("/top")
                def top_skills(request: Request, db: DbSession) -> Response:
                    body = json.dumps(load_top_skills(db), separators=(",", ":")).encode()
                    etag = '"' + hashlib.sha256(body).hexdigest()[:32] + '"'
                    headers = {"ETag": etag, "Cache-Control": "private, no-cache"}
                    if request.headers.get("if-none-match") == etag:   # naive - handle W/, * and lists properly
                        return Response(status_code=304, headers=headers)
                    return Response(body, media_type="application/json", headers=headers)
                ```
                Rules: `If-None-Match` uses **weak comparison** (`W/"x"` matches `"x"`), may hold a comma-separated
                list or `*`, and a `304` has no body but must repeat `ETag` and `Cache-Control`. You still ran the query -
                ETags save bandwidth and client work, not database time (Redis does that).

                ### Gotchas
                - **`fetch()` never shows you the 304.** With `no-cache` + `ETag` the *browser* revalidates and hands
                  your code a `200` with the cached body. DevTools Network shows the real `304`.
                - **Tests share limits.** Ten tests that log in exhaust the login limit; give every test a fresh
                  fakeredis through `app.dependency_overrides`.
                - **`INCR` then `EXPIRE` as two calls** - a crash in between leaves a counter with no TTL and the user is
                  locked out for good. Pipelines/Lua avoid it.

                ### Interview angle
                "Design rate limiting for our public API": name the identity (key vs user vs IP), the algorithm and its
                memory cost, where it is enforced, the fail mode, and the headers clients get back.
            """),
            "key_points": [
                "Throttle with 429 + Retry-After (seconds or HTTP-date)",
                "Sliding-window log: ZREMRANGEBYSCORE + ZADD + ZCARD + EXPIRE in one MULTI pipeline",
                "Remove rejected members and compute Retry-After from the oldest hit",
                "Identify by user id or API key when authenticated; trust X-Forwarded-For only from your own proxy",
                "Fail open for reads, consider fail closed for expensive or security-critical routes",
                "no-cache = revalidate every time; no-store = never store; private = browser only",
                "304 has no body but repeats ETag/Cache-Control; If-None-Match uses weak comparison",
            ],
            "resources": [
                {"title": "MDN - 429 Too Many Requests", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429", "kind": "docs"},
                {"title": "MDN - HTTP caching", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching", "kind": "docs"},
                {"title": "MDN - ETag", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/ETag", "kind": "docs"},
                {"title": "RFC 9110 - If-None-Match (HTTP Semantics)", "url": "https://www.rfc-editor.org/rfc/rfc9110.html#name-if-none-match", "kind": "docs"},
                {"title": "Redis - ZRANGEBYSCORE / sorted set commands", "url": "https://redis.io/docs/latest/develop/data-types/sorted-sets/", "kind": "docs"},
            ],
            "videos": [
                {"title": "HTTP Caching with E-Tags -  (Explained by Example)", "channel": "Hussein Nasser", "url": "https://www.youtube.com/watch?v=TgZnpp5wJWU", "watch": "Whole video - ETag, If-None-Match and 304 shown on the wire."},
                {"title": "Rate Limiting: The 4 Algorithms Behind Every 429", "channel": "Neural Download", "url": "https://www.youtube.com/watch?v=H0SWt7MB0lI", "watch": "Whole video - the four algorithms side by side before you implement one."},
            ],
            "practice_md": md("""
                In `docker compose exec redis redis-cli` simulate three hits at times 100, 101, 102 with
                `ZADD rl:demo 100 a 101 b 102 c`, then "move time" to 161: `ZREMRANGEBYSCORE rl:demo 0 101` and
                `ZCARD rl:demo`. Which hits survived, and what Retry-After would a limit of 2 per 60 s return at t=161?
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "useOptimistic & transitions (React 19)",
            "minutes": 25,
            "why_md": md("""
                Users judge speed by the first frame after a click, not by your p95. Optimistic UI shows the expected
                result immediately and quietly rolls back if the server disagrees. React 19 builds this into the
                framework with transitions and `useOptimistic`; today the StackScout Save button moves from the
                day-20 TanStack Query `onMutate` approach to these primitives.
            """),
            "body_md": md("""
                ### 1. Transitions = "this update can wait, keep the UI responsive"
                ```tsx
                const [isPending, startTransition] = useTransition();

                function onRefresh() {
                  startTransition(async () => {          // React 19: async functions are "Actions"
                    await refreshJobs();                  // isPending stays true until this settles
                  });
                }
                <button onClick={onRefresh} disabled={isPending}>{isPending ? "Refreshing..." : "Refresh"}</button>
                ```
                An error thrown inside the action propagates to the nearest error boundary (your day-31 boundary) unless
                you catch it.

                ### 2. useOptimistic
                ```tsx
                const [optimisticValue, setOptimistic] = useOptimistic(realValue, reducer?);
                ```
                - While an action is pending, components render `optimisticValue`.
                - When the action finishes, React throws the optimistic value away and renders `realValue` again -
                  **the truth must come from the server state** (props or the TanStack Query cache).
                - The optional reducer folds each pending update into the current real value, which is perfect for lists:
                ```tsx
                function HiddenJobs({ hiddenIds, hide }: { hiddenIds: string[]; hide: (id: string) => Promise<void> }) {
                  const [optimisticHidden, addHidden] = useOptimistic(
                    hiddenIds,
                    (current: string[], id: string) => [...current, id],
                  );
                  function onHide(id: string) {
                    startTransition(async () => {
                      addHidden(id);        // must run inside a transition or action
                      await hide(id);       // POST + await queryClient.invalidateQueries(...)
                    });
                  }
                  ...
                }
                ```
                (`startTransition` here is the standalone export from `react`; inside components with pending UI use the
                one returned by `useTransition`.)

                ### 3. Await the refetch inside the action
                If the action resolves before the fresh server data arrives, React drops the optimistic value and shows
                the **old** `realValue` for a moment - a flicker back to "Save". Keep the action pending until the cache
                is updated: `await queryClient.invalidateQueries({ queryKey: ["saved"] })` inside the action.

                ### 4. Rollback is automatic, the message is not
                ```tsx
                startTransition(async () => {
                  setOptimistic(next);
                  try {
                    await onToggle(jobId, next);
                  } catch {
                    toast.error("Could not save the job");   // the optimistic value reverts on its own
                  }
                });
                ```

                ### 5. TanStack `onMutate` vs `useOptimistic`
                | | TanStack Query optimistic update (day 20) | `useOptimistic` |
                |---|---|---|
                | Where the guess lives | the shared query cache | local to one component |
                | Rollback | you snapshot and restore in `onError` | automatic when the action ends |
                | Other components see it | yes (every reader of the key) | no |
                | Best for | lists shown in several places | a button or row's own state |

                Pick one per interaction - running both doubles the optimism and the bugs.

                ### 6. Testing with a deferred promise
                ```tsx
                function deferred() {
                  let resolve!: () => void, reject!: (e: Error) => void;
                  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
                  return { promise, resolve, reject };
                }
                const d = deferred();
                render(<SaveButton jobId="hn-1" saved={false} onToggle={() => d.promise} />);
                await userEvent.click(screen.getByRole("button", { name: "Save" }));
                expect(screen.getByRole("button", { name: "Saved" })).toBeTruthy();   // before the server answered
                d.reject(new Error("500"));
                await waitFor(() => screen.getByRole("button", { name: "Save" }));    // rolled back
                ```

                ### Gotchas
                - Calling the optimistic setter outside a transition logs *"An optimistic state update occurred
                  outside a transition or action"* and the update never shows.
                - State updates **after an `await`** inside `startTransition` are not marked as transitions - wrap
                  them in another `startTransition(...)`.
                - Derive optimistic UI from props/server state; copying the prop into `useState` freezes it.

                ### Interview angle
                "How do you make a slow mutation feel instant without lying to the user?" Optimistic state, automatic
                rollback, an error toast, `aria-pressed`/`aria-busy` for assistive tech, and idempotent server endpoints
                so a double click is harmless.
            """),
            "key_points": [
                "useTransition gives isPending; async functions passed to startTransition are Actions",
                "useOptimistic(real, reducer?) shows a guess only while an action is pending",
                "Call the optimistic setter inside a transition/action",
                "Await the server call and the cache invalidation inside the action to avoid flicker",
                "Rollback is automatic - add an error toast yourself",
                "Updates after await need another startTransition",
                "Test with a deferred promise you resolve or reject by hand",
            ],
            "resources": [
                {"title": "react.dev - useOptimistic", "url": "https://react.dev/reference/react/useOptimistic", "kind": "docs"},
                {"title": "react.dev - useTransition", "url": "https://react.dev/reference/react/useTransition", "kind": "docs"},
                {"title": "TanStack Query - Optimistic Updates", "url": "https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates", "kind": "docs"},
                {"title": "Testing Library - user-event", "url": "https://testing-library.com/docs/user-event/intro", "kind": "docs"},
            ],
            "videos": [
                {"title": "React 19 Hooks - useTransition, useActionState, useFormStatus, useOptimistic in 20 mins", "channel": "BoroByte", "url": "https://www.youtube.com/watch?v=iNQbsdhOqGI", "watch": "The useTransition and useOptimistic sections."},
                {"title": "Ep 179 - React Deep Dive: useOptimistic", "channel": "Frontend First", "url": "https://www.youtube.com/watch?v=M61_qswUO6I", "watch": "Sam Selikoff and Ryan Toronto on why the optimistic value reverts when the action ends - recorded while the hook was experimental; the semantics did not change."},
                {"title": "React 19 Optimistic Updates Explained | useOptimistic Hook with Examples", "channel": "Frontend Devs", "url": "https://www.youtube.com/watch?v=xq3YkkX-sgI", "watch": "Optional: more examples, including list updates with the reducer form."},
            ],
            "practice_md": md("""
                In a scratch component, render a counter with `useOptimistic(count)` and a button whose action waits
                2 seconds (`await new Promise(r => setTimeout(r, 2000))`) without updating the real count. Watch the
                optimistic value appear and then revert. Then call the setter outside `startTransition` and read the
                console warning.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Design a rate limiter",
            "minutes": 20,
            "why_md": md("""
                "Design a rate limiter" is one of the most common system-design questions because it touches
                algorithms, distributed state, failure modes and API design in 30 minutes. You just built one - now
                learn to defend the choices and the alternatives.
            """),
            "body_md": md("""
                ### Start with requirements
                - **Who** is limited: API key, user, tenant, IP, or a combination.
                - **What**: all requests, an endpoint class (login, search, exports), or *cost* (LLM tokens).
                - **How strict**: may a burst of 2 x limit slip through at a window boundary?
                - **Where**: edge/gateway, or the application (knows plans and per-endpoint cost) - often both.
                - **Fail mode** when the limiter's store is down, and what clients see (429 + headers).

                ### The five algorithms
                | Algorithm | State per client | Bursts | Accuracy |
                |---|---|---|---|
                | Fixed window counter | 1 counter | up to 2 x limit around a boundary | low |
                | Sliding window log | 1 entry per request | none | exact, memory-heavy |
                | Sliding window counter | 2 counters | smoothed | approximate, cheap |
                | Token bucket | tokens + timestamp | up to bucket capacity | exact average rate |
                | Leaky bucket | queue | none - output is smoothed | exact, adds latency |

                **Sliding window counter** estimates the rolling count from the current and previous fixed windows:
                ```python
                def estimated_count(prev: int, curr: int, elapsed_in_window: float, window: float) -> float:
                    return prev * (1 - elapsed_in_window / window) + curr
                # limit 100/min, 15 s into the current minute, prev=80, curr=30 -> 80*0.75 + 30 = 90 -> allow
                ```
                **Token bucket** refills continuously and allows bursts up to `capacity` - the shape most public APIs
                document. A minimal version (you implement it properly in today's hard round):
                ```python
                tokens = min(capacity, tokens + (now - last) * refill_per_s)
                last = now
                allowed = tokens >= 1
                if allowed:
                    tokens -= 1
                ```

                ### Distributed counters
                With several API replicas the counter must live in shared storage (Redis), and every
                read-modify-write has to be atomic: a single command (`INCR`), a `MULTI/EXEC` pipeline, or a Lua script
                that does "refill, check, decrement" in one step. Two classic bugs:
                - `INCR` then `EXPIRE` as separate calls: crash in between and the key never expires - a permanent ban.
                - Reading the counter, deciding in the app, then writing it back: two replicas both see 99 of 100 and
                  both allow.

                Per-replica in-memory limiters are fine as a **second layer** (and as a fallback when Redis is down),
                never as the only one: with 4 replicas a "100/min" limit silently becomes 400/min.

                ### Identity and fairness
                - Per **API key/tenant** for B2B APIs (plans: free 60/min, pro 600/min).
                - Per **user** for app traffic - cannot be dodged by switching networks.
                - Per **IP** for anonymous traffic, carefully: offices and mobile carriers share one IP (CGNAT), so
                  IP limits must be generous; attackers rotate IPs, so pair them with per-account limits on login.
                - **Concurrency limits** ("at most 3 exports running per user") protect expensive work better than
                  request rates.

                ### Telling clients
                `429` + `Retry-After` is the minimum. Many APIs also send `X-RateLimit-Limit`, `X-RateLimit-Remaining`
                and `X-RateLimit-Reset`; the IETF *RateLimit header fields* draft (still a draft in Dec 2026)
                standardises `RateLimit-Policy` and `RateLimit`. Clients should back off exponentially with jitter
                when no `Retry-After` is given.

                ### Where to enforce
                | Layer | Good at | Blind to |
                |---|---|---|
                | CDN / WAF (Cloudflare, AWS WAF) | volumetric abuse, bots, by IP | users, plans, endpoint cost |
                | Gateway / nginx `limit_req` | cheap per-route limits | business rules |
                | Application (StackScout's `rate_limit`) | per user, per plan, per cost | traffic that never reaches it |

                ### Interview script
                Requirements -> identity -> algorithm (+ why not the others) -> storage and atomicity -> where it
                runs -> failure mode -> client contract -> how you would test it (fake clock, fakeredis, load test).
            """),
            "key_points": [
                "Clarify who, what, how strict, where and the fail mode before picking an algorithm",
                "Fixed window is cheap but leaks 2 x limit at boundaries",
                "Sliding log is exact but stores every hit; sliding counter approximates with two counters",
                "Token bucket allows bursts up to capacity at a steady average rate",
                "Shared counters need atomic updates: single commands, MULTI/EXEC or Lua",
                "Per-replica limiters multiply the limit by the number of replicas",
                "Return 429 + Retry-After; clients back off with jitter",
            ],
            "resources": [
                {"title": "Stripe engineering - Scaling your API with rate limiters", "url": "https://stripe.com/blog/rate-limiters", "kind": "article"},
                {"title": "Cloudflare - How we built rate limiting capable of scaling to millions of domains", "url": "https://blog.cloudflare.com/counting-things-a-lot-of-different-things/", "kind": "article"},
                {"title": "IETF draft - RateLimit header fields for HTTP", "url": "https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/", "kind": "docs"},
                {"title": "NGINX - Rate limiting with limit_req", "url": "https://nginx.org/en/docs/http/ngx_http_limit_req_module.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Design A Scalable Rate Limiter | System Design", "channel": "Irtiza Hafiz", "url": "https://www.youtube.com/watch?v=MR_BN1Ricjw", "watch": "Whole video - a full interview-style walkthrough."},
                {"title": "Five Rate Limiting Algorithms ~ Key Concepts in System Design", "channel": "Hello Byte", "url": "https://www.youtube.com/watch?v=mQCJJqUfn9Y", "watch": "Use it to review the five algorithms before the assessment."},
            ],
            "practice_md": md("""
                On paper: StackScout gets a public API with free (60/min) and pro (600/min) keys, served by 3 replicas.
                Write the Redis key format, the algorithm, what happens when Redis is down, and the headers a free
                client sees on its 61st request. Then estimate the memory of a sliding log at 10,000 active keys.
            """),
        },
    ],
    "mission": {
        "title": "Protect & speed up the API",
        "goal_md": md("""
            Add a Redis sliding-window rate limiter as a reusable FastAPI dependency (429 + `Retry-After`, fail-open),
            put it on login, ingestion, job search and exports, add ETags with `304 Not Modified` to `GET /api/jobs`,
            and rebuild the Save button with `useOptimistic` + `useTransition`.
        """),
        "steps": [
            {"title": "Settings and test isolation first", "detail_md": md("""
                Add `rate_limit_enabled: bool = True` to `Settings` (env `RATE_LIMIT_ENABLED`). Then make every test
                get its own Redis: in `backend/tests/conftest.py`, where you build the test client, add
                ```python
                fake = fakeredis.FakeRedis(decode_responses=True)
                app.dependency_overrides[get_redis] = lambda: fake
                ```
                (a new instance per test). Without this, limits leak between tests and the login tests from day 23
                start failing with 429 - or every request waits for a Redis that is not running.
            """)},
            {"title": "Write backend/stackscout/ratelimit.py", "detail_md": md("""
                ```python
                class SlidingWindowLimiter:
                    def __init__(self, r: redis.Redis, limit: int, window_s: int, prefix: str = "rl") -> None: ...
                    def hit(self, key: str, now: float | None = None) -> tuple[bool, int, int]:
                        \"\"\"Return (allowed, remaining, retry_after_s).\"\"\"

                def client_identity(request: Request) -> str: ...      # "user:<id>" if a valid bearer token, else "ip:<host>"
                def rate_limit(limit: int, window_s: int, scope: str) -> Callable[..., None]: ...
                ```
                `hit` follows the lesson's pipeline on the key `f"{prefix}:{key}"`; when rejected, `zrem` the member and
                return `retry_after = max(1, ceil(oldest + window_s - now))`. `rate_limit` returns a dependency that
                takes `request: Request` and `r: Annotated[redis.Redis, Depends(get_redis)]`, does nothing when
                `settings.rate_limit_enabled` is false, calls `hit(f"{scope}:{client_identity(request)}")`, raises
                `HTTPException(429, "Too many requests", headers={"Retry-After": str(retry_after)})`, and on
                `redis.RedisError` logs a warning and lets the request through. Decode the JWT with your day-23 helper in
                `client_identity` (no database hit); on any decode error fall back to the IP.
            """)},
            {"title": "Apply the limits", "detail_md": md("""
                ```python
                @router.post("/login", dependencies=[Depends(rate_limit(5, 60, "login"))])
                ```
                | Route | Limit | Scope |
                |---|---|---|
                | `POST /api/auth/login` | 5 / 60 s (anonymous, so per IP) | `login` |
                | `POST /api/ingest` | 3 / 60 s | `ingest` |
                | `GET /api/jobs` | 120 / 60 s | `jobs` |
                | `POST /api/exports` | 10 / 3600 s | `exports` |
            """)},
            {"title": "ETags on GET /api/jobs", "detail_md": md("""
                Create `backend/stackscout/api/http_cache.py`:
                ```python
                def make_etag(body: bytes) -> str: ...                       # '"' + sha256(body).hexdigest()[:32] + '"'
                def etag_matches(if_none_match: str | None, etag: str) -> bool: ...   # None/"" -> False, "*" -> True,
                                                                             # comma lists, W/ prefixes ignored
                ```
                In the jobs router build the page as before, serialise it **once**
                (`body = page.model_dump_json().encode()` or `json.dumps(...)`), compute the ETag and return
                `Response(status_code=304, headers=...)` when `etag_matches(request.headers.get("if-none-match"), etag)`,
                otherwise `Response(body, media_type="application/json", headers=...)`. Headers on both:
                `ETag` and `Cache-Control: private, no-cache`. Keep `response_model=` on the decorator so OpenAPI and your
                generated TypeScript types (day 27) do not change.
            """)},
            {"title": "Backend tests", "detail_md": md("""
                `backend/tests/test_ratelimit.py`, at least:
                1. `limit` hits allowed, the next one rejected with `remaining == 0` and `1 <= retry_after <= window`;
                2. the window slides: with injected `now`, a hit after `window` seconds is allowed again;
                3. different keys do not share a budget, and rejected hits are not stored (`zcard` stays at `limit`);
                4. the 6th `POST /api/auth/login` within a minute returns 429 with a `Retry-After` header;
                5. a client whose methods raise `redis.ConnectionError` still lets requests through (fail open);
                6. `etag_matches` for exact, `W/`, list and `*` cases, and `GET /api/jobs` with the returned ETag in
                   `If-None-Match` gives 304 with an empty body.
                ```powershell
                python -m pytest -q tests/test_ratelimit.py
                ```
            """)},
            {"title": "Rebuild SaveButton with useOptimistic", "detail_md": md("""
                Contract: default export `SaveButton({ jobId, saved, onToggle }: { jobId: string; saved: boolean;
                onToggle: (jobId: string, save: boolean) => Promise<void> })`. Inside:
                `const [optimisticSaved, setOptimisticSaved] = useOptimistic(saved)` and
                `const [isPending, startTransition] = useTransition()`; on click start a transition that sets the
                optimistic value, awaits `onToggle`, and catches errors to show `toast.error(...)` (sonner, day 31).
                Render `aria-pressed={optimisticSaved}`, `aria-busy={isPending}` and the text `Saved` / `Save`.
                The parent passes an `onToggle` that calls `POST`/`DELETE /api/saved/{id}` and then
                `await queryClient.invalidateQueries({ queryKey: ["saved"] })` - remove the old day-20 `onMutate`
                optimism for this button so only one layer guesses.
            """)},
            {"title": "Frontend test", "detail_md": md("""
                `frontend/src/components/SaveButton.test.tsx` with a deferred promise (lesson section 6):
                1. after the click the button reads **Saved** before the promise settles;
                2. rejecting the promise brings back **Save** and reports the error (spy on `toast.error` with
                   `vi.mock("sonner", ...)`, or pass an `onError` prop);
                3. re-rendering with `saved={true}` and resolving keeps **Saved**.
                ```powershell
                cd ..\\frontend
                npx vitest run
                ```
            """)},
            {"title": "Try it, commit and push", "detail_md": md("""
                ```bash
                for i in 1 2 3 4 5 6; do
                  curl -s -o /dev/null -w "%{http_code} " -X POST http://localhost:8000/api/auth/login -d "username=nobody&password=wrong"
                done; echo
                curl -s -i -X POST http://localhost:8000/api/auth/login -d "username=nobody&password=wrong" | grep -i retry-after
                ```
                (Send the body your login endpoint expects - form fields or JSON.) Expect `401 401 401 401 401 429`.
                In the browser open DevTools -> Network, reload the jobs page twice: the second `/api/jobs` shows
                `304`. Then commit and push.
            """)},
        ],
        "contracts_md": md("""
            **Config:** `Settings.rate_limit_enabled` (env `RATE_LIMIT_ENABLED`, default `True`).

            **`backend/stackscout/ratelimit.py`**
            - `SlidingWindowLimiter(r, limit, window_s, prefix="rl")` - `.hit(key, now=None) -> (allowed: bool,
              remaining: int, retry_after_s: int)`; one sorted set per `f"{prefix}:{key}"`; `ZREMRANGEBYSCORE` +
              `ZADD` (unique member) + `ZCARD` + `EXPIRE` in a transaction pipeline; rejected hits are removed;
              `retry_after_s` is `0` when allowed, otherwise `max(1, ceil(oldest + window_s - now))`.
            - `rate_limit(limit, window_s, scope)` -> FastAPI dependency; key `f"{scope}:user:<id>"` for a valid bearer
              token, else `f"{scope}:ip:<client host>"`; raises `429` with a `Retry-After` header; no-op when
              `rate_limit_enabled` is false; fails open (warning log) on `redis.RedisError`.
            - Applied: `POST /api/auth/login` 5/60 s (`login`), `POST /api/ingest` 3/60 s (`ingest`),
              `GET /api/jobs` 120/60 s (`jobs`), `POST /api/exports` 10/3600 s (`exports`).

            **`backend/stackscout/api/http_cache.py`**
            - `make_etag(body: bytes) -> str` - `'"' + sha256(body).hexdigest()[:32] + '"'` (a quoted strong ETag).
            - `etag_matches(if_none_match: str | None, etag: str) -> bool` - `False` for `None`/empty, `True` for `*`,
              otherwise weak comparison against every comma-separated tag.
            - `GET /api/jobs` returns `ETag` + `Cache-Control: private, no-cache`; a matching `If-None-Match` returns
              `304` with no body and the same headers. Response shape unchanged (`{items, next_cursor}`).

            **Frontend:** `frontend/src/components/SaveButton.tsx` default export
            `SaveButton({ jobId, saved, onToggle })` built on `useOptimistic` + `useTransition`, with `aria-pressed`,
            text `Save`/`Saved`, rollback + error toast; tests in `frontend/src/components/SaveButton.test.tsx`.

            **Tests:** `backend/tests/test_ratelimit.py` (fakeredis; no running Redis needed).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Rate limiter, HTTP cache helpers, tests and SaveButton exist", "required": True,
             "paths": ["backend/stackscout/ratelimit.py", "backend/stackscout/api/http_cache.py", "backend/tests/test_ratelimit.py",
                       "frontend/src/components/SaveButton.tsx", "frontend/src/components/SaveButton.test.tsx"]},
            {"id": "sliding-window", "type": "grep", "label": "ratelimit.py uses a sorted-set sliding window", "required": True,
             "path": "backend/stackscout/ratelimit.py", "pattern": "zremrangebyscore"},
            {"id": "retry-after", "type": "grep", "label": "ratelimit.py sends a Retry-After header", "required": True,
             "path": "backend/stackscout/ratelimit.py", "pattern": "Retry-After"},
            {"id": "etag-fn", "type": "grep", "label": "http_cache.py defines etag_matches()", "required": True,
             "path": "backend/stackscout/api/http_cache.py", "pattern": "def etag_matches\\("},
            {"id": "use-optimistic", "type": "grep", "label": "SaveButton uses useOptimistic", "required": True,
             "path": "frontend/src/components/SaveButton.tsx", "pattern": "useOptimistic\\("},
            {"id": "tests", "type": "command", "label": "Your rate-limit and ETag tests pass", "required": True,
             "cmd": "python -m pytest -q tests/test_ratelimit.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "Frontend tests pass", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: rate limiting, ETags and optimistic UI", "required": True,
             "criteria": [
                 "SlidingWindowLimiter runs ZREMRANGEBYSCORE + ZADD (unique member) + ZCARD + EXPIRE in one transaction pipeline, removes the member of a rejected hit and computes Retry-After from the oldest entry (at least 1 second).",
                 "rate_limit() identifies callers by user id for a valid bearer token and by request.client.host otherwise (no hand-parsed X-Forwarded-For), returns 429 with Retry-After, honours RATE_LIMIT_ENABLED and fails open with a logged warning on redis.RedisError.",
                 "Limits are applied to login (5/60 s), POST /api/ingest, GET /api/jobs and POST /api/exports, and the test suite gives every test a fresh fakeredis so limits never leak between tests.",
                 "GET /api/jobs sends a strong ETag with Cache-Control: private, no-cache; etag_matches handles *, comma lists and W/ prefixes; a match returns 304 with no body and the same headers; response_model is kept for OpenAPI.",
                 "SaveButton calls the optimistic setter inside a transition, awaits onToggle (whose caller awaits the query invalidation), shows an error toast on failure, exposes aria-pressed, and SaveButton.test.tsx proves instant feedback and rollback with a deferred promise.",
             ]},
            {"id": "manual-429", "type": "manual", "label": "Six quick bad logins returned 401 x5 then 429 with Retry-After; DevTools Network shows 304 for /api/jobs on a reload", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Move the limiter into a Lua script registered with `r.register_script` so check-and-add is fully atomic; test it with `fakeredis[lua]`.",
            "Also limit login per attempted username (5 / 15 min) so rotating IPs does not help a credential-stuffing bot.",
            "Send `X-RateLimit-Limit` and `X-RateLimit-Remaining` on every limited response, not just on 429.",
            "Use a weak ETag built from `max(updated_at)` + count, so you can answer 304 before serialising the page.",
        ],
        "commit_message": "feat(api): redis rate limits, ETags on job lists, useOptimistic save (day 38)",
        "demo_md": md("""
            ```text
            $ for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w "%{http_code} " -X POST localhost:8000/api/auth/login -d "username=x&password=y"; done
            401 401 401 401 401 429
            $ curl -s -i -X POST localhost:8000/api/auth/login -d "username=x&password=y" | grep -i retry-after
            retry-after: 52
            $ curl -s -o /dev/null -w "%{http_code}\\n" -H 'If-None-Match: "3f1c..."' localhost:8000/api/jobs
            304
            ```
            Clicking Save flips to **Saved** instantly; with the API stopped it flips back and a toast explains why.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d38-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which response tells a client \"you are sending too many requests, try again in 30 seconds\"?",
                     "options": ["503 Service Unavailable with Cache-Control: max-age=30", "429 Too Many Requests with Retry-After: 30", "400 Bad Request with X-Retry: 30", "403 Forbidden with Expires: 30"], "answer": 1,
                     "explain_md": "`429` is the status for rate limiting and `Retry-After` (seconds or an HTTP-date) says when to retry. `503` means the server itself is unavailable - clients and monitors treat it as an outage, not as their own fault."},
                    {"id": "d38-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "What does `Cache-Control: no-cache` mean?",
                     "options": ["Never store the response anywhere", "The response may be stored but must be revalidated with the server before every use", "Only CDNs may store it", "Cache it for exactly one request"], "answer": 1,
                     "explain_md": "`no-cache` means *revalidate before reuse* (with `If-None-Match`/`ETag`), which is what makes 304s possible. \"Never store\" is `no-store` - the name trips up almost everyone."},
                    {"id": "d38-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "What does `useOptimistic(saved)` return?",
                     "options": ["A promise that resolves when the server confirms", "A pair: the value to render (optimistic while an action is pending) and a setter for the optimistic value", "A boolean telling whether an action is pending", "A ref to the previous value"], "answer": 1,
                     "explain_md": "`const [optimisticSaved, setOptimisticSaved] = useOptimistic(saved)`. The pending flag comes from `useTransition`, not from `useOptimistic`."},
                    {"id": "d38-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which algorithm lets a client burst up to N requests at once while enforcing a steady average rate?",
                     "options": ["Fixed window counter", "Token bucket", "Leaky bucket", "Sliding window log"], "answer": 1,
                     "explain_md": "A token bucket holds up to `capacity` tokens and refills at a constant rate: a full bucket allows a burst, then the refill rate caps the average. A leaky bucket smooths output and does not allow bursts."},
                    {"id": "d38-e5", "type": "fill", "topic": "python",
                     "prompt_md": "Which request header does a browser send with a stored ETag to ask \"has this changed?\"",
                     "answers": ["If-None-Match"], "match": "ci",
                     "explain_md": "`If-None-Match: \"<etag>\"`. If the current ETag matches, the server answers `304 Not Modified` with no body. (`If-Match` is the opposite - used for safe updates, failing with 412.)"},
                    {"id": "d38-e6", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that apply - which identities make sense for limiting `POST /api/auth/login`?",
                     "options": ["The client IP address", "The username/email being attempted", "A random UUID generated per request", "The User-Agent header alone"], "answers": [0, 1],
                     "explain_md": "Per-IP limits slow a single attacker; per-username limits slow credential stuffing spread across many IPs. A random id per request never repeats (no limit at all), and the User-Agent is trivially spoofed."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d38-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        from collections import deque

                        def make_limiter(limit, window):
                            hits = deque()
                            def allow(now):
                                while hits and hits[0] <= now - window:
                                    hits.popleft()
                                if len(hits) < limit:
                                    hits.append(now)
                                    return True
                                return False
                            return allow

                        allow = make_limiter(2, 10)
                        print([allow(t) for t in (0, 1, 2, 10, 11, 12)])
                        ```
                     """),
                     "answers": ["[True, True, False, True, True, False]"],
                     "explain_md": "A sliding log: at t=2 the window still holds 0 and 1. At t=10 the hit at 0 falls out (`0 <= 10 - 10`), so one slot frees; at t=11 the hit at 1 falls out; at t=12 the window holds 10 and 11, so it is rejected. Rejected hits are never appended - otherwise a retrying client would never recover."},
                    {"id": "d38-m2", "type": "mcq", "topic": "python",
                     "prompt_md": "`GET /api/jobs` sends `ETag` and `Cache-Control: private, no-cache`. On reload, DevTools shows `304`. What does `res.status` print inside your React `fetch` wrapper?",
                     "options": ["304", "200", "0", "It throws a TypeError"], "answer": 1,
                     "explain_md": "The browser's HTTP cache performs the conditional request and, on 304, hands `fetch` the stored response as a normal `200` with the cached body. Only DevTools shows the 304, so don't write code that branches on `status === 304` for browser requests."},
                    {"id": "d38-m3", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        According to the React 19 docs, what is true about the `setSavedCount` call here?

                        ```tsx
                        startTransition(async () => {
                          const data = await saveJob(jobId);
                          setSavedCount(data.count);
                        });
                        ```
                     """),
                     "options": ["It is batched into the transition automatically", "Because it runs after an await, it is not marked as a transition - wrap it in another startTransition", "It throws because state cannot be set in async functions", "It is ignored until the component unmounts"], "answer": 1,
                     "explain_md": "React can only track the transition context synchronously. Updates after an `await` lose it and are treated as urgent updates, so React's docs tell you to wrap them: `startTransition(() => setSavedCount(data.count))`."},
                    {"id": "d38-m4", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        `useOptimistic` renders the real state with every pending update folded in by the reducer. What does this simulation print?

                        ```js
                        const reducer = (ids, id) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
                        let server = ["a"];
                        let pending = ["b", "a"];
                        console.log(JSON.stringify(pending.reduce(reducer, server)));
                        server = ["a", "b"];
                        pending = [];
                        console.log(JSON.stringify(pending.reduce(reducer, server)));
                        ```
                     """),
                     "answers": ["[\"b\"]\n[\"a\",\"b\"]"],
                     "explain_md": "While both actions are pending, the view is `server` with `b` toggled on and `a` toggled off: `[\"b\"]`. Once the actions finish, `pending` is empty and the view is whatever the server returned. Here the server only applied the save of `b`, so `a` is still saved - the optimistic \"unsave\" reverts automatically."},
                    {"id": "d38-m5", "type": "mcq", "topic": "stack",
                     "prompt_md": "A fixed-window limiter allows 100 requests per calendar minute. What is the most requests a client can get through in the two seconds around 12:00:00?",
                     "options": ["100", "101", "150", "200"], "answer": 3,
                     "explain_md": "100 at 11:59:59 (the end of one window) plus 100 at 12:00:00 (a fresh window) - double the intended rate. Sliding logs/counters or token buckets remove that boundary burst."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d38-h1", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Implement a token bucket with an injectable clock:

                        - `TokenBucket(capacity, refill_per_s)` starts **full**.
                        - `allow(now)` first refills `(now - last_call) * refill_per_s` tokens (never above `capacity`),
                          then consumes one token and returns `True`, or returns `False` if fewer than 1 token is left.

                        ```python
                        b = TokenBucket(3, 1.0)
                        [b.allow(0) for _ in range(4)]   # [True, True, True, False]
                        ```
                     """),
                     "starter": "class TokenBucket:\n    def __init__(self, capacity: int, refill_per_s: float):\n        self.capacity = capacity\n        self.refill_per_s = refill_per_s\n\n    def allow(self, now: float) -> bool:\n        # your code here\n        return True\n",
                     "tests": [
                         {"name": "burst up to capacity", "code": "b = TokenBucket(3, 1.0)\nassert [b.allow(0) for _ in range(4)] == [True, True, True, False]"},
                         {"name": "refills over time", "code": "b = TokenBucket(2, 0.5)\nassert b.allow(0) and b.allow(0)\nassert b.allow(1) is False\nassert b.allow(2) is True"},
                         {"name": "never above capacity", "code": "b = TokenBucket(2, 10)\nb.allow(0)\nassert [b.allow(100) for _ in range(3)] == [True, True, False]"},
                         {"name": "fractional refill accumulates", "code": "b = TokenBucket(1, 0.25)\nassert b.allow(0) is True\nassert [b.allow(t) for t in (1, 2, 3)] == [False, False, False]\nassert b.allow(4) is True"},
                     ],
                     "solution": "class TokenBucket:\n    def __init__(self, capacity: int, refill_per_s: float):\n        self.capacity = capacity\n        self.refill_per_s = refill_per_s\n        self.tokens = float(capacity)\n        self.last = None\n\n    def allow(self, now: float) -> bool:\n        if self.last is not None:\n            elapsed = now - self.last\n            self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_per_s)\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False\n",
                     "explain_md": "Store a float token count and the time of the last call; refill lazily on each call instead of running a timer. Cap at `capacity` so a long idle period cannot bank an unlimited burst, and update `last` even when rejecting - otherwise the same elapsed time is credited twice. In Redis the same three lines run inside a Lua script so replicas cannot race."},
                    {"id": "d38-h2", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Your HTTP client must honour `Retry-After`. Write `retry_after_seconds(value, now)`:

                        - `value` is the header (or `None`), `now` a timezone-aware UTC `datetime`;
                        - delay-seconds (`"120"`, surrounding spaces allowed) -> `120.0`;
                        - an HTTP-date (`"Wed, 23 Dec 2026 10:00:30 GMT"`) -> seconds from `now`, never below `0.0`;
                        - `None` or anything unparseable -> `None`.

                        Hint: `email.utils.parsedate_to_datetime`.
                     """),
                     "starter": "from datetime import datetime\n\n\ndef retry_after_seconds(value, now):\n    # your code here\n    return None\n",
                     "tests": [
                         {"name": "delay-seconds", "code": "from datetime import datetime, timezone\nnow = datetime(2026, 12, 23, 10, 0, 0, tzinfo=timezone.utc)\nassert retry_after_seconds('120', now) == 120.0\nassert retry_after_seconds(' 7 ', now) == 7.0"},
                         {"name": "HTTP-date in the future", "code": "from datetime import datetime, timezone\nnow = datetime(2026, 12, 23, 10, 0, 0, tzinfo=timezone.utc)\nassert retry_after_seconds('Wed, 23 Dec 2026 10:00:30 GMT', now) == 30.0"},
                         {"name": "HTTP-date in the past", "code": "from datetime import datetime, timezone\nnow = datetime(2026, 12, 23, 10, 0, 0, tzinfo=timezone.utc)\nassert retry_after_seconds('Wed, 23 Dec 2026 09:59:00 GMT', now) == 0.0"},
                         {"name": "missing or garbage", "code": "from datetime import datetime, timezone\nnow = datetime(2026, 12, 23, 10, 0, 0, tzinfo=timezone.utc)\nassert retry_after_seconds(None, now) is None\nassert retry_after_seconds('soon', now) is None\nassert retry_after_seconds('-5', now) is None"},
                     ],
                     "solution": "from datetime import datetime, timezone\nfrom email.utils import parsedate_to_datetime\n\n\ndef retry_after_seconds(value, now):\n    if value is None:\n        return None\n    value = value.strip()\n    if value.isdigit():\n        return float(value)\n    try:\n        when = parsedate_to_datetime(value)\n    except (TypeError, ValueError):\n        return None\n    if when is None:\n        return None\n    if when.tzinfo is None:\n        when = when.replace(tzinfo=timezone.utc)\n    return max(0.0, (when - now).total_seconds())\n",
                     "explain_md": "Try the integer form first (`isdigit()` also rejects negatives), then parse an HTTP-date. `parsedate_to_datetime` raises `ValueError` for junk on modern Python, returns an aware datetime for `GMT`, and a naive one for `-0000` - so normalise to UTC before subtracting. Clamp past dates to 0 instead of returning a negative sleep."},
                    {"id": "d38-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Model what `useOptimistic` shows for saved jobs. Write `optimisticView(serverSaved, pending)`:

                        - `serverSaved` - array of saved job ids from the server;
                        - `pending` - in-flight actions in order, each `{ type: "save" | "unsave", id }`;
                        - return the ids the UI should show: apply the actions in order on top of the server state,
                          no duplicates, sorted ascending. Do not mutate the inputs.

                        `optimisticView(["a"], [{ type: "save", id: "b" }])` -> `["a", "b"]`
                     """),
                     "starter": "function optimisticView(serverSaved, pending) {\n  // your code here\n  return serverSaved;\n}\n",
                     "tests": [
                         {"name": "save adds", "code": "assert.deepStrictEqual(optimisticView(['a'], [{ type: 'save', id: 'b' }]), ['a', 'b']);"},
                         {"name": "unsave removes", "code": "assert.deepStrictEqual(optimisticView(['a', 'b'], [{ type: 'unsave', id: 'a' }]), ['b']);"},
                         {"name": "order matters", "code": "assert.deepStrictEqual(optimisticView([], [{ type: 'save', id: 'x' }, { type: 'unsave', id: 'x' }]), []);\nassert.deepStrictEqual(optimisticView([], [{ type: 'unsave', id: 'x' }, { type: 'save', id: 'x' }]), ['x']);"},
                         {"name": "no duplicates, sorted, inputs untouched", "code": "const s = ['c', 'a'];\nconst p = [{ type: 'save', id: 'a' }];\nassert.deepStrictEqual(optimisticView(s, p), ['a', 'c']);\nassert.deepStrictEqual(s, ['c', 'a']);\nassert.strictEqual(p.length, 1);"},
                     ],
                     "solution": "function optimisticView(serverSaved, pending) {\n  const ids = new Set(serverSaved);\n  for (const action of pending) {\n    if (action.type === 'save') ids.add(action.id);\n    else if (action.type === 'unsave') ids.delete(action.id);\n  }\n  return [...ids].sort();\n}\n",
                     "explain_md": "This is exactly `useOptimistic`'s reducer form: start from the latest server truth and replay pending updates in order. A `Set` removes duplicates for free, copying into a new Set leaves the input untouched, and when `pending` empties the view collapses back to the server state - which is why rollback needs no code."},
                    {"id": "d38-h4", "type": "mcq", "topic": "stack",
                     "prompt_md": "A fixed-window limiter does `n = r.incr(key)` and, if `n == 1`, `r.expire(key, 60)` as a second call. After a deploy, a few users are rate limited forever. What happened and what is the fix?",
                     "options": ["Redis evicted the keys; switch to allkeys-lru", "A worker died between INCR and EXPIRE, leaving a counter with no TTL; make it atomic (MULTI pipeline, SET key 0 EX 60 NX before INCR, or Lua)", "INCR overflowed; use INCRBYFLOAT", "The clocks of the replicas drifted; use NTP"], "answer": 1,
                     "explain_md": "Two separate round trips are not atomic: if the process is killed (deploy, OOM) after `INCR` but before `EXPIRE`, the key lives forever and keeps counting. Issue both in one `MULTI/EXEC`, create the key with its TTL first (`SET NX EX`), or use a Lua script. Eviction policy and clocks are unrelated to a missing TTL."},
                ],
            },
        ],
    },
})
