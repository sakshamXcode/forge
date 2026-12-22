"""Day 8 - Generators & React state."""
from _build import md, write_day

write_day({
    "day": 8,
    "week": 2,
    "phase": 1,
    "kind": "learn",
    "title": "Generators & React state",
    "tagline": "Pull data one record at a time - and let one piece of state drive the screen.",
    "summary_md": md("""
        Week 2 starts with laziness: iterators, generators and `itertools` let StackScout stream thousands of
        job posts in constant memory. On the frontend you learn how React state really works (snapshots,
        updater functions, never mutating) and build your first controlled input. The DSA slot adds the
        sliding window, the O(n) answer to "best contiguous run" questions.
        **Ship:** `iter_jobs()` + `batched()` in `backend/stackscout/stream.py` and a controlled `SkillFilter`
        wired into `App.tsx`, pushed to GitHub.
    """),
    "minutes": {"learn": 75, "build": 80, "assess": 25},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Iterators, generators & itertools",
            "minutes": 30,
            "why_md": md("""
                Real ingestion (HN threads, Greenhouse and Lever boards from day 10 on) produces far more posts than
                you want in memory at once. Startups store and ship such data as JSON Lines and process it lazily:
                one record in, one record out, constant memory. Today's mission is exactly that - a generator that
                streams `.jsonl` jobs and a `batched()` helper that groups them for bulk work (later: DB inserts and
                LLM calls).
            """),
            "body_md": md("""
                ### 1. Iterables vs iterators
                - An **iterable** can give you an iterator: `iter(x)` works (lists, strings, dicts, sets, `range`, files).
                - An **iterator** produces values one at a time with `next()` and raises `StopIteration` when done.
                  It is also iterable (`iter(it) is it`).

                ```python
                skills = ["python", "react"]
                it = iter(skills)
                print(next(it))          # python
                print(next(it))          # react
                print(next(it, None))    # None  - a default instead of StopIteration
                ```
                A `for` loop is just this protocol:
                ```python
                it = iter(skills)
                while True:
                    try:
                        skill = next(it)
                    except StopIteration:
                        break
                    print(skill)
                ```

                | Object | Iterable | Iterator (single pass) | Lazy |
                |---|---|---|---|
                | `list`, `dict`, `str` | yes | no - every `for` gets a fresh iterator | no |
                | `range(10**9)` | yes | no | yes |
                | open file | yes | **yes** - reading it twice gives nothing the second time | yes |
                | generator | yes | **yes** | yes |

                ### 2. Generators: functions that pause
                Any function containing `yield` returns a **generator object** when called. Nothing in the body runs
                until the first `next()`; each `yield` hands out a value and freezes the function with its local
                variables intact.
                ```python
                def countdown(n: int):
                    print("starting")
                    while n > 0:
                        yield n
                        n -= 1

                g = countdown(3)    # prints nothing - the body has not started
                print(next(g))      # prints 'starting', then 3
                print(list(g))      # [2, 1]
                print(list(g))      # []  - exhausted, generators are single-use
                ```
                `return` (or falling off the end) ends the generator. `yield from other` delegates to another
                iterable: `yield from chain_a` is shorthand for `for x in chain_a: yield x`.

                ### 3. Generator expressions
                ```python
                import sys
                squares_list = [n * n for n in range(1_000_000)]   # builds 1M ints now
                squares_gen = (n * n for n in range(1_000_000))    # builds nothing yet
                print(sys.getsizeof(squares_list) > 8_000_000)     # True  (~8 MB of pointers)
                print(sys.getsizeof(squares_gen) < 500)            # True  (a few hundred bytes)
                total = sum(len(s) for s in ["py", "react"])       # a call's parentheses are enough
                ```
                Use a list when you need `len()`, indexing or several passes; use a generator for one pass over a lot.

                ### 4. Big files, line by line
                A text file object is an iterator over lines that reads buffered chunks - a 5 GB file costs the same
                memory as a 5 KB one:
                ```python
                import json
                from collections.abc import Iterator

                def iter_records(path: str) -> Iterator[dict]:
                    with open(path, encoding="utf-8") as fh:
                        for lineno, line in enumerate(fh, start=1):
                            if not line.strip():
                                continue          # skip blank lines, but lineno still counts them
                            yield json.loads(line)
                ```
                - Text mode uses universal newlines: Windows `\\r\\n` arrives as `\\n`, and `json.loads` ignores the
                  trailing newline anyway.
                - `fh.read()`, `fh.readlines()` and `list(fh)` load the whole file - the opposite of streaming.
                - The `with` block lives inside the generator: the file closes when the generator is exhausted,
                  `.close()`d, or garbage-collected. A consumer that stops halfway keeps it open until then.
                - **JSON Lines** (`.jsonl`) = one JSON value per line. It is append-friendly, streamable and the format
                  of batch LLM APIs, BigQuery exports and most structured logs.

                ### 5. itertools - the lazy toolbox
                ```python
                from itertools import batched, chain, groupby, islice   # batched: Python 3.12+

                print(list(islice("abcdefg", 3)))            # ['a', 'b', 'c']  - "take 3" from any iterable
                print(list(chain([1, 2], (3,), range(4, 6))))  # [1, 2, 3, 4, 5] - many iterables as one stream
                print(list(batched(range(7), 3)))            # [(0, 1, 2), (3, 4, 5), (6,)]  <- tuples!

                jobs = [("berlin", "j1"), ("berlin", "j2"), ("remote", "j3")]
                for city, group in groupby(jobs, key=lambda job: job[0]):
                    print(city, [job_id for _, job_id in group])
                # berlin ['j1', 'j2']
                # remote ['j3']
                ```
                `groupby` only groups **consecutive** equal keys - sort by the same key first or you get the same
                key twice. `islice` on a generator consumes what it reads; the rest is still there for the next call.

                ### 6. The gotchas that bite
                1. **Single use.** Passing a generator to two consumers: the second sees nothing. Recreate it or `list()` it.
                2. **Lazy errors.** Code before the first `yield` - including argument checks - runs on the first
                   `next()`, not when you call the function. To fail fast, validate in a normal function and
                   `return` an inner generator:
                   ```python
                   def take_every(iterable, step: int):
                       if step < 1:
                           raise ValueError(f"step must be >= 1, got {step}")   # raised at call time
                       return islice(iterable, 0, None, step)                   # the lazy part
                   ```
                3. **Error context.** Wrap low-level errors with context the user can act on and keep the cause:
                   `raise ValueError(f"line {lineno}: bad JSON") from exc`.

                ### Interview angle
                *"Iterable vs iterator?"* - an iterable makes iterators (`__iter__`); an iterator yields values
                (`__next__`) and is exhausted after one pass. *"How would you process a 20 GB log file?"* - iterate
                the file object line by line in a generator pipeline (`parse -> filter -> batched -> write`), O(1)
                memory, never `read()`; parallelise by splitting the file into byte ranges if needed.
            """),
            "key_points": [
                "Iterable: `iter(x)` works; iterator: `next(it)` works and ends with StopIteration",
                "A function with `yield` returns a generator; its body runs only on `next()`",
                "Generators and open files are single-use",
                "`(x for x in xs)` is lazy, `[x for x in xs]` builds everything now",
                "Iterate the file object directly; never `read()` a big file",
                "`islice` = take n, `chain` = concatenate, `groupby` needs sorted input, `batched` yields tuples",
                "Validate arguments outside the generator to fail fast",
            ],
            "resources": [
                {"title": "Python docs - Functional Programming HOWTO (iterators and generators)", "url": "https://docs.python.org/3/howto/functional.html", "kind": "docs"},
                {"title": "Python docs - itertools", "url": "https://docs.python.org/3/library/itertools.html", "kind": "docs"},
                {"title": "Python docs - Tutorial: Iterators and Generators", "url": "https://docs.python.org/3/tutorial/classes.html#iterators", "kind": "docs"},
                {"title": "JSON Lines format", "url": "https://jsonlines.org/", "kind": "docs"},
                {"title": "Real Python - How to Use Generators and yield in Python", "url": "https://realpython.com/introduction-to-python-generators/", "kind": "article"},
            ],
            "videos": [
                {"title": "Python Tutorial: Iterators and Iterables - What Are They and How Do They Work?", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=jTYiNjvnHZY", "watch": "Whole video - the protocol behind every for loop."},
                {"title": "Python Tutorial: Generators - How to use them and the benefits you receive", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=bD05uGo_sVI", "watch": "Whole video, especially the memory comparison at the end."},
            ],
            "practice_md": md("""
                In `scratch/day08.py` write a generator `read_words(path)` that yields every word of a text file
                (`data/samples/resume.txt`), lowercased. Then, without building a list, print the first 10 words with
                `islice` and count words longer than 6 characters with `sum(1 for w in read_words(p) if len(w) > 6)`.
                Finally call `read_words(p)` once, consume it with `list()` twice, and explain the second result.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "useState, events & controlled inputs",
            "minutes": 25,
            "why_md": md("""
                Every interactive screen in StackScout - filters, saved jobs, forms, the dashboard - is state plus
                event handlers. The bugs interviewers love ("why does it show the old value?", "why didn't it
                re-render?") all come from misunderstanding snapshots and mutation. Today's `SkillFilter` is a
                controlled input whose state lives in `App`.
            """),
            "body_md": md("""
                ### 1. State is a component's memory
                ```tsx
                import { useState } from 'react'

                export default function SaveCounter() {
                  const [count, setCount] = useState(0)        // [current value, setter]
                  return (
                    <button type="button" onClick={() => setCount(count + 1)}>
                      Saved {count}
                    </button>
                  )
                }
                ```
                Plain local variables reset on every render; state survives between renders, and calling the setter
                schedules a re-render. TypeScript infers `number` from `0`; give a type when the initial value is
                not representative: `useState<string | null>(null)`, `useState<string[]>([])`.
                **Rules of hooks:** call them at the top level of a component or custom hook - never inside `if`,
                loops or nested functions - so React can match each call to its slot by order.

                ### 2. State is a snapshot
                ```tsx
                function handleClick() {
                  setCount(count + 1)
                  setCount(count + 1)
                  setCount(count + 1)
                  console.log(count)      // still 0 - this render's count never changes
                }
                // next render: count === 1, not 3
                ```
                Each render is a function call with its own constant `count`. A setter does not change the variable;
                it queues "next render, use this value". React **batches** every update from one event (since React
                18 also in timeouts and promises) into a single re-render.

                ### 3. Updater functions
                ```tsx
                setCount((c) => c + 1)
                setCount((c) => c + 1)
                setCount((c) => c + 1)    // next render: count === 3
                ```
                Pass a function when the next state depends on the previous one - React feeds each queued updater
                the result of the previous one. Essential in async code, where the snapshot you closed over may be stale:
                ```tsx
                const save = (id: string) =>
                  setSaved((ids) => (ids.includes(id) ? ids : [...ids, id]))
                ```

                ### 4. Event handlers
                ```tsx
                <button onClick={handleSave}>Save</button>               // pass the function
                <button onClick={() => onSave(job.id)}>Save</button>     // wrap it to pass arguments
                <button onClick={handleSave()}>Save</button>             // BUG: runs during render
                ```
                Inline handlers get their event type inferred. A separate handler needs it spelled out
                (`verbatimModuleSyntax` requires `import type`):
                ```tsx
                import type { ChangeEvent, FormEvent } from 'react'

                function handleChange(e: ChangeEvent<HTMLInputElement>) { setQuery(e.target.value) }
                function handleSubmit(e: FormEvent<HTMLFormElement>) { e.preventDefault() /* no page reload */ }
                ```

                ### 5. Controlled inputs
                ```tsx
                const [query, setQuery] = useState('')
                <input value={query} onChange={(e) => setQuery(e.target.value)} />
                ```
                | | Controlled | Uncontrolled |
                |---|---|---|
                | Source of truth | React state / props (`value`) | the DOM (`defaultValue`) |
                | Read it | any time, from state | on submit via `FormData` or a ref |
                | Good for | live filters, validation per keystroke, sharing with siblings | simple submit-once forms (React 19 `<form action>`) |

                Gotchas: `value` without `onChange` makes the field read-only (and React warns). Starting with
                `undefined` and later passing a string triggers "changing an uncontrolled input to be controlled" -
                initialise with `''`. React's `onChange` fires on **every keystroke** (it is the native `input`
                event), not on blur.

                ### 6. Controlled components: lift the state up
                A reusable input owns no state; its parent passes the value down and receives changes up:
                ```tsx
                type RemoteToggleProps = { checked: boolean; onChange: (checked: boolean) => void }

                export function RemoteToggle({ checked, onChange }: RemoteToggleProps) {
                  return (
                    <label>
                      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
                      Remote only
                    </label>
                  )
                }
                // parent:  const [remoteOnly, setRemoteOnly] = useState(false)
                //          <RemoteToggle checked={remoteOnly} onChange={setRemoteOnly} />
                ```
                Passing the plain value (not the event) up keeps the parent simple - it can hand the setter straight
                in. Anything you can compute from state (the filtered job list) is a plain `const` during render,
                not more state.

                ### 7. Never mutate state
                React compares old and new state with `Object.is`. Mutate the same array and React sees "no change":
                ```tsx
                saved.push(id); setSaved(saved)                 // BUG: same array -> no re-render
                setSaved([...saved, id])                        // add
                setSaved(saved.filter((x) => x !== id))         // remove
                setJob({ ...job, title: 'Staff Engineer' })     // update an object: copy, then change
                ```
                | Mutates (avoid on state) | Returns a new array |
                |---|---|
                | `push`, `unshift` | `[...a, x]`, `[x, ...a]` |
                | `splice` | `filter`, `toSpliced` |
                | `sort`, `reverse` | `toSorted`, `toReversed` (ES2023) |
                | `a[i] = x` | `a.map(...)`, `a.with(i, x)` |

                ### Interview angle
                *"I call `setCount(count + 1)` and log `count` - why is it the old value?"* State is a snapshot per
                render; the setter schedules the next render. Use the updater form when the next value depends on the
                previous one, and never mutate - React detects changes by reference.
            """),
            "key_points": [
                "`const [v, setV] = useState(init)` - hooks only at the top level",
                "State is a snapshot: the variable never changes inside one render",
                "Use `setX(prev => ...)` when the next value depends on the previous",
                "`onClick={fn}` passes a function; `onClick={fn()}` calls it during render",
                "Controlled input = `value` + `onChange`; initialise strings with `''`",
                "Lift shared state to the parent; derive filtered lists, do not store them",
                "Never mutate state: spread, `filter`, `map`, `toSorted`",
            ],
            "resources": [
                {"title": "React docs - State: A Component's Memory", "url": "https://react.dev/learn/state-a-components-memory", "kind": "docs"},
                {"title": "React docs - State as a Snapshot", "url": "https://react.dev/learn/state-as-a-snapshot", "kind": "docs"},
                {"title": "React docs - Queueing a Series of State Updates", "url": "https://react.dev/learn/queueing-a-series-of-state-updates", "kind": "docs"},
                {"title": "React docs - <input> (controlled inputs)", "url": "https://react.dev/reference/react-dom/components/input", "kind": "docs"},
                {"title": "React docs - Updating Arrays in State", "url": "https://react.dev/learn/updating-arrays-in-state", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn useState In 15 Minutes - React Hooks Explained", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=O6P86uwfdR0", "watch": "Whole video - pay attention to the function form of the setter."},
                {"title": "10 React Hooks Explained // Plus Build your own from Scratch", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=TNhaISOUy6Q", "watch": "Only the useState part (first ~2 minutes); the rest comes later in the program."},
            ],
            "practice_md": md("""
                In `frontend/src/App.tsx` (temporarily) add a counter button that calls `setCount(count + 1)` three
                times per click. Watch it go up by 1, then switch to the updater form and watch it go up by 3. Then
                add a "Clear saved" button that empties a `saved` array - without mutating it. Remove the experiment
                before you start the mission.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "DSA 3: sliding window",
            "minutes": 20,
            "why_md": md("""
                "Longest / shortest / best **contiguous** run" is one of the most common interview families, and the
                sliding window turns its O(n·k) or O(n²) brute force into O(n). The same idea powers StackScout's
                rolling 7-day skill-demand trends - streamed with a generator, like today's mission.
            """),
            "body_md": md("""
                ### 1. Spot the pattern
                The input is a sequence (array, string, stream) and the question asks about a **contiguous** subarray
                or substring: maximum sum of size k, longest substring with some property, shortest run reaching a
                target. Brute force re-scans the overlap between neighbouring windows; the sliding window keeps a
                running summary of `[left, right]` and updates it in O(1) per step.

                ### 2. Fixed-size window: maximum sum of k consecutive numbers
                ```python
                def max_sum_k(nums: list[int], k: int) -> int:
                    if not 0 < k <= len(nums):
                        raise ValueError("need 1 <= k <= len(nums)")
                    window = sum(nums[:k])
                    best = window
                    for right in range(k, len(nums)):
                        window += nums[right] - nums[right - k]   # add the newcomer, drop the leaver
                        best = max(best, window)
                    return best

                print(max_sum_k([2, 1, 5, 1, 3, 2], 3))   # 9  (5 + 1 + 3)
                ```
                O(n) time, O(1) extra space - versus O(n·k) for summing every window from scratch.

                ### 3. Variable-size window: longest substring without repeating characters
                LeetCode 3. Grow `right` every step; shrink `left` only while the window is invalid.
                ```python
                def longest_unique(s: str) -> int:
                    seen: set[str] = set()
                    left = best = 0
                    for right, ch in enumerate(s):
                        while ch in seen:            # window would contain ch twice -> shrink
                            seen.remove(s[left])
                            left += 1
                        seen.add(ch)
                        best = max(best, right - left + 1)
                    return best

                print(longest_unique("abcabcbb"), longest_unique("pwwkew"), longest_unique(""))   # 3 3 0
                ```
                Trace for `"pwwkew"`: `p`, `pw` (2), second `w` forces left past both earlier characters -> `w`,
                then `wk`, `wke` (3), and the final `e` shrinks to `ke`. Best = 3.

                The `while` inside the `for` looks O(n²), but each index enters the window once and leaves at most
                once - **amortised O(n)**. Say exactly that in interviews. A faster variant stores the last index of
                each character in a dict and jumps `left = last[ch] + 1` (only if that is inside the window).

                ### 4. The template
                ```text
                left = 0
                for right, x in enumerate(items):
                    add x to the window state (sum, counts, set)
                    while the window is invalid:
                        remove items[left] from the state; left += 1
                    update the answer using the window [left, right]
                ```
                For "shortest window that reaches a target", update the answer **inside** the `while` (the window is
                valid there) and shrink to find a smaller one.

                ### 5. When it does not work
                | Situation | Why the window fails | Use instead |
                |---|---|---|
                | Sum problems with **negative** numbers | shrinking no longer lowers the sum monotonically | prefix sums + hashmap (LeetCode 560) |
                | Non-contiguous picks (subsequences) | a window is contiguous by definition | DP / sorting |
                | "Any pair" questions | not a range | hashing (day 2) or two pointers (day 7) |

                ### 6. Windows over a stream (StackScout)
                The dashboard will show a rolling 7-day average of how often each skill is requested. With a `deque`
                and a generator it works on an endless stream:
                ```python
                from collections import deque
                from collections.abc import Iterable, Iterator

                def rolling_mean(values: Iterable[float], k: int) -> Iterator[float]:
                    window: deque[float] = deque(maxlen=k)   # appending to a full deque drops the oldest
                    total = 0.0
                    for v in values:
                        if len(window) == k:
                            total -= window[0]               # the value about to be dropped
                        window.append(v)
                        total += v
                        if len(window) == k:
                            yield total / k

                print(list(rolling_mean([1, 2, 3, 4], 2)))   # [1.5, 2.5, 3.5]
                ```

                ### Interview angle
                State the brute force and its cost first, then: "the windows overlap, so I keep a running state and
                move two pointers forward - each element is added and removed once, O(n) time, O(k) or O(alphabet)
                space." Edge cases to mention: empty input, k larger than n, all characters equal.
            """),
            "key_points": [
                "Contiguous + longest/shortest/max -> think sliding window",
                "Fixed window: add the newcomer, subtract the leaver",
                "Variable window: grow right every step, shrink left while invalid",
                "Nested while is still amortised O(n): each index enters and leaves once",
                "Negative numbers break sum windows - use prefix sums",
                "`deque(maxlen=k)` gives a window over a stream",
            ],
            "resources": [
                {"title": "LeetCode 3 - Longest Substring Without Repeating Characters", "url": "https://leetcode.com/problems/longest-substring-without-repeating-characters/", "kind": "practice"},
                {"title": "LeetCode 643 - Maximum Average Subarray I", "url": "https://leetcode.com/problems/maximum-average-subarray-i/", "kind": "practice"},
                {"title": "LeetCode 209 - Minimum Size Subarray Sum", "url": "https://leetcode.com/problems/minimum-size-subarray-sum/", "kind": "practice"},
                {"title": "NeetCode roadmap (Sliding Window section)", "url": "https://neetcode.io/roadmap", "kind": "practice"},
                {"title": "Python docs - collections.deque", "url": "https://docs.python.org/3/library/collections.html#collections.deque", "kind": "docs"},
            ],
            "videos": [
                {"title": "Longest Substring Without Repeating Characters - Leetcode 3 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=wiGpQwVHdE0", "watch": "Whole video - try the problem yourself first."},
                {"title": "YouTube search: sliding window technique explained", "channel": "YouTube search", "url": "https://www.youtube.com/results?search_query=sliding+window+technique+algorithm+explained", "watch": "Pick one 10-15 minute overview of fixed vs variable windows."},
            ],
            "practice_md": md("""
                Solve LeetCode 643 (fixed window) and LeetCode 3 (variable window) without looking at the lesson code.
                Say the complexity out loud for each, then write `max_sum_k` with a brute force too and compare both
                on `list(range(100_000))` with `k = 1000` using `time.perf_counter()`.
            """),
        },
    ],
    "mission": {
        "title": "Streaming JSONL + SkillFilter",
        "goal_md": md("""
            Real ingestion starts on day 10 and will produce far more posts than `jobs.json` holds. Today StackScout
            learns to **stream**: `iter_jobs()` reads a JSON Lines file one record at a time and `batched()` groups any
            stream into fixed-size lists for bulk work. On the frontend you add the first interactive piece - a
            controlled `SkillFilter` whose state lives in `App` and narrows the job list as you type.
        """),
        "steps": [
            {"title": "Make a JSONL sample", "detail_md": md("""
                From `backend/` with the venv active, convert the sample list into JSON Lines (one object per line):
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -c "import json, pathlib; src = pathlib.Path('../data/samples/jobs.json'); jobs = json.loads(src.read_text(encoding='utf-8')); src.with_suffix('.jsonl').write_text(''.join(json.dumps(j, ensure_ascii=False) + '\\n' for j in jobs), encoding='utf-8')"
                ```
                Open `data/samples/jobs.jsonl` in VS Code: one job per line. On Windows `write_text` writes `\\r\\n`
                line endings - a free test that your reader handles them. (`data/samples/` is committed; only
                top-level `data/*.jsonl` is git-ignored.)
            """)},
            {"title": "Write iter_jobs()", "detail_md": md("""
                Create `backend/stackscout/stream.py`:
                ```python
                import json
                from collections.abc import Iterable, Iterator
                from itertools import islice
                from pathlib import Path
                from typing import Any

                def iter_jobs(path: str | Path) -> Iterator[dict[str, Any]]:
                    \"\"\"Yield one dict per non-blank line of a .jsonl file, lazily.\"\"\"
                    ...
                ```
                Open with `encoding="utf-8"`, loop with `enumerate(fh, start=1)`, skip lines where `not line.strip()`
                (they still count for numbering) and `yield` each parsed record. The tricky part: `json.loads` raises
                `json.JSONDecodeError` saying *"line 1 column 2"* - line 1 **of that string**, not of the file. Catch
                it and raise `ValueError(f"{path}: invalid JSON on line {lineno}: {exc.msg}") from exc`
                (`JSONDecodeError` is itself a `ValueError` subclass, so callers can catch either).
            """)},
            {"title": "Write batched()", "detail_md": md("""
                ```python
                def batched(iterable: Iterable[Any], size: int) -> Iterator[list[Any]]:
                    \"\"\"Yield lists of up to size items; the last batch may be shorter.\"\"\"
                    ...
                ```
                Rules: lists, not tuples (that is the difference from `itertools.batched`); `size < 1` raises
                `ValueError`; it must stay lazy - Forge feeds it an endless generator, so never call `list(iterable)`.
                Hint: take one iterator with `it = iter(iterable)` and loop on `while batch := list(islice(it, size)):`.
                Bonus point: make the `ValueError` fire at call time (lesson 1, gotcha 2).
            """)},
            {"title": "Try the pipeline", "detail_md": md("""
                ```powershell
                python -c "from stackscout.stream import iter_jobs, batched; [print([j['id'] for j in b]) for b in batched(iter_jobs('../data/samples/jobs.jsonl'), 2)]"
                ```
                Expect lists of two ids, the last possibly one. Then add a line `{broken` to a copy of the file in
                `scratch/` and check the error names the right line number.
            """)},
            {"title": "Test it yourself", "detail_md": md("""
                Create `backend/tests/test_stream.py` with at least three tests using pytest's `tmp_path` fixture:
                ```python
                def test_skips_blank_lines(tmp_path):
                    path = tmp_path / "jobs.jsonl"
                    path.write_text('{"id": "a"}\\n\\n{"id": "b"}\\n', encoding="utf-8")
                    assert [j["id"] for j in iter_jobs(path)] == ["a", "b"]
                ```
                Cover the bad-line error (`pytest.raises(ValueError, match="line 3")`) and a short last batch. Run
                `python -m pytest -q tests` - all your tests from day 5 on must stay green.
            """)},
            {"title": "Build SkillFilter", "detail_md": md("""
                Create `frontend/src/components/SkillFilter.tsx`:
                ```tsx
                type SkillFilterProps = { value: string; onChange: (value: string) => void }

                export default function SkillFilter({ value, onChange }: SkillFilterProps) {
                  return <input /* aria-label, type="search", placeholder, value, onChange */ />
                }
                ```
                It owns **no state** - no `useState` here. The accessible name must be exactly `Filter by skill`
                (`aria-label`), `value` comes from props, and the tricky line is the change handler: call `onChange`
                with the **text** (`e.target.value`), not with the event.
            """)},
            {"title": "Lift the state into App.tsx", "detail_md": md("""
                In `App.tsx` hold the filter text with `useState('')` and render
                `<SkillFilter value={skill} onChange={setSkill} />` above your hard-coded jobs. Compute the visible jobs
                during render (no extra state):
                ```tsx
                const needle = skill.trim().toLowerCase()
                const visible = jobs.filter((job) => job.skills.some((s) => s.toLowerCase().includes(needle)))
                ```
                Also replace day 6's `console.log` on Save with a `saved` array in state, added with an **updater
                function** and without duplicates, and show the count in the header. Day 9 moves the filtering into
                a `JobList` component.
            """)},
            {"title": "Run the checks", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm run build          # type-check + build must pass
                npm run dev            # type "py" in the filter and watch the list shrink
                ```
                Then press **Run checks** on the Build page: Forge runs its day-08 pytest suite on `stream.py` and its
                `SkillFilter.test.tsx` with Vitest.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git status
                git add backend/stackscout/stream.py backend/tests/test_stream.py data/samples/jobs.jsonl frontend/src
                git commit -m "feat(stream,web): streaming JSONL reader + controlled SkillFilter (day 8)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/stream.py`**
            - `iter_jobs(path) -> Iterator[dict]` - a **generator** (accepts `str` or `pathlib.Path`) that opens a
              `.jsonl` file with `encoding="utf-8"` and yields one `dict` per non-blank line (blank and
              whitespace-only lines are skipped; `\\r\\n` endings work; no final newline is fine). It parses one line at
              a time: records before a bad line are still yielded. On invalid JSON it raises `ValueError` whose
              message contains the **1-based file line number** (e.g. `line 3`; blank lines count).
            - `batched(iterable, size: int) -> Iterator[list]` - yields **lists** of up to `size` items in order
              (the last batch may be shorter; an empty input yields nothing); `size < 1` raises `ValueError`. It is
              lazy: building the first batch of 2 pulls at most 3 items from the source.
              `list(batched(range(7), 3)) == [[0, 1, 2], [3, 4, 5], [6]]`.

            **`frontend/src/components/SkillFilter.tsx`** - default export
            `SkillFilter({ value, onChange }: { value: string; onChange: (v: string) => void })` rendering an
            `<input>` with `aria-label="Filter by skill"` whose value is `value` (controlled - no internal state) and
            that calls `onChange` with the new text (a string, not the event) on every change.

            **`backend/tests/test_stream.py`** - your own tests; `python -m pytest -q tests` passes in `backend/`.
            **`data/samples/jobs.jsonl`** - the sample jobs as JSON Lines.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "stream.py, your tests, jobs.jsonl and SkillFilter.tsx exist", "required": True,
             "paths": ["backend/stackscout/stream.py", "backend/tests/test_stream.py", "data/samples/jobs.jsonl", "frontend/src/components/SkillFilter.tsx"]},
            {"id": "tests", "type": "pytest", "suite": "day-08", "label": "Forge day-08 tests pass (stream)", "required": True},
            {"id": "vitest", "type": "vitest", "suite": "day-08", "label": "Forge day-08 SkillFilter tests pass (vitest)", "required": True},
            {"id": "own-tests", "type": "command", "cmd": "python -m pytest -q tests", "cwd": "backend", "label": "Your own backend tests pass", "required": True},
            {"id": "app-uses-filter", "type": "grep", "path": "frontend/src/App.tsx", "pattern": "<SkillFilter\\b", "label": "App.tsx renders SkillFilter", "required": True},
            {"id": "build", "type": "command", "cmd": "npm run build", "cwd": "frontend", "label": "Frontend type-checks and builds (npm run build)", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add a `stream` sub-command to the CLI: `python -m stackscout stream --jobs ../data/samples/jobs.jsonl --batch 2` prints one line per batch with the ids.",
            "Write `iter_jsonl_many(paths)` with `itertools.chain.from_iterable` that streams several files as one.",
            "Add a 'Remote only' controlled checkbox next to SkillFilter and combine both filters in App.",
            "Solve LeetCode 76 (Minimum Window Substring) - the hardest classic sliding-window problem.",
        ],
        "commit_message": "feat(stream,web): streaming JSONL reader + controlled SkillFilter (day 8)",
        "demo_md": md("""
            From `backend/` with the venv active:
            ```text
            > python -c "from stackscout.stream import iter_jobs, batched; print([[j['id'] for j in b] for b in batched(iter_jobs('../data/samples/jobs.jsonl'), 3)][0])"
            ['job-001', 'job-002', 'job-003']
            ```
            In the browser (`npm run dev`): typing `fast` into **Filter by skill** leaves only the FastAPI jobs, and
            the header's saved count goes up once per job however often you press Save.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d08-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Given\n\n```python\ndef gen():\n    yield 1\n```\n\nwhat does calling `gen()` return?",
                     "options": ["The integer 1", "A generator object - the body has not run yet", "The list [1]", "None"], "answer": 1,
                     "explain_md": "A function containing `yield` always returns a generator object. Its body starts running only on the first `next()`, which then returns 1."},
                    {"id": "d08-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "Which `itertools` function lazily takes the first `n` items of any iterable?",
                     "options": ["islice", "chain", "groupby", "accumulate"], "answer": 0,
                     "explain_md": "`islice(iterable, n)` yields at most n items and reads nothing more. `chain` concatenates iterables, `groupby` groups consecutive equal keys, `accumulate` yields running totals."},
                    {"id": "d08-e3", "type": "fill", "topic": "python",
                     "prompt_md": "Which exception does `next(it)` raise when the iterator `it` has no more items?",
                     "answers": ["StopIteration"], "match": "ci",
                     "explain_md": "`StopIteration` is how every iterator signals the end; `for` loops catch it for you. `next(it, default)` returns the default instead of raising."},
                    {"id": "d08-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "`saved` is a `string[]` held in state. Which line correctly adds `id` to it?",
                     "options": ["saved.push(id)", "setSaved(saved.push(id))", "setSaved([...saved, id])", "saved[saved.length] = id; setSaved(saved)"], "answer": 2,
                     "explain_md": "State must be replaced, not mutated. The spread creates a new array, so React sees a new reference and re-renders. `push` mutates (and returns the new length, not the array); setting the same mutated array is ignored because `Object.is(old, new)` is true."},
                    {"id": "d08-e5", "type": "mcq", "topic": "react",
                     "prompt_md": "What makes an `<input>` a **controlled** input in React?",
                     "options": ["It has a `defaultValue`", "Its `value` comes from state or props and `onChange` updates that state", "It is inside a `<form>`", "It has an `id` and a `<label>`"], "answer": 1,
                     "explain_md": "Controlled means React owns the value: `value={state}` plus an `onChange` that sets the state. `defaultValue` is the uncontrolled pattern - the DOM owns the value after the first render."},
                    {"id": "d08-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "What is the time complexity of finding the maximum sum of any `k` consecutive numbers in an array of `n` numbers with a sliding window?",
                     "options": ["O(n · k)", "O(n)", "O(n log n)", "O(k)"], "answer": 1,
                     "explain_md": "Each step adds the newcomer and subtracts the leaver - O(1) work per element, O(n) overall. Re-summing every window from scratch would be O(n · k)."},
                    {"id": "d08-e7", "type": "mcq", "topic": "mission",
                     "prompt_md": "In today's mission, where does the filter text state live?",
                     "options": ["In `SkillFilter`, with `useState`", "In `App`, passed to `SkillFilter` as `value` and `onChange`", "In the DOM input, read with a ref", "In a module-level variable in `SkillFilter.tsx`"], "answer": 1,
                     "explain_md": "`SkillFilter` is a controlled component with no state of its own. `App` owns the text because it also needs it to filter the jobs - that is lifting state up."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d08-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ngen = (n * n for n in range(4))\nprint(sum(gen), sum(gen))\n```",
                     "answers": ["14 0"],
                     "explain_md": "The first `sum` consumes the generator: 0 + 1 + 4 + 9 = 14. A generator is single-use, so the second `sum` sees no items and returns 0. A list comprehension would print `14 14`."},
                    {"id": "d08-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nfrom itertools import groupby\nskills = [\"py\", \"py\", \"js\", \"py\"]\nprint([(k, len(list(g))) for k, g in groupby(skills)])\n```",
                     "answers": ["[('py', 2), ('js', 1), ('py', 1)]"],
                     "explain_md": "`groupby` only groups **consecutive** equal items, so the last `py` starts a new group. Sort first (`groupby(sorted(skills))`) to get one group per key, or use `Counter` for counts."},
                    {"id": "d08-m3", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ndef gen():\n    print(\"start\")\n    yield 1\n    print(\"end\")\n\ng = gen()\nprint(\"created\")\nprint(next(g))\n```",
                     "answers": ["created\nstart\n1"],
                     "explain_md": "Calling `gen()` runs nothing. The first `next(g)` runs the body up to the first `yield` (printing `start`) and returns 1. `end` would only print on the next `next(g)`, which then raises StopIteration."},
                    {"id": "d08-m4", "type": "mcq", "topic": "react",
                     "prompt_md": "`count` is `0`. After this click handler runs, what is `count` on the next render?\n\n```tsx\nfunction handleClick() {\n  setCount(count + 1)\n  setCount(count + 1)\n  setCount((c) => c + 1)\n}\n```",
                     "options": ["1", "2", "3", "0"], "answer": 1,
                     "explain_md": "`count` is the snapshot 0 in this render, so the first two calls both queue \"set to 1\". The updater then receives the queued value 1 and returns 2. Only updater functions see the previous queued state."},
                    {"id": "d08-m5", "type": "mcq", "topic": "react",
                     "prompt_md": "Clicking Save logs the right ids, but the saved count on screen never changes. Why?\n\n```tsx\nconst [saved, setSaved] = useState<string[]>([])\nconst save = (id: string) => {\n  saved.push(id)\n  setSaved(saved)\n}\n```",
                     "options": ["`useState` cannot hold arrays", "The same array object is passed back, so React sees no change and skips the re-render", "`setSaved` is asynchronous and needs `await`", "The component needs a `key` prop"], "answer": 1,
                     "explain_md": "React compares state with `Object.is`. `push` mutated the existing array, and passing that same reference means \"nothing changed\". Use `setSaved((ids) => [...ids, id])`."},
                    {"id": "d08-m6", "type": "output", "topic": "stack",
                     "prompt_md": "What does this print?\n\n```python\nnums = [4, 2, 1, 7, 8, 1, 2, 8, 1, 0]\nk = 3\nwindow = sum(nums[:k])\nbest = window\nfor r in range(k, len(nums)):\n    window += nums[r] - nums[r - k]\n    best = max(best, window)\nprint(best)\n```",
                     "answers": ["16"],
                     "explain_md": "Window sums of size 3: 7, 10, 16, 16, 11, 11, 11, 9. The maximum is 16 (`1 + 7 + 8` and `7 + 8 + 1`). Each step adds `nums[r]` and drops `nums[r - k]`."},
                    {"id": "d08-m7", "type": "mcq", "topic": "mission",
                     "prompt_md": "Line 3 of `jobs.jsonl` is `{broken`. `json.loads(line)` raises `JSONDecodeError: Expecting property name enclosed in double quotes: line 1 column 2 (char 1)`. Why must `iter_jobs` add its own line number?",
                     "options": ["It does not - the JSONDecodeError message already says which line is wrong", "json.loads only sees one line's text, so its 'line 1' is relative to that string, not the file", "JSONDecodeError is not a ValueError, so it must be converted", "Line numbers are only available in binary mode"], "answer": 1,
                     "explain_md": "Each call to `json.loads` gets a single line, so its position is always line 1 of that string. Only the loop knows the file line (`enumerate(fh, start=1)`). `JSONDecodeError` *is* a `ValueError` subclass - re-raising adds context, not a new type."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d08-h1", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Implement `min_subarray_len(target, nums)`: the length of the **shortest contiguous** subarray of
                        `nums` (all positive integers) whose sum is `>= target`, or `0` if there is none. Aim for O(n)
                        with a sliding window.

                        `min_subarray_len(7, [2, 3, 1, 2, 4, 3])` → `2` (`[4, 3]`), `min_subarray_len(11, [1, 1, 1])` → `0`.
                     """),
                     "starter": "def min_subarray_len(target: int, nums: list[int]) -> int:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "example", "code": "assert min_subarray_len(7, [2, 3, 1, 2, 4, 3]) == 2"},
                         {"name": "single element is enough", "code": "assert min_subarray_len(4, [1, 4, 4]) == 1"},
                         {"name": "no answer", "code": "assert min_subarray_len(11, [1, 1, 1, 1, 1, 1, 1, 1]) == 0"},
                         {"name": "whole array", "code": "assert min_subarray_len(15, [1, 2, 3, 4, 5]) == 5"},
                         {"name": "empty input", "code": "assert min_subarray_len(1, []) == 0"},
                         {"name": "large input in O(n)", "code": "assert min_subarray_len(30_000, [1] * 60_000) == 30_000"},
                     ],
                     "solution": "def min_subarray_len(target: int, nums: list[int]) -> int:\n    left = total = 0\n    best = len(nums) + 1\n    for right, x in enumerate(nums):\n        total += x\n        while total >= target:\n            best = min(best, right - left + 1)\n            total -= nums[left]\n            left += 1\n    return best if best <= len(nums) else 0\n",
                     "explain_md": "Grow the window to the right; as soon as the sum reaches the target the window is valid, so record its length and shrink from the left to look for a shorter one. Each index is added and removed once - amortised O(n). It works because all numbers are positive: removing an element always lowers the sum. The brute force over all pairs is O(n²) and times out on the large test."},
                    {"id": "d08-h2", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement `windows(iterable, n)` returning an iterator of **tuples** of `n` consecutive items
                        (a sliding window). It must be lazy - it works on endless iterators - and `n < 1` must raise
                        `ValueError` **immediately when `windows` is called**, not on the first `next()`.

                        `list(windows([1, 2, 3, 4], 2))` → `[(1, 2), (2, 3), (3, 4)]`; `list(windows("ab", 3))` → `[]`.
                     """),
                     "starter": "def windows(iterable, n):\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "pairs", "code": "assert list(windows([1, 2, 3, 4], 2)) == [(1, 2), (2, 3), (3, 4)]"},
                         {"name": "shorter than n", "code": "assert list(windows('ab', 3)) == []"},
                         {"name": "n equals 1", "code": "assert list(windows('xyz', 1)) == [('x',), ('y',), ('z',)]"},
                         {"name": "lazy on an endless iterator", "code": "from itertools import count, islice\nassert list(islice(windows(count(), 3), 2)) == [(0, 1, 2), (1, 2, 3)]"},
                         {"name": "n < 1 raises at call time", "code": "try:\n    windows([1, 2], 0)\nexcept ValueError:\n    pass\nelse:\n    raise AssertionError('windows([1, 2], 0) must raise ValueError immediately')"},
                     ],
                     "solution": "from collections import deque\n\n\ndef windows(iterable, n):\n    if n < 1:\n        raise ValueError(f'n must be >= 1, got {n}')\n    return _windows(iter(iterable), n)\n\n\ndef _windows(it, n):\n    window = deque(maxlen=n)\n    for item in it:\n        window.append(item)\n        if len(window) == n:\n            yield tuple(window)\n",
                     "explain_md": "If `windows` itself contained `yield`, the `n < 1` check would only run on the first `next()`. Validating in a plain function and returning an inner generator makes the error immediate while keeping the work lazy. `deque(maxlen=n)` drops the oldest item on each append, so every step is O(n) for the tuple copy and memory stays O(n) even on an endless stream."},
                    {"id": "d08-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        StackScout's Save button toggles a job in the saved list. Write a pure function
                        `toggleSaved(saved, id)` for `setSaved((ids) => toggleSaved(ids, id))`: it returns a **new** array
                        with `id` appended if it was absent, or removed if it was present. It must never mutate `saved`.

                        `toggleSaved(["a"], "b")` → `["a", "b"]`, `toggleSaved(["a", "b"], "a")` → `["b"]`.
                     """),
                     "starter": "function toggleSaved(saved, id) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "adds a missing id", "code": "assert.deepStrictEqual(toggleSaved(['a'], 'b'), ['a', 'b'])"},
                         {"name": "removes a present id", "code": "assert.deepStrictEqual(toggleSaved(['a', 'b'], 'a'), ['b'])"},
                         {"name": "does not mutate when adding", "code": "const s = ['a']\nconst out = toggleSaved(s, 'b')\nassert.deepStrictEqual(s, ['a'])\nassert.strictEqual(out === s, false)"},
                         {"name": "does not mutate when removing", "code": "const s = ['a', 'b']\ntoggleSaved(s, 'b')\nassert.deepStrictEqual(s, ['a', 'b'])"},
                         {"name": "works on an empty list", "code": "assert.deepStrictEqual(toggleSaved([], 'x'), ['x'])"},
                     ],
                     "solution": "function toggleSaved(saved, id) {\n  return saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];\n}\n",
                     "explain_md": "`filter` and the spread both return new arrays, so React sees a new reference and the caller's array is untouched. A version using `push` or `splice` passes the value checks but fails the mutation tests - and in React it would silently skip re-renders."},
                    {"id": "d08-h4", "type": "mcq", "topic": "mission",
                     "prompt_md": "A nightly ingestion job does `records = [json.loads(l) for l in open(path, encoding='utf-8').readlines()]` on a 6 GB `jobs.jsonl` and then inserts `records` into the database 500 at a time. The container is OOM-killed. Which change keeps memory roughly constant?",
                     "options": [
                         "Replace `readlines()` with `read().splitlines()`",
                         "Iterate the file object in a generator (`iter_jobs`) and insert `batched(iter_jobs(path), 500)` batch by batch",
                         "Convert the list comprehension into `list(json.loads(l) for l in open(path))`",
                         "Give the container more memory and keep the code",
                     ], "answer": 1,
                     "explain_md": "Only a fully lazy pipeline keeps memory flat: the file object yields one line at a time, the generator parses one record at a time, and `batched` holds at most 500 records. `read().splitlines()` and `list(...)` still materialise everything; more memory just moves the cliff."},
                    {"id": "d08-h5", "type": "mcq", "topic": "python",
                     "prompt_md": "What happens when this runs?\n\n```python\ndef chunks(items, size):\n    if size < 1:\n        raise ValueError(\"size must be >= 1\")\n    for i in range(0, len(items), size):\n        yield items[i:i + size]\n\nc = chunks([1, 2, 3], 0)\nprint(\"ok\")\n```",
                     "options": [
                         "ValueError is raised before `ok` is printed",
                         "`ok` is printed; the ValueError is raised only when `c` is first iterated",
                         "`ok` is printed and iterating `c` loops forever",
                         "A SyntaxError: a generator cannot raise exceptions",
                     ], "answer": 1,
                     "explain_md": "Because the function contains `yield`, calling it only creates a generator - the size check has not run yet, so `ok` prints. The ValueError appears on the first `next(c)`, far from the bad call. Validate in a plain wrapper function that returns the generator to fail fast."},
                ],
            },
        ],
    },
})
