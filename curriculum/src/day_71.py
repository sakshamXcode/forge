"""Day 71 - Internals interviewers love."""
from _build import md, write_day

write_day({
    "day": 71,
    "week": 11,
    "phase": 5,
    "kind": "learn",
    "title": "Internals interviewers love",
    "tagline": "Seniors get hired for knowing what happens underneath - today you explain it with your own code.",
    "summary_md": md("""
        Phase 5 turns the product into offers. Interviewers probe internals to tell users of a tool from
        engineers who understand it: how Python shares and frees objects, how React decides what to
        re-render, and where caches sit between a user and your database.
        **Ship:** `docs/NOTES.md` explaining five internals with real StackScout code, plus one hot path
        refactored, proven identical by an equivalence test and proven faster by a measurement.
    """),
    "minutes": {"learn": 60, "build": 75, "assess": 25},
    "lessons": [
        {
            "id": "py-internals",
            "track": "python",
            "title": "Python internals",
            "minutes": 25,
            "why_md": md("""
                "What is the difference between `is` and `==`?", "Why didn't threads speed this up?" and "How
                does a dict work?" come up in almost every startup Python loop, because the answers predict
                real bugs: leaked mutations, unhashable keys, CPU work stuck behind the GIL. Today you tie each
                answer to a line of StackScout so you can explain it from experience, not from memory.
            """),
            "body_md": md("""
                ### 1. Names point at objects; `is` checks identity
                ```python
                a = [1, 2]
                b = a                 # b is a second NAME for the same list
                b.append(3)
                print(a)              # [1, 2, 3]
                print(a == [1, 2, 3], a is b, a is [1, 2, 3])   # True True False
                ```
                `==` calls `__eq__` (same value?); `is` compares identity (same object, same `id()`). Use `is`
                only for singletons: `if x is None`. CPython caches small ints (-5..256) and interns some
                strings, so `a is b` sometimes "works" by accident - `x is 1` even raises a `SyntaxWarning`.

                Lists, dicts, sets and most objects are mutable; `int`, `str`, `tuple`, `frozenset` are not.
                An immutable tuple can still hold mutable things:
                ```python
                t = ([1], 2)
                t[0] += [3]           # TypeError: 'tuple' object does not support item assignment
                print(t)              # ([1, 3], 2)  <- list.__iadd__ ran BEFORE the assignment failed
                ```

                ### 2. Copies: shallow vs deep
                ```python
                import copy
                jobs = [{"id": "a", "skills": ["python"]}]
                shallow = copy.copy(jobs)        # same as jobs[:] or list(jobs): new list, SAME dicts
                deep = copy.deepcopy(jobs)       # recursive copy; a memo dict handles cycles
                shallow[0]["skills"].append("react")
                print(jobs[0]["skills"])         # ['python', 'react']  <- leaked through the shared dict
                print(deep[0]["skills"])         # ['python']
                ```
                `dict(d)`, `{**d}`, `d.copy()`, `list(x)` and `x[:]` are all shallow. `deepcopy` walks the
                whole object graph, so it is slow on big data: prefer copying only the level you change -
                `{**job, "skills": [*job["skills"], "react"]}` - the same move React's immutable updates make.
                Pydantic models: `model.model_copy(deep=True)`.

                ### 3. How a dict (and a set) works
                A dict is a hash table. `hash(key)` picks a slot; collisions probe other slots (open addressing);
                `==` confirms the match. Since 3.6 CPython stores entries in a dense array plus a small sparse
                index table - less memory, and insertion order for free (guaranteed since 3.7). The table resizes
                at about 2/3 full, so inserts are amortised O(1). Consequences:
                - keys must be hashable and `a == b` must imply `hash(a) == hash(b)`;
                - `list`/`dict` keys raise `TypeError: unhashable type` - use a `tuple` or `frozenset`;
                - a class that defines `__eq__` without `__hash__` becomes unhashable
                  (`@dataclass(frozen=True)` generates both);
                - `1`, `1.0` and `True` are equal with equal hashes, so they are the SAME key:
                ```python
                d = {1: "int"}
                d[True] = "bool"
                print(d)              # {1: 'bool'} - the first key object stays, the value is replaced
                ```
                Lookups are O(1) on average and O(n) if every key collides - one reason `str` hashes are
                randomised per process (`PYTHONHASHSEED`).

                ### 4. The GIL and free-threading
                The Global Interpreter Lock lets one thread at a time execute Python bytecode in a process.
                Threads still help I/O-bound work (the GIL is released while waiting on sockets and files), but
                CPU-bound Python does not get faster with threads - use processes (`ProcessPoolExecutor`,
                Celery's prefork pool) or native code that releases the GIL (NumPy). The GIL does **not** make
                your code thread-safe: `counter += 1` is several bytecodes and can interleave.
                PEP 703 added an optional free-threaded build: experimental in 3.13, officially supported (still
                optional) in 3.14. It ships as a separate `python3.14t` executable where
                `sys._is_gil_enabled()` returns `False`; it costs some single-thread speed and C extensions
                must opt in. StackScout already follows the rule: Celery workers are processes, ingestion is
                `asyncio` because it waits on the network.

                ### 5. Memory and garbage collection
                CPython frees most objects immediately by **reference counting**: when the count reaches zero
                the memory is released. Cycles (`a.parent = b; b.child = a`) never reach zero, so a generational
                **cycle collector** (`gc` module) runs periodically. Since 3.12 `None`, `True` and small ints are
                immortal - their count never changes.
                ```python
                import tracemalloc
                tracemalloc.start()
                data = [{"id": str(i), "skills": ["python"]} for i in range(100_000)]
                current, peak = tracemalloc.get_traced_memory()
                print(f"peak {peak / 1e6:.1f} MB")
                ```
                Python "leaks" are references you kept: module-level dicts used as caches,
                `lru_cache(maxsize=None)` on hot functions, closures holding big objects.
                `@dataclass(slots=True)` (3.10+) drops the per-instance `__dict__` - real savings on millions of
                small objects.

                ### Interview angle
                "Why didn't threads make my CPU-bound code faster?" - explain the GIL, give the fix (processes,
                native code or the free-threaded build) and say how you would measure the result. Ending with
                the measurement is what separates a senior answer.
            """),
            "key_points": [
                "`==` is value equality, `is` is identity - use `is` only for None and sentinels",
                "`copy.copy`, `list(x)`, `dict(d)`, `{**d}` are shallow; nested objects stay shared",
                "Dict = hash table: hashable keys, eq implies equal hash, O(1) average, ordered since 3.7",
                "1, 1.0 and True are the same dict key",
                "GIL: one thread runs bytecode at a time; threads for I/O, processes for CPU",
                "Free-threaded build: experimental in 3.13, supported but optional in 3.14 (python3.14t)",
                "Refcounting frees immediately; the gc module collects cycles; leaks are kept references",
            ],
            "resources": [
                {"title": "Python Reference - Data model: objects, values and types", "url": "https://docs.python.org/3/reference/datamodel.html", "kind": "docs"},
                {"title": "copy - Shallow and deep copy operations", "url": "https://docs.python.org/3/library/copy.html", "kind": "docs"},
                {"title": "Python HOWTO - Python support for free threading", "url": "https://docs.python.org/3/howto/free-threading-python.html", "kind": "docs"},
                {"title": "gc - Garbage Collector interface", "url": "https://docs.python.org/3/library/gc.html", "kind": "docs"},
                {"title": "Ned Batchelder - Facts and myths about Python names and values", "url": "https://nedbatchelder.com/text/names.html", "kind": "article"},
            ],
            "videos": [
                {"title": "Ned Batchelder - Facts and Myths about Python names and values - PyCon 2015", "channel": "PyCon 2015", "url": "https://www.youtube.com/watch?v=_AEJHKGk9ns", "minutes": 25, "watch": "Whole talk - the clearest explanation of names, mutation and aliasing."},
                {"title": "Raymond Hettinger   Modern Python Dictionaries    A confluence of a dozen great ideas   PyCon 2017", "channel": "PyCon 2017", "url": "https://www.youtube.com/watch?v=npw4s1QTmPg", "minutes": 38, "watch": "First 20 minutes: hashing, open addressing and the compact dict."},
                {"title": "How Much FASTER Is Python 3.13 Without the GIL?", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=zWPe_CUR4yU", "minutes": 10, "watch": "Whole video - a measured look at the free-threaded build."},
            ],
            "practice_md": md("""
                In a Python REPL, predict then check: (1) `t = ([1],); t[0] += [2]` - what is `t` after the
                error? (2) `{1: "a", True: "b", 1.0: "c"}` - how many keys? (3) make a list of 3 dicts,
                `copy.copy` it, mutate a nested value and print both. Write your three predictions down first -
                being wrong now is cheaper than being wrong in an interview.
            """),
        },
        {
            "id": "react-internals",
            "track": "react",
            "title": "React internals",
            "minutes": 20,
            "why_md": md("""
                Startups ship React and debug React: a wrong `key`, a stale state snapshot or a heavy render
                blocking the input are daily bugs. Interviewers ask "what happens when you call setState?"
                because the answer shows whether you can reason about them. Two of today's five notes come from
                StackScout's own components.
            """),
            "body_md": md("""
                ### Render, then commit
                **Rendering** = React calls your components to compute what the UI should look like. It is pure
                computation, no DOM yet, and may be repeated, paused or thrown away. **Commit** = React applies
                the minimal DOM changes, runs `useLayoutEffect`, the browser paints, then `useEffect` runs.
                ```tsx
                function JobCount({ jobs }: { jobs: Job[] }) {
                  console.log("render");                      // every render (twice in StrictMode dev)
                  useEffect(() => console.log("committed"));  // after the DOM update and paint
                  return <p>{jobs.length} jobs</p>;
                }
                ```
                A re-render is not a DOM change: identical output touches nothing. Side effects in the render
                body (fetching, mutating globals) are bugs - StrictMode double-invokes render in development to
                expose them.

                ### Reconciliation and keys
                React diffs the new element tree against the previous one with two heuristics:
                1. A different type at the same position (`<div>` to `<section>`, `JobCard` to `JobRow`) destroys
                   the old subtree - state included - and mounts a new one.
                2. The same type keeps the instance and its state and only updates props.

                In lists, `key` says which item is which across renders:
                ```tsx
                {jobs.map((job) => <JobCard key={job.id} job={job} />)}     // stable identity
                {jobs.map((job, i) => <JobCard key={i} job={job} />)}       // bug when items move
                ```
                With index keys, removing the first job hands the first card's state (an open notes field, a
                pending Save) to the next job. Keys only need to be unique among siblings. They are also a reset
                button: `<JobDetail key={selectedId} />` gives every job a fresh component state.

                ### Fiber
                Since React 16 every component instance is a **fiber**: a plain object with `child`, `sibling`
                and `return` pointers plus its props, state and pending work. React keeps two trees -
                `current` (on screen) and `work-in-progress` - and swaps them at commit (double buffering).
                Because work is a linked list of small units instead of one deep recursive call, React can stop
                after any fiber, handle something urgent and then resume or discard the work. Each update gets
                a priority **lane**: a click or keystroke is urgent, a transition is not.

                ### Concurrent rendering
                ```tsx
                const [query, setQuery] = useState("");
                const [filter, setFilter] = useState("");
                const [isPending, startTransition] = useTransition();

                function onChange(e: React.ChangeEvent<HTMLInputElement>) {
                  setQuery(e.target.value);                          // urgent: the input must not lag
                  startTransition(() => setFilter(e.target.value));  // interruptible list update
                }
                ```
                If the next keystroke arrives while 5,000 `JobCard`s render for the old `filter`, React throws
                that work away and starts again. `useDeferredValue(value)` gives the same effect from the
                consuming side. Only the render phase is interruptible - the commit is always synchronous.

                ### Batching and state snapshots
                Since React 18 every state update in the same tick - event handlers, `setTimeout`, promise
                callbacks - is **batched** into one render. Inside a handler, state is a snapshot of the render
                that created it:
                ```tsx
                function onClick() {
                  setCount(count + 1);     // count is 0 in this snapshot -> queue "replace with 1"
                  setCount(count + 1);     // still 0                     -> queue "replace with 1"
                  setCount((c) => c + 1);  // updater runs on the queued value -> 2
                }                          // ONE render, count === 2
                ```
                `flushSync(() => setX(v))` forces a synchronous render (rare: e.g. before measuring the DOM).
                React Compiler (stable since late 2025) memoises automatically but does not change these rules.

                ### Interview angle
                "What happens when I call setState?" Enqueue an update with a lane, schedule a render, call the
                component (and its children) to build a new tree, reconcile it against the current tree, commit
                the DOM changes, run layout effects, paint, run effects. Add batching and keys and you have
                covered most follow-ups.
            """),
            "key_points": [
                "Render = compute the tree (pure, repeatable); commit = apply DOM changes, then effects",
                "Different element type at a position = unmount the subtree and lose its state",
                "Keys identify list items across renders; index keys break reordering; key also resets state",
                "Fiber = unit of work on a linked tree; current vs work-in-progress; lanes are priorities",
                "Transitions and useDeferredValue make renders interruptible; commits never are",
                "React 18+ batches updates everywhere; state in a handler is a snapshot - use updaters",
            ],
            "resources": [
                {"title": "react.dev - Render and Commit", "url": "https://react.dev/learn/render-and-commit", "kind": "docs"},
                {"title": "react.dev - Preserving and Resetting State", "url": "https://react.dev/learn/preserving-and-resetting-state", "kind": "docs"},
                {"title": "react.dev - Queueing a Series of State Updates", "url": "https://react.dev/learn/queueing-a-series-of-state-updates", "kind": "docs"},
                {"title": "react.dev - useTransition", "url": "https://react.dev/reference/react/useTransition", "kind": "docs"},
                {"title": "Andrew Clark - React Fiber Architecture (notes)", "url": "https://github.com/acdlite/react-fiber-architecture", "kind": "article"},
            ],
            "videos": [
                {"title": "Lin Clark - A Cartoon Intro to Fiber - React Conf 2017", "channel": "Meta Developers", "url": "https://www.youtube.com/watch?v=ZCuYPiUIONs", "minutes": 32, "watch": "Whole talk - still the best picture of fibers, phases and priorities."},
                {"title": "Mastering React Reconciliation - Advanced React course, Episode 6", "channel": "Developer Way", "url": "https://www.youtube.com/watch?v=cyAbjx0mfKM", "minutes": 24, "watch": "The key and component-type sections are interview gold."},
                {"title": "The Story of Concurrent Rendering in React", "channel": "ui․dev", "url": "https://www.youtube.com/watch?v=edN42P_vfCI", "minutes": 15, "watch": "Whole video - why transitions exist."},
            ],
            "practice_md": md("""
                In your frontend, temporarily render `JobList` with `key={index}` and give `JobCard` a local
                `useState` text input. Type into the first card, then remove the first job (or sort the list):
                watch the text jump to the wrong job. Switch back to `key={job.id}` and repeat. Keep the
                before/after as the proof for your keys note.
            """),
        },
        {
            "id": "caching-cdn",
            "track": "stack",
            "title": "System design: caching & CDNs",
            "minutes": 15,
            "why_md": md("""
                Every system design round reaches "add a cache" - and then asks how you invalidate it. StackScout
                already caches in four places (browser, Redis, `lru_cache`, ETags); today you learn to explain
                them as one layered design with explicit staleness budgets.
            """),
            "body_md": md("""
                ### Where caches live
                | Layer | In StackScout | Typical latency | Invalidated by |
                |---|---|---|---|
                | Browser HTTP cache | hashed JS bundles, `ETag` on `/api/jobs` (day 38) | 0 ms on a hit | `Cache-Control`, new URL |
                | CDN edge | `web/` pages and static assets | 5-30 ms | TTL, purge, revalidation |
                | App cache | Redis cache-aside for `/api/skills/top` (day 29) | ~1 ms | TTL, delete on write |
                | In-process | `functools.lru_cache` on a pure lookup | well under 1 microsecond | process restart |
                | Database | Postgres shared buffers | 1-10 ms per query | automatic |

                Every layer trades freshness for speed. The design question is always "how stale may this be?"

                ### Patterns
                - **Cache-aside** (lazy): read, miss, load from the DB, store with a TTL. Simple; the first
                  request after expiry pays.
                - **Write-through**: write the DB and the cache together; reads are always warm.
                - **Write-behind**: write the cache, flush to the DB later; fast but can lose data.
                ```python
                import json, random
                import redis

                r = redis.Redis.from_url(REDIS_URL, socket_timeout=0.2)

                def top_skills(n: int = 10) -> list[dict]:
                    key = f"stackscout:v2:skills:top:{n}"           # bump v1 -> v2 when the shape changes
                    if (hit := r.get(key)) is not None:
                        return json.loads(hit)
                    if r.set(f"lock:{key}", "1", nx=True, ex=10):   # single-flight: one caller rebuilds
                        try:
                            data = query_top_skills(n)              # the expensive SQL
                            r.set(key, json.dumps(data), ex=300 + random.randint(0, 60))  # TTL + jitter
                            return data
                        finally:
                            r.delete(f"lock:{key}")
                    return query_top_skills(n)                      # lost the race: hit the DB once
                ```
                The lock and the jittered TTL prevent a **stampede**: hundreds of requests missing the same key
                in the same second and all hammering Postgres.

                ### Invalidation strategies
                1. **TTL** - bounded staleness, zero bookkeeping. The default.
                2. **Delete on write** - after the DB commit, delete the key (do not overwrite it: two racing
                   writers can leave the older value cached).
                3. **Versioned keys** - bump `v2` to `v3`; old entries simply expire. Ideal when a deploy changes
                   the response shape.
                4. **Event-driven** - publish "jobs changed" (Redis pub/sub, day 34) and let subscribers purge.
                5. **Tags / surrogate keys** at the CDN - purge every page tagged `company:acme` in one call.

                ### CDN basics
                A CDN is a fleet of edge servers near users that cache responses by URL (plus any headers named
                in `Vary`). You steer it with headers:
                ```http
                Cache-Control: public, max-age=31536000, immutable                  (hashed /assets/*.js)
                Cache-Control: public, s-maxage=60, stale-while-revalidate=300      (public job board page)
                Cache-Control: private, no-store                                    (/api/auth/me, saved jobs)
                ```
                `max-age` is for browsers; `s-maxage` overrides it for shared caches such as CDNs;
                `stale-while-revalidate` serves the old copy while fetching a new one in the background. Never
                mark a personalised response `public` - the edge would serve one user's saved jobs to everyone.

                ### Consistency trade-offs
                - **Staleness budget** = TTL (+ revalidate window), chosen per endpoint: skill trends can be
                  minutes old, a user's own saved list cannot.
                - **Read-your-writes**: after a user saves a job, bypass or invalidate the cache for that user so
                  their own change is visible immediately.
                - **Delete-then-race**: a reader can re-cache stale data between your DB write and the delete.
                  Short TTLs bound the damage; a second delayed delete closes most of the gap.

                ### Interview angle
                Answer cache questions with numbers - expected hit ratio, TTL, staleness budget, behaviour on a
                cold start - and always say how the cache is invalidated. "We cache it in Redis" alone is a red flag.
            """),
            "key_points": [
                "Cache layers: browser, CDN, app (Redis), in-process, database - each with its own staleness",
                "Cache-aside is the default; write-through keeps reads warm; write-behind risks data loss",
                "Stampede protection: single-flight lock, TTL jitter, stale-while-revalidate",
                "Invalidate with TTLs, delete-on-write, versioned keys, events or CDN tags",
                "`max-age` = browser, `s-maxage` = CDN, `private` for anything user-specific",
                "Always state the staleness budget and the invalidation path",
            ],
            "resources": [
                {"title": "MDN - HTTP caching", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching", "kind": "docs"},
                {"title": "MDN - Cache-Control header", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control", "kind": "docs"},
                {"title": "web.dev - Prevent unnecessary network requests with the HTTP Cache", "url": "https://web.dev/articles/http-cache", "kind": "article"},
                {"title": "AWS - Caching best practices", "url": "https://aws.amazon.com/caching/best-practices/", "kind": "article"},
            ],
            "videos": [
                {"title": "Cache Systems Every Developer Should Know", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=dGAgxozNWFE", "minutes": 6, "watch": "Whole video - the layer map in six minutes."},
                {"title": "What Is A CDN? How Does It Work?", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=RI9np1LWzqw", "minutes": 5, "watch": "Whole video."},
                {"title": "Caching in System Design Interviews w/ Meta Staff Engineer", "channel": "Hello Interview", "url": "https://www.youtube.com/watch?v=1NngTUYPdpI", "minutes": 30, "watch": "How interviewers expect you to talk about caches - watch at 1.25x."},
            ],
            "practice_md": md("""
                List every cache in StackScout today (browser, Redis keys, `lru_cache`, ETags, CDN for `web/`).
                For each write one line: key or URL, TTL, staleness budget, how it is invalidated. Any row where
                you cannot fill "invalidated by" is a bug waiting to happen - note it for the mission.
            """),
        },
    ],
    "mission": {
        "title": "Engineering notes",
        "goal_md": md("""
            Write `docs/NOTES.md`: five internals explained with real StackScout code and a proof you ran
            yourself, then refactor one hot path. The refactor is guarded by an equivalence test against a frozen
            copy of the old code, and its speed-up is measured, not guessed. This document becomes your crib
            sheet for every "how does X work?" question in the coming interviews.
        """),
        "steps": [
            {"title": "Choose five internals you can show in your own code", "detail_md": md("""
                At least two Python, at least two React and one caching note. Candidates that already exist in
                your repo:
                - `match_score` never mutates its inputs (day 4) - aliasing and shallow copies;
                - `SKILL_ALIASES` lookups and the set intersection in `match.py` - dict/set hashing;
                - Celery prefork workers vs `asyncio` ingestion (days 22, 30) - the GIL;
                - streaming JSONL with a generator (day 8) vs loading everything - memory;
                - `JobList` keyed by `job.id` (day 9), the optimistic Save button (days 20, 38) - keys, batching;
                - Redis cache-aside on `/api/skills/top` (day 29) and ETags on `/api/jobs` (day 38) - caching.
            """)},
            {"title": "Create docs/NOTES.md with a fixed shape", "detail_md": md("""
                Use the same four labelled parts in every section so the notes stay scannable:
                ```markdown
                # Engineering notes - the internals behind StackScout

                ## 1. Dict and set hashing (Python)
                **What happens:** ...three to six sentences...
                **In StackScout:** `backend/stackscout/match.py` - the 5-15 lines that rely on it
                **Proof:** a REPL or console snippet you actually ran, with its real output
                **Interview answer:** the 30-second spoken version

                ## 2. ...
                ## 5. ...

                ## Hot path refactor
                ```
            """)},
            {"title": "Find a hot path", "detail_md": md("""
                Profile instead of guessing. From `backend/` with the venv active:
                ```powershell
                python -m cProfile -s cumtime -m stackscout match --resume ..\\data\\samples\\resume.txt --jobs ..\\data\\samples\\jobs.json --top 5 | Select-Object -First 30
                ```
                Good candidates run once per request or once per job: `rank_jobs` (re-building sets, sorting
                everything to keep 5), `extract_skills` (re-tokenising, building phrase lists), or serialising
                the jobs list. Pick ONE.
            """)},
            {"title": "Freeze the old implementation and write the equivalence test", "detail_md": md("""
                Before changing anything, paste the current function into `backend/tests/test_hot_path.py` as
                `_old_<name>`. Then compare old and new on the sample data and on seeded random inputs:
                ```python
                import random
                from stackscout.match import rank_jobs

                def _old_rank_jobs(resume_skills, jobs, top=3):
                    ...  # verbatim copy of today's implementation

                SKILLS = ["python", "react", "go", "sql", "docker", "redis", "aws", "rust", "java"]

                def test_same_results_on_random_inputs():
                    rng = random.Random(71)                     # seeded = reproducible
                    for _ in range(300):
                        resume = set(rng.sample(SKILLS, rng.randint(0, 5)))
                        jobs = [{"id": f"j{i}", "skills": rng.sample(SKILLS, rng.randint(0, 6))}
                                for i in range(rng.randint(0, 40))]
                        assert rank_jobs(resume, jobs, top=5) == _old_rank_jobs(resume, jobs, top=5)
                ```
                Small id spaces and few skills create many ties - exactly where refactors break ordering.
            """)},
            {"title": "Refactor using what you learned today", "detail_md": md("""
                Ideas, each tied to an internal:
                - build each job's skill set once (hashing cost), not inside the loop;
                - keep the top k with `heapq.nsmallest(top, results, key=lambda r: (-r["score"], r["id"]))` -
                  documented as equivalent to `sorted(...)[:top]`, so ties stay in the same order;
                - `@dataclass(slots=True)` for objects you create by the thousand;
                - precompile regexes and hoist attribute lookups out of tight loops.
                Run the equivalence test after every change.
            """)},
            {"title": "Measure before and after", "detail_md": md("""
                Same input, same machine, many runs, report the median. A tiny helper is enough:
                ```python
                import statistics, time

                def bench(fn, *args, runs: int = 30) -> float:
                    times = []
                    for _ in range(runs):
                        t0 = time.perf_counter()
                        fn(*args)
                        times.append(time.perf_counter() - t0)
                    return statistics.median(times) * 1000      # milliseconds
                ```
                Use a realistic size (for example the sample jobs repeated to 20,000 with unique ids) and time
                `_old_<name>` and the new function on exactly the same data.
            """)},
            {"title": "Write the Hot path refactor section", "detail_md": md("""
                In `docs/NOTES.md` under `## Hot path refactor`: the function, why it was slow (name the internal),
                what you changed, before and after medians with input size and run count, the exact command to
                reproduce, and the commit hash. One sentence on what you would try next.
            """)},
            {"title": "Run the tests, commit and push", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                python -m pytest -q tests/test_hot_path.py
                python -m pytest -q -m "not integration"
                ```
                ```bash
                cd C:/Users/you/StackScout
                git add docs/NOTES.md backend
                git commit -m "docs(notes): five internals + faster hot path (day 71)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`docs/NOTES.md`**
            - Five numbered sections `## 1. ` ... `## 5. ` - at least two about Python internals, at least two
              about React internals and one about caching.
            - Every section contains the labelled parts **What happens**, **In StackScout** (a real file path),
              **Proof** (something you ran, with its real output) and **Interview answer**.
            - A `## Hot path refactor` section: function name, the internal behind the slowness, before/after
              median timings on the same input (size and run count stated), the reproduce command and the commit.

            **`backend/tests/test_hot_path.py`**
            - Contains a frozen copy of the old implementation and compares it with the refactored function on
              the sample data and on at least 200 seeded random inputs.
            - `python -m pytest -q tests/test_hot_path.py` passes from `backend/`.

            **Behaviour is unchanged:** every earlier contract still holds (for example `rank_jobs` still sorts by
            score descending, then id ascending).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "NOTES.md and the equivalence test exist", "required": True,
             "paths": ["docs/NOTES.md", "backend/tests/test_hot_path.py"]},
            {"id": "five-notes", "type": "grep", "label": "NOTES.md has five numbered sections", "required": True,
             "path": "docs/NOTES.md", "pattern": "^## 5\\. "},
            {"id": "hot-path", "type": "grep", "label": "NOTES.md has a Hot path refactor section", "required": True,
             "path": "docs/NOTES.md", "pattern": "^## Hot path refactor"},
            {"id": "interview", "type": "grep", "label": "Notes include interview answers", "required": True,
             "path": "docs/NOTES.md", "pattern": "Interview answer"},
            {"id": "equivalence", "type": "command", "label": "Equivalence test passes", "required": True,
             "cmd": "python -m pytest -q tests/test_hot_path.py", "cwd": "backend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: notes and refactor", "required": True,
             "criteria": [
                 "Each of the five sections points to a real StackScout file and has a Proof snippet with real output, not generic copy-paste.",
                 "At least two Python and two React internals are explained correctly (no factual errors about identity, copying, hashing, the GIL, reconciliation, keys or batching).",
                 "The equivalence test compares against a frozen copy of the old implementation on seeded random inputs that include ties.",
                 "Before/after timings use the same input, state the run count and statistic (median), and can be reproduced with the documented command.",
                 "The refactor is explained in terms of an internal (fewer allocations or hash computations, set lookups instead of list scans, partial sort instead of a full sort).",
             ]},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add a sixth note: compare peak memory of loading jobs.json vs streaming jobs.jsonl with tracemalloc.",
            "Install the free-threaded build (python3.14t), run a CPU-bound function on 4 threads under both builds and record the speed-up.",
            "Add `@dataclass(slots=True)` to a model you create in bulk and measure the memory saved.",
        ],
        "commit_message": "docs(notes): five internals + faster hot path (day 71)",
        "demo_md": md("""
            ```text
            > python -m pytest -q tests/test_hot_path.py
            ..                                                                   [100%]
            2 passed in 0.41s
            ```
            And in `docs/NOTES.md`: "rank_jobs on 20,000 jobs: median 61.2 ms -> 9.8 ms (30 runs), by building
            skill sets once and keeping the top 5 with heapq.nsmallest instead of sorting all 20,000."
            (Your numbers will differ - write the ones you measured.)
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d71-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which comparison checks whether two names refer to the **same object**?",
                     "options": ["a == b", "a is b", "a.__eq__(b)", "hash(a) == hash(b)"], "answer": 1,
                     "explain_md": "`is` compares identity (the same object). `==` compares values via `__eq__`, and equal hashes say nothing about identity."},
                    {"id": "d71-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "You need a fully independent copy of a list of dicts that contain lists. Which call gives you one?",
                     "options": ["jobs[:]", "list(jobs)", "copy.copy(jobs)", "copy.deepcopy(jobs)"], "answer": 3,
                     "explain_md": "Slicing, `list()` and `copy.copy` are shallow: a new outer list holding the SAME dicts. Only `copy.deepcopy` recursively copies the nested dicts and lists."},
                    {"id": "d71-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "In which phase does React apply changes to the DOM?",
                     "options": ["Render phase", "Commit phase", "Reconciliation of keys", "Hydration of state"], "answer": 1,
                     "explain_md": "Rendering only computes the next tree (pure and interruptible). The commit phase applies DOM mutations, then layout effects run, the browser paints, and effects run."},
                    {"id": "d71-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which `Cache-Control` directive sets a lifetime that applies only to shared caches such as a CDN?",
                     "options": ["max-age", "s-maxage", "no-cache", "private"], "answer": 1,
                     "explain_md": "`s-maxage` overrides `max-age` for shared caches (CDNs, proxies). `max-age` applies to browsers too; `private` forbids shared caching; `no-cache` forces revalidation."},
                    {"id": "d71-e5", "type": "mcq", "topic": "python",
                     "prompt_md": "Why does `{[1, 2]: 'x'}` raise `TypeError: unhashable type: 'list'`?",
                     "options": ["Lists are too large to hash", "Lists are mutable, so their hash could change while stored as a key", "Dict keys must be strings", "Lists do not implement __eq__"], "answer": 1,
                     "explain_md": "A key's hash must stay stable while it is in the table. A mutable list could change after insertion and become unfindable, so `list.__hash__` is `None`. Use a tuple or frozenset."},
                    {"id": "d71-e6", "type": "multi", "topic": "react",
                     "prompt_md": "Select all that apply: in React 18+, which state updates are batched into a single render when several happen in the same tick?",
                     "options": ["Updates inside an onClick handler", "Updates inside a setTimeout callback", "Updates inside a promise .then callback", "Updates wrapped in flushSync"], "answers": [0, 1, 2],
                     "explain_md": "Automatic batching (React 18+) covers handlers, timeouts and promise callbacks alike. `flushSync` is the explicit opt-out that renders synchronously."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d71-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        t = ([1], 2)
                        try:
                            t[0] += [3]
                        except TypeError:
                            print("error", t)
                        ```
                     """),
                     "answers": ["error ([1, 3], 2)"],
                     "explain_md": "`t[0] += [3]` first calls `list.__iadd__`, which extends the list in place, and only then tries to assign back into the tuple - which raises. So the error happens AND the list is changed."},
                    {"id": "d71-m2", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import copy
                        jobs = [{"id": "a", "skills": ["python"]}]
                        shallow = copy.copy(jobs)
                        deep = copy.deepcopy(jobs)
                        shallow[0]["skills"].append("react")
                        print(len(jobs[0]["skills"]), len(deep[0]["skills"]))
                        ```
                     """),
                     "answers": ["2 1"],
                     "explain_md": "The shallow copy shares the inner dict, so appending through `shallow` changes `jobs` too (2 skills). The deep copy has its own nested list (still 1)."},
                    {"id": "d71-m3", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        d = {}
                        d[1] = "int"
                        d[1.0] = "float"
                        d[True] = "bool"
                        print(len(d), d[1])
                        ```
                     """),
                     "answers": ["1 bool"],
                     "explain_md": "`1 == 1.0 == True` and their hashes are equal, so all three assignments hit the same key. The original key object `1` stays; the value is replaced each time."},
                    {"id": "d71-m4", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        `count` is 0. The user clicks once. What does the next render show?

                        ```tsx
                        function onClick() {
                          setCount(count + 1);
                          setCount(count + 1);
                          setCount((c) => c + 1);
                        }
                        ```
                     """),
                     "options": ["1", "2", "3", "0 - nothing renders until the next event"], "answer": 1,
                     "explain_md": "`count` is a snapshot (0) inside the handler, so the first two calls both queue \"replace with 1\". The updater then runs on the queued value: 1 + 1 = 2. All three are batched into one render."},
                    {"id": "d71-m5", "type": "mcq", "topic": "stack",
                     "prompt_md": "The Next.js board serves `/saved` with `Cache-Control: public, s-maxage=60`. Users report seeing other people's saved jobs. What is the right fix?",
                     "options": ["Lower s-maxage to 5 seconds", "Mark the response private (or no-store) so shared caches never store it", "Add an ETag header", "Purge the CDN after every save"], "answer": 1,
                     "explain_md": "A personalised response must never be stored by a shared cache. `private` or `no-store` fixes the leak; a shorter TTL, ETags or purges only shrink the window in which one user's data is served to others."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d71-h1", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Implement an O(1) **LRU cache** - the in-process layer from today's caching lesson.

                        ```python
                        class LRUCache:
                            def __init__(self, capacity: int): ...
                            def get(self, key): ...           # value, or None if absent; marks key as most recently used
                            def put(self, key, value) -> None: ...  # insert or update; evict the least recently used key when over capacity
                        ```
                        Updating an existing key also makes it most recently used. Values may be falsy (`0`, `""`).
                        Hint: `collections.OrderedDict` has `move_to_end` and `popitem(last=False)`.
                     """),
                     "starter": md("""
                        class LRUCache:
                            def __init__(self, capacity: int):
                                self.capacity = capacity

                            def get(self, key):
                                pass

                            def put(self, key, value) -> None:
                                pass
                     """),
                     "tests": [
                         {"name": "evicts least recently used", "code": "c = LRUCache(2)\nc.put('a', 1)\nc.put('b', 2)\nc.put('c', 3)\nassert c.get('a') is None\nassert c.get('b') == 2 and c.get('c') == 3"},
                         {"name": "get refreshes recency", "code": "c = LRUCache(2)\nc.put('a', 1)\nc.put('b', 2)\nassert c.get('a') == 1\nc.put('c', 3)\nassert c.get('b') is None\nassert c.get('a') == 1"},
                         {"name": "update refreshes and does not grow", "code": "c = LRUCache(2)\nc.put('a', 1)\nc.put('b', 2)\nc.put('a', 10)\nc.put('c', 3)\nassert c.get('b') is None\nassert c.get('a') == 10 and c.get('c') == 3"},
                         {"name": "falsy values are values", "code": "c = LRUCache(1)\nc.put('x', 0)\nassert c.get('x') == 0\nc.put('y', '')\nassert c.get('x') is None and c.get('y') == ''"},
                     ],
                     "solution": md("""
                        from collections import OrderedDict

                        class LRUCache:
                            def __init__(self, capacity: int):
                                if capacity < 1:
                                    raise ValueError("capacity must be >= 1")
                                self.capacity = capacity
                                self._data = OrderedDict()

                            def get(self, key):
                                if key not in self._data:
                                    return None
                                self._data.move_to_end(key)
                                return self._data[key]

                            def put(self, key, value) -> None:
                                if key in self._data:
                                    self._data.move_to_end(key)
                                self._data[key] = value
                                if len(self._data) > self.capacity:
                                    self._data.popitem(last=False)
                     """),
                     "explain_md": "An OrderedDict is a hash table plus a doubly linked list: membership is O(1) and `move_to_end`/`popitem(last=False)` reorder in O(1). Check membership with `in`, not truthiness, or a cached `0` looks like a miss. Without OrderedDict you would pair a dict with your own doubly linked list - the classic interview follow-up."},
                    {"id": "d71-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Model React's **automatic batching**. Implement `createStore(initial, render)` returning
                        `{ getState, setState }`:
                        - `setState(update)` queues `update` (a value, or a function of the previous state);
                        - every update queued in the same synchronous tick is applied **in order** and `render(state)`
                          is then called **once**, asynchronously (use `queueMicrotask`);
                        - `getState()` returns the last rendered state - a snapshot - until that flush happens.

                        ```js
                        const s = createStore(0, (v) => console.log("render", v));
                        s.setState(1); s.setState((c) => c + 1);   // getState() is still 0 here
                        // later: "render 2" is logged once
                        ```
                     """),
                     "starter": md("""
                        function createStore(initial, render) {
                          let state = initial;
                          return {
                            getState: () => state,
                            setState(update) {
                              state = typeof update === "function" ? update(state) : update;
                              render(state); // renders on every call - no batching yet
                            },
                          };
                        }
                     """),
                     "tests": [
                         {"name": "same-tick updates render once", "code": "const renders = [];\nconst s = createStore(0, (v) => renders.push(v));\ns.setState(1); s.setState(2); s.setState(3);\nawait new Promise((r) => setTimeout(r, 0));\nassert.deepStrictEqual(renders, [3]);"},
                         {"name": "updaters see queued values", "code": "const renders = [];\nconst s = createStore(0, (v) => renders.push(v));\ns.setState((c) => c + 1); s.setState((c) => c + 1); s.setState((c) => c + 1);\nawait new Promise((r) => setTimeout(r, 0));\nassert.deepStrictEqual(renders, [3]);"},
                         {"name": "state is a snapshot until the flush", "code": "const s = createStore(0, () => {});\ns.setState(5);\nassert.strictEqual(s.getState(), 0);\nawait new Promise((r) => setTimeout(r, 0));\nassert.strictEqual(s.getState(), 5);"},
                         {"name": "separate ticks render separately", "code": "const renders = [];\nconst s = createStore(0, (v) => renders.push(v));\ns.setState(1);\nawait new Promise((r) => setTimeout(r, 0));\ns.setState((c) => c * 10);\nawait new Promise((r) => setTimeout(r, 0));\nassert.deepStrictEqual(renders, [1, 10]);"},
                     ],
                     "solution": md("""
                        function createStore(initial, render) {
                          let state = initial;
                          let queue = [];
                          let scheduled = false;

                          function flush() {
                            scheduled = false;
                            const pending = queue;
                            queue = [];
                            for (const update of pending) {
                              state = typeof update === "function" ? update(state) : update;
                            }
                            render(state);
                          }

                          return {
                            getState: () => state,
                            setState(update) {
                              queue.push(update);
                              if (!scheduled) {
                                scheduled = true;
                                queueMicrotask(flush);
                              }
                            },
                          };
                        }
                     """),
                     "explain_md": "Queue updates and schedule exactly one flush per tick (the `scheduled` flag). The flush applies the queue in order - functions receive the running value, which is why `c => c + 1` three times gives 3 - then renders once. This is the same snapshot-plus-queue model React uses."},
                    {"id": "d71-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "Every 5 minutes, exactly when the Redis key for `/api/skills/top` expires, p95 latency spikes and Postgres CPU hits 100% for a few seconds. What is the best fix?",
                     "options": ["Raise the TTL to 24 hours", "Add a read replica for Postgres", "Let one request rebuild the value behind a lock (single-flight), add TTL jitter, and serve the stale value meanwhile", "Remove the cache so load is steady"], "answer": 2,
                     "explain_md": "This is a cache stampede: every request misses at once. Single-flight rebuilding plus jitter (and stale-while-revalidate) removes the spike. A longer TTL only makes the spikes rarer and the data staler; a replica buys capacity without fixing the herd."},
                    {"id": "d71-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "A CPU-bound skill-normalisation step over 200,000 postings runs in a `ThreadPoolExecutor` with 8 threads on standard CPython 3.12 and is no faster than 1 thread. What is the best fix?",
                     "options": ["Use 32 threads", "Rewrite it with asyncio.gather", "Use a ProcessPoolExecutor (or Celery prefork workers) so each worker has its own interpreter and GIL", "Add time.sleep(0) inside the loop to release the GIL"], "answer": 2,
                     "explain_md": "The GIL lets only one thread run Python bytecode at a time, so CPU-bound threads cannot run in parallel. Processes each have their own GIL. asyncio only helps when you wait on I/O; more threads add contention."},
                    {"id": "d71-h5", "type": "mcq", "topic": "react",
                     "prompt_md": "Typing in StackScout's search box lags because each keystroke synchronously re-filters 8,000 JobCards. Without adding virtualisation, which change keeps the input responsive?",
                     "options": ["Wrap JobCard in React.memo and leave the update as is", "Keep the input state urgent and update the filter inside startTransition (or render the list from useDeferredValue(query))", "Call flushSync on every keystroke", "Move the filter into a useEffect"], "answer": 1,
                     "explain_md": "Marking the list update as a transition makes that render interruptible, so the urgent input update commits first and stale list renders are abandoned. flushSync forces even more synchronous work; an effect adds an extra render; memo alone still re-renders every card whose props changed."},
                ],
            },
        ],
    },
})
