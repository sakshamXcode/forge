"""Day 4 - Functions & the matcher."""
from _build import md, write_day

write_day({
    "day": 4,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Functions & the matcher",
    "tagline": "A score nobody can explain is a score nobody trusts.",
    "summary_md": md("""
        Today you go deep on Python functions (parameter kinds, scope, the mutable-default trap, type hints, pure
        functions), learn how asynchronous JavaScript really runs, and start DSA with Big-O and hashing.
        **Ship:** `backend/stackscout/match.py` - a pure, typed `match_score()` that explains which skills matched and
        which are missing, plus `rank_jobs()` that ranks every job for a resume.
    """),
    "minutes": {"learn": 70, "build": 60, "assess": 25},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Functions deep dive: parameters, scope & type hints",
            "minutes": 30,
            "why_md": md("""
                `match_score` will be called from the CLI, an API endpoint, a Celery task and an LLM tool. Functions
                that are pure, typed and never mutate their inputs can be reused anywhere and tested in seconds. The
                mutable-default trap and accidental mutation are classic interview questions *and* classic
                production bugs - today's contract says "inputs are never mutated" for exactly that reason.
            """),
            "body_md": md("""
                ### 1. Positional, keyword and default arguments
                ```python
                def match_score(resume_skills, job_skills, weights=None): ...

                match_score({"python"}, {"python", "aws"})                     # positional
                match_score(job_skills={"aws"}, resume_skills={"python"})      # keyword: order no longer matters
                match_score({"python"}, {"aws"}, weights={"aws": 2.0})         # positional first, then keyword
                ```
                Two markers control how arguments may be passed:
                ```python
                def rank(resume, jobs, /, top=3, *, min_score=0.0): ...
                #        ^ positional-only  ^ either   ^ keyword-only (after *)
                rank(r, js, 5, min_score=50)      # ok
                rank(r, js, 5, 50)                # TypeError: takes from 2 to 3 positional arguments but 4 were given
                ```
                Keyword-only parameters make call sites self-documenting: nobody confuses `top` with `min_score`.

                ### 2. *args and **kwargs
                ```python
                def log_event(name: str, *args: object, **fields: object) -> str:
                    return f"{name} args={args} fields={fields}"

                log_event("match", 1, 2, user="sam", top=3)
                # "match args=(1, 2) fields={'user': 'sam', 'top': 3}"
                scores = [70, 90, 80]
                max(*scores)                       # unpack a list into positional arguments -> 90
                options = {"top": 3}
                rank_jobs(resume, jobs, **options) # unpack a dict into keyword arguments
                ```
                `*args` arrives as a tuple, `**kwargs` as a dict. Decorators (day 9) use both to forward any call.

                ### 3. Scope: the LEGB rule
                Names are looked up **L**ocal -> **E**nclosing function -> **G**lobal (module) -> **B**uilt-in.
                ```python
                threshold = 50                       # global
                def ranker():
                    threshold = 70                   # local to ranker (shadows the global)
                    def keep(score):
                        return score >= threshold    # found in the Enclosing scope
                    return keep
                print(ranker()(60), threshold)       # False 50
                ```
                Assigning to a name anywhere in a function makes it local **for the whole function**:
                ```python
                count = 0
                def bump():
                    count += 1   # UnboundLocalError: cannot access local variable 'count' where it is not associated with a value
                ```
                `global`/`nonlocal` exist, but returning a new value is almost always cleaner. Also avoid shadowing
                built-ins: `list = ...`, `max = ...` or `id = ...` break later code in confusing ways.

                ### 4. The mutable default trap
                ```python
                def add_skill(skill, skills=[]):      # BUG: the default list is created ONCE, at def time
                    skills.append(skill)
                    return skills
                add_skill("python")                   # ['python']
                add_skill("react")                    # ['python', 'react']  <- shared between calls!

                def add_skill(skill: str, skills: list[str] | None = None) -> list[str]:
                    skills = [] if skills is None else list(skills)   # fresh list, caller's list untouched
                    skills.append(skill)
                    return skills
                ```
                Use `None` as the default for any list, dict or set - exactly why today's contract says
                `weights: dict[str, float] | None = None`.

                ### 5. Type hints and docstrings
                ```python
                def match_score(
                    resume_skills: set[str],
                    job_skills: set[str],
                    weights: dict[str, float] | None = None,
                ) -> dict:
                    \"\"\"Score how well a resume covers a job's skills.

                    Returns {'score': 0-100 rounded to 1 decimal, 'matched': [...], 'missing': [...]}.
                    \"\"\"
                ```
                Hints are **not** enforced at runtime - editors, mypy (day 11), FastAPI and Pydantic (day 15) read
                them. Modern syntax: `X | None` instead of `Optional[X]`, `list[str]` instead of `typing.List[str]`.
                The docstring shows up in `help(match_score)` and on hover in VS Code.

                ### 6. Pure functions - and sneaky mutation
                A pure function returns the same output for the same input and has no side effects: no printing,
                no globals, no changes to its arguments. Pure functions are trivial to test, cache and parallelise.
                ```python
                def missing(resume: set[str], job: set[str]) -> list[str]:
                    return sorted(job - resume)      # builds a new set: inputs untouched

                def missing_bad(resume: set[str], job: set[str]) -> list[str]:
                    job -= resume                    # IN-PLACE on a set: the caller's set just changed!
                    return sorted(job)
                ```
                Augmented assignment mutates mutable objects: `s -= t` (set), `xs += [x]` (list), `d |= other`
                (dict). Plain `s = s - t` creates a new object. Likewise `weights.setdefault(...)` inside a function
                modifies the caller's dict.

                **Interview angle:** "What is wrong with `def f(x, cache={})`?" The dict is created once and shared
                by every call - occasionally used on purpose as a cache, usually a bug. "What does a bare `*` in a
                signature do?" Everything after it is keyword-only.
            """),
            "key_points": [
                "`/` = positional-only before it, `*` = keyword-only after it",
                "`*args` is a tuple, `**kwargs` a dict; `f(*xs, **opts)` unpacks",
                "LEGB lookup; assigning anywhere in a function makes the name local",
                "Defaults are evaluated once - use `None` for list/dict/set defaults",
                "Type hints document and power tools but are not enforced at runtime",
                "`s -= t`, `xs += [x]`, `setdefault` mutate the caller's object",
            ],
            "resources": [
                {"title": "The Python Tutorial - More on Defining Functions", "url": "https://docs.python.org/3/tutorial/controlflow.html#more-on-defining-functions", "kind": "docs"},
                {"title": "Python FAQ - Why are default values shared between objects?", "url": "https://docs.python.org/3/faq/programming.html#why-are-default-values-shared-between-objects", "kind": "docs"},
                {"title": "Execution model - Naming and binding (scopes)", "url": "https://docs.python.org/3/reference/executionmodel.html#naming-and-binding", "kind": "docs"},
                {"title": "typing - Support for type hints", "url": "https://docs.python.org/3/library/typing.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Python Tutorial for Beginners 8: Functions", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=9Os0o3wzS_I", "minutes": 22, "watch": "From the *args/**kwargs part to the end if the basics are familiar."},
                {"title": "Python Tutorial: Variable Scope - Understanding the LEGB rule and global/nonlocal statements", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=QVdf0LgmICw", "minutes": 20, "watch": "Whole video."},
            ],
            "practice_md": md("""
                In `scratch/day04.py` write `describe(job_id, *skills, remote=False, **extra) -> str` and call it with
                only positional skills, with `remote=True`, and with an extra keyword such as `salary="120k"`. Then
                reproduce the mutable-default bug with `add_skill`, watch it misbehave across two calls, and fix it.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Asynchronous JavaScript",
            "minutes": 25,
            "why_md": md("""
                JavaScript runs your code on one thread, yet a UI must stay responsive while it waits for your API or
                an LLM. Promises and `async`/`await` are how every React data load works (day 10), and event-loop
                ordering puzzles are a favourite frontend interview question.
            """),
            "body_md": md("""
                ### The event loop in one picture
                ```text
                Call stack        runs your code, one frame at a time
                    | when the stack is empty:
                    v
                Microtask queue   promise callbacks (.then, code after await)  -> drained COMPLETELY first
                Task queue        setTimeout, I/O, clicks                       -> then ONE task, repeat
                ```
                ```js
                console.log("1 sync");
                setTimeout(() => console.log("4 timeout"), 0);
                Promise.resolve().then(() => console.log("3 microtask"));
                console.log("2 sync");
                // 1 sync, 2 sync, 3 microtask, 4 timeout
                ```
                `setTimeout(fn, 0)` means "after the current code and all microtasks", never "now". A long
                synchronous loop blocks everything - clicks, rendering, timers.

                ### Promises
                A Promise is a placeholder for a value that arrives later: *pending*, then *fulfilled* (value) or
                *rejected* (error).
                ```js
                const wait = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));

                wait(100, "jobs loaded")
                  .then((msg) => msg.toUpperCase())     // each .then returns a NEW promise
                  .then((msg) => console.log(msg))      // 'JOBS LOADED'
                  .catch((err) => console.error(err))   // handles a rejection from any step above
                  .finally(() => console.log("done"));  // runs either way
                ```

                ### async / await
                ```js
                async function loadJobs(url) {
                  try {
                    const res = await fetch(url);                         // pauses this function, not the thread
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);   // fetch does NOT reject on 404/500!
                    return await res.json();                              // reading the body is async too
                  } catch (err) {
                    console.error("could not load jobs:", err.message);
                    return [];
                  }
                }
                ```
                An `async` function **always returns a Promise**. Its body runs synchronously until the first `await`.
                `await` works inside async functions and at the top level of ES modules (`.mjs`).

                ### fetch() essentials (built into browsers and Node 18+)
                ```js
                const res = await fetch("https://hn.algolia.com/api/v1/search?query=react&tags=story&hitsPerPage=3");
                res.status;                       // 200
                const data = await res.json();    // parse JSON (throws on invalid JSON; the body can be read once)
                data.hits.map((h) => h.title);    // three story titles

                await fetch("/api/jobs", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ title: "Backend Engineer" }),
                });
                ```
                `fetch` only rejects for **network** failures (DNS, offline, CORS). A 404 resolves with `res.ok === false`.

                ### Sequential vs parallel
                ```js
                const urls = [1, 2, 3].map((id) => `https://hn.algolia.com/api/v1/items/${id}`);

                for (const url of urls) await (await fetch(url)).json();   // sequential: ~ sum of latencies

                const items = await Promise.all(                            // parallel: ~ the slowest one
                  urls.map((url) => fetch(url).then((r) => r.json())),
                );
                ```
                On a typical connection the loop takes ~2 s and `Promise.all` well under 1 s.
                - `Promise.all` rejects as soon as **one** promise rejects (fail fast).
                - `Promise.allSettled` waits for all and reports `{status, value | reason}` for each - use it when
                  partial results are fine.
                - `xs.forEach(async (x) => { await ... })` does **not** wait for anything - use `for...of` or
                  `Promise.all(xs.map(...))`.

                **Interview angle:** "What does this print?" puzzles mixing `setTimeout`, `.then` and `await` - apply
                the rule: synchronous code first, then every microtask, then one task. "How do you load 10 resources in
                parallel and keep the ones that succeeded?" `Promise.allSettled` + filter on `status === "fulfilled"`.
            """),
            "key_points": [
                "Sync code -> all microtasks (promises/await) -> one task (setTimeout, I/O)",
                "`.then` returns a new promise; `.catch` handles any earlier rejection",
                "async functions always return a Promise; the body runs sync until the first await",
                "`fetch` resolves on 404/500 - check `res.ok`; `res.json()` is async",
                "`Promise.all` = parallel, fail fast; `allSettled` = keep partial results",
                "`forEach(async ...)` does not wait",
            ],
            "resources": [
                {"title": "MDN - Using promises", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises", "kind": "docs"},
                {"title": "MDN - async function", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function", "kind": "docs"},
                {"title": "MDN - Using the Fetch API", "url": "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch", "kind": "docs"},
                {"title": "MDN - Promise.all()", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all", "kind": "docs"},
                {"title": "javascript.info - Promises, async/await (chapter)", "url": "https://javascript.info/async", "kind": "docs"},
            ],
            "videos": [
                {"title": "What the heck is the event loop anyway? | Philip Roberts | JSConf EU", "channel": "JSConf", "url": "https://www.youtube.com/watch?v=8aGhZQkoFbQ", "minutes": 27, "watch": "Whole talk - the classic explanation."},
                {"title": "JavaScript Visualized - Event Loop, Web APIs, (Micro)task Queue", "channel": "Lydia Hallie", "url": "https://www.youtube.com/watch?v=eiC58R16hb8", "minutes": 12, "watch": "Whole video - adds the microtask queue the talk above skips."},
                {"title": "The Async Await Episode I Promised", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=vn3tm0quoqE", "minutes": 12, "watch": "Whole video - especially sequential vs parallel awaits."},
            ],
            "practice_md": md("""
                Create `scratch/day04.mjs`: fetch HN items 1, 2 and 3 (`https://hn.algolia.com/api/v1/items/<id>`)
                first sequentially, then with `Promise.all`, timing each with `performance.now()`. Then change one URL
                to `https://hn.algolia.com/api/v1/items/0` (a 404) and compare what `Promise.all` and
                `Promise.allSettled` give you when you also check `res.ok`. Run with `node scratch/day04.mjs`.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "DSA 1: Big-O, arrays & hashing",
            "minutes": 20,
            "why_md": md("""
                Startup interviews still open with a LeetCode-style screen, and arrays + hashing are the most common
                category. More importantly, the same ideas keep real code fast: `rank_jobs` over thousands of jobs is
                instant with set lookups and painfully slow with nested list scans.
            """),
            "body_md": md("""
                ### Big-O in one table
                | Notation | Name | Example | Steps for n = 1,000,000 |
                |---|---|---|---|
                | O(1) | constant | dict/set lookup, `xs[i]`, `append` | 1 |
                | O(log n) | logarithmic | binary search (day 14) | ~20 |
                | O(n) | linear | one pass, `x in list`, `sum` | 1,000,000 |
                | O(n log n) | linearithmic | `sorted()` | ~20,000,000 |
                | O(n^2) | quadratic | nested loops over the same data | 10^12 - never finishes |
                Drop constants and smaller terms (O(2n + 5) is O(n)). State time **and** space complexity.

                ### Python costs you must know
                | Operation | list | set / dict |
                |---|---|---|
                | `x in c` | O(n) | O(1) average |
                | append / add | O(1) amortised | O(1) average |
                | insert or pop at the front | O(n) | - |
                | `xs[i]` | O(1) | - |
                | `sorted(xs)` | O(n log n) | - |
                | `a & b` | - | O(min(len(a), len(b))) |
                A set/dict hashes the key to find a bucket directly - that is the whole trick behind O(1) lookups,
                and why keys must be hashable (immutable).

                ### Pattern 1 - "have I seen it?" -> set   (LeetCode 217, Contains Duplicate)
                ```python
                def contains_duplicate(nums: list[int]) -> bool:
                    seen: set[int] = set()
                    for n in nums:
                        if n in seen:
                            return True
                        seen.add(n)
                    return False          # O(n) time, O(n) space - vs O(n^2) comparing every pair
                ```

                ### Pattern 2 - complement lookup -> dict   (LeetCode 1, Two Sum)
                ```python
                def two_sum(nums: list[int], target: int) -> list[int]:
                    index_of: dict[int, int] = {}
                    for i, n in enumerate(nums):
                        if target - n in index_of:            # have we already seen n's partner?
                            return [index_of[target - n], i]
                        index_of[n] = i
                    return []

                two_sum([3, 2, 4], 6)     # [1, 2]
                ```
                Check the partner **before** storing the current number, or `[3]` with target 6 would pair 3 with itself.

                ### Pattern 3 - frequency counting -> Counter   (LeetCode 242, 347)
                ```python
                from collections import Counter

                def is_anagram(s: str, t: str) -> bool:
                    return Counter(s) == Counter(t)                       # O(n)

                def top_k_frequent(nums: list[int], k: int) -> list[int]:
                    return [n for n, _ in Counter(nums).most_common(k)]   # heap inside: O(n log k)
                ```

                ### When sets beat lists in real code
                ```python
                resume = ["python", "react", "redis", ...]          # 16 skills, as a list
                matched = [s for s in job_skills if s in resume]     # every `in` scans up to 16 items

                resume_set = set(resume)                             # build once: O(r)
                matched = [s for s in job_skills if s in resume_set] # every `in` is one hash lookup
                ```
                Over 10,000 jobs the difference is milliseconds vs seconds. In `match_score`, `resume_skills & job_skills`
                does the whole comparison in one O(min(r, j)) operation.

                ### How to talk through a problem
                1. Restate it and ask about edge cases (empty input, duplicates, negatives).
                2. Give the brute force and its complexity ("nested loops, O(n^2)").
                3. Name the bottleneck ("the inner loop is a search") and the tool that removes it ("a hash map").
                4. Code it, then state the new time and space complexity and test with a small example.
            """),
            "key_points": [
                "O(1) < O(log n) < O(n) < O(n log n) < O(n^2); always give time AND space",
                "`x in list` is O(n); `x in set/dict` is O(1) average",
                "Seen-before -> set; complement lookup -> dict; frequencies -> Counter",
                "Two Sum: check the complement before inserting the current value",
                "Build a set once outside the loop, not inside it",
                "Interview flow: brute force -> bottleneck -> hash map -> complexity",
            ],
            "resources": [
                {"title": "Python Wiki - TimeComplexity", "url": "https://wiki.python.org/moin/TimeComplexity", "kind": "article"},
                {"title": "Big-O Cheat Sheet", "url": "https://www.bigocheatsheet.com/", "kind": "article"},
                {"title": "NeetCode Roadmap - Arrays & Hashing", "url": "https://neetcode.io/roadmap", "kind": "practice"},
                {"title": "LeetCode 1 - Two Sum", "url": "https://leetcode.com/problems/two-sum/", "kind": "practice"},
            ],
            "videos": [
                {"title": "Big-O Notation - For Coding Interviews", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=BgLTDT03QtU", "watch": "Whole video."},
                {"title": "Two Sum - Leetcode 1 - HashMap - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=KLlXCFG5TnA", "minutes": 8, "watch": "Whole video - the template for every complement-lookup problem."},
                {"title": "Top K Frequent Elements - Bucket Sort - Leetcode 347 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=YPTqKIgVk-k", "minutes": 14, "watch": "Optional: the O(n) bucket-sort trick after the Counter version."},
            ],
            "practice_md": md("""
                Solve LeetCode 217 (Contains Duplicate), 242 (Valid Anagram) and 1 (Two Sum) in Python - on LeetCode or
                in `scratch/dsa.py` with a few asserts. Before typing each one, say the brute-force complexity and the
                improved complexity out loud.
            """),
        },
    ],
    "mission": {
        "title": "Explainable match score",
        "goal_md": md("""
            A bare "71% match" is useless to a job seeker; "matched python, redis - missing aws, kubernetes" tells
            them what to learn next. Today you write `backend/stackscout/match.py`: a pure, typed `match_score()` with
            optional skill weights, and `rank_jobs()` that ranks all jobs for a resume - the core of StackScout.
        """),
        "steps": [
            {"title": "Create match.py with a typed signature", "detail_md": md("""
                ```python
                def match_score(
                    resume_skills: set[str],
                    job_skills: set[str],
                    weights: dict[str, float] | None = None,
                ) -> dict:
                    \"\"\"Return {'score': float 0-100 (1 decimal), 'matched': [...], 'missing': [...]}.\"\"\"
                ```
            """)},
            {"title": "Guard clause first", "detail_md": md("""
                If `job_skills` is empty, return `{"score": 0.0, "matched": [], "missing": []}` immediately. Guard
                clauses keep the main path flat and avoid dividing by zero.
            """)},
            {"title": "Matched and missing with set algebra", "detail_md": md("""
                `matched` = sorted intersection, `missing` = sorted `job_skills - resume_skills`. Both operators build
                **new** sets, so the inputs stay untouched. Never use `-=` or `&=` on the arguments.
            """)},
            {"title": "The weighted score", "detail_md": md("""
                A small inner helper keeps it readable:
                ```python
                def weight(skill: str) -> float:
                    return weights.get(skill, 1.0) if weights is not None else 1.0
                ```
                `total` = sum of weights of **all job skills**, `got` = sum of weights of the **matched** ones,
                `score = round(100 * got / total, 1)`. Weights of skills the job does not ask for play no part. If
                every weight is 0 the total is 0 - return 0.0 rather than crash. Do not call `weights.setdefault(...)`:
                that mutates the caller's dict.
            """)},
            {"title": "rank_jobs()", "detail_md": md("""
                ```python
                def rank_jobs(resume_skills: set[str], jobs: list[dict], top: int = 3) -> list[dict]:
                    ...
                ```
                For every job: `result = match_score(resume_skills, set(job["skills"]))` (load_jobs gives you a
                **list**), then build `{"id": job["id"], **result}`. Sort with `key=lambda r: (-r["score"], r["id"])`
                and return `[:top]`. Do not modify the job dicts.
            """)},
            {"title": "Try it on the samples", "detail_md": md("""
                From `backend/`:
                ```powershell
                python -c "from stackscout.jobs import load_jobs; from stackscout.skills import extract_skills; from stackscout.match import rank_jobs; r = extract_skills(open('../data/samples/resume.txt', encoding='utf-8').read()); [print(x) for x in rank_jobs(r, load_jobs('../data/samples/jobs.json'))]"
                ```
                With the day-2 minimum alias table the top three are job-003 (100.0), job-004 (100.0) and job-012
                (85.7, missing `nodejs`). Read `data/samples/resume.txt` and convince yourself the numbers are right.
            """)},
            {"title": "Run the checkpoint", "detail_md": md("""
                **Run checks** on the Build page. The day-04 tests cover rounding, weights, empty jobs, tie-breaking by
                id and - importantly - that neither function mutates its inputs.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                git add backend/stackscout/match.py
                git commit -m "feat(match): explainable match score + ranking (day 4)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/match.py`**
            - `match_score(resume_skills: set[str], job_skills: set[str], weights: dict[str, float] | None = None) -> dict`
              with keys: `'score'` (float in [0, 100] rounded to 1 decimal), `'matched'` (sorted list of skills in both),
              `'missing'` (sorted list of job skills not in the resume).
              `score = 100 * (sum of weights of matched job skills) / (sum of weights of all job skills)`; a skill's
              weight is `weights.get(skill, 1.0)` when weights is given, else `1.0`. If `job_skills` is empty the score
              is `0.0` with empty lists. Inputs are never mutated.
              Examples: `match_score({"python", "react"}, {"python", "docker", "react", "aws"})` ->
              `{"score": 50.0, "matched": ["python", "react"], "missing": ["aws", "docker"]}`; with
              `weights={"python": 3.0}` the score is `66.7` (4 of a total weight of 6).
            - `rank_jobs(resume_skills: set[str], jobs: list[dict], top: int = 3) -> list[dict]` - for each job dict (with
              `'id'` and `'skills'`) compute `match_score`; return the top results as dicts `{'id', 'score', 'matched',
              'missing'}` sorted by score descending then id ascending.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "match.py exists", "required": True,
             "paths": ["backend/stackscout/match.py"]},
            {"id": "tests", "type": "pytest", "suite": "day-04", "label": "Forge day-04 tests pass", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Weight by market demand: build `weights` from `skill_counts(jobs)` and compare the ranking with the unweighted one.",
            "Add a keyword-only `min_score: float = 0.0` to `rank_jobs` (after a bare `*`) that drops weak matches.",
            "Write `backend/tests/test_match.py` with a test proving `match_score` does not mutate its inputs.",
        ],
        "commit_message": "feat(match): explainable match score + ranking (day 4)",
        "demo_md": md("""
            From `backend/` with the venv active (dict key order may differ):
            ```text
            > python -c "from stackscout.match import match_score; print(match_score({'python','react'}, {'python','docker','react','aws'}, {'python': 3.0}))"
            {'score': 66.7, 'matched': ['python', 'react'], 'missing': ['aws', 'docker']}
            ```
            The ranking command from step 6 prints job-003 (100.0), job-004 (100.0) and job-012 (85.7, missing nodejs).
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d04-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "When is the default value in `def f(x, items=[])` evaluated?",
                     "options": ["Every time f is called", "Once, when the def statement runs", "Only when items is not passed", "When the module is imported AND on every call"], "answer": 1,
                     "explain_md": "Defaults are evaluated once, at function definition time, and the same object is reused for every call. That is why a mutable default (list/dict/set) leaks state between calls - use `None` instead."},
                    {"id": "d04-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "In `def rank(jobs, *, top=3)`, how must `top` be passed?",
                     "options": ["Only positionally", "Only as a keyword argument, e.g. rank(jobs, top=5)", "Either way", "It cannot be passed at all"], "answer": 1,
                     "explain_md": "Every parameter after a bare `*` is keyword-only. `rank(jobs, 5)` raises `TypeError`."},
                    {"id": "d04-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "What does calling an `async function` always return?",
                     "options": ["The value after the first await", "undefined", "A Promise", "Whatever the return statement returns, synchronously"], "answer": 2,
                     "explain_md": "An async function always returns a Promise that resolves to its return value (or rejects with what it throws). Callers must `await` it or use `.then`."},
                    {"id": "d04-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "What is the average time complexity of `x in s` when `s` is a Python **set**?",
                     "options": ["O(1)", "O(log n)", "O(n)", "O(n log n)"], "answer": 0,
                     "explain_md": "Sets are hash tables: hash the value, jump to its bucket. On a list the same check is O(n) because it scans."},
                    {"id": "d04-e5", "type": "fill", "topic": "react",
                     "prompt_md": "Fill the blank: `await Promise.____(urls.map((u) => fetch(u)))` starts all requests in parallel and rejects as soon as one of them rejects.",
                     "answers": ["all"], "match": "ci",
                     "explain_md": "`Promise.all` is fail-fast. `Promise.allSettled` would wait for every promise and report each outcome instead."},
                    {"id": "d04-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "What is the time complexity of Python's `sorted()` on a list of n items?",
                     "options": ["O(n)", "O(log n)", "O(n log n)", "O(n^2)"], "answer": 2,
                     "explain_md": "General comparison sorting (Python uses Timsort) is O(n log n) in the worst case; Timsort reaches O(n) on already-sorted input."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d04-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ndef add(skill, skills=[]):\n    skills.append(skill)\n    return skills\n\nadd(\"python\")\nprint(add(\"react\"), add(\"go\", []))\n```",
                     "answers": ["['python', 'react'] ['go']"],
                     "explain_md": "The first two calls share the single default list, so it holds `python` and `react`. Passing an explicit new list `[]` bypasses the shared default."},
                    {"id": "d04-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nx = \"global\"\ndef outer():\n    x = \"enclosing\"\n    def inner():\n        return x\n    x = \"changed\"\n    return inner()\n\nprint(outer(), x)\n```",
                     "answers": ["changed global"],
                     "explain_md": "`inner` finds `x` in the enclosing scope and reads it **when called** - by then it is `\"changed\"`. The global `x` was never touched because `outer` assigned its own local `x`."},
                    {"id": "d04-m3", "type": "output", "topic": "react",
                     "prompt_md": "What does this print (one value per line)?\n\n```js\nconsole.log(\"A\");\nsetTimeout(() => console.log(\"B\"), 0);\nPromise.resolve().then(() => console.log(\"C\"));\n(async () => { console.log(\"D\"); await null; console.log(\"E\"); })();\nconsole.log(\"F\");\n```",
                     "answers": ["A\nD\nF\nC\nE\nB"],
                     "explain_md": "Synchronous code first: A, then the async function runs synchronously up to its first await (D), then F. Microtasks next, in the order they were queued: C, then E (the code after `await`). The timeout is a task, so B is last."},
                    {"id": "d04-m4", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ndef f(a, b=2, *args, c=3, **kw):\n    return a, b, args, c, kw\n\nprint(f(1, 5, 6, 7, d=8))\n```",
                     "answers": ["(1, 5, (6, 7), 3, {'d': 8})"],
                     "explain_md": "1 and 5 fill `a` and `b`; the extra positionals 6 and 7 go into the `args` tuple; `c` is keyword-only and keeps its default 3; the unknown keyword `d` lands in `kw`."},
                    {"id": "d04-m5", "type": "mcq", "topic": "react",
                     "prompt_md": "`const res = await fetch(\"/api/jobs/999\")` hits an endpoint that returns **404**. What happens?",
                     "options": ["fetch rejects, so the code jumps to catch", "fetch resolves; `res.ok` is false and `res.status` is 404", "fetch returns undefined", "The browser retries automatically"], "answer": 1,
                     "explain_md": "fetch only rejects on network-level failures. HTTP error statuses resolve normally - you must check `res.ok` (true for 200-299) and throw yourself if needed."},
                    {"id": "d04-m6", "type": "mcq", "topic": "stack",
                     "prompt_md": "You check each of a job's `n` skills with `if s in resume_list`, where the resume list has `m` skills. What is the cost, and what does converting the resume to a set once change it to?",
                     "options": ["O(n) -> O(1)", "O(n * m) -> O(n + m)", "O(n + m) -> O(n * m)", "O(m log n) -> O(log n)"], "answer": 1,
                     "explain_md": "Each list membership test scans up to m items, so n tests cost O(n * m). Building a set costs O(m) once, then each test is O(1): O(n + m) overall."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d04-h1", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Write `top_k_frequent(words, k)` returning the `k` most frequent words, ordered by frequency
                        **descending** and, for equal frequencies, **alphabetically**. If there are fewer than `k` distinct
                        words, return them all. Aim for O(n log n) or better.

                        `top_k_frequent(["python", "react", "python", "go", "react", "go", "java"], 2)` -> `["go", "python"]`
                     """),
                     "starter": "def top_k_frequent(words: list[str], k: int) -> list[str]:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "ties are alphabetical", "code": "assert top_k_frequent(['python', 'react', 'python', 'go', 'react', 'go', 'java'], 2) == ['go', 'python']"},
                         {"name": "clear winner", "code": "assert top_k_frequent(['a', 'b', 'a', 'c', 'a', 'b'], 2) == ['a', 'b']"},
                         {"name": "k larger than distinct words", "code": "assert top_k_frequent(['x', 'y', 'x'], 5) == ['x', 'y']"},
                         {"name": "empty", "code": "assert top_k_frequent([], 3) == []"},
                     ],
                     "solution": "from collections import Counter\n\ndef top_k_frequent(words: list[str], k: int) -> list[str]:\n    counts = Counter(words)\n    ranked = sorted(counts, key=lambda w: (-counts[w], w))\n    return ranked[:k]\n",
                     "explain_md": "Count with `Counter` (O(n)), then sort the distinct words by `(-count, word)`: negating the count sorts it descending while the word sorts ascending. `most_common(k)` alone would break ties by insertion order. Total O(n + u log u) for u distinct words."},
                    {"id": "d04-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `async function loadAll(loaders)`. `loaders` is an array of functions that each return a Promise.
                        Start them **all in parallel** and return `{ ok, failed }` where `ok` holds the values of the
                        successful loaders **in input order** and `failed` is the number that rejected.

                        `await loadAll([async () => 1, async () => { throw new Error("x"); }, async () => 3])`
                        -> `{ ok: [1, 3], failed: 1 }`
                     """),
                     "starter": "async function loadAll(loaders) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "keeps input order", "code": "const slow = () => new Promise((r) => setTimeout(() => r('a'), 30));\nconst fast = async () => 'b';\nassert.deepStrictEqual(await loadAll([slow, fast]), { ok: ['a', 'b'], failed: 0 });"},
                         {"name": "counts failures", "code": "assert.deepStrictEqual(await loadAll([async () => 1, async () => { throw new Error('x'); }, async () => 3]), { ok: [1, 3], failed: 1 });"},
                         {"name": "runs in parallel", "code": "const nap = () => new Promise((r) => setTimeout(() => r(1), 200));\nconst t0 = Date.now();\nawait loadAll([nap, nap, nap]);\nassert.ok(Date.now() - t0 < 450, 'took ' + (Date.now() - t0) + ' ms - the loaders ran one after another');"},
                         {"name": "empty list", "code": "assert.deepStrictEqual(await loadAll([]), { ok: [], failed: 0 });"},
                     ],
                     "solution": "async function loadAll(loaders) {\n  const results = await Promise.allSettled(loaders.map((load) => load()));\n  return {\n    ok: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),\n    failed: results.filter((r) => r.status === 'rejected').length,\n  };\n}\n",
                     "explain_md": "`loaders.map((load) => load())` starts every promise immediately; `Promise.allSettled` waits for all of them without failing fast and keeps input order. A `for...of` loop with `await` would pass the order tests but take 600 ms instead of 200 ms."},
                    {"id": "d04-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": "A teammate fills in default weights with `weights.setdefault(skill, 1.0)` inside `match_score`. The tests for a single call pass. What is the real problem?",
                     "options": [
                         "setdefault is slower than get",
                         "It mutates the caller's dict: every call adds keys to a weights dict that may be shared by other requests or code, so later behaviour changes silently",
                         "setdefault cannot store floats",
                         "Nothing - mutation inside a function is invisible to the caller",
                     ], "answer": 1,
                     "explain_md": "Dicts are passed by reference. `setdefault` inserts into the caller's object, so a module-level or cached weights dict grows with every job ever scored. `weights.get(skill, 1.0)` reads without writing - and keeps `match_score` pure."},
                    {"id": "d04-h4", "type": "mcq", "topic": "stack",
                     "prompt_md": "`rank_jobs` scores J jobs with at most S skills each (set operations), then sorts the results. What is its time complexity?",
                     "options": ["O(J * S * R) where R is the resume size", "O(J * S + J log J)", "O(J^2)", "O(S log S)"], "answer": 1,
                     "explain_md": "Each `match_score` does set operations proportional to the job's skills (O(S)) plus sorting its small lists, so scoring is O(J * S). Sorting J results adds O(J log J). Because resume lookups are O(1), R does not multiply in."},
                ],
            },
        ],
    },
})
