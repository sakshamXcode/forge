"""Day 7 - Sprint Review 1 - ship v0.1."""
from _build import md, write_day

write_day({
    "day": 7,
    "week": 1,
    "phase": 1,
    "kind": "review",
    "title": "Sprint Review 1 - ship v0.1",
    "tagline": "A release is a promise: it works, it is documented, and you can explain every line of it.",
    "summary_md": md("""
        Week 1 ends with a release. You compress six days of Python and JavaScript into one cheat sheet,
        learn the two-pointer pattern (the second DSA tool after hashing), and rehearse the resume story
        interviewers will dig into hardest: the AI Quality Check System and its r = 0.93.
        **Ship:** a README `## Usage` section, a `0.1` CHANGELOG entry, `docs/retro/week-01.md` and the
        `v0.1` tag pushed to GitHub - with every week-1 checkpoint still green.
    """),
    "minutes": {"learn": 75, "build": 80, "assess": 40},
    "lessons": [
        {
            "id": "recap",
            "track": "python",
            "title": "Week 1 recap: Python & JS core",
            "minutes": 30,
            "why_md": md("""
                Interviews at startups open with "quick fundamentals" and most rejections happen there, on
                things people *have used* but cannot explain: mutable defaults, `[]` being truthy in JS, why
                `await` in a loop is slow. Today's release re-runs every week-1 checkpoint, so this is also the
                list of bugs most likely to break your v0.1.
            """),
            "body_md": md("""
                ### Python: the week on one screen
                | Day | Rule | The mistake people make |
                |---|---|---|
                | 1 strings | immutable; methods return new strings | `s.lower()` without assigning the result |
                | 1 strings | `split()` splits on any whitespace run | `split(" ")` keeps empty strings: `"a  b".split(" ")` is `['a', '', 'b']` |
                | 2 collections | set for membership/dedup, tuple for fixed records | `x in big_list` inside a loop (O(n) each time) |
                | 3 dicts/JSON | `d.get(k, default)`, `Counter`, `encoding="utf-8"` | `open(path)` on Windows defaults to cp1252 |
                | 4 functions | defaults are evaluated **once** | `def f(x, acc=[])` shares one list across calls |
                | 5 errors | catch what you can handle, chain with `raise ... from e` | bare `except:` swallows `KeyboardInterrupt` and hides bugs |
                | 6 dataclasses | `field(default_factory=set)`, `order=True` compares fields in order | `skills: set = set()` raises `ValueError` (mutable default) |

                ```python
                from collections import Counter
                from dataclasses import dataclass, field

                @dataclass
                class Job:
                    id: str
                    skills: set[str] = field(default_factory=set)

                jobs = [Job("j1", {"python", "react"}), Job("j2", {"python"})]
                demand = Counter(s for job in jobs for s in job.skills)
                print(demand.most_common(1))               # [('python', 2)]
                print({j.id: len(j.skills) for j in jobs})  # {'j1': 2, 'j2': 1}

                try:
                    int("12k")
                except ValueError as e:
                    raise RuntimeError("bad salary field") from e   # keeps the original cause
                ```

                ### JavaScript / TypeScript: the week on one screen
                ```js
                const job = { id: "j1", skills: ["py"] };
                const copy = { ...job, id: "j2" };   // SHALLOW: copy.skills === job.skills
                const { id, skills = [] } = job;      // destructuring with a default
                [10, 9, 1].sort();                     // [1, 10, 9]  - sorts as strings and mutates!
                [10, 9, 1].toSorted((a, b) => a - b);  // [1, 9, 10] - new array (ES2023)
                const res = await fetch("/api/jobs");
                if (!res.ok) throw new Error(`HTTP ${res.status}`);  // fetch does NOT reject on 404/500
                const [a, b] = await Promise.all([getJob("j1"), getJob("j2")]);  // parallel, not sequential
                ```
                ```ts
                type Result = { ok: true; score: number } | { ok: false; error: string };
                function label(r: Result): string {
                  return r.ok ? `${r.score}%` : r.error;   // narrowing on the discriminant `ok`
                }
                const data: unknown = JSON.parse(raw);      // unknown until a runtime check proves the shape
                ```
                Event loop order: synchronous code, then **all** microtasks (promise callbacks), then the next
                macrotask (`setTimeout`). TypeScript types are erased at runtime - they never validate API data.

                ### Python vs JavaScript - the traps interviewers love
                | | Python | JavaScript |
                |---|---|---|
                | empty list / object | falsy | **truthy** (`if ([])` runs) |
                | `7 / 2` | `3.5` (`//` floors) | `3.5` (`Math.floor` for floor) |
                | equality | `==` compares values, `is` identity | always `===`; objects compare by reference |
                | missing key | `KeyError` (use `.get`) | `undefined` (use `?.` and `??`) |
                | sort default | numeric/natural | **lexicographic** strings |

                ### Interview angle
                "What happens when you call `f()` twice with a mutable default?" - say *defaults are evaluated
                once, at definition time*, show the `None` sentinel fix (`acc=None` then `acc = [] if acc is None
                else acc`), and mention dataclasses refuse `list`/`dict`/`set` defaults for exactly this reason.
            """),
            "key_points": [
                "Defaults are evaluated once - use None (or field(default_factory=...)) for mutable defaults",
                "Always pass encoding='utf-8' when reading files on Windows",
                "`raise NewError(...) from e` keeps the cause; never use a bare `except:`",
                "JS spread copies are shallow; nested arrays are shared",
                "`Array.prototype.sort()` mutates and compares as strings - pass `(a, b) => a - b`",
                "fetch rejects only on network errors - check `res.ok`",
                "Microtasks (promises) run before the next macrotask (setTimeout)",
                "TS types vanish at runtime: `unknown` + a runtime check for external data",
            ],
            "resources": [
                {"title": "Python Tutorial - Errors and Exceptions", "url": "https://docs.python.org/3/tutorial/errors.html", "kind": "docs"},
                {"title": "dataclasses - Data Classes", "url": "https://docs.python.org/3/library/dataclasses.html", "kind": "docs"},
                {"title": "MDN - Using promises", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises", "kind": "docs"},
                {"title": "TypeScript Handbook - Narrowing", "url": "https://www.typescriptlang.org/docs/handbook/2/narrowing.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "JavaScript Visualized - Event Loop, Web APIs, (Micro)task Queue", "channel": "Lydia Hallie", "url": "https://www.youtube.com/watch?v=eiC58R16hb8", "minutes": 12, "watch": "Whole video - then answer the event-loop exam question without guessing."},
                {"title": "Python Tutorial: Variable Scope - Understanding the LEGB rule and global/nonlocal statements", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=QVdf0LgmICw", "watch": "Optional refresher if the scope and defaults rows felt shaky."},
            ],
            "practice_md": md("""
                Closed-book, 10 minutes: in `scratch/recap.py` and `scratch/recap.js` write from memory
                (1) a function with a safe mutable default, (2) `Counter`-based top-2 skills from a list,
                (3) a custom exception raised `from` a `ValueError`, (4) a JS numeric sort that does not mutate
                its input, (5) two `fetch`-like promises awaited in parallel. Run both files, then compare with
                the tables above and note every miss in today's retro.
            """),
        },
        {
            "id": "dsa",
            "track": "stack",
            "title": "DSA 2: two pointers",
            "minutes": 25,
            "why_md": md("""
                Two pointers turns many O(n²) "check every pair" problems into a single O(n) pass with O(1) extra
                memory - and it is one of the first patterns screening rounds test. It is also how merge-style
                code works: comparing two sorted skill lists to find matched and missing skills is exactly the
                same walk, which you will write in the exam.
            """),
            "body_md": md("""
                ### The idea
                Keep two indexes into a sequence and move them according to a rule, so each step **discards**
                candidates you can prove are useless. Two shapes cover most problems:

                | Shape | Pointers | Typical problems |
                |---|---|---|
                | opposite ends | `lo = 0`, `hi = n - 1`, move inward | pair sum in a sorted array, palindrome, container with most water |
                | same direction (slow/fast) | `slow` = write position, `fast` = read position | remove duplicates in place, move zeroes, merge two sorted lists |

                ### 1. Pair with target sum in a SORTED array (LeetCode 167)
                ```python
                def pair_sum(nums: list[int], target: int) -> tuple[int, int] | None:
                    lo, hi = 0, len(nums) - 1
                    while lo < hi:                  # < not <=: an element cannot pair with itself
                        s = nums[lo] + nums[hi]
                        if s == target:
                            return lo, hi
                        if s < target:
                            lo += 1                 # need a bigger sum: only moving lo can grow it
                        else:
                            hi -= 1                 # too big: nums[hi] cannot pair with anything left
                    return None

                print(pair_sum([1, 3, 4, 6, 9], 10))   # (0, 4)
                ```
                **Why it is correct:** if `nums[lo] + nums[hi] > target`, then `nums[hi]` plus *any* remaining
                element (all `>= nums[lo]`) is also too big, so `hi` can be dropped forever. Each step drops one
                index - at most n steps. Unsorted input? Use the day-4 hash map (O(n) time, O(n) space) or sort
                first (O(n log n), and you lose the original indexes).

                ### 2. Valid palindrome, ignoring punctuation (LeetCode 125)
                ```python
                def is_palindrome(s: str) -> bool:
                    lo, hi = 0, len(s) - 1
                    while lo < hi:
                        if not s[lo].isalnum():
                            lo += 1
                        elif not s[hi].isalnum():
                            hi -= 1
                        elif s[lo].lower() != s[hi].lower():
                            return False
                        else:
                            lo, hi = lo + 1, hi - 1
                    return True

                print(is_palindrome("A man, a plan, a canal: Panama"))   # True
                ```
                `s == s[::-1]` on a cleaned copy is fine in real code (and O(n) space); interviewers usually ask
                for the O(1)-space version next.

                ### 3. Remove duplicates in place (LeetCode 26)
                ```python
                def dedupe_sorted(nums: list[int]) -> int:
                    if not nums:
                        return 0
                    slow = 1                        # nums[:slow] is the deduplicated prefix
                    for fast in range(1, len(nums)):
                        if nums[fast] != nums[slow - 1]:
                            nums[slow] = nums[fast]
                            slow += 1
                    return slow

                xs = [1, 1, 2, 3, 3]
                k = dedupe_sorted(xs)
                print(k, xs[:k])                    # 3 [1, 2, 3]
                ```

                ### Recognising the pattern
                - Input is **sorted** (or you may sort it) and you look for a pair/triple -> opposite ends.
                - "In place", "O(1) extra space", "return the new length" -> slow/fast.
                - Two sorted inputs to combine or compare -> one pointer per input (merge walk).
                - 3Sum = sort + for each `i`, run pair-sum on the rest: O(n²) instead of O(n³).

                ### Gotchas
                1. `while lo <= hi` in pair problems pairs an element with itself.
                2. Skipping characters without re-checking `lo < hi` runs off the end in other languages.
                3. Applying opposite-end pointers to unsorted data gives wrong answers silently.

                ### Interview angle
                Say the brute force and its cost first ("check all pairs, O(n²)"), then the insight ("the array is
                sorted, so each comparison tells me which end to drop"), then the complexity: O(n) time, O(1) space.
            """),
            "key_points": [
                "Opposite ends for pairs in sorted data; slow/fast for in-place rewriting",
                "Each move must discard candidates you can prove useless - say the proof out loud",
                "`lo < hi` for pairs; `<=` pairs an element with itself",
                "Two pointers on sorted input: O(n) time, O(1) space; hash map on unsorted: O(n) time, O(n) space",
                "Two sorted lists -> one pointer each (merge walk), O(n + m)",
                "3Sum = sort + pair-sum per element: O(n²)",
            ],
            "resources": [
                {"title": "LeetCode 167 - Two Sum II (Input Array Is Sorted)", "url": "https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/", "kind": "practice"},
                {"title": "LeetCode 125 - Valid Palindrome", "url": "https://leetcode.com/problems/valid-palindrome/", "kind": "practice"},
                {"title": "LeetCode 26 - Remove Duplicates from Sorted Array", "url": "https://leetcode.com/problems/remove-duplicates-from-sorted-array/", "kind": "practice"},
                {"title": "NeetCode Roadmap - Two Pointers", "url": "https://neetcode.io/roadmap", "kind": "practice"},
            ],
            "videos": [
                {"title": "Valid Palindrome - Leetcode 125 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=jJXJ16kPFWg", "minutes": 14, "watch": "Whole video - the O(1)-space version is the one to copy."},
                {"title": "TWO SUM II - Amazon Coding Interview Question - Leetcode 167 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=cQ1Oz4ckceM", "watch": "Watch the drawing of why moving one pointer is safe, then code it yourself."},
            ],
            "practice_md": md("""
                Solve LeetCode 167 and 26 without looking at the lesson (15 minutes max each). Then write
                `move_zeroes(nums)` in `scratch/two_pointers.py`: move every `0` to the end in place, keeping the
                order of the other numbers (`[0, 1, 0, 3, 12]` -> `[1, 3, 12, 0, 0]`). Hint: slow/fast, swap.
            """),
        },
        {
            "id": "career",
            "track": "career",
            "title": "Resume defence: the AI Quality Check System",
            "minutes": 20,
            "why_md": md("""
                This bullet has three numbers (r = 0.93, ~56 h -> 4.5 h, +18%), which makes it your strongest line
                and the one interviewers will probe hardest. Startups building AI features hire people who can
                prove an LLM output is good - today you make sure you can defend every number in 60 seconds and
                survive the follow-ups. Today's mission includes recording that pitch.
            """),
            "body_md": md("""
                ### The bullet
                *"Built an AI Quality Check System (Python, Celery, Redis, GPT-5) whose scores matched manual
                review at r = 0.93, cutting review time from ~56 h to 4.5 h (-92%) and improving accuracy by 18%."*

                ### 60-second pitch (brackets = facts only you know - fill them from your notes, never invent)
                "Analysts reviewed every report by hand - about 56 hours [per week / per cycle] - and reviewers
                disagreed on [what]. I built a checker that scores each report against [the rubric: N criteria].
                The API enqueues one Celery task per report on Redis; workers run [N] LLM checks in parallel,
                retry rate-limited calls, and store per-criterion scores with the evidence. To prove it could be
                trusted, I scored [N] reports that humans had already reviewed: the LLM's scores correlated with
                the human scores at r = 0.93. Review time fell to 4.5 hours because humans now only look at
                [flagged reports], and accuracy improved 18% [points or relative, measured how]."

                ### What r = 0.93 means - and does not mean
                Pearson's r measures how well two sets of scores line up on a **straight line**, from -1 to +1.
                ```python
                from statistics import correlation, mean   # correlation: Python 3.10+

                human = [6, 8, 5, 9, 7, 3, 6]
                llm = [h + 1 for h in human]               # always one point too generous
                print(round(correlation(human, llm), 2))   # 1.0  - perfect correlation...
                print(mean(abs(a - b) for a, b in zip(human, llm)))   # 1  - ...but every score is off by 1
                print(round(correlation(human, llm, method="ranked"), 2))   # Spearman (3.12+): 1.0
                ```
                | Question you will get | Honest answer |
                |---|---|
                | Does 0.93 mean 93% accurate? | No. r is agreement in *ordering and trend*; r² ≈ 0.86 of the variance is shared. |
                | What does r miss? | A constant offset or scale (the LLM can be uniformly harsher). Also report mean absolute error or exact-agreement rate. |
                | On how many reports? | [N]. With small N the confidence interval is wide - say how big N was. |
                | Scores are 1-5 labels, why Pearson? | Fair challenge: Spearman or Cohen's weighted kappa suit ordinal labels; I [also checked X / would add it]. |
                | How did you avoid testing on your prompt-tuning set? | [Held-out reports / later batch] - never tune and evaluate on the same data. |

                ### Why Celery + Redis
                - A report needs [N] LLM calls of several seconds each: far too slow for an HTTP request, so the
                  API returns at once and work runs in the background.
                - **Redis is the broker** (the queue of task messages); **Celery workers** pull tasks and run them
                  concurrently, so 100 reports finish in minutes, not hours.
                - Retries with exponential backoff absorb rate limits (HTTP 429) and timeouts; a per-task
                  `rate_limit` keeps you under the provider quota.
                - Tasks are **idempotent** (re-running one overwrites the same score row), because brokers deliver
                  at least once.
                You will build exactly this in weeks 5-6 (days 29-31) - tell interviewers StackScout uses it too.

                ### The arithmetic, checked
                1 - 4.5 / 56 = 0.9196 -> **-92%**. For +18% know whether it is percentage points (70% -> 88%) or
                relative (70% -> 82.6%). If you cannot remember, say so and say how you would check.

                ### STAR in one breath
                **S** manual review was slow and inconsistent -> **T** I owned [which part] -> **A** Celery/Redis
                fan-out, rubric-based LLM scoring, validation against human labels -> **R** r = 0.93, -92% time,
                +18% accuracy, and one lesson (for example: "correlation alone hid a bias; I added MAE").

                ### Interview angle
                Expect "How do you know the LLM was right?" Answer with the validation design (held-out human
                labels, r plus an absolute-error metric, spot checks of disagreements), not with the model name.
            """),
            "key_points": [
                "Pitch = problem, what you built, how you validated, result - in 60 seconds",
                "r = 0.93 is strong linear agreement, not 93% accuracy; r² ≈ 0.86",
                "r ignores constant offsets - pair it with mean absolute error or agreement rate",
                "Know N, the score scale and that the eval set was not your tuning set",
                "Redis = broker, Celery workers = parallel LLM checks with retries and rate limits",
                "-92% = 1 - 4.5/56; know if +18% is points or relative",
                "Brackets stay brackets until you have checked the fact - never invent a number",
            ],
            "resources": [
                {"title": "statistics.correlation (Python docs)", "url": "https://docs.python.org/3/library/statistics.html#statistics.correlation", "kind": "docs"},
                {"title": "Celery - First Steps with Celery", "url": "https://docs.celeryq.dev/en/stable/getting-started/first-steps-with-celery.html", "kind": "docs"},
                {"title": "Tech Interview Handbook - Behavioral interviews", "url": "https://www.techinterviewhandbook.org/behavioral-interview/", "kind": "article"},
            ],
            "videos": [
                {"title": "Pearson's Correlation, Clearly Explained!!!", "channel": "StatQuest with Josh Starmer", "url": "https://www.youtube.com/watch?v=xZ_z8KWkhXE", "minutes": 19, "watch": "Whole video - you must be able to explain r and r² on a whiteboard."},
                {"title": "Redis in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=G1rOthIU-uo", "minutes": 2, "watch": "For the 'why Redis' follow-up."},
                {"title": "YouTube search: STAR method behavioral interview", "channel": "YouTube search", "url": "https://www.youtube.com/results?search_query=STAR+method+behavioral+interview+software+engineer", "watch": "Pick one 10-minute video with real examples."},
            ],
            "practice_md": md("""
                Write the pitch in `career/ai-quality-check.md` (keep `career/` out of git: add it to
                `.gitignore`). Fill every bracket you can verify; leave `[TODO]` for the rest. Record yourself on
                your phone: 60 seconds, then answer out loud "Does 0.93 mean 93% accurate?", "How many reports did
                you validate on?" and "Why not just call the API in the request?". Listen once and cut filler.
            """),
        },
    ],
    "mission": {
        "title": "Release v0.1",
        "goal_md": md("""
            Six days of work become a release someone else could use: a README that shows how to run StackScout,
            a CHANGELOG that says what v0.1 contains, a short retro, and a `v0.1` tag on GitHub. The release gate
            re-runs every week-1 checkpoint - a release is only real if everything it promises still works.
        """),
        "steps": [
            {"title": "Get everything green first", "detail_md": md("""
                From `backend/` with the venv active, then from `frontend/`:
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pytest -q tests
                cd ..\\frontend
                npm run build
                ```
                Then press **Run checks** on the Build page: it re-runs the day-01 to day-06 checkpoints. Fix any
                red before writing docs - never tag a broken commit.
            """)},
            {"title": "Write the README Usage section", "detail_md": md("""
                Replace the placeholder under `## Usage` in `README.md` with sub-sections a newcomer can follow on
                Windows:
                ```markdown
                ## Usage
                ### Backend setup          <- py -m venv, activate, pip install pytest
                ### Match your resume      <- the exact command + REAL output pasted from your terminal
                ### Run the tests          <- python -m pytest -q tests
                ### Frontend               <- npm install, npm run dev (http://localhost:5173), npx vitest run
                ```
                The match command (run from `backend/`):
                ```powershell
                python -m stackscout match --resume ..\\data\\samples\\resume.txt --jobs ..\\data\\samples\\jobs.json --top 3
                ```
                Copy-paste every command into a fresh terminal to prove it works as written.
            """)},
            {"title": "Update the rest of the README", "detail_md": md("""
                Update `## Status` (for example: "v0.1 - week 1: text pipeline, skill extractor, explainable
                matcher, CLI, typed models, JobCard. Next: streaming JSONL and real HN ingestion.").
                Keep the README honest: describe what exists today, and label the rest as planned.
            """)},
            {"title": "CHANGELOG entry", "detail_md": md("""
                In `CHANGELOG.md`, keep an empty `## [Unreleased]` heading and add the release below it
                ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format):
                ```markdown
                ## [Unreleased]

                ## [0.1.0] - YYYY-MM-DD
                ### Added
                - Text pipeline: `normalize()` and `tokenize()` (day 1)
                - ...one line per feature you shipped on days 2-6...
                ```
                Forge names weekly releases `v0.1`, `v0.2`...; the package version stays semver `0.1.0`
                (`python -c "import stackscout; print(stackscout.__version__)"`). List only what really works.
            """)},
            {"title": "Write the retro", "detail_md": md("""
                Create `docs/retro/week-01.md` (10-15 minutes, honest and short):
                ```markdown
                # Week 1 retro
                ## Shipped            <- links to the week's commits or files
                ## Numbers            <- tests passing, commits, hours studied, assessment scores
                ## What went well
                ## What hurt          <- one concrete bug and how you found it
                ## Next week          <- one change to how you work
                ```
                Use real numbers: `git log --oneline | Measure-Object -Line` counts commits in PowerShell.
            """)},
            {"title": "Rehearse the resume story", "detail_md": md("""
                Do the career lesson's practice: write the AI Quality Check pitch in `career/` (git-ignored),
                record 60 seconds and answer the three follow-ups out loud. Tick the manual check when done.
            """)},
            {"title": "Commit and push the release", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git status                       # career/ must NOT appear (it is git-ignored)
                git add README.md CHANGELOG.md docs/retro/week-01.md
                git commit -m "docs: release v0.1 - README usage, changelog, week 1 retro"
                git push
                ```
            """)},
            {"title": "Tag v0.1 and push the tag", "detail_md": md("""
                Tag **after** the release commit, so the tag points at it:
                ```bash
                git tag -a v0.1 -m "StackScout v0.1 - week 1: engine, CLI, JobCard"
                git push origin v0.1             # plain `git push` does NOT push tags
                git ls-remote --tags origin      # refs/tags/v0.1 must be listed
                ```
                `-a` makes an annotated tag (author, date, message) - use these for releases. Tags do not move:
                if you commit a fix afterwards, v0.1 still points at the old commit. Then press **Run checks**.
            """)},
        ],
        "contracts_md": md("""
            - `README.md` contains a `## Usage` section (heading at the start of a line) that shows the CLI command
              `python -m stackscout match ...` with real output.
            - `CHANGELOG.md` exists with a heading for version `0.1` (for example `## [0.1.0] - 2026-12-28`).
            - `docs/retro/week-01.md` exists, with `## ` sections.
            - Git tag `v0.1` exists locally and is pushed to `origin`.
            - The release commit is pushed, and the week-1 contracts still hold: Forge's day-01 to day-06
              checkpoints pass, `python -m pytest -q tests` passes in `backend/`, `npm run build` passes in
              `frontend/`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "README, CHANGELOG and the week-1 retro exist", "required": True,
             "paths": ["README.md", "CHANGELOG.md", "docs/retro/week-01.md"]},
            {"id": "readme-usage", "type": "grep", "label": "README.md has a '## Usage' section", "required": True,
             "path": "README.md", "pattern": "^## Usage"},
            {"id": "readme-cli", "type": "grep", "label": "README.md shows the match command", "required": True,
             "path": "README.md", "pattern": "python -m stackscout match"},
            {"id": "changelog", "type": "grep", "label": "CHANGELOG.md has a 0.1 heading", "required": True,
             "path": "CHANGELOG.md", "pattern": "^##.*\\b0\\.1\\b"},
            {"id": "retro", "type": "grep", "label": "Retro has sections", "required": True,
             "path": "docs/retro/week-01.md", "pattern": "^## \\S"},
            {"id": "gate-01", "type": "pytest", "suite": "day-01", "label": "Release gate: day-01 checkpoint (text)", "required": True},
            {"id": "gate-02", "type": "pytest", "suite": "day-02", "label": "Release gate: day-02 checkpoint (skills)", "required": True},
            {"id": "gate-03", "type": "pytest", "suite": "day-03", "label": "Release gate: day-03 checkpoint (jobs)", "required": True},
            {"id": "gate-04", "type": "pytest", "suite": "day-04", "label": "Release gate: day-04 checkpoint (match)", "required": True},
            {"id": "gate-05", "type": "pytest", "suite": "day-05", "label": "Release gate: day-05 checkpoint (CLI)", "required": True},
            {"id": "gate-06", "type": "pytest", "suite": "day-06", "label": "Release gate: day-06 checkpoint (models)", "required": True},
            {"id": "gate-06-ui", "type": "vitest", "suite": "day-06", "label": "Release gate: day-06 JobCard tests", "required": True},
            {"id": "own-tests", "type": "command", "cmd": "python -m pytest -q tests", "cwd": "backend",
             "label": "Your own backend tests pass", "required": True},
            {"id": "build", "type": "command", "cmd": "npm run build", "cwd": "frontend",
             "label": "Frontend type-checks and builds", "required": True},
            {"id": "pitch", "type": "manual", "required": True,
             "label": "Recorded the 60-second AI Quality Check pitch and answered the three follow-ups out loud"},
            {"id": "mentor", "type": "mentor", "required": False, "label": "Mentor review (optional): v0.1 release quality",
             "criteria": [
                 "README's Usage section lets a newcomer on Windows set up the venv, run the match command and the tests, and start the frontend; the pasted output is real.",
                 "CHANGELOG 0.1 lists the features actually built on days 1-6 and nothing that does not exist yet.",
                 "docs/retro/week-01.md contains real numbers and one concrete problem with what will change next week.",
                 "Tag v0.1 is annotated and points at the release commit.",
             ]},
            {"id": "tag", "type": "git", "rule": "tag", "value": "v0.1", "label": "Tag v0.1 pushed", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add `--version` to the CLI with `parser.add_argument('--version', action='version', version=f'%(prog)s {__version__}')` and a test that expects `SystemExit` 0.",
            "Create a GitHub Release from the tag: `gh release create v0.1 --title \"v0.1\" --notes-file notes.md` (paste the CHANGELOG 0.1 section into notes.md).",
            "Add a tiny `skill_diff(resume, job)` helper that uses two pointers over sorted lists and test it against `match_score()`'s matched/missing output.",
        ],
        "commit_message": "docs: release v0.1 - README usage, changelog, week 1 retro",
        "demo_md": md("""
            ```text
            > git describe --tags
            v0.1
            > python -m stackscout match --resume ..\\data\\samples\\resume.txt --jobs ..\\data\\samples\\jobs.json --top 3
            1. job-012 85.7% matched: llm, mongodb, nextjs, react, tailwind, typescript | missing: nodejs
            2. job-007 83.3% matched: celery, docker, mysql, python, react | missing: django
            3. job-003 80.0% matched: fastapi, llm, python, react | missing: pgvector
            ```
            Your scores may differ slightly if your alias table differs - paste your real output into the README.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d07-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which of these Python values can be used as a dictionary key or stored in a set?",
                     "options": ["`['python', 'react']`", "`{'python', 'react'}`", "`('python', 'react')`", "`{'skill': 'python'}`"], "answer": 2,
                     "explain_md": "Keys and set members must be hashable. A tuple of strings is immutable and hashable; lists, sets and dicts are mutable and raise `TypeError: unhashable type`. (A `frozenset` would also work.)"},
                    {"id": "d07-e2", "type": "mcq", "topic": "react",
                     "prompt_md": "Inside an `async` function, what does `await somePromise` do?",
                     "options": ["Blocks the whole JavaScript thread until the promise settles",
                                 "Pauses only this function until the promise settles, letting other code run meanwhile",
                                 "Starts the promise - it does nothing until awaited",
                                 "Converts the promise into a synchronous value immediately"], "answer": 1,
                     "explain_md": "`await` suspends the current async function and returns control to the event loop; the function resumes in a microtask when the promise settles. The thread is never blocked, and a promise starts running when it is created, not when awaited."},
                    {"id": "d07-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "You find a pair with a given sum in a **sorted** array using two pointers from both ends. What are the time and extra-space costs?",
                     "options": ["O(n²) time, O(1) space", "O(n log n) time, O(n) space", "O(n) time, O(1) space", "O(n) time, O(n) space"], "answer": 2,
                     "explain_md": "Each step moves one pointer inward, so at most n steps, and only two indexes are stored. O(n) time with O(n) space is the hash-map approach, which you need when the input is not sorted."},
                    {"id": "d07-e4", "type": "mcq", "topic": "career",
                     "prompt_md": "Your resume says an LLM checker matched manual review at **r = 0.93**. What does Pearson's r measure?",
                     "options": ["The share of reports where the LLM gave exactly the human score",
                                 "How strongly the two sets of scores follow a straight-line relationship",
                                 "The average difference between LLM and human scores",
                                 "The probability that the LLM is correct"], "answer": 1,
                     "explain_md": "Pearson's r (-1 to 1) measures linear association. It is not accuracy or exact agreement, and it says nothing about a constant offset - that is what mean absolute error or an agreement rate show."},
                    {"id": "d07-e5", "type": "mcq", "topic": "mission",
                     "prompt_md": "You created the tag `v0.1` locally. Which command publishes it to GitHub?",
                     "options": ["`git push`", "`git push origin v0.1`", "`git commit --tag v0.1`", "`git tag --push v0.1`"], "answer": 1,
                     "explain_md": "A plain `git push` pushes branches, not tags. Push one tag with `git push origin v0.1` (or all with `--tags`, which can publish stray local tags too)."},
                    {"id": "d07-e6", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank: `{'title': 'Dev'}['salary']` raises a `________`.",
                     "answers": ["KeyError"], "match": "ci",
                     "explain_md": "Indexing a missing key raises `KeyError`. Use `d.get('salary')` (returns `None`) or `d.get('salary', 0)` when a missing key is normal."},
                    {"id": "d07-e7", "type": "fill", "topic": "career",
                     "prompt_md": "STAR stands for Situation, Task, Action and ______.",
                     "answers": ["Result", "Results"], "match": "ci",
                     "explain_md": "Situation, Task, Action, Result. Spend most of the time on Action (what *you* did) and end with a measured Result."},
                    {"id": "d07-e8", "type": "fill", "topic": "mission",
                     "prompt_md": "In the Keep a Changelog format, changes that are merged but not yet released go under the heading `## [__________]`.",
                     "answers": ["Unreleased"], "match": "ci",
                     "explain_md": "`## [Unreleased]` collects upcoming changes; on release day you move them under a versioned heading such as `## [0.1.0] - 2026-12-28`."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d07-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        def add_skill(skill, skills=[]):
                            skills.append(skill)
                            return skills

                        add_skill("py")
                        print(add_skill("js"), len(add_skill("go")))
                        ```
                     """),
                     "answers": ["['py', 'js', 'go'] 3"],
                     "explain_md": "The default list is created once and shared by every call. Both arguments of `print` are evaluated before printing, so by the time the list is shown the third call has already appended `'go'`: the same list object, now `['py', 'js', 'go']`, length 3."},
                    {"id": "d07-m2", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        What does this print (one value per line)?

                        ```js
                        console.log("A");
                        setTimeout(() => console.log("B"), 0);
                        Promise.resolve().then(() => console.log("C"));
                        console.log("D");
                        ```
                     """),
                     "answers": ["A\nD\nC\nB"],
                     "explain_md": "Synchronous code runs first (A, D). Then the microtask queue is drained (the promise callback, C) before the next macrotask (the `setTimeout` callback, B) - even with a 0 ms delay."},
                    {"id": "d07-m3", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        def parse(raw):
                            try:
                                n = int(raw)
                            except ValueError:
                                return "bad"
                            else:
                                return f"ok {n}"
                            finally:
                                print("checked", end=" ")

                        print(parse("7"), parse("x"))
                        ```
                     """),
                     "answers": ["checked checked ok 7 bad"],
                     "explain_md": "Both `parse` calls run before the outer `print`. Each call runs `finally` on its way out (printing `checked ` with no newline) even though it returns from `else` or `except`. Then the outer print shows `ok 7 bad`."},
                    {"id": "d07-m4", "type": "output", "topic": "stack",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        nums = [1, 1, 2, 3, 3, 3, 4]
                        k = 1
                        for i in range(1, len(nums)):
                            if nums[i] != nums[k - 1]:
                                nums[k] = nums[i]
                                k += 1
                        print(k, nums[:k])
                        ```
                     """),
                     "answers": ["4 [1, 2, 3, 4]"],
                     "explain_md": "This is the slow/fast pattern: `k` is the write position and `nums[:k]` is always the deduplicated prefix. Each new value (2, 3, 4) is written once, so `k` ends at 4. The tail of the list still holds old values - only `nums[:k]` matters."},
                    {"id": "d07-m5", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        What does this print?

                        ```js
                        const job = { id: "j1", skills: ["py"] };
                        const copy = { ...job, id: "j2" };
                        copy.skills.push("ts");
                        console.log(JSON.stringify([job.id, job.skills.length, copy.id]));
                        ```
                     """),
                     "answers": ["[\"j1\",2,\"j2\"]"],
                     "explain_md": "Spread makes a **shallow** copy: `id` is a new property on `copy`, but `skills` is the same array object in both, so pushing through `copy` also changes `job.skills` (length 2). Copy nested arrays explicitly: `{ ...job, skills: [...job.skills] }` or `structuredClone(job)`."},
                    {"id": "d07-m6", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        Which line does `tsc --noEmit` reject?

                        ```ts
                        type Result = { ok: true; score: number } | { ok: false; error: string };

                        function label(r: Result): string {
                          if (r.ok) return `${r.score}%`;   // line A
                          return r.error.toUpperCase();      // line B
                        }
                        function peek(r: Result): string {
                          return r.error;                    // line C
                        }
                        ```
                     """),
                     "options": ["Line A only", "Line B only", "Line C only", "Lines B and C"], "answer": 2,
                     "explain_md": "`ok` is a discriminant. After `if (r.ok) return`, TypeScript narrows `r` to the `ok: false` member, so line B is fine. In `peek` nothing narrows `r`, and `error` does not exist on the `ok: true` member, so line C is an error."},
                    {"id": "d07-m7", "type": "mcq", "topic": "career",
                     "prompt_md": "On 200 reports your LLM checker correlates with human scores at r = 0.93, but its scores are on average 1.5 points higher on a 10-point scale. Which statement is true?",
                     "options": ["Impossible - a 1.5-point bias would push r well below 0.9",
                                 "r is unaffected by a constant offset, so you should also report mean absolute error (or calibrate) before using raw scores as thresholds",
                                 "r = 0.93 means the bias only affects 7% of reports",
                                 "Switching to Spearman correlation would reveal the bias"], "answer": 1,
                     "explain_md": "Correlation is unchanged by adding a constant or scaling, so a uniformly generous judge can still have r near 1. Report an absolute metric (MAE, exact or within-1 agreement) and calibrate before using scores as pass/fail thresholds. Spearman also ignores offsets - it only uses ranks."},
                    {"id": "d07-m8", "type": "mcq", "topic": "mission",
                     "prompt_md": "You tagged `v0.1` and pushed it. Then you fixed a README typo, committed and pushed `main`. What does `v0.1` point at now?",
                     "options": ["The new commit - tags follow the branch", "The original commit - tags never move on their own",
                                 "Nothing - the tag was deleted by the push", "Both commits"], "answer": 1,
                     "explain_md": "A tag is a fixed name for one commit (a branch is the pointer that moves). That is why you tag *after* the release commit. For a fix after release, ship `v0.1.1` rather than moving a published tag."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d07-h1", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        Implement `skill_diff(resume, job)` with **two pointers** (no sets, no `in` on lists): both
                        arguments are sorted lists of unique lowercase skills. Return `(matched, missing)`: `matched` =
                        skills in both, `missing` = job skills not in the resume, both sorted. Must run in O(n + m).

                        `skill_diff(["docker", "python", "react"], ["python", "react", "redis"])` ->
                        `(["python", "react"], ["redis"])`
                     """),
                     "starter": "def skill_diff(resume: list[str], job: list[str]) -> tuple[list[str], list[str]]:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "example", "code": "assert skill_diff(['docker', 'python', 'react'], ['python', 'react', 'redis']) == (['python', 'react'], ['redis'])"},
                         {"name": "empty resume", "code": "assert skill_diff([], ['go', 'rust']) == ([], ['go', 'rust'])"},
                         {"name": "empty job", "code": "assert skill_diff(['go'], []) == ([], [])"},
                         {"name": "job skills after resume ends", "code": "assert skill_diff(['aws', 'c++'], ['c++', 'docker', 'go']) == (['c++'], ['docker', 'go'])"},
                         {"name": "inputs not mutated", "code": "r, j = ['a', 'b'], ['b', 'c']\nskill_diff(r, j)\nassert r == ['a', 'b'] and j == ['b', 'c']"},
                     ],
                     "solution": md("""
                        def skill_diff(resume: list[str], job: list[str]) -> tuple[list[str], list[str]]:
                            i = j = 0
                            matched, missing = [], []
                            while j < len(job):
                                if i == len(resume) or job[j] < resume[i]:
                                    missing.append(job[j])
                                    j += 1
                                elif job[j] == resume[i]:
                                    matched.append(job[j])
                                    i += 1
                                    j += 1
                                else:
                                    i += 1
                            return matched, missing
                     """) + "\n",
                     "explain_md": "A merge walk: compare the current items. Equal -> matched, advance both. Job item smaller (or resume exhausted) -> it can never appear later in the sorted resume, so it is missing. Resume item smaller -> skip it. Each step advances at least one pointer: O(n + m) time. The common bug is stopping when the resume runs out and forgetting the remaining job skills."},
                    {"id": "d07-h2", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Implement `pair_with_sum(nums, target)`: `nums` is sorted ascending (may contain duplicates and
                        negatives). Return a tuple `(i, j)` of 0-based indexes with `i < j` and
                        `nums[i] + nums[j] == target`, or `None` if no pair exists. Use O(1) extra space.

                        `pair_with_sum([1, 3, 4, 6, 9], 10)` -> `(0, 4)` (another valid pair such as `(2, 3)` is
                        also accepted).
                     """),
                     "starter": "def pair_with_sum(nums: list[int], target: int) -> tuple[int, int] | None:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "finds a valid pair", "code": "nums = [1, 3, 4, 6, 9]\nr = pair_with_sum(nums, 10)\nassert r is not None and r[0] < r[1] and nums[r[0]] + nums[r[1]] == 10"},
                         {"name": "negatives", "code": "nums = [-5, -2, 0, 3, 7]\nr = pair_with_sum(nums, 1)\nassert r is not None and r[0] < r[1] and nums[r[0]] + nums[r[1]] == 1"},
                         {"name": "duplicates may pair", "code": "nums = [2, 2, 5]\nassert pair_with_sum(nums, 4) == (0, 1)"},
                         {"name": "no element pairs with itself", "code": "assert pair_with_sum([1, 5, 9], 10) == (0, 2) and pair_with_sum([5], 10) is None and pair_with_sum([1, 2, 6], 12) is None"},
                         {"name": "empty list", "code": "assert pair_with_sum([], 3) is None"},
                     ],
                     "solution": md("""
                        def pair_with_sum(nums: list[int], target: int) -> tuple[int, int] | None:
                            lo, hi = 0, len(nums) - 1
                            while lo < hi:
                                s = nums[lo] + nums[hi]
                                if s == target:
                                    return lo, hi
                                if s < target:
                                    lo += 1
                                else:
                                    hi -= 1
                            return None
                     """) + "\n",
                     "explain_md": "Opposite-end pointers: a sum that is too small can only grow by moving `lo` right; a sum that is too big means `nums[hi]` cannot pair with anything left, so move `hi` left. `while lo < hi` (not `<=`) stops an element pairing with itself - `[1, 2, 6]` with target 12 must not return `(2, 2)`. O(n) time, O(1) space."},
                    {"id": "d07-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `async function scoreAll(ids, fetchScore)`. `fetchScore(id)` returns a promise of a number
                        and may reject. Call it for **all ids concurrently** (not one after another) and resolve to
                        `{ scores, failed }`: `scores` maps each successful id to its score, `failed` lists the ids whose
                        call rejected, in the original order. `scoreAll` itself must never reject.

                        `await scoreAll(["a", "b"], async (id) => { if (id === "b") throw new Error("429"); return 90; })`
                        -> `{ scores: { a: 90 }, failed: ["b"] }`
                     """),
                     "starter": "async function scoreAll(ids, fetchScore) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "mixed success and failure", "code": "const r = await scoreAll(['a', 'b', 'c'], async (id) => { if (id === 'b') throw new Error('429'); return id === 'a' ? 90 : 75; });\nassert.deepStrictEqual(r, { scores: { a: 90, c: 75 }, failed: ['b'] });"},
                         {"name": "all fail keeps order", "code": "const r = await scoreAll(['x', 'y'], async () => { throw new Error('down'); });\nassert.deepStrictEqual(r, { scores: {}, failed: ['x', 'y'] });"},
                         {"name": "empty input", "code": "assert.deepStrictEqual(await scoreAll([], async () => 1), { scores: {}, failed: [] });"},
                         {"name": "runs concurrently", "code": "const wait = (ms) => new Promise((res) => setTimeout(res, ms));\nconst t0 = Date.now();\nconst r = await scoreAll(['a', 'b', 'c', 'd', 'e'], async () => { await wait(100); return 1; });\nassert.strictEqual(Object.keys(r.scores).length, 5);\nassert.ok(Date.now() - t0 < 350, 'calls ran one after another');"},
                     ],
                     "solution": md("""
                        async function scoreAll(ids, fetchScore) {
                          const results = await Promise.allSettled(ids.map((id) => fetchScore(id)));
                          const scores = {};
                          const failed = [];
                          results.forEach((r, i) => {
                            if (r.status === 'fulfilled') scores[ids[i]] = r.value;
                            else failed.push(ids[i]);
                          });
                          return { scores, failed };
                        }
                     """) + "\n",
                     "explain_md": "`ids.map(fetchScore)` starts every call at once; `Promise.allSettled` waits for all of them and never rejects, giving `{status, value | reason}` in input order. `Promise.all` would reject on the first failure and lose the other results; `await` inside a `for` loop would run the calls one after another (5 x 100 ms)."},
                    {"id": "d07-h4", "type": "mcq", "topic": "career",
                     "prompt_md": "An interviewer asks: *\"How did you know the LLM's quality scores could be trusted?\"* Which answer is strongest?",
                     "options": ["\"We used GPT-5, which is state of the art for evaluation tasks.\"",
                                 "\"I compared it with human reviewers on [N] reports that were not used to tune the prompt: r = 0.93, plus [MAE / agreement rate] to catch a constant bias, and I read the biggest disagreements to fix the rubric.\"",
                                 "\"The scores looked right when I spot-checked a few reports.\"",
                                 "\"Reviewers stopped complaining after we launched, so it was accurate.\""], "answer": 1,
                     "explain_md": "A strong answer describes a validation design: held-out human labels, a correlation *and* an absolute-error metric (r hides offsets), and error analysis of disagreements. Model names, spot checks and absence of complaints are not evidence. Keep the brackets until you have checked the real N and metric."},
                    {"id": "d07-h5", "type": "multi", "topic": "career",
                     "prompt_md": "In the AI Quality Check System, 300 reports are queued at once and the LLM provider starts returning HTTP 429 (rate limited). Select all that apply: which design choices keep the Celery + Redis pipeline correct and fast?",
                     "options": ["Retry the task with exponential backoff and jitter (for example `autoretry_for` + `retry_backoff=True`)",
                                 "Set a per-task `rate_limit` (or limit worker concurrency) to stay under the provider quota",
                                 "Make each task idempotent - re-running it overwrites the same score row - because tasks can be delivered more than once",
                                 "Call the LLM synchronously inside the HTTP request so failures are visible to the user immediately",
                                 "Pass the report id in the task message and load the report inside the worker, rather than the whole report body"],
                     "answers": [0, 1, 2, 4],
                     "explain_md": "Backoff with jitter spreads retries out instead of hammering the provider; a rate limit prevents the 429 storm in the first place; idempotency makes Celery's at-least-once delivery safe; passing ids keeps broker messages small and the data fresh. Calling the LLM inside the request is exactly what the queue exists to avoid - minutes of work would time out."},
                ],
            },
        ],
    },
})
