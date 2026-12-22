"""Day 9 - Decorators, regex & lists in React."""
from _build import md, write_day

write_day({
    "day": 9,
    "week": 2,
    "phase": 1,
    "kind": "learn",
    "title": "Decorators, regex & lists in React",
    "tagline": "Wrap behaviour around functions, pull facts out of free text, and render only what matches.",
    "summary_md": md("""
        Today you learn the two Python tools every backend codebase leans on - closures and decorators (FastAPI
        routes, pytest fixtures, Celery tasks and caches are all decorators) - and regular expressions, the quickest
        way to pull structured facts such as salary ranges out of messy job posts. In React you render lists the
        right way: stable keys, conditional UI, honest empty states and data derived during render instead of
        copied into state.
        **Ship:** a `timed` decorator in `utils.py`, `extract_salary()` + `is_remote()` in `extract.py`, and a
        filtered `JobList` component used by `App.tsx`, pushed to GitHub.
    """),
    "minutes": {"learn": 75, "build": 80, "assess": 25},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Closures & decorators",
            "minutes": 30,
            "why_md": md("""
                Decorators are everywhere in production Python: `@app.get` in FastAPI, `@pytest.fixture`,
                `@celery.task`, `@functools.cache`, retry and timing helpers. Interviewers love "write a decorator"
                because it tests closures, `*args/**kwargs` and metadata in five lines. Today's mission adds a
                `timed` decorator that StackScout will use to measure slow pipeline stages (ingestion, LLM calls).
            """),
            "body_md": md(r'''
                ### 1. Functions are objects
                ```python
                def shout(text: str) -> str:
                    return text.upper()

                yell = shout                       # no call - a second name for the same object
                print(yell("remote"), shout.__name__)            # REMOTE shout
                handlers = {"upper": str.upper, "lower": str.lower}
                print(handlers["lower"]("PyThOn"))               # python
                print(sorted(["b", "A", "c"], key=str.lower))    # ['A', 'b', 'c']
                shout.calls = 0                    # functions can even carry attributes
                ```
                Functions can be stored, passed, returned - and given attributes. That last fact is how today's
                `timed` decorator exposes `last_duration`.

                ### 2. Closures
                An inner function that uses a variable of its enclosing function *closes over* it: the variable
                lives on after the outer call returns.
                ```python
                def make_counter():
                    count = 0
                    def inc() -> int:
                        nonlocal count          # rebinding an enclosing variable needs nonlocal
                        count += 1
                        return count
                    return inc

                a, b = make_counter(), make_counter()
                a(); a()
                print(a(), b())                          # 3 1  - each closure has its own count
                print(a.__closure__[0].cell_contents)    # 3
                ```
                Without `nonlocal`, `count += 1` makes `count` local to `inc` and raises `UnboundLocalError`.
                Only *reading* the variable, or mutating an object (`items.append(x)`), needs nothing.

                **Late-binding gotcha:** closures capture *variables*, not values.
                ```python
                fs = [lambda: i for i in range(3)]
                print([f() for f in fs])                 # [2, 2, 2]
                fs = [lambda i=i: i for i in range(3)]   # a default argument freezes the current value
                print([f() for f in fs])                 # [0, 1, 2]
                ```

                ### 3. Writing a decorator
                A decorator takes a function and returns a replacement (usually a wrapper). `@logged` above
                `def add` is exactly `add = logged(add)`, executed once, at definition time.
                ```python
                import functools
                import time

                def logged(func):
                    @functools.wraps(func)
                    def wrapper(*args, **kwargs):
                        print(f"-> {func.__name__} {args} {kwargs}")
                        result = func(*args, **kwargs)     # forward everything...
                        print(f"<- {result!r}")
                        return result                      # ...and return the result
                    return wrapper

                @logged
                def add(a: int, b: int = 0) -> int:
                    """Add two numbers."""
                    return a + b

                add(2, b=3)      # -> add (2,) {'b': 3}   then   <- 5
                ```
                To run code *after* the call even when it raises, use `try/finally` - the exception still
                propagates, and you never swallow it:
                ```python
                def timed_print(func):
                    @functools.wraps(func)
                    def wrapper(*args, **kwargs):
                        start = time.perf_counter()     # monotonic, high resolution - not time.time()
                        try:
                            return func(*args, **kwargs)
                        finally:
                            print(f"{func.__name__}: {time.perf_counter() - start:.4f}s")
                    return wrapper
                ```

                ### 4. functools.wraps
                Without it the decorated function *is* the wrapper: `add.__name__ == "wrapper"` and
                `add.__doc__ is None`. That breaks logs, `help()`, test names, and frameworks that inspect
                signatures - FastAPI calls `inspect.signature(endpoint)`, which follows the `__wrapped__`
                attribute that `wraps` sets. `wraps` copies `__module__`, `__name__`, `__qualname__`, `__doc__` and
                `__annotations__`, merges `__dict__`, and sets `wrapper.__wrapped__ = func`.

                ### 5. Decorators with arguments are factories
                `@retry(3)` first *calls* `retry(3)`, which must return the real decorator - three levels:
                ```python
                def retry(times: int):
                    def decorator(func):
                        @functools.wraps(func)
                        def wrapper(*args, **kwargs):
                            ...                 # loop up to `times`, re-raise the last error
                        return wrapper
                    return decorator
                ```
                Stacking: `@a` over `@b` over `def f` means `a(b(f))` - the decorator nearest `def` wraps first,
                the top one runs first on each call.

                ### 6. functools.lru_cache and cache
                ```python
                from functools import cache, lru_cache

                @lru_cache(maxsize=256)
                def skill_aliases(name: str) -> tuple[str, ...]:
                    print("computing", name)
                    return (name, name.replace(".", ""))

                skill_aliases("node.js"); skill_aliases("node.js")   # 'computing' prints once
                print(skill_aliases.cache_info())   # CacheInfo(hits=1, misses=1, maxsize=256, currsize=1)
                skill_aliases.cache_clear()
                ```
                `@cache` is `lru_cache(maxsize=None)` - unbounded. Gotchas that bite:
                - Arguments must be hashable: passing a list raises `TypeError: unhashable type: 'list'`.
                - The cached object is **shared** between callers. Return tuples or frozensets, never a list
                  someone can mutate.
                - On methods the cache holds `self` alive (a memory leak); cache module-level functions instead.
                - Only cache pure functions - not "now", random values or DB reads you need fresh.

                ### Interview angle
                "Write a decorator that times / retries / caches" is a classic live-coding task. Say the checklist
                out loud: `*args, **kwargs`, return the result, `functools.wraps`, `try/finally` for after-work,
                a factory when it takes arguments. Follow-up "what is a closure?": a function plus the enclosing
                variables it references, kept alive in cells (`__closure__`).
            '''),
            "key_points": [
                "`@deco` above `def f` means `f = deco(f)`, run once at definition time",
                "A closure keeps enclosing variables alive; rebinding them needs `nonlocal`",
                "Closures capture variables, not values (late binding) - freeze with a default argument",
                "Wrapper checklist: `*args, **kwargs`, return the result, never swallow exceptions",
                "Always `@functools.wraps(func)` - keeps `__name__`, `__doc__`, sets `__wrapped__`",
                "Decorator with arguments = factory returning a decorator (three levels)",
                "`lru_cache`/`cache`: hashable args only, shared results - return immutable values",
                "Time with `time.perf_counter()` inside `try/finally`",
            ],
            "resources": [
                {"title": "functools - wraps, lru_cache, cache", "url": "https://docs.python.org/3/library/functools.html", "kind": "docs"},
                {"title": "Python glossary - decorator", "url": "https://docs.python.org/3/glossary.html#term-decorator", "kind": "docs"},
                {"title": "Python Tutorial - Python Scopes and Namespaces (nonlocal)", "url": "https://docs.python.org/3/tutorial/classes.html#python-scopes-and-namespaces", "kind": "docs"},
                {"title": "Real Python - Primer on Python Decorators", "url": "https://realpython.com/primer-on-python-decorators/", "kind": "article"},
            ],
            "videos": [
                {"title": "Programming Terms: Closures - How to Use Them and Why They Are Useful", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=swU3c34d2NQ", "watch": "Whole video - closures first, decorators make sense after it."},
                {"title": "Python Tutorial: Decorators - Dynamically Alter The Functionality Of Your Functions", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=FsAPt_9Bf3U", "watch": "Whole video; the last part (a timing decorator with wraps) is today's mission."},
            ],
            "practice_md": md("""
                In `scratch/day09.py` write `count_calls(func)`: a decorator that keeps `wrapper.calls` (starting at 0)
                and increments it on every call. Decorate a function, call it three times and print
                `f.__name__, f.calls` - expect your function's name and `3`. Then remove `@functools.wraps` and see
                which part of the output changes.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Rendering lists, keys & conditional UI",
            "minutes": 25,
            "why_md": md("""
                Almost every startup screen is a list: jobs, messages, invoices, search results. Wrong keys cause the
                worst kind of bug - state showing up on the wrong row - and a missing empty state looks like a broken
                app. Today's `JobList` filters jobs by skill, renders one keyed `JobCard` each, and says
                "No jobs match" when nothing is left.
            """),
            "body_md": md(r"""
                ### 1. map() data to elements
                JSX renders arrays, so you `map` each item to an element (and `filter` first for subsets):
                ```tsx
                type Job = { id: string; title: string; company: string; skills: string[] }

                function TitleList({ jobs }: { jobs: Job[] }) {
                  return (
                    <ul>
                      {jobs.map((job) => (
                        <li key={job.id}>
                          {job.title} - {job.company}
                        </li>
                      ))}
                    </ul>
                  )
                }
                ```
                `(job) => ( ... )` returns implicitly. With braces, `(job) => { <li /> }` returns `undefined` and
                renders nothing - silently. Write `return` or use parentheses.

                ### 2. Why keys matter
                On every render React matches the new children against the old ones. The **key** says which old
                element *is* which new one: same key means same component instance - same state, same DOM node,
                same focus. Without stable keys React matches by position.

                | Key | Verdict |
                |---|---|
                | `job.id` from the data | stable and unique - use it |
                | array index | only for static lists that never reorder, filter or insert |
                | `Math.random()` / `crypto.randomUUID()` during render | new key every render: every row remounts and loses state |
                | `job.title` | not unique - two posts called "Backend Engineer" collide |

                The index-key bug: each row has a notes `<input>` with local state. Filter out row 0 and the old
                row 1 now has index 0, so React reuses row 0's component **and its state** for it - your note
                appears next to the wrong job.

                Rules:
                - Keys must be unique among **siblings**, not globally.
                - The key goes on the element **returned from `map`** - the outermost one. If `<JobCard>` sits in
                  an `<li>`, the key belongs on the `<li>`.
                - `key` is not a prop: `JobCard` cannot read `props.key`. Pass `id` separately if it needs it.
                - Several elements per item without a wrapper: `<Fragment key={job.id}>...</Fragment>`
                  (the `<>` shorthand cannot take a key).

                ### 3. Conditional UI
                ```tsx
                function SavedBadge({ count }: { count: number }) {
                  if (count === 0) return null                  // early return: render nothing
                  return <span className="badge">{count} saved</span>
                }

                function Results({ loading, error, jobs }: { loading: boolean; error: string | null; jobs: Job[] }) {
                  return (
                    <section>
                      {error && <p role="alert">{error}</p>}                      {/* maybe */}
                      {loading ? <p>Loading...</p> : <TitleList jobs={jobs} />}   {/* either / or */}
                    </section>
                  )
                }
                ```
                **The `&&` trap:** `{jobs.length && <TitleList jobs={jobs} />}` renders a stray `0` for an empty
                list, because `0 && x` is `0` and React renders numbers. Make the left side a real boolean:
                `{jobs.length > 0 && ...}`. `false`, `null`, `undefined`, `true` and `""` render nothing; `0` and
                `NaN` do render.

                ### 4. Empty states are part of the design
                A blank area looks like a bug. Decide what the user sees with zero results - and check the
                **filtered** list, not the input: "12 jobs loaded, 0 match" is the common case.
                ```tsx
                if (visible.length === 0) {
                  return <p className="empty">No jobs match</p>
                }
                ```

                ### 5. Derived data vs state
                If a value can be computed from props or state, compute it during render. Do not copy it into state.
                ```tsx
                // Wrong: two sources of truth, an extra render, and a stale first paint
                const [visible, setVisible] = useState(jobs)
                useEffect(() => {
                  setVisible(jobs.filter((j) => j.skills.includes(filter)))
                }, [jobs, filter])

                // Right: derived during render - always consistent with jobs and filter
                const needle = filter.trim().toLowerCase()
                const visible = needle
                  ? jobs.filter((j) => j.skills.some((s) => s.toLowerCase().includes(needle)))
                  : jobs
                ```
                Filtering a few hundred items takes microseconds. If profiling ever shows it is slow, wrap it in
                `useMemo(() => ..., [jobs, needle])` (the React Compiler can add that memoisation for you). State is
                for things that change on their own: what the user typed, which card is selected.

                ### Interview angle
                "Why not use the index as a key?" - answer with identity and state reuse plus the filter/reorder
                example, not "the docs say so". Bonus: keys can reset a component on purpose -
                `<JobForm key={jobId} />` remounts with fresh state whenever `jobId` changes.
            """),
            "key_points": [
                "`items.map((x) => <li key={x.id}>...</li>)` - parentheses return implicitly, braces need `return`",
                "Keys = identity: stable, unique among siblings, from the data (`job.id`)",
                "Index keys break on filter/reorder; random keys remount every render",
                "Put the key on the outermost element returned from `map`; `key` is not readable as a prop",
                "`{n && <X />}` renders `0` when n is 0 - use `{n > 0 && <X />}`",
                "Always design the empty state - check the filtered list",
                "Derive filtered/sorted data during render; never mirror it into state with an effect",
            ],
            "resources": [
                {"title": "react.dev - Rendering Lists", "url": "https://react.dev/learn/rendering-lists", "kind": "docs"},
                {"title": "react.dev - Conditional Rendering", "url": "https://react.dev/learn/conditional-rendering", "kind": "docs"},
                {"title": "react.dev - You Might Not Need an Effect", "url": "https://react.dev/learn/you-might-not-need-an-effect", "kind": "docs"},
                {"title": "react.dev - Preserving and Resetting State", "url": "https://react.dev/learn/preserving-and-resetting-state", "kind": "docs"},
            ],
            "videos": [
                {"title": "React Tutorial for Beginners", "channel": "Programming with Mosh", "url": "https://www.youtube.com/watch?v=SqcY0GlETPk", "watch": "Use the chapter list: 'Rendering Lists' and 'Conditional Rendering' (about 10 minutes)."},
                {"title": "8 Must Know JavaScript Array Methods", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=R8rmfD9Y5-c", "watch": "filter, map, some and includes - the four you use in JobList."},
                {"title": "YouTube search: React keys explained", "channel": "YouTube search", "url": "https://www.youtube.com/results?search_query=react+why+keys+matter+index+as+key", "watch": "Optional: any short demo of the index-as-key bug."},
            ],
            "practice_md": md("""
                In a scratch component render three jobs, each in an `<li>` with an uncontrolled
                `<input placeholder="note" />`, using `key={index}`. Type a note into the first row, then add a
                button that removes the first job (`setJobs((js) => js.slice(1))`). Watch the note jump to the wrong
                job. Switch to `key={job.id}` and repeat - the note disappears with its row, as it should.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Regular expressions",
            "minutes": 20,
            "why_md": md("""
                Job posts state salary and location in dozens of free-text shapes: `$120k - $150k`,
                `120k-150k USD`, `€90k–€110k`, `Remote-first`. A few well-tested patterns extract those facts in
                microseconds - before you spend a single LLM token (day 45 uses regex results as cheap features and
                LLM-output sanity checks). Today's `extract_salary()` and `is_remote()` are exactly that.
            """),
            "body_md": md(r'''
                ### 1. Raw strings and the re module
                Always write patterns as raw strings: `r"\d+"`. In a normal string `"\b"` is a backspace
                character, not a word boundary - the pattern silently stops matching.
                ```python
                import re

                text = "Salary: $90k - $120k + equity. Remote-first."
                m = re.search(r"\$(\d+)k", text)       # \$ is a literal dollar sign
                print(m.group(0), m.group(1), m.span())   # $90k 90 (8, 12)
                ```

                ### 2. Building blocks
                | Syntax | Meaning | Example |
                |---|---|---|
                | `\d` `\w` `\s` | digit, word char (letter/digit/_), whitespace | `\d+` matches `120` |
                | `.` | any character except newline | `a.c` |
                | `[abc]` `[^abc]` `[0-9]` | class, negated class, range | `[$€£]` |
                | `*` `+` `?` `{1,3}` | 0+, 1+, 0 or 1, between 1 and 3 | `\d{1,3}` |
                | `*?` `+?` | lazy: as few as possible | `<.+?>` |
                | `^` `$` | start / end (of each line with `re.M`) | `^Remote` |
                | `\b` | word boundary (between `\w` and non-`\w`) | `\bremote\b` |
                | `a\|b` | alternation | `USD\|EUR` |
                | `(...)` `(?:...)` `(?P<name>...)` | capture, group without capture, named group | `(?P<min>\d+)` |
                | `(?=...)` `(?!...)` | lookahead, negative lookahead | `k(?![a-z])` |

                Inside a class most specials are literal: `[$.]` is a dollar or a dot. `-` means a range unless it
                is first or last: `[-–]` matches a hyphen or an en dash.

                ### 3. search, match, fullmatch, findall, finditer, sub
                ```python
                s = "$120k - $150k"
                re.search(r"\d+", s)                 # first match anywhere: '120'
                re.match(r"\d+", s)                  # only at position 0: None ($ comes first)
                re.fullmatch(r"\$\d+k", "$120k")     # the whole string must match
                re.findall(r"\d+k", s)               # ['120k', '150k']           no groups: full matches
                re.findall(r"(\d+)k", s)             # ['120', '150']             one group: the group!
                re.findall(r"(\d+)(k)", s)           # [('120', 'k'), ('150', 'k')]  several: tuples
                for m in re.finditer(r"(?P<amount>\d+)k", s):
                    print(m["amount"], m.span())     # 120 (1, 5)   then   150 (9, 13)
                re.sub(r"\s+", " ", "a \t\n b")      # 'a b'
                re.sub(r"(\d+)k", r"\g<1>000", s)    # '$120000 - $150000'
                re.sub(r"\d+", lambda m: str(int(m[0]) * 2), "3 and 4")   # '6 and 8'
                ```
                The `findall` gotcha: once a pattern has groups it returns the groups, not the whole match. Use
                `(?:...)` for grouping you do not want captured, or `finditer` to get full `Match` objects.

                ### 4. Flags, compiling and VERBOSE
                ```python
                REMOTE = re.compile(r"\bremote\b", re.IGNORECASE)
                bool(REMOTE.search("REMOTE across EU"))    # True
                bool(REMOTE.search("Remote-first team"))   # True   ('-' is not a word character)
                bool(REMOTE.search("remoteness"))          # False  (no boundary between 'e' and 'n')

                AMOUNT = re.compile(r"""
                    (?P<cur>[$€£])?      # optional currency symbol
                    (?P<num>\d+)         # digits
                    (?P<k>k)?\b          # optional thousands suffix, then a word boundary
                """, re.VERBOSE | re.IGNORECASE)
                print(AMOUNT.search("about €95K a year").groupdict())   # {'cur': '€', 'num': '95', 'k': 'K'}
                ```
                Compile patterns once as module constants. `re.VERBOSE` ignores whitespace and allows `#` comments
                (write a real space as `\s` or `[ ]`). `re.MULTILINE` makes `^`/`$` match at every line.
                `search` returns `Match | None` - wrap it in `bool(...)` when a function promises a `bool`.

                ### 5. Order inside an alternation matters
                Alternatives are tried left to right and the first one that works wins:
                ```python
                re.findall(r"\d+|\d{1,3}(?:,\d{3})+", "$120,000")    # ['120', '000']  - \d+ won
                re.findall(r"\d{1,3}(?:,\d{3})+|\d+", "$120,000")    # ['120,000']
                ```
                Put the longer, more specific form first.

                ### 6. Test before you trust - and the gotchas
                Paste patterns into regex101.com with the **Python** flavour, add positives **and** negatives
                (`2+ years`, `React 19`, `k8s`, `40 services`) and read the explanation panel. Then pin every case
                in a `pytest.mark.parametrize` table.
                - Greedy `.+` overshoots: `<.+>` on `<b>hi</b>` matches everything; `<.+?>` matches `<b>`.
                - In Python 3, `\d` matches any Unicode digit (e.g. Devanagari); use `[0-9]` or `re.ASCII` if
                  that matters.
                - Nested quantifiers such as `(\w+\s?)+$` can backtrack exponentially on hostile input (ReDoS).
                  Keep patterns simple and cap input length.

                JavaScript differs in small ways: literals look like `/\bremote\b/i`, named groups are
                `(?<name>...)`, and a regex with the `g` flag is **stateful** (`lastIndex`) - calling `.test()` on
                the same object twice can alternate `true`/`false`. Use `text.matchAll(/.../g)` for all matches.

                ### Interview angle
                Regex is great for small token-level patterns (salaries, versions, ids in logs) and wrong for nested
                structures (HTML, JSON) - say you would use a parser there. Mention that you test negatives too.
            '''),
            "key_points": [
                "Always raw strings: `r\"\\bremote\\b\"`",
                "`search` finds anywhere, `match` only at the start, `fullmatch` the whole string",
                "`findall` returns groups once the pattern has groups - use `(?:...)` or `finditer`",
                "`\\b` = word boundary; `re.IGNORECASE` for case-insensitive matching",
                "Named groups `(?P<min>...)` read as `m[\"min\"]`; compile patterns once",
                "Alternation tries left to right - put the specific form first",
                "Greedy vs lazy: `.+` vs `.+?`; test negatives on regex101 (Python flavour)",
            ],
            "resources": [
                {"title": "Regular Expression HOWTO", "url": "https://docs.python.org/3/howto/regex.html", "kind": "docs"},
                {"title": "re - Regular expression operations (reference)", "url": "https://docs.python.org/3/library/re.html", "kind": "docs"},
                {"title": "MDN - Regular expressions (JavaScript)", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions", "kind": "docs"},
                {"title": "regex101 - build and test patterns (choose the Python flavour)", "url": "https://regex101.com/", "kind": "tool"},
            ],
            "videos": [
                {"title": "Python Tutorial: re Module - How to Write and Match Regular Expressions (Regex)", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=K8L6KVGG-7o", "watch": "Whole video (about 50 minutes) - or the first 25 minutes plus the part on groups if you are short on time."},
                {"title": "Learn Regular Expressions In 20 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=rhzKDrUiJVk", "watch": "Optional: the JavaScript side of the same ideas."},
            ],
            "practice_md": md(r"""
                On regex101 (Python flavour) build one pattern that matches the **years of experience** in
                `2+ years`, `3-5 yrs`, `10+ YEARS` and captures the first number, but does **not** match
                `React 19`, `40 services` or `5 yearly bonuses`. Hint: `\d+`, an optional `\+` or `-\d+`, then
                `(?:years?|yrs?)\b` with the IGNORECASE flag. (Round 3 asks you to code it.)
            """),
        },
    ],
    "mission": {
        "title": "Salary/remote extraction + JobList",
        "goal_md": md("""
            StackScout starts turning free text into facts. A `timed` decorator measures how long pipeline functions
            take, `extract_salary()` reads salary ranges in every format the sample posts use, and `is_remote()`
            spots remote work. On the frontend the filtering you wrote inline in `App.tsx` on day 8 moves into a
            proper `JobList` component with stable keys and an empty state.
        """),
        "steps": [
            {"title": "Write the timed decorator", "detail_md": md("""
                Create `backend/stackscout/utils.py`:
                ```python
                import functools
                import time
                from collections.abc import Callable
                from typing import Any

                def timed(func: Callable[..., Any]) -> Callable[..., Any]:
                    \"\"\"Record how long each call took in wrapper.last_duration (seconds).\"\"\"
                    ...
                ```
                Use the lesson's pattern: an inner `wrapper(*args, **kwargs)` decorated with
                `@functools.wraps(func)`, `time.perf_counter()` before the call, and `try/finally` so the duration is
                recorded even when `func` raises (and the exception still propagates). The tricky line lives in the
                `finally` block: assign `wrapper.last_duration = ...` - inside `wrapper` the name `wrapper` is a
                closure variable, so every decorated function keeps its **own** duration (no globals). Set
                `wrapper.last_duration = None` before `return wrapper` so the attribute always exists; add
                `# type: ignore[attr-defined]` on those lines if mypy complains.
            """)},
            {"title": "Try it", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -c "import time; from stackscout.utils import timed; nap = timed(time.sleep); nap(0.1); print(nap.__name__, round(nap.last_duration, 1))"
                ```
                Expected: `sleep 0.1`. `__name__` is `sleep`, not `wrapper` - that is `functools.wraps` at work.
            """)},
            {"title": "Collect the salary formats", "detail_md": md("""
                Open `data/samples/jobs.json` and list how salaries appear: `$90k - $120k`, `$150,000-$190,000`,
                `€70k–€85k` (en dash, no spaces), `€110k – €140k`, `120k-150k USD`, a single `$130k` - and texts with
                **numbers that are not salaries**: `2+ years`, `React 19`, `40 services`, `k8s`. Paste them all into
                regex101 (Python flavour) and build your pattern there before writing code. Forge's tests use these
                exact sample texts.
            """)},
            {"title": "Write extract_salary()", "detail_md": md(r"""
                Create `backend/stackscout/extract.py` with one compiled pattern at module level:
                ```python
                import re

                _NUM = r"\d{1,3}(?:,\d{3})+|\d+"     # comma form FIRST (lesson 3, section 5)
                _SALARY_RE = re.compile(...)         # [$€£]? number k? ( [-–] [$€£]? number k? )? (USD|EUR|GBP)?

                def extract_salary(text: str) -> tuple[int, int] | None:
                    ...
                ```
                Plan: named groups for both numbers and both `k` suffixes, `\s*` around the separator class `[-–]`,
                and `k\b` (or `k(?![a-z])`) so `k8s` is not read as thousands. Loop with `finditer` and **skip** any
                match that has neither a currency (symbol or code) nor a `k` - that is how `2+ years` and
                `React 19` are ignored - then convert the first real one: drop commas, `int(...)`, multiply by 1000
                when it had a `k`. A single value returns `(v, v)`. Return plain `int`s, not floats.
            """)},
            {"title": "Write is_remote()", "detail_md": md(r"""
                ```python
                def is_remote(text: str) -> bool:
                    ...
                ```
                One pattern with word boundaries and `re.IGNORECASE`: `Remote-first`, `REMOTE`, `fully remote.` and
                `Remote-friendly` match; `Hybrid in Pune` does not. Return a real `bool` (`search` returns a `Match`
                or `None`).
            """)},
            {"title": "Test it yourself", "detail_md": md("""
                Create `backend/tests/test_extract.py` with a `pytest.mark.parametrize` table of at least 6 salary
                cases - include **negatives** (`"2+ years of experience"` -> `None`) - plus a few `is_remote` cases
                and one `timed` test that checks `__name__` and `last_duration`:
                ```python
                @pytest.mark.parametrize("text, expected", [
                    ("$120k - $150k", (120000, 150000)),
                    ("Strong SQL required.", None),
                ])
                def test_extract_salary(text, expected):
                    assert extract_salary(text) == expected
                ```
                Run `python -m pytest -q tests` - everything since day 5 must stay green.
            """)},
            {"title": "Build JobList", "detail_md": md("""
                Create `frontend/src/components/JobList.tsx`:
                ```tsx
                import JobCard from './JobCard'

                type Job = { id: string; title: string; company: string; skills: string[] }
                type JobListProps = { jobs: Job[]; filter: string; onSave?: (id: string) => void }

                export default function JobList({ jobs, filter, onSave }: JobListProps) {
                  // 1. derive `visible` from jobs + filter during render (no useState, no useEffect)
                  // 2. nothing visible -> return the empty state 'No jobs match'
                  // 3. otherwise a <ul> with one <li key={...}><JobCard job={job} onSave={onSave} /></li> per job
                }
                ```
                The filter matches **skills only** (not titles), case-insensitively, as a substring: `PY` keeps
                `python` and `pytorch`. An empty filter shows everything - including a job with no skills, so do
                not rely on `some()` alone for that case. `onSave` is optional and just passed through, so day 8's
                saved counter keeps working.
            """)},
            {"title": "Use it in App.tsx", "detail_md": md("""
                Replace day 8's inline `visible` computation and `map` in `App.tsx` with
                `<JobList jobs={jobs} filter={skill} onSave={save} />` (use your own variable names). The filtering
                logic now lives in exactly one place. Then:
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm run build          # type-check + build must pass
                npm run dev            # type "py", then "cobol"
                ```
                Open the browser console: no "unique key" warning.
            """)},
            {"title": "Run the checks", "detail_md": md("""
                Press **Run checks** on the Build page: Forge runs its day-09 pytest suite (`timed`, `extract_salary`,
                `is_remote` - including the sample job texts) and `JobList.test.tsx` with Vitest, plus your own
                backend tests and the frontend build. Each failure message names the exact input that broke.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git status
                git add backend/stackscout/utils.py backend/stackscout/extract.py backend/tests/test_extract.py frontend/src
                git commit -m "feat(extract,web): timed decorator, salary/remote regex, JobList (day 9)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/utils.py`** - `timed(func)` decorator: the wrapper passes `*args, **kwargs`
            through, returns `func`'s result, lets exceptions propagate, preserves `__name__`/`__doc__`
            (`functools.wraps`) and sets `wrapper.last_duration` (a `float`, seconds, `>= 0`, measured with
            `time.perf_counter()`) after **each** call. Every decorated function has its own `last_duration`.

            **`backend/stackscout/extract.py`**
            - `extract_salary(text: str) -> tuple[int, int] | None` - finds the first salary in `text`: a range like
              `$120k - $150k`, `$120,000-$150,000`, `120k-150k USD` or `€90k–€110k` (hyphen or en dash, optional
              spaces around it) and returns `(min, max)` as `int`s in currency units: `(120000, 150000)`. A single
              value like `$130k` returns `(130000, 130000)`. Returns `None` when there is no salary - plain numbers
              without a currency or `k` (`2+ years`, `React 19`, `40 services`) are not salaries.
            - `is_remote(text: str) -> bool` - `True` when the text mentions remote work as a word (`remote`,
              `Remote-first`, `REMOTE`, `Remote-friendly`); case-insensitive, using word boundaries (`\\bremote\\b`),
              returns a real `bool`. `is_remote("Hybrid in Pune") is False`, `is_remote("") is False`.

            **`frontend/src/components/JobList.tsx`** - default export
            `JobList({ jobs, filter }: { jobs: Array<{ id: string; title: string; company: string; skills: string[] }>; filter: string })`
            rendering a `JobCard` (from `./JobCard`) for each job that has a skill **containing** `filter`
            (case-insensitive substring, skills only - not titles; an empty filter shows all), keyed by `id` on the
            element returned from `map`; when nothing matches (including an empty `jobs` array) it renders the text
            `No jobs match`. An extra optional `onSave` prop passed through to `JobCard` is allowed.

            **`frontend/src/App.tsx`** renders `<JobList ... />`. **`backend/tests/test_extract.py`** - your own
            tests; `python -m pytest -q tests` passes in `backend/`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "utils.py, extract.py, your tests and JobList.tsx exist", "required": True,
             "paths": ["backend/stackscout/utils.py", "backend/stackscout/extract.py", "backend/tests/test_extract.py", "frontend/src/components/JobList.tsx"]},
            {"id": "tests", "type": "pytest", "suite": "day-09", "label": "Forge day-09 tests pass (timed, extract_salary, is_remote)", "required": True},
            {"id": "vitest", "type": "vitest", "suite": "day-09", "label": "Forge day-09 JobList tests pass (vitest)", "required": True},
            {"id": "own-tests", "type": "command", "cmd": "python -m pytest -q tests", "cwd": "backend", "label": "Your own backend tests pass", "required": True},
            {"id": "app-uses-joblist", "type": "grep", "path": "frontend/src/App.tsx", "pattern": "<JobList\\b", "label": "App.tsx renders JobList", "required": True},
            {"id": "build", "type": "command", "cmd": "npm run build", "cwd": "frontend", "label": "Frontend type-checks and builds (npm run build)", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Support Indian salaries: `INR 40L-60L` (job-002) -> `(4000000, 6000000)` (1 lakh = 100,000), and a shared suffix like `120-150k` -> `(120000, 150000)`.",
            "Write `retry(times, exceptions=(Exception,))` in `utils.py` - you will need it for flaky HTTP calls on day 10.",
            "Show salary and a 'Remote' badge on each JobCard: add optional `salary`/`remote` fields to the job type and render them conditionally.",
            "Write `frontend/src/components/JobList.test.tsx` with your own tests for the empty state and for keys.",
            "Decorate your job loader with `@timed` and print the duration in the CLI behind a `--verbose` flag.",
        ],
        "commit_message": "feat(extract,web): timed decorator, salary/remote regex, JobList (day 9)",
        "demo_md": md("""
            From `backend/` with the venv active:
            ```text
            > python -c "from stackscout.extract import extract_salary, is_remote; print(extract_salary('Base: $150,000-$190,000.'), extract_salary('120k-150k USD'), extract_salary('2+ years'), is_remote('Remote-first team.'))"
            (150000, 190000) (120000, 150000) None True
            ```
            In the browser (`npm run dev`): typing `py` leaves the Python and PyTorch jobs; typing `cobol` shows
            **No jobs match**; the console shows no key warning.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d09-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "What is\n\n```python\n@timed\ndef load():\n    ...\n```\n\nequivalent to?",
                     "options": ["`load = timed(load)`, run once when `def` executes", "`timed(load())` on every call", "`load = timed`", "`timed.load = load`"], "answer": 0,
                     "explain_md": "Decorator syntax is sugar for rebinding the name to `timed(load)`, executed once at definition time. The wrapper it returns is what runs on every call afterwards."},
                    {"id": "d09-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "What does `@functools.wraps(func)` on a wrapper function do?",
                     "options": ["Caches the results of `func`", "Copies `func`'s metadata (`__name__`, `__doc__`, ...) onto the wrapper and sets `__wrapped__`", "Makes the wrapper run in a separate thread", "Catches exceptions raised by `func`"], "answer": 1,
                     "explain_md": "`wraps` copies `__module__`, `__name__`, `__qualname__`, `__doc__` and `__annotations__`, merges `__dict__` and sets `__wrapped__ = func`. Without it the decorated function reports itself as `wrapper`, and tools like `inspect.signature` (used by FastAPI) lose the real signature."},
                    {"id": "d09-e3", "type": "fill", "topic": "python",
                     "prompt_md": "Inside a nested function, which keyword lets you **rebind** (e.g. `count += 1`) a variable of the enclosing function?",
                     "answers": ["nonlocal"], "match": "ci",
                     "explain_md": "`nonlocal count` makes the assignment target the enclosing function's variable. Without it the assignment creates a new local and `count += 1` raises `UnboundLocalError`. `global` would target the module scope instead."},
                    {"id": "d09-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "You render `jobs.map((job) => <li key={???}>...</li>)`. Jobs can be filtered and re-sorted. What is the best key?",
                     "options": ["The array index", "`job.id`", "`Math.random()`", "`job.title`"], "answer": 1,
                     "explain_md": "A key must be stable and unique among siblings, so it should come from the data. Index keys break when the list is filtered or reordered, random keys remount every row on every render, and titles are not unique."},
                    {"id": "d09-e5", "type": "mcq", "topic": "react",
                     "prompt_md": "`saved` is `0`. What does `<p>{saved && <Badge />}</p>` render?",
                     "options": ["An empty `<p>`", "`<p>0</p>`", "`<p><Badge /></p>`", "It throws an error"], "answer": 1,
                     "explain_md": "`0 && x` evaluates to `0`, and React renders numbers - so a stray `0` appears. Use a boolean condition: `{saved > 0 && <Badge />}`. `false`, `null` and `undefined` render nothing."},
                    {"id": "d09-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "What is the difference between `re.search(p, s)` and `re.match(p, s)`?",
                     "options": ["`search` returns all matches, `match` only the first", "`search` looks anywhere in `s`; `match` only matches at the start of `s`", "`match` is case-insensitive", "There is none - they are aliases"], "answer": 1,
                     "explain_md": "`re.match` is anchored at position 0; `re.search` scans the whole string for the first match. `re.findall` returns all matches and `re.fullmatch` requires the whole string to match."},
                    {"id": "d09-e7", "type": "mcq", "topic": "stack",
                     "prompt_md": "In the pattern `r\"\\bremote\\b\"`, what does `\\b` match?",
                     "options": ["A backspace character", "Any whitespace character", "A word boundary - a zero-width position between a word character and a non-word character (or the string edge)", "The letter b"], "answer": 2,
                     "explain_md": "`\\b` is zero-width: it consumes no characters, it asserts that one side is `\\w` and the other is not. So `Remote-first` matches but `remoteness` does not. In a non-raw string `\"\\b\"` would be a backspace - always use raw strings."},
                    {"id": "d09-e8", "type": "mcq", "topic": "mission",
                     "prompt_md": "Where should `JobList` keep the list of jobs that match the filter?",
                     "options": ["In `useState`, updated by a `useEffect` on `[jobs, filter]`", "Nowhere - compute it during render from `jobs` and `filter`", "In a module-level variable", "In `localStorage`"], "answer": 1,
                     "explain_md": "The visible jobs are derived data: always computable from props. Computing them during render keeps one source of truth. Mirroring them into state with an effect adds an extra render and a window where the list is stale."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d09-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nfs = [lambda: i for i in range(3)]\nprint([f() for f in fs])\n```",
                     "answers": ["[2, 2, 2]"],
                     "explain_md": "Closures capture the variable `i`, not its value at creation time. By the time the lambdas run the loop has finished and `i` is 2. Freeze the value with a default argument: `lambda i=i: i` gives `[0, 1, 2]`."},
                    {"id": "d09-m2", "type": "output", "topic": "python",
                     "prompt_md": md('''
                        What does this print?

                        ```python
                        def shout(func):
                            def wrapper(*args, **kwargs):
                                return func(*args, **kwargs).upper()
                            return wrapper

                        @shout
                        def greet(name):
                            """Say hi."""
                            return f"hi {name}"

                        print(greet("sam"), greet.__name__, greet.__doc__)
                        ```
                     '''),
                     "answers": ["HI SAM wrapper None"],
                     "explain_md": "The decorator works (`HI SAM`), but `greet` is now the inner `wrapper`, so `__name__` is `wrapper` and the docstring is gone (`None`). Adding `@functools.wraps(func)` above `def wrapper` fixes both."},
                    {"id": "d09-m3", "type": "output", "topic": "python",
                     "prompt_md": md('''
                        What does this print?

                        ```python
                        from functools import lru_cache

                        calls = 0

                        @lru_cache(maxsize=None)
                        def fib(n):
                            global calls
                            calls += 1
                            return n if n < 2 else fib(n - 1) + fib(n - 2)

                        print(fib(10), calls)
                        ```
                     '''),
                     "answers": ["55 11"],
                     "explain_md": "With the cache each `fib(k)` for k = 0..10 is computed exactly once - 11 calls of the body - and every repeat is a cache hit. Without `lru_cache` the body would run 177 times."},
                    {"id": "d09-m4", "type": "output", "topic": "stack",
                     "prompt_md": md(r'''
                        What does this print?

                        ```python
                        import re
                        print(re.findall(r"(\d+)k", "$120k - $150k"))
                        ```
                     '''),
                     "answers": ["['120', '150']"],
                     "explain_md": "When a pattern contains one capturing group, `findall` returns that group for each match, not the whole match - so the `k` is missing. Without the group you would get `['120k', '150k']`; with two groups, a list of tuples."},
                    {"id": "d09-m5", "type": "output", "topic": "stack",
                     "prompt_md": md(r'''
                        What does this print?

                        ```python
                        import re
                        s = "<b>hi</b>"
                        print(re.search(r"<.+>", s).group(), re.search(r"<.+?>", s).group())
                        ```
                     '''),
                     "answers": ["<b>hi</b> <b>"],
                     "explain_md": "`.+` is greedy: it runs to the end and backtracks only as far as the last `>`, swallowing the whole string. `.+?` is lazy: it stops at the first `>` that completes the match, giving `<b>`."},
                    {"id": "d09-m6", "type": "output", "topic": "stack",
                     "prompt_md": md('''
                        What does this print?

                        ```js
                        const re = /remote/gi
                        console.log(re.test("Remote team"), re.test("Remote team"), re.test("Remote team"))
                        ```
                     '''),
                     "answers": ["true false true"],
                     "explain_md": "A regex with the `g` flag remembers `lastIndex`. The first `test` matches and sets `lastIndex` to 6; the second searches from index 6, fails and resets it to 0; the third matches again. Drop the `g` flag for yes/no checks."},
                    {"id": "d09-m7", "type": "mcq", "topic": "react",
                     "prompt_md": "Each job row has a notes `<input>` with its own state, rendered with `key={index}`. You type a note into row 0 (job A), then the filter removes job A. What does the user see?",
                     "options": ["The note disappears with job A", "The note now appears next to job B, the new first row", "React throws a duplicate-key error", "All inputs are cleared"], "answer": 1,
                     "explain_md": "After filtering, job B is at index 0, so it gets key 0 - the key that belonged to job A's row. React keeps that component instance and its state, so the note shows next to job B. With `key={job.id}` the row with key A is unmounted and its state goes with it."},
                    {"id": "d09-m8", "type": "output", "topic": "mission",
                     "prompt_md": md(r'''
                        A first attempt at the number part of `extract_salary`. What does this print?

                        ```python
                        import re
                        print(re.findall(r"\d+|\d{1,3}(?:,\d{3})+", "$120,000-$150,000"))
                        ```
                     '''),
                     "answers": ["['120', '000', '150', '000']"],
                     "explain_md": "Alternation is tried left to right and the first alternative that matches wins. `\\d+` matches `120` and stops at the comma, so the comma form never gets a chance. Put the specific form first: `\\d{1,3}(?:,\\d{3})+|\\d+` gives `['120,000', '150,000']`."},
                    {"id": "d09-m9", "type": "output", "topic": "mission",
                     "prompt_md": md('''
                        What does this print?

                        ```js
                        const jobs = [
                          { id: 'a', skills: ['Python'] },
                          { id: 'b', skills: ['go'] },
                          { id: 'c', skills: [] },
                        ]
                        const needle = ''
                        const visible = jobs.filter((j) => j.skills.some((s) => s.toLowerCase().includes(needle)))
                        console.log(JSON.stringify(visible.map((j) => j.id)))
                        ```
                     '''),
                     "answers": ["[\"a\",\"b\"]"],
                     "explain_md": "Every string includes `''`, so `a` and `b` pass. But `some` on an empty array is always `false`, so job `c` (no skills) vanishes even though an empty filter should show everything. Guard it: `needle ? jobs.filter(...) : jobs`."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d09-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write a decorator factory `retry(times, exceptions=(Exception,))` for flaky network calls:
                        - the decorated function is called up to `times` attempts in total;
                        - only exceptions that are instances of `exceptions` trigger another attempt - anything else
                          propagates immediately;
                        - after the last failed attempt the **last exception is re-raised**;
                        - the wrapper returns the function's result and preserves `__name__`/`__doc__`;
                        - `retry(0)` (any `times < 1`) raises `ValueError` immediately.

                        ```python
                        @retry(3, exceptions=(ConnectionError,))
                        def fetch(): ...
                        ```
                     """),
                     "starter": "import functools\n\n\ndef retry(times, exceptions=(Exception,)):\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "succeeds on the third attempt", "code": "calls = []\n\n@retry(3)\ndef flaky():\n    calls.append(1)\n    if len(calls) < 3:\n        raise ConnectionError('down')\n    return 'ok'\n\nassert flaky() == 'ok'\nassert len(calls) == 3"},
                         {"name": "re-raises after the last attempt", "code": "calls = []\n\n@retry(2)\ndef always():\n    calls.append(1)\n    raise TimeoutError('slow')\n\ntry:\n    always()\nexcept TimeoutError:\n    pass\nelse:\n    raise AssertionError('the last exception must be re-raised')\nassert len(calls) == 2"},
                         {"name": "other exceptions are not retried", "code": "calls = []\n\n@retry(5, exceptions=(ConnectionError,))\ndef bad():\n    calls.append(1)\n    raise KeyError('x')\n\ntry:\n    bad()\nexcept KeyError:\n    pass\nassert len(calls) == 1"},
                         {"name": "passes arguments and keeps metadata", "code": "@retry(1)\ndef add(a, b=0):\n    \"\"\"Add.\"\"\"\n    return a + b\n\nassert add(2, b=3) == 5\nassert add.__name__ == 'add' and add.__doc__ == 'Add.'"},
                         {"name": "times < 1 raises ValueError", "code": "try:\n    retry(0)\nexcept ValueError:\n    pass\nelse:\n    raise AssertionError('retry(0) must raise ValueError')"},
                     ],
                     "solution": "import functools\n\n\ndef retry(times, exceptions=(Exception,)):\n    if times < 1:\n        raise ValueError(f'times must be >= 1, got {times}')\n\n    def decorator(func):\n        @functools.wraps(func)\n        def wrapper(*args, **kwargs):\n            for attempt in range(1, times + 1):\n                try:\n                    return func(*args, **kwargs)\n                except exceptions:\n                    if attempt == times:\n                        raise\n        return wrapper\n\n    return decorator\n",
                     "explain_md": "Three levels: `retry(...)` validates and returns `decorator`, which wraps `func`. `except exceptions:` accepts a tuple, so unrelated errors fly straight out. A bare `raise` inside the handler re-raises the current exception with its traceback - better than storing it and raising later. In production you would also sleep with exponential backoff and jitter between attempts."},
                    {"id": "d09-h2", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md(r"""
                        Implement `min_years(text)`: the **minimum years of experience** a job post asks for, or `None`.
                        Match a number followed by `year`, `years`, `yr` or `yrs` (any case), optionally with `+`, a
                        range `-N` or `to N` in between; return the first number of the first such phrase. Words like
                        `yearly` must not count.

                        `min_years("2+ years of experience with React 19")` → `2`, `min_years("3-5 YRS in backend")` → `3`,
                        `min_years("React 19, 40 services")` → `None`.
                     """),
                     "starter": "import re\n\n\ndef min_years(text: str) -> int | None:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "plus form", "code": "assert min_years('2+ years of experience with React 19') == 2"},
                         {"name": "range, upper case", "code": "assert min_years('3-5 YRS in backend') == 3"},
                         {"name": "'to' range", "code": "assert min_years('Ideally 4 to 6 years of Python') == 4"},
                         {"name": "no space before yrs", "code": "assert min_years('10+yrs building APIs') == 10"},
                         {"name": "singular", "code": "assert min_years('1 year minimum') == 1"},
                         {"name": "earlier numbers are skipped", "code": "assert min_years('React 19 and 3 years of TypeScript') == 3"},
                         {"name": "no experience phrase", "code": "assert min_years('React 19, 40 services, k8s') is None"},
                         {"name": "'yearly' is not 'years'", "code": "assert min_years('We give 5 yearly bonuses') is None"},
                     ],
                     "solution": "import re\n\n_YEARS = re.compile(r\"(\\d+)\\s*(?:\\+|-\\s*\\d+|to\\s+\\d+)?\\s*(?:years?|yrs?)\\b\", re.IGNORECASE)\n\n\ndef min_years(text: str) -> int | None:\n    m = _YEARS.search(text)\n    return int(m.group(1)) if m else None\n",
                     "explain_md": "`(\\d+)` captures the minimum, `(?:\\+|-\\s*\\d+|to\\s+\\d+)?` optionally eats the `+` or the upper bound without capturing it, and `(?:years?|yrs?)\\b` requires the unit as a whole word - the `\\b` is what rejects `yearly`. `search` scans past `React 19` because `19` is not followed by a unit. `re.IGNORECASE` handles `YRS`."},
                    {"id": "d09-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        To highlight the filter inside skill chips, write `splitHighlight(text, term)` returning an array
                        of segments `{ text, match }` in order, where `match` is `true` for the parts equal to `term`
                        (case-insensitive). No empty segments. `term` is plain text - characters like `+` or `.` are not
                        regex syntax. An empty `term` returns the whole text as one non-matching segment; an empty
                        `text` returns `[]`.

                        `splitHighlight("C++ or C#", "c++")` → `[{ text: "C++", match: true }, { text: " or C#", match: false }]`
                     """),
                     "starter": "function splitHighlight(text, term) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "case-insensitive, several hits", "code": "assert.deepStrictEqual(splitHighlight('React and react-native', 'react'), [\n  { text: 'React', match: true },\n  { text: ' and ', match: false },\n  { text: 'react', match: true },\n  { text: '-native', match: false },\n])"},
                         {"name": "regex characters are literal", "code": "assert.deepStrictEqual(splitHighlight('C++ or C#', 'c++'), [\n  { text: 'C++', match: true },\n  { text: ' or C#', match: false },\n])"},
                         {"name": "dot is literal", "code": "assert.deepStrictEqual(splitHighlight('node-js and node.js', 'node.js'), [\n  { text: 'node-js and ', match: false },\n  { text: 'node.js', match: true },\n])"},
                         {"name": "no match", "code": "assert.deepStrictEqual(splitHighlight('Python', 'go'), [{ text: 'Python', match: false }])"},
                         {"name": "whole text matches", "code": "assert.deepStrictEqual(splitHighlight('react', 'REACT'), [{ text: 'react', match: true }])"},
                         {"name": "empty term and empty text", "code": "assert.deepStrictEqual(splitHighlight('Python', ''), [{ text: 'Python', match: false }])\nassert.deepStrictEqual(splitHighlight('', 'x'), [])"},
                     ],
                     "solution": "function splitHighlight(text, term) {\n  if (!term) return text ? [{ text, match: false }] : []\n  const escaped = term.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')\n  return text\n    .split(new RegExp(`(${escaped})`, 'gi'))\n    .map((part, i) => ({ text: part, match: i % 2 === 1 }))\n    .filter((segment) => segment.text !== '')\n}\n",
                     "explain_md": "`split` with a **capturing** group keeps the separators: matches land at the odd indexes, so `i % 2 === 1` marks them without re-comparing strings. Escaping the term first (`[.*+?^${}()|[\\]\\\\]` -> `\\\\$&`) stops `c++` from being read as a quantifier and `.` as \"any character\" - the classic bug when user input goes into `new RegExp`. Filtering empty strings removes the blanks `split` produces at the edges. In React you then render `segments.map((s, i) => s.match ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>)` - index keys are fine here because the list is rebuilt from scratch and has no state."},
                    {"id": "d09-h4", "type": "mcq", "topic": "python",
                     "prompt_md": md("""
                        A service caches the parsed job file:
                        ```python
                        @functools.lru_cache(maxsize=8)
                        def load_jobs(path: str) -> list[dict]:
                            return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
                        ```
                        One endpoint does `jobs = load_jobs(p); jobs.sort(key=score, reverse=True); del jobs[20:]` to
                        return the top 20. Soon every other endpoint only sees 20 jobs, in a strange order. Why, and
                        what is the best fix?
                     """),
                     "options": [
                         "`maxsize=8` is too small - raise it to `None`",
                         "The cache returns the same list object to every caller, and the endpoint mutated it; return an immutable tuple from the cached function (or copy before mutating)",
                         "`lru_cache` does not work with `str` arguments",
                         "`json.loads` returns a different order each call",
                     ], "answer": 1,
                     "explain_md": "`lru_cache` stores the returned object and hands the **same** object to every later caller. `sort` and `del` mutated that shared list in place, corrupting the cache for everyone. Return immutable data (`tuple(...)`) from cached functions and use `sorted(jobs, ...)[:20]`, which builds a new list. A bigger cache would just keep the corrupted list longer."},
                    {"id": "d09-h5", "type": "mcq", "topic": "mission",
                     "prompt_md": md("""
                        A teammate's `extract_salary` treats a number as a salary when it has a currency symbol **or** a
                        `k` suffix, and returns the first such match. Which input does it get **wrong**?
                     """),
                     "options": [
                         "`Salary: $90k - $120k + equity.`",
                         "`Seed round of $8M closed in May. Salary $130k.`",
                         "`120k-150k USD`",
                         "`2+ years of experience with React 19`",
                     ], "answer": 1,
                     "explain_md": "`$8M` has a currency symbol, so it is the first \"salary\" and the function returns `(8, 8)` instead of `(130000, 130000)`. The other inputs behave correctly (the last one returns `None`). The fix is another negative rule - reject amounts followed by `M`/`B`/`mn`, or require a plausible range (e.g. at least 1,000) - plus a test for it. This is why extraction pipelines keep a growing table of real-world negatives."},
                    {"id": "d09-h6", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        A reviewer sees this in `JobList`:
                        ```tsx
                        const [visible, setVisible] = useState<Job[]>([])
                        useEffect(() => {
                          setVisible(jobs.filter((j) => matches(j, filter)))
                        }, [jobs, filter])
                        ```
                        Which comment is most accurate?
                     """),
                     "options": [
                         "Fine as is - effects are the right place to compute data",
                         "It renders an empty list (and briefly 'No jobs match') on the first paint, renders twice per change, and duplicates state; compute `visible` during render instead",
                         "It causes an infinite render loop",
                         "It is only wrong because the dependency array should be empty",
                     ], "answer": 1,
                     "explain_md": "Effects run after the browser paints, so the first render shows the initial `[]` - a flash of the empty state - and every filter change costs a second render. `visible` is derived from props, so compute it during render (with `useMemo` only if it is measurably slow). It is not an infinite loop: `setVisible` runs only when `jobs` or `filter` change. An empty dependency array would make the list never update."},
                ],
            },
        ],
    },
})
