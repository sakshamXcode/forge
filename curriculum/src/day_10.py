"""Day 10 - Real data: HTTP clients & useEffect."""
from _build import md, write_day

write_day({
    "day": 10,
    "week": 2,
    "phase": 1,
    "kind": "learn",
    "title": "Real data: HTTP clients & useEffect",
    "tagline": "Sample files are over - fetch what companies posted this month, and survive the network doing it.",
    "summary_md": md("""
        Today StackScout leaves its fixtures behind. You learn context managers and `httpx` (timeouts, status
        checks, query parameters), what React effects are really for, and how to consume somebody else's API
        without hammering it or trusting it blindly.
        **Ship:** `backend/stackscout/ingest/hn.py`, which turns the latest Hacker News "Who is hiring?" thread
        into JSON Lines, and a `useJobs` hook that gives `App.tsx` honest loading, error and data states.
    """),
    "minutes": {"learn": 75, "build": 85, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Context managers, httpx & calling real APIs",
            "minutes": 30,
            "why_md": md("""
                Every startup backend is glue between APIs: job boards, payment providers, LLMs. The code that
                separates a demo from production is small - a timeout, a status check, a connection that always gets
                closed. Today's `fetch_thread()` needs all three, and `clean_html()` turns what comes back into text
                your day 2 and day 9 extractors can read.
            """),
            "body_md": md(r'''
                ### 1. `with` means guaranteed cleanup
                `with` calls `__enter__` on the way in and `__exit__` on the way out - after a normal end, a `return`
                or an exception.
                ```python
                import time

                class Timer:
                    def __enter__(self):
                        self.start = time.perf_counter()
                        return self                       # this is what `as t` receives
                    def __exit__(self, exc_type, exc, tb):
                        self.seconds = time.perf_counter() - self.start
                        return False                      # True would swallow the exception

                with Timer() as t:
                    sum(range(1_000_000))
                print(f"{t.seconds:.3f}s")
                ```

                ### 2. contextlib: the short way
                A generator with exactly one `yield` becomes a context manager. Code before `yield` is the enter part,
                code after it the exit part.
                ```python
                from contextlib import contextmanager, suppress

                @contextmanager
                def step(name: str):
                    print(f"start {name}")
                    try:
                        yield name.upper()
                    finally:                              # without it, an error in the block skips the cleanup
                        print(f"end {name}")

                with suppress(ValueError):                # ignores exactly this error type
                    with step("parse") as label:
                        print(label)
                        int("x")                          # raises
                # start parse / PARSE / end parse
                ```

                ### 3. httpx.Client
                ```python
                import httpx

                with httpx.Client(base_url="https://hn.algolia.com/api/v1", timeout=10) as client:
                    response = client.get("/search_by_date", params={
                        "tags": "story,author_whoishiring", "hitsPerPage": 4,
                    })
                    response.raise_for_status()
                    for hit in response.json()["hits"]:
                        print(hit["objectID"], hit["title"])
                ```
                - A `Client` keeps connections open between requests, so ten calls to one host pay for one TLS
                  handshake. `httpx.get(...)` opens and closes a connection every time. Leaving the `with` block
                  closes the pool.
                - `params=` does the URL encoding: `{"q": "c++ & go"}` becomes `q=c%2B%2B+%26+go`. Never build query
                  strings with f-strings.

                **Timeouts.** httpx gives up after 5 seconds by default; the older `requests` library waits forever
                unless you pass `timeout=`. The number applies to each phase (connect, read, write, pool), and *read*
                is the longest silence between two chunks. A server that drips one byte every 2 seconds never
                triggers `timeout=5`. Tune phases with `httpx.Timeout(10, connect=3)`.

                ### 4. Two families of failure
                | What happened | What httpx does |
                |---|---|
                | No answer: DNS, refused connection, timeout | `client.get()` raises a subclass of `httpx.RequestError` |
                | An answer with a bad status: 404, 500 | **nothing**, until you call `raise_for_status()`, which raises `httpx.HTTPStatusError` |

                Both inherit from `httpx.HTTPError`, so one `except` covers them:
                ```python
                try:
                    data = client.get("/items/1").raise_for_status().json()   # it returns the response
                except httpx.HTTPStatusError as exc:
                    print("server said", exc.response.status_code)
                except httpx.RequestError as exc:
                    print("no answer from", exc.request.url)
                ```
                `raise_for_status()` raises for redirects too, because httpx does not follow them unless you pass
                `follow_redirects=True`. Skipping the check is the classic bug: `/items/0` answers 404 with
                `{"error": "Not Found", "status": 404}`, which parses fine and then looks like a thread without jobs.

                ### 5. HTML fragments to text
                HN comments are HTML: `<p>` between paragraphs, `<a>`, `<i>`, `<pre>`, and escaped characters such as
                `&#x27;` and `&#x2F;`. **Strip tags first, unescape second:**
                ```python
                import html, re

                raw = "List&lt;str&gt; &amp; <b>dicts</b>"
                print(html.unescape(re.sub(r"<[^>]+>", "", raw)))   # List<str> & dicts
                print(re.sub(r"<[^>]+>", "", html.unescape(raw)))   # List & dicts   <- text lost
                ```
                In the wrong order, text that only *looks* like a tag is deleted. A regex is fine here because HN
                produces a handful of simple tags. Parse whole web pages with a real parser (Beautiful Soup), and
                never use a regex to make untrusted HTML safe to render.

                ### 6. Test without the network
                ```python
                def handler(request: httpx.Request) -> httpx.Response:
                    return httpx.Response(200, json={"id": 1, "children": []})

                fake = httpx.Client(transport=httpx.MockTransport(handler))
                print(fake.get("https://hn.algolia.com/api/v1/items/1").json())   # {'id': 1, 'children': []}
                ```
                This only works if your function **receives** its client: `fetch_thread(story_id, client)`. Passing
                dependencies in, instead of creating them inside, is dependency injection. FastAPI builds on it on
                day 19.

                ### Interview angle
                "How do you call a third-party API safely?" Reused client, explicit timeout, status check, retries
                only for errors that can pass, and tests against a fake transport. "What if `__exit__` returns
                `True`?" The exception is swallowed.
            '''),
            "key_points": [
                "`with` runs `__exit__` on success, `return` and exception alike; returning `True` swallows the exception",
                "`@contextmanager`: one `yield`, wrapped in `try/finally`",
                "One `httpx.Client` per job: pooled connections, shared timeout and headers",
                "httpx times out after 5 s by default, per phase - it is not a total deadline",
                "A 404 or 500 raises nothing until `raise_for_status()`",
                "`RequestError` = no answer, `HTTPStatusError` = bad answer, `HTTPError` = both",
                "Strip tags first, `html.unescape` second",
                "Pass the client in, so tests can use `httpx.MockTransport`",
            ],
            "resources": [
                {"title": "HTTPX - QuickStart", "url": "https://www.python-httpx.org/quickstart/", "kind": "docs"},
                {"title": "HTTPX - Timeouts", "url": "https://www.python-httpx.org/advanced/timeouts/", "kind": "docs"},
                {"title": "HTTPX - Transports (MockTransport)", "url": "https://www.python-httpx.org/advanced/transports/", "kind": "docs"},
                {"title": "contextlib - Utilities for with-statement contexts", "url": "https://docs.python.org/3/library/contextlib.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Python Tutorial: Context Managers - Efficiently Managing Resources", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=-aKFBoZpiqA", "watch": "Whole video: the class version first, then @contextmanager."},
                {"title": "Python Requests Tutorial: Request Web Pages, Download Images, POST Data, Read JSON, and More", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=tb8gHvYlCFs", "watch": "The parts on status codes, params and timeouts. It uses requests; get, params, json() and raise_for_status() work the same way in httpx."},
            ],
            "practice_md": md("""
                With `httpx` installed in the venv, write `scratch/day10.py`: open one `httpx.Client` and fetch HN items
                `1` and `0` from `https://hn.algolia.com/api/v1/items/<id>`. Print `status_code` and `json()` for both,
                and notice that the 404 raised nothing. Add `raise_for_status()` and catch `httpx.HTTPStatusError`.
                Then set `timeout=0.001` and read the name of the exception you get instead.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "useEffect & data fetching",
            "minutes": 25,
            "why_md": md("""
                `useEffect` is the hook React codebases misuse most, and fetching in an effect is where most of its bugs
                live: endless request loops, stale answers overwriting fresh ones, errors nobody sees. Libraries such as
                TanStack Query (day 19) solve this for you, but you can only debug them if you have built it once.
                Today's `useJobs` is that once.
            """),
            "body_md": md(r"""
                ### 1. What an effect is for
                Rendering must be pure: props and state in, JSX out. An **effect** runs after React has updated the
                screen and synchronises your component with something **outside** React: the network, a timer, a
                browser API.
                ```tsx
                useEffect(() => {
                  document.title = `${saved.length} saved - StackScout`
                }, [saved.length])
                ```
                Two things that are not effects: values you can compute while rendering (day 9's filtered list) and
                reactions to a click, which belong in the event handler.

                ### 2. The dependency array
                | Second argument | The effect runs |
                |---|---|
                | `[url]` | after the first render, then whenever `url` changed |
                | `[]` | after the first render only |
                | left out | after **every** render |

                List every prop, state value and function from the component that the effect reads. The array
                describes the code; it is not a way to choose when the effect fires. React compares entries with
                `Object.is`, so an object or array created during render is new every time:
                ```tsx
                const options = { limit: 20 }                        // a new object on every render
                useEffect(() => {
                  fetch('/api/jobs', { method: 'POST', body: JSON.stringify(options) })
                    .then((r) => r.json())
                    .then(setJobs)                                   // set state -> render -> new options -> effect
                }, [options])                                        // endless requests
                ```
                Create the object inside the effect, or depend on the primitive (`[limit]`).

                ### 3. Cleanup
                The function an effect returns runs before the effect runs again and when the component unmounts.
                Whatever the effect started, the cleanup stops: `clearInterval`, `removeEventListener`,
                `controller.abort()`.

                ### 4. Fetching, the complete version
                ```tsx
                import { useEffect, useState } from 'react'

                type Story = { id: number; title: string; points: number }

                export function useStory(id: number) {
                  const [story, setStory] = useState<Story | null>(null)
                  const [loading, setLoading] = useState(true)
                  const [error, setError] = useState<string | null>(null)

                  useEffect(() => {
                    const controller = new AbortController()

                    async function load() {
                      setLoading(true)
                      setError(null)
                      try {
                        const res = await fetch(`https://hn.algolia.com/api/v1/items/${id}`, { signal: controller.signal })
                        if (!res.ok) throw new Error(`HTTP ${res.status}`)   // fetch does not reject on 404/500
                        setStory((await res.json()) as Story)
                        setLoading(false)
                      } catch (err) {
                        if (controller.signal.aborted) return                // we cancelled it: not an error
                        setError(err instanceof Error ? err.message : 'Request failed')
                        setLoading(false)
                      }
                    }

                    void load()
                    return () => controller.abort()
                  }, [id])

                  return { story, loading, error }
                }
                ```
                - The effect itself is not `async`: an async function returns a Promise, and React expects a cleanup
                  function or nothing. Declare the async function inside and call it.
                - `loading` starts as `true`. If it started as `false`, the first paint would claim "no data".
                - An aborted `fetch` rejects with an `AbortError`. Without the `aborted` check, every change of `id`
                  would flash an error message.

                ### 5. The race this prevents
                ```text
                id=1 requested ........................... answer 1 arrives (slow)
                      id=2 requested ..... answer 2 arrives
                ```
                Without cleanup, answer 1 arrives last and overwrites answer 2: the screen shows the wrong story and
                nothing in the console says so. With cleanup, request 1 is cancelled the moment `id` changes.

                ### 6. StrictMode runs effects twice
                In development, `<StrictMode>` mounts every component, runs its cleanup, and runs the effect again.
                The Network tab shows two requests, the first one *(canceled)*. Production does it once. This is a
                test of your cleanup, so do not silence it by removing StrictMode or adding a "has run" ref.

                ### 7. Render all the states
                ```tsx
                if (loading) return <p role="status">Loading…</p>
                if (error) return <p role="alert">Could not load jobs: {error}</p>
                return <JobList jobs={jobs} filter={skill} />
                ```
                Order matters. Check `loading` first, or `JobList` announces "No jobs match" before the data had a
                chance to arrive.

                ### Interview angle
                "What is wrong with fetching in `useEffect`?" Nothing for one request, if you handle status, abort and
                errors. At scale you also want caching, request deduplication and retries, which is why teams use
                TanStack Query or fetch on the server.
            """),
            "key_points": [
                "Effects synchronise with systems outside React - not for derived data, not for clicks",
                "Dependencies = every reactive value the effect reads; objects created in render change every time",
                "No array: runs after every render; `[]`: once after mounting",
                "Cleanup runs before the next effect and on unmount - it must undo what the effect started",
                "Never make the effect callback `async`; define the async function inside",
                "Check `res.ok`, start with `loading = true`, ignore errors after an abort",
                "`AbortController` in the cleanup prevents slow old answers from winning",
                "StrictMode's second run (development only) tests your cleanup",
            ],
            "resources": [
                {"title": "react.dev - Synchronizing with Effects", "url": "https://react.dev/learn/synchronizing-with-effects", "kind": "docs"},
                {"title": "react.dev - useEffect (fetching data, troubleshooting)", "url": "https://react.dev/reference/react/useEffect", "kind": "docs"},
                {"title": "react.dev - You Might Not Need an Effect", "url": "https://react.dev/learn/you-might-not-need-an-effect", "kind": "docs"},
                {"title": "MDN - AbortController", "url": "https://developer.mozilla.org/en-US/docs/Web/API/AbortController", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn useEffect In 13 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=0ZJgIjIuY7U", "minutes": 13, "watch": "Whole video: dependency array and cleanup."},
                {"title": "Learn Fetch API In 6 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=cuEtnrL9-H0", "minutes": 6, "watch": "Refresher on fetch and res.ok before you write useJobs."},
            ],
            "practice_md": md("""
                In a scratch component put `const [id, setId] = useState(1)` and a "Next" button, call the lesson's
                `useStory(id)` and render its three states. Open DevTools -> Network, set throttling to a slow preset and
                click "Next" quickly five times: four requests end as *(canceled)* and only the last story appears.
                Now remove the `return () => controller.abort()` line, repeat, and watch older titles flash by.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Consuming REST APIs responsibly",
            "minutes": 20,
            "why_md": md("""
                An API you do not control can be slow, change shape, limit you or ban you. Teams lose days to scripts that
                re-download everything on each run or retry a broken request in a tight loop. The habits below - read the
                docs, cache the raw answer, back off, page carefully - are what make StackScout's nightly ingestion
                (day 31) boring, in the best sense.
            """),
            "body_md": md(r"""
                ### 1. Read the API before you code
                HN Search is public, needs no key, and is documented on one page (hn.algolia.com/api):

                | Endpoint | Returns |
                |---|---|
                | `/api/v1/search?query=...` | hits sorted by relevance |
                | `/api/v1/search_by_date?tags=...` | hits, newest first |
                | `/api/v1/items/{id}` | one item with its whole comment tree in `children` |

                Then look at real answers, because docs leave things out:
                ```bash
                curl -s "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=4" | python -m json.tool | grep -E '"(objectID|title)": "'
                ```
                Two surprises: search hits carry `objectID`, a **string**, while items carry `id`, a number. And
                `whoishiring` also posts "Who wants to be hired?" in the same minute, so "take the newest story" can pick
                the wrong thread. Filter on the title.

                ### 2. Rate limits and retries
                HN Search allows 10,000 requests per hour from one IP address. Others are stricter: GitHub gives
                anonymous callers 60. Over the limit you usually get **429 Too Many Requests**, often with a
                `Retry-After` header saying how many seconds to wait.

                | Failure | Retry? |
                |---|---|
                | Timeout, connection error, 502, 503, 504 | yes, after a pause |
                | 429 | yes, after `Retry-After` |
                | 400, 401, 403, 404, 422 | no - the same request fails the same way |

                Double the pause each time and add randomness (*exponential backoff with jitter*), so that a thousand
                clients do not all come back in the same second:
                ```python
                import random

                def backoff(attempt: int, base: float = 0.5, cap: float = 30.0) -> float:
                    return random.uniform(0, min(cap, base * 2 ** attempt))   # up to 0.5, 1, 2, 4 ... 30 s
                ```
                Retrying is safe here because GET is **idempotent** (day 3): asking twice changes nothing. A POST that
                timed out may already have been processed.

                ### 3. Cache the raw answer
                You will run your parser fifty times today, but the thread only has to be downloaded once. Save what you
                fetched, then work from the file:
                ```python
                import json, pathlib

                def load_item(item_id: int, client) -> dict:
                    path = pathlib.Path(f"../data/raw/item-{item_id}.json")
                    if path.exists():
                        return json.loads(path.read_text(encoding="utf-8"))
                    data = client.get(f"https://hn.algolia.com/api/v1/items/{item_id}").raise_for_status().json()
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(json.dumps(data), encoding="utf-8")
                    return data
                ```
                The price of every cache is staleness: this one never notices new comments until you delete the file.
                HTTP has a built-in answer. Some servers send an `ETag` (a version label); you send it back as
                `If-None-Match` and get an empty **304 Not Modified** if nothing changed. GitHub supports this, the HN
                API sends no such header - so here caching is your job.

                ### 4. Pagination
                Search answers come in pages: `page` (from 0), `hitsPerPage`, `nbPages`, `nbHits`. Loop until
                `page == nbPages`. Two traps:
                - **The ceiling.** HN Search never returns more than 1,000 hits per query, whatever `nbHits` says. For
                  more, move a window through time: `numericFilters=created_at_i<1796200000`, with the oldest
                  timestamp you have seen.
                - **Drift.** New posts arrive while you page through newest-first results. Everything shifts, and the
                  last hit of page 0 shows up again on page 1. De-duplicate by id. Cursor pagination (day 27) avoids
                  the shift.

                `items/{id}` is not paged: the December 2026 thread was one 440 kB answer with 224 posts.

                ### 5. JSON Lines, written correctly
                One JSON object per line (day 8). Newlines inside a post are safe, because `json.dumps` writes them as
                the two characters `\n`. What does bite:
                - `encoding="utf-8"` on every `open`. Without it, Python 3.12 on Windows uses a legacy code page and
                  `€90k` is garbled or crashes.
                - `ensure_ascii=False` keeps `Zürich` readable instead of `Z\u00fcrich`.
                - Read by iterating over the file, not with `text.splitlines()`: that also splits on rare characters such
                  as U+2028, which `ensure_ascii=False` leaves inside your strings.

                ### 6. It is other people's data
                About a third of the posts in that thread contain an email address. They were written for job seekers
                reading HN, not for your public repository. Raw data stays in `data/raw/`, which `.gitignore` covers.
                Identify your script with a `User-Agent`, and follow the terms of every source you add.

                ### Interview angle
                "Your nightly import gets 429s. What do you do?" Honour `Retry-After`, back off with jitter, make fewer
                calls (cache, bigger pages, only what changed), and only then ask for a higher limit.
            """),
            "key_points": [
                "Read the docs, then look at a real answer - types and duplicates surprise you",
                "Retry timeouts, 429 and 502-504 with growing, random pauses; never retry other 4xx",
                "`Retry-After` tells you how long to wait",
                "GET is idempotent, so retrying it is safe",
                "Save the raw answer, then parse from disk; every cache can go stale",
                "Pages drift while new items arrive: de-duplicate by id",
                "JSONL: utf-8, `ensure_ascii=False`, one object per line, iterate over the file",
                "Raw third-party data does not belong in Git",
            ],
            "resources": [
                {"title": "HN Search API documentation", "url": "https://hn.algolia.com/api", "kind": "docs"},
                {"title": "AWS Builders' Library - Timeouts, retries and backoff with jitter", "url": "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/", "kind": "article"},
                {"title": "MDN - HTTP caching (ETag, If-None-Match)", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching", "kind": "docs"},
                {"title": "GitHub Docs - Best practices for using the REST API", "url": "https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api", "kind": "docs"},
                {"title": "JSON Lines format", "url": "https://jsonlines.org/", "kind": "docs"},
            ],
            "videos": [
                {"title": "What Is REST API? Examples And How To Use It: Crash Course System Design #3", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=-mN3VyJuCjM", "watch": "Whole video - look for idempotency and pagination."},
                {"title": "Cache Systems Every Developer Should Know", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=dGAgxozNWFE", "watch": "The big picture: every layer where an answer can be cached."},
            ],
            "practice_md": md("""
                In Git Bash, look at GitHub's rate limit and caching from the outside:
                `curl -sI https://api.github.com/repos/python/cpython | grep -iE 'ratelimit|etag'`. Copy the `ETag` value,
                including `W/` and the quotes, and send it back:
                `curl -sI -H 'If-None-Match: <value>' https://api.github.com/repos/python/cpython | head -1`. You should
                get a `304`. Then run the first command on `https://hn.algolia.com/api/v1/items/1`: nothing is printed.
            """),
        },
    ],
    "mission": {
        "title": "Ingest real 'Who is hiring' posts",
        "goal_md": md("""
            On the first weekday of each month, hundreds of companies answer Hacker News' "Ask HN: Who is hiring?".
            Tonight StackScout reads that thread: one request, each top-level comment parsed into a job record, all of
            it saved as JSON Lines that day 8's `iter_jobs()` can stream. In the browser, a `useJobs` hook replaces the
            hard-coded array, so the app finally loads its data over HTTP.
        """),
        "steps": [
            {"title": "Install httpx and create the package", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                python -m pip install httpx
                mkdir stackscout\\ingest
                ni stackscout\\ingest\\__init__.py
                ni stackscout\\ingest\\hn.py
                ```
                `ingest/` is a package of its own because more sources follow (day 22). `httpx` is StackScout's first
                runtime dependency; day 12 records it in `pyproject.toml`.
            """)},
            {"title": "Look at the data first", "detail_md": md("""
                In Git Bash, from `backend/`, save the December 2026 thread and read three raw comments:
                ```bash
                mkdir -p ../data/raw
                curl -s "https://hn.algolia.com/api/v1/items/50716606" -o ../data/raw/item.json
                python -X utf8 -c "import json; d = json.load(open('../data/raw/item.json', encoding='utf-8')); print(len(d['children'])); [print(c['text'][:300], '\\n---') for c in d['children'][:3]]"
                ```
                The convention is `Company | Role | Location | REMOTE`, but it is only a convention: some posts put
                `ONSITE` second, and some first lines have no `|` at all. Your parser follows the contract and accepts
                that some records come out odd. An LLM does this job better in week 7.
            """)},
            {"title": "Write clean_html()", "detail_md": md(r"""
                ```python
                def clean_html(html: str) -> str:
                    # "<p>" -> "\n", other tags -> "", unescape entities, collapse runs of spaces, strip
                    ...
                ```
                - Keep exactly that order. `Use &lt;b&gt; for bold` must become `Use <b> for bold`.
                - The parameter is called `html`, so inside the function the module of the same name is hidden and
                  `html.unescape(...)` fails with `'str' object has no attribute 'unescape'`. Import the function
                  instead: `from html import unescape`.
                - Collapse spaces with `[ \t]+`, not `\s+`: the newlines must survive, because the parser needs the
                  first line.
            """)},
            {"title": "Write parse_hn_comment()", "detail_md": md("""
                ```python
                def parse_hn_comment(item: dict[str, Any]) -> dict[str, Any] | None:
                    ...
                ```
                Return `None` when `item.get("text")` is `None` or empty (deleted comments). Otherwise clean the text,
                take its **first line**, split on `|` and strip each part. Title and location default to `""` when the
                part is missing, so check the length before you index.

                `remote` is `any(...)` over the parts of that first line, ignoring case. Do not search the whole text:
                "Sorry, no remote" in the body must not count. (That is also why day 9's `is_remote()` does not fit
                here.) Check yourself against the exact dictionary in the contract below.
            """)},
            {"title": "Write fetch_thread() and save_jsonl()", "detail_md": md("""
                ```python
                def fetch_thread(story_id: int, client: httpx.Client) -> list[dict[str, Any]]: ...
                def save_jsonl(records: list[dict[str, Any]], path: str | Path) -> int: ...
                ```
                `fetch_thread` makes exactly **one** GET with the client it was given - do not create one inside, or
                Forge's tests cannot replace the network. Then `raise_for_status()`, then parse each element of
                `children`. Replies are nested one level deeper; leave them alone.

                `save_jsonl` starts with `path = Path(path)` and `path.parent.mkdir(parents=True, exist_ok=True)`, then
                writes `json.dumps(record, ensure_ascii=False)` plus a newline per record, with `encoding="utf-8"`.
            """)},
            {"title": "Fetch the latest thread for real", "detail_md": md("""
                Create `backend/stackscout/ingest/__main__.py`, which is what `python -m stackscout.ingest` runs:
                ```python
                SEARCH_URL = "https://hn.algolia.com/api/v1/search_by_date"
                RAW_DIR = Path(__file__).resolve().parents[3] / "data" / "raw"

                def latest_thread_id(client: httpx.Client) -> int:
                    # GET SEARCH_URL with params tags="story,author_whoishiring", hitsPerPage=10
                    # return int(objectID) of the first hit whose title contains "who is hiring?" (ignore case)
                    ...

                def main() -> None:
                    with httpx.Client(timeout=30, headers={"User-Agent": "stackscout/0.1 (learning project)"}) as client:
                        ...   # latest_thread_id -> fetch_thread -> save_jsonl to RAW_DIR / f"hn-{story_id}.jsonl"
                ```
                End with `if __name__ == "__main__": main()` and print how many posts were saved and how many are remote.
                `python -m stackscout.ingest` should report a few hundred. `git status` must not list the file:
                `data/raw/` is ignored, because the posts contain names and email addresses.
            """)},
            {"title": "Test it without the network", "detail_md": md("""
                Create `backend/tests/test_hn.py` with at least four tests. The fake client is the interesting part:
                ```python
                def fake_client(status: int, payload: dict) -> httpx.Client:
                    return httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(status, json=payload)))

                def test_http_errors_are_raised():
                    with fake_client(503, {}) as client, pytest.raises(httpx.HTTPStatusError):
                        fetch_thread(1, client)
                ```
                Also cover a comment with `text: None`, a first line without `|`, and a round trip through `tmp_path`:
                `list(iter_jobs(path)) == jobs`. Run `python -m pytest -q tests`.
            """)},
            {"title": "Serve jobs.json and write useJobs", "detail_md": md("""
                Files in `frontend/public/` are served from the site root. From `backend/`, export the sample jobs
                there, with the `skills` that `JobCard` and `JobList` need:
                ```powershell
                python -c "import json, pathlib; from stackscout.jobs import load_jobs; pathlib.Path('../frontend/public/jobs.json').write_text(json.dumps(load_jobs('../data/samples/jobs.json'), ensure_ascii=False, indent=2), encoding='utf-8')"
                ```
                Then create `frontend/src/hooks/useJobs.ts`:
                ```ts
                type Job = { id: string; title: string; company: string; skills: string[] }

                export function useJobs(url = '/jobs.json') {
                  // three states, one effect with [url], AbortController, res.ok, abort in the cleanup
                  // return { jobs, loading, error }
                }
                ```
                The lesson's `useStory` has the same structure. Write yours without copying: `jobs` starts as `[]`, and
                `error` is a message or `null`.

                **If you see `Unexpected token '<'`:** the path is wrong. For an unknown path, Vite's dev server answers
                `200` with `index.html`, so `res.ok` is `true` and only the JSON parser complains.
            """)},
            {"title": "Use it in App.tsx", "detail_md": md("""
                Delete the hard-coded array and call `const { jobs, loading, error } = useJobs()`. Render `Loading…` while
                loading, an `<p role="alert">` with the message on error, and `<JobList ... />` otherwise. Keep
                `SkillFilter` and the saved counter as they are.
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm run build
                npm run dev
                ```
                With DevTools -> Network open, check three things: two `jobs.json` requests, the first *(canceled)*
                (StrictMode); `Loading…` when you throttle to a slow preset and reload; and your error message when you
                temporarily call `useJobs('/nope.json')`.
            """)},
            {"title": "Run the checks, commit and push", "detail_md": md("""
                Press **Run checks** on the Build page. Forge runs its day-10 suites for `hn.py` (fake network) and for
                `useJobs` + `App`, then your own tests and the build. Then:
                ```bash
                cd C:/Users/you/StackScout
                git status                     # nothing from data/raw/ may be listed
                git add backend/stackscout/ingest backend/tests/test_hn.py frontend/public/jobs.json frontend/src
                git commit -m "feat(ingest,web): HN who-is-hiring ingestion + useJobs hook (day 10)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/ingest/__init__.py`** exists (may be empty).

            **`backend/stackscout/ingest/hn.py`**
            - `clean_html(html: str) -> str` - replace each `<p>` with a newline, remove all other tags, unescape HTML
              entities, collapse runs of spaces to one (keep newlines), strip both ends - in that order.
              `clean_html("Acme | Engineer<p>We build things") == "Acme | Engineer\\nWe build things"`,
              `clean_html("Use &lt;b&gt; for bold") == "Use <b> for bold"`, `clean_html("") == ""`.
            - `parse_hn_comment(item: dict) -> dict | None` - `item` is an Algolia item
              (`{'id': int, 'text': str | None, 'author': str, 'created_at': str}`). Returns `None` if `text` is `None`
              or empty. Otherwise it cleans the text, splits the **first line** on `|` into trimmed parts and returns
              exactly these keys:
              `{'id': 'hn-<id>', 'company': parts[0], 'title': parts[1] or '', 'location': parts[2] or '', 'remote': bool, 'text': <full cleaned text>, 'source': 'hn'}`.
              A missing part gives `''`. `remote` is `True` if any part of the first line contains `remote`
              (case-insensitive); the rest of the text does not count.
            - `fetch_thread(story_id: int, client: httpx.Client) -> list[dict]` - exactly one
              `GET https://hn.algolia.com/api/v1/items/{story_id}` with the given client, then `raise_for_status()`
              (a 503 raises `httpx.HTTPStatusError`), then `parse_hn_comment` for every element of `json['children']`
              (top level only). Returns the results that are not `None`, in order; `[]` for a thread without comments.
            - `save_jsonl(records: list[dict], path) -> int` - one JSON object per line, utf-8, `ensure_ascii=False`;
              creates missing parent folders; `path` may be a `str` or a `Path`; returns the number of records.
              `list(iter_jobs(path)) == records` afterwards.

            **`backend/stackscout/ingest/__main__.py`** - `python -m stackscout.ingest` (run in `backend/`) saves the
            latest "Who is hiring?" thread to `data/raw/hn-<story_id>.jsonl` (git-ignored).

            **`backend/tests/test_hn.py`** - your own tests; `python -m pytest -q tests` passes in `backend/`.

            **`frontend/public/jobs.json`** - a JSON array of jobs with at least `id`, `title`, `company`, `skills`.

            **`frontend/src/hooks/useJobs.ts`** - `export function useJobs(url = '/jobs.json')` returns
            `{ jobs, loading, error }` (`jobs`: array, `loading`: boolean, `error`: `string | null`), using `fetch` inside
            `useEffect`. It starts as `[]` / `true` / `null`. On success `jobs` is the parsed array and `error` stays
            `null`. On a network failure **or** a status outside 200-299, `error` is a non-empty string and `jobs` is
            `[]`. `loading` becomes `false` in every case.

            **`frontend/src/App.tsx`** shows the text `Loading…` (or `Loading...`) while `useJobs` is loading.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "ingest package, your tests, jobs.json and useJobs.ts exist", "required": True,
             "paths": ["backend/stackscout/ingest/__init__.py", "backend/stackscout/ingest/hn.py", "backend/stackscout/ingest/__main__.py",
                       "backend/tests/test_hn.py", "frontend/public/jobs.json", "frontend/src/hooks/useJobs.ts"]},
            {"id": "tests", "type": "pytest", "suite": "day-10", "label": "Forge day-10 tests pass (clean_html, parse, fetch, save)", "required": True},
            {"id": "vitest", "type": "vitest", "suite": "day-10", "label": "Forge day-10 useJobs + App tests pass (vitest)", "required": True},
            {"id": "own-tests", "type": "command", "cmd": "python -m pytest -q tests", "cwd": "backend", "label": "Your own backend tests pass", "required": True},
            {"id": "app-uses-hook", "type": "grep", "path": "frontend/src/App.tsx", "pattern": "useJobs\\(", "label": "App.tsx calls useJobs()", "required": True},
            {"id": "build", "type": "command", "cmd": "npm run build", "cwd": "frontend", "label": "Frontend type-checks and builds (npm run build)", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "See the real posts in your app (10 minutes, worth it): read `data/raw/hn-*.jsonl` with `iter_jobs`, add `skills = sorted(extract_skills(job['text']))` to each record, write the list to `frontend/public/jobs.hn.json`, add that path to `.gitignore`, and call `useJobs('/jobs.hn.json')`.",
            "HN shortens long link text to `https://jobs.example.com/abc...`, so stripping tags loses the real address. Add `expand_links(raw)`, which replaces each `<a>` with its `href`, and store the first link as `apply_url` in the runner's output.",
            "Extend day 9's `retry` with exponential backoff and jitter, and use it in `__main__.py` for `httpx.TransportError` and 5xx answers.",
            "Add a 'Try again' button to the error state: a `reloadKey` number in state, listed in the effect's dependencies.",
            "Print the ten most requested skills of the month with `skill_counts` / `top_skills` from day 3.",
        ],
        "commit_message": "feat(ingest,web): HN who-is-hiring ingestion + useJobs hook (day 10)",
        "demo_md": md("""
            From `backend/` with the venv active (your numbers depend on the month):
            ```text
            > python -m stackscout.ingest
            saved 224 posts (116 remote) from thread 50716606 to C:\\Users\\you\\StackScout\\data\\raw\\hn-50716606.jsonl
            ```
            In the browser (`npm run dev`): `Loading…` for a moment, then the job cards. With
            `useJobs('/nope.json')` the page shows your error message instead of an empty list.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d10-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "The body of `with open(path) as fh:` raises an exception. What happens to the file?",
                     "options": ["It stays open until the garbage collector finds it", "It is closed, but the exception is lost", "It is closed, and the exception continues to the caller", "It is closed only if you add a `finally` block"], "answer": 2,
                     "explain_md": "`with` always calls `__exit__`, also when an exception is on its way. The file's `__exit__` closes it and returns a falsy value, so the exception continues. Only an `__exit__` that returns `True` swallows it."},
                    {"id": "d10-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "`response = client.get(url)` with `httpx`; the server answers **404**. What happens on this line?",
                     "options": ["Nothing special - you get a response with `status_code == 404`", "`httpx.HTTPStatusError` is raised", "`response` is `None`", "httpx retries the request three times"], "answer": 0,
                     "explain_md": "An answer is an answer, even a bad one. `HTTPStatusError` is only raised when you call `response.raise_for_status()`. Exceptions from `get()` itself mean there was no answer at all, such as a timeout or a refused connection."},
                    {"id": "d10-e3", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank so this prints `We're hiring`:\n\n```python\nimport html\nprint(html.____(\"We&#x27;re hiring\"))\n```",
                     "answers": ["unescape"], "match": "ci",
                     "explain_md": "`html.unescape` turns entities such as `&#x27;`, `&amp;` and `&lt;` back into characters. `html.escape` does the opposite."},
                    {"id": "d10-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "When does `useEffect(() => { ... }, [url])` run its callback?",
                     "options": ["During rendering, before the JSX is returned", "Only when `url` changes, never after the first render", "After every render", "After the first render, and after renders where `url` changed"], "answer": 3,
                     "explain_md": "Effects run after React has updated the screen. The array limits re-runs to renders where a dependency changed, but the first run always happens. Leaving the array out gives you \"after every render\"."},
                    {"id": "d10-e5", "type": "mcq", "topic": "react",
                     "prompt_md": "An effect returns a function. When does React call that function?",
                     "options": ["Immediately after the effect", "Before the effect runs again, and when the component unmounts", "Only when the effect throws an error", "Only when the browser tab is closed"], "answer": 1,
                     "explain_md": "It is the cleanup: it stops what the effect started (timer, listener, request) before the next run and on unmount. In `useJobs` it aborts the request."},
                    {"id": "d10-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which failed GET request is worth sending again, unchanged, after a short pause?",
                     "options": ["One answered with 401 Unauthorized", "One answered with 404 Not Found", "One answered with 503 Service Unavailable", "One answered with 422 Unprocessable Content"], "answer": 2,
                     "explain_md": "503 describes a temporary state of the server. 401, 404 and 422 say something is wrong with the request itself, so the same request fails the same way. 429 and timeouts also belong to the retry group."},
                    {"id": "d10-e7", "type": "fill", "topic": "stack",
                     "prompt_md": "A server answers `429 Too Many Requests`. Which response **header** tells you how long to wait?",
                     "answers": ["Retry-After", "Retry-After:", "retry after"], "match": "ci",
                     "explain_md": "`Retry-After` holds a number of seconds or a date. Honour it when it is there; fall back to exponential backoff when it is not."},
                    {"id": "d10-e8", "type": "mcq", "topic": "mission",
                     "prompt_md": "Why does `fetch_thread(story_id, client)` receive the `httpx.Client` instead of creating one?",
                     "options": ["httpx allows only one client per program", "Tests can pass a client with a fake transport, and callers can share one connection pool", "It makes the function asynchronous", "Otherwise `raise_for_status()` does not work"], "answer": 1,
                     "explain_md": "Passing the dependency in lets a test use `httpx.MockTransport` - no network, any status code you like - and lets the caller decide on timeouts, headers and connection reuse."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d10-m1", "type": "output", "topic": "python",
                     "prompt_md": md('''
                        What does this print?

                        ```python
                        from contextlib import contextmanager, suppress

                        @contextmanager
                        def step(name):
                            print("in", name)
                            try:
                                yield
                            finally:
                                print("out", name)

                        with suppress(KeyError):
                            with step("a"):
                                {}["job"]
                                print("body")
                        print("end")
                        ```
                     '''),
                     "answers": ["in a\nout a\nend"],
                     "explain_md": "The `KeyError` leaves the body at once, so `body` is never printed. The `finally` in `step` still runs, then the exception reaches `suppress`, which swallows it, and the program goes on."},
                    {"id": "d10-m2", "type": "output", "topic": "python",
                     "prompt_md": md(r'''
                        What does this print?

                        ```python
                        import html, re

                        raw = "Vec&lt;u8&gt; <i>fans</i>"
                        strip = lambda s: re.sub(r"<[^>]+>", "", s)
                        print(strip(html.unescape(raw)))
                        print(html.unescape(strip(raw)))
                        ```
                     '''),
                     "answers": ["Vec fans\nVec<u8> fans"],
                     "explain_md": "Unescaping first turns `&lt;u8&gt;` into `<u8>`, which the regex then deletes as if it were a tag. Strip the real tags first and unescape afterwards, and the text survives."},
                    {"id": "d10-m3", "type": "mcq", "topic": "python",
                     "prompt_md": "You call `httpx.get(url, timeout=5)`. The server connects at once, then sends a small chunk every 2 seconds for a whole minute. What happens?",
                     "options": ["`ReadTimeout` after 5 seconds", "`ConnectTimeout` after 5 seconds", "The first 5 seconds of data are returned", "The call succeeds after about a minute"], "answer": 3,
                     "explain_md": "The timeout applies per phase, and the read timeout measures the silence between chunks. Two seconds never exceeds five, so the download finishes. If you need a limit on the total time, you have to enforce it yourself."},
                    {"id": "d10-m4", "type": "mcq", "topic": "react",
                     "prompt_md": md('''
                        `JobPage` stays mounted while `jobId` changes from 1 to 2. What does the user see?

                        ```tsx
                        function JobPage({ jobId }: { jobId: number }) {
                          const [job, setJob] = useState<Job | null>(null)
                          useEffect(() => {
                            fetch(`/api/jobs/${jobId}`).then((r) => r.json()).then(setJob)
                          }, [])
                          return <h1>{job?.title}</h1>
                        }
                        ```
                     '''),
                     "options": ["Job 1's title: the effect does not run again", "Job 2's title", "An empty heading", "Job 1 and job 2 alternating"], "answer": 0,
                     "explain_md": "With `[]` the effect runs after the first render only, so nothing requests job 2. The effect reads `jobId`, so `jobId` belongs in the array. The lint rule `exhaustive-deps` reports exactly this."},
                    {"id": "d10-m5", "type": "output", "topic": "react",
                     "prompt_md": md('''
                        This imitates an effect and its cleanup when a prop changes quickly. What does it print?

                        ```js
                        const shown = []
                        function effect(id) {
                          let ignore = false
                          Promise.resolve(id).then((v) => { if (!ignore) shown.push(v) })
                          return () => { ignore = true }
                        }
                        const cleanup = effect('job-1')
                        cleanup()
                        effect('job-2')
                        setTimeout(() => console.log(shown.join(',')), 0)
                        ```
                     '''),
                     "answers": ["job-2"],
                     "explain_md": "The cleanup sets `ignore` for the first run before its promise callback executes, so `job-1` is dropped. Each run has its own `ignore` variable (a closure), so the second run is not affected. `AbortController` does the same and also cancels the request."},
                    {"id": "d10-m6", "type": "mcq", "topic": "react",
                     "prompt_md": "You open the app with `npm run dev`. The Network tab shows `jobs.json` twice, the first one *(canceled)*. What is the right reaction?",
                     "options": ["Remove `<StrictMode>` from `main.tsx`", "Skip the second run with a `useRef` flag", "None: StrictMode re-runs effects in development, and your cleanup worked", "Move the `fetch` out of the effect into the component body"], "answer": 2,
                     "explain_md": "StrictMode mounts, cleans up and mounts again to expose missing cleanups. A cancelled first request proves yours works, and production sends one. A `fetch` in the component body would run on every render."},
                    {"id": "d10-m7", "type": "output", "topic": "stack",
                     "prompt_md": md(r'''
                        What does this print?

                        ```python
                        import json

                        line = json.dumps({"text": "Acme\nRemote"})
                        print(len(line.splitlines()), json.loads(line)["text"].count("\n"))
                        ```
                     '''),
                     "answers": ["1 1"],
                     "explain_md": "`json.dumps` writes the newline as the two characters `\\` and `n`, so the record stays on one line. `json.loads` turns it back into a real newline. That is why JSON Lines can hold multi-line posts."},
                    {"id": "d10-m8", "type": "mcq", "topic": "stack",
                     "prompt_md": "You read newest-first results page by page, 100 per page. Between your requests for page 0 and page 1, three new posts appear. What do you get?",
                     "options": ["Three posts are missing from your result", "Page 1 starts with three posts you already have from page 0", "The API returns 409 Conflict", "Nothing changes: pages are frozen when you request page 0"], "answer": 1,
                     "explain_md": "The new posts push everything back by three positions, so the last three of page 0 become the first three of page 1. De-duplicate by id. With deletions the shift goes the other way and you miss items, which cursor pagination avoids."},
                    {"id": "d10-m9", "type": "output", "topic": "mission",
                     "prompt_md": md('''
                        What does this print?

                        ```python
                        line = "Acme | Remote-friendly |  Berlin "
                        parts = [p.strip() for p in line.split("|")]
                        print(parts[2], "remote" in parts, any("remote" in p.lower() for p in parts))
                        ```
                     '''),
                     "answers": ["Berlin False True"],
                     "explain_md": "`\"remote\" in parts` asks whether a list element **equals** `remote`; none does. `any(\"remote\" in p.lower() ...)` looks for the substring in each part, which is what the contract asks for."},
                    {"id": "d10-m10", "type": "mcq", "topic": "mission",
                     "prompt_md": md('''
                        Why does this fail with `'str' object has no attribute 'unescape'`?

                        ```python
                        import html

                        def clean_html(html: str) -> str:
                            return html.unescape(html).strip()
                        ```
                     '''),
                     "options": ["`unescape` was removed from the `html` module", "The module must be imported inside the function", "`unescape` only accepts `bytes`", "The parameter `html` hides the module `html` inside the function"], "answer": 3,
                     "explain_md": "A parameter is a local name and wins over the global one, so `html` is the string you passed. Use `from html import unescape`, or give the parameter another name."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d10-h1", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Write a generator `iter_hits(get_page)` that walks through a paginated search API.

                        `get_page(page)` performs one request and returns
                        `{"hits": [{"objectID": "1", ...}, ...], "nbPages": 3}`; pages are numbered from 0.
                        - Yield every hit in order, page after page. Never request a page `>= nbPages` (page 0 is always
                          requested).
                        - Be lazy: request a page only when its first hit is needed.
                        - Skip hits whose `objectID` was already yielded, because pages shift while new posts arrive.

                        With pages `[1, 2]` and `[2, 3]` it yields the hits 1, 2, 3.
                     """),
                     "starter": "def iter_hits(get_page):\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "walks all pages in order", "code": "pages = [['1', '2'], ['3'], ['4', '5']]\nasked = []\n\ndef get_page(page):\n    asked.append(page)\n    return {'hits': [{'objectID': i} for i in pages[page]], 'nbPages': 3}\n\nassert [h['objectID'] for h in iter_hits(get_page)] == ['1', '2', '3', '4', '5']\nassert asked == [0, 1, 2], f'requested pages {asked}'"},
                         {"name": "skips duplicates after a shift", "code": "pages = [['1', '2'], ['2', '3']]\nget_page = lambda page: {'hits': [{'objectID': i} for i in pages[page]], 'nbPages': 2}\nassert [h['objectID'] for h in iter_hits(get_page)] == ['1', '2', '3']"},
                         {"name": "is lazy", "code": "asked = []\n\ndef get_page(page):\n    asked.append(page)\n    return {'hits': [{'objectID': f'{page}-{n}'} for n in range(2)], 'nbPages': 50}\n\nit = iter_hits(get_page)\nassert asked == [], 'nothing may be requested before the first next()'\nnext(it), next(it)\nassert asked == [0], f'two hits need one page, requested {asked}'\nnext(it)\nassert asked == [0, 1]"},
                         {"name": "no results", "code": "asked = []\n\ndef get_page(page):\n    asked.append(page)\n    return {'hits': [], 'nbPages': 0}\n\nassert list(iter_hits(get_page)) == []\nassert asked == [0]"},
                     ],
                     "solution": "def iter_hits(get_page):\n    seen = set()\n    page = 0\n    while True:\n        data = get_page(page)\n        for hit in data['hits']:\n            if hit['objectID'] not in seen:\n                seen.add(hit['objectID'])\n                yield hit\n        page += 1\n        if page >= data['nbPages']:\n            return\n",
                     "explain_md": "A generator gives you laziness for free: the next `get_page` call only happens when the consumer asks for more. `nbPages` is only known after the first answer, so the check comes at the end of the loop. The `seen` set costs memory proportional to the number of ids, which is fine for the 1,000 hits this API returns at most."},
                    {"id": "d10-h2", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write a context manager `temporary(mapping, **changes)` that changes keys of a dictionary for the
                        duration of a `with` block (handy for settings and environment variables in tests).
                        - Inside the block the changes are applied; `as` receives the mapping itself.
                        - Afterwards every changed key has its old value again. A key that did not exist before is removed.
                        - It also restores when the block raises, and the exception reaches the caller.

                        ```python
                        cfg = {"timeout": 5}
                        with temporary(cfg, timeout=30, debug=True):
                            print(cfg)      # {'timeout': 30, 'debug': True}
                        print(cfg)          # {'timeout': 5}
                        ```
                     """),
                     "starter": "from contextlib import contextmanager\n\n\n@contextmanager\ndef temporary(mapping, **changes):\n    # your code here\n    yield mapping\n",
                     "tests": [
                         {"name": "applies and restores", "code": "cfg = {'timeout': 5, 'url': 'x'}\nwith temporary(cfg, timeout=30) as same:\n    assert same is cfg\n    assert cfg == {'timeout': 30, 'url': 'x'}\nassert cfg == {'timeout': 5, 'url': 'x'}"},
                         {"name": "removes keys that were new", "code": "cfg = {'timeout': 5}\nwith temporary(cfg, debug=True):\n    assert cfg['debug'] is True\nassert cfg == {'timeout': 5}, f'left over: {cfg}'"},
                         {"name": "restores after an exception and lets it through", "code": "cfg = {'timeout': 5}\ntry:\n    with temporary(cfg, timeout=1, debug=True):\n        raise RuntimeError('boom')\nexcept RuntimeError:\n    pass\nelse:\n    raise AssertionError('the exception must reach the caller')\nassert cfg == {'timeout': 5}, f'not restored: {cfg}'"},
                         {"name": "an old value of None is a value", "code": "cfg = {'proxy': None}\nwith temporary(cfg, proxy='http://p'):\n    pass\nassert cfg == {'proxy': None}, f'expected the key with None, got {cfg}'"},
                         {"name": "survives keys deleted inside the block", "code": "cfg = {'a': 1}\nwith temporary(cfg, a=2, b=3):\n    del cfg['b']\n    del cfg['a']\nassert cfg == {'a': 1}"},
                     ],
                     "solution": "from contextlib import contextmanager\n\n_MISSING = object()\n\n\n@contextmanager\ndef temporary(mapping, **changes):\n    saved = {key: mapping.get(key, _MISSING) for key in changes}\n    mapping.update(changes)\n    try:\n        yield mapping\n    finally:\n        for key, old in saved.items():\n            if old is _MISSING:\n                mapping.pop(key, None)\n            else:\n                mapping[key] = old\n",
                     "explain_md": "Remember the old values **before** changing anything, and restore them in `finally` so an exception cannot skip it. A private sentinel object tells \"key was missing\" apart from \"value was `None`\"; using `None` as the marker would delete a key that legitimately held `None`. pytest's `monkeypatch.setitem` (day 13) works the same way."},
                    {"id": "d10-h3", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `latestOnly(load)`, the race protection of `useJobs` without React. It returns a function
                        `run(arg)` that calls `load(arg, isStale)`. `isStale()` returns `true` as soon as a newer run has
                        started, otherwise `false`.
                        - `run` resolves to the result of `load`, or to `null` if a newer run has started in the meantime -
                          also when the outdated `load` **rejects**.
                        - If the newest `load` rejects, `run` rejects with the same error.

                        ```js
                        const run = latestOnly(fetchJobs)
                        const a = run('py'), b = run('python')
                        await a   // null
                        await b   // the jobs for 'python'
                        ```
                     """),
                     "starter": "function latestOnly(load) {\n  return function run(arg) {\n    // your code here\n  };\n}\n",
                     "tests": [
                         {"name": "a single run returns its result", "code": "const run = latestOnly(async (x) => x * 2);\nassert.strictEqual(await run(21), 42);"},
                         {"name": "a slow old answer never wins", "code": "const wait = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));\nconst run = latestOnly((x) => (x === 'old' ? wait(40, 'OLD') : wait(5, 'NEW')));\nconst results = await Promise.all([run('old'), run('new')]);\nassert.deepStrictEqual(results, [null, 'NEW']);"},
                         {"name": "isStale belongs to its own run", "code": "const checks = [];\nconst run = latestOnly(async (x, isStale) => { checks.push(isStale); return x; });\nconst first = run(1);\nassert.strictEqual(checks[0](), false);\nconst second = run(2);\nassert.strictEqual(checks[0](), true);\nassert.strictEqual(checks[1](), false);\nassert.strictEqual(await first, null);\nassert.strictEqual(await second, 2);"},
                         {"name": "an outdated rejection becomes null", "code": "const fail = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('aborted')), ms));\nconst run = latestOnly((x) => (x === 'old' ? fail(5) : Promise.resolve(x)));\nconst results = await Promise.all([run('old'), run('new')]);\nassert.deepStrictEqual(results, [null, 'new']);"},
                         {"name": "a real error of the newest run is passed on", "code": "const run = latestOnly(async () => { throw new Error('HTTP 500'); });\nlet message = '';\ntry { await run(1); } catch (err) { message = err.message; }\nassert.strictEqual(message, 'HTTP 500');"},
                         {"name": "two wrapped functions do not disturb each other", "code": "const a = latestOnly(async (x) => x);\nconst b = latestOnly(async (x) => x);\nassert.deepStrictEqual(await Promise.all([a('jobs'), b('users')]), ['jobs', 'users']);"},
                     ],
                     "solution": "function latestOnly(load) {\n  let latest = 0;\n  return async function run(arg) {\n    const id = ++latest;\n    const isStale = () => id !== latest;\n    try {\n      const result = await load(arg, isStale);\n      return isStale() ? null : result;\n    } catch (err) {\n      if (isStale()) return null;\n      throw err;\n    }\n  };\n}\n",
                     "explain_md": "`latest` lives in the closure shared by all runs, while each run keeps its own `id`. After the `await`, comparing the two answers \"was I replaced?\", in both the success and the error path. The common mistake is to guard only the success path: an outdated request that fails then shows an error over good data. In `useJobs`, `controller.signal.aborted` plays the role of `isStale()`, and aborting also cancels the request."},
                    {"id": "d10-h4", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        HN shortens long link texts, so `clean_html` loses the real address of many "apply here" links. Write
                        `expand_links(raw)`, to be called before `clean_html`: it replaces every `<a ...>...</a>` with the value
                        of its `href` attribute, exactly as written (entities stay escaped), and leaves everything else alone.

                        `expand_links('Apply: <a href="https:&#x2F;&#x2F;x.dev&#x2F;jobs&#x2F;42" rel="nofollow">https:&#x2F;&#x2F;x.dev&#x2F;jo...</a> today')`
                        → `'Apply: https:&#x2F;&#x2F;x.dev&#x2F;jobs&#x2F;42 today'`
                     """),
                     "starter": "import re\n\n\ndef expand_links(raw: str) -> str:\n    # your code here\n    return raw\n",
                     "tests": [
                         {"name": "shortened link", "code": "raw = 'Apply: <a href=\"https:&#x2F;&#x2F;x.dev&#x2F;jobs&#x2F;42\" rel=\"nofollow\">https:&#x2F;&#x2F;x.dev&#x2F;jo...</a> today'\nassert expand_links(raw) == 'Apply: https:&#x2F;&#x2F;x.dev&#x2F;jobs&#x2F;42 today'"},
                         {"name": "two links stay separate", "code": "raw = '<a href=\"https://a.dev\">a...</a> or <a href=\"https://b.dev\">b...</a>'\ngot = expand_links(raw)\nassert got == 'https://a.dev or https://b.dev', got"},
                         {"name": "href does not have to come first", "code": "assert expand_links('<a rel=\"nofollow\" href=\"https://a.dev\">x</a>') == 'https://a.dev'"},
                         {"name": "other tags are untouched", "code": "raw = 'Hi<p>use <abbr title=\"x\">API</abbr> &amp; <i>fun</i>'\nassert expand_links(raw) == raw"},
                     ],
                     "solution": "import re\n\n_LINK = re.compile(r'<a\\s[^>]*?href=\"([^\"]*)\"[^>]*>.*?</a>', re.IGNORECASE | re.DOTALL)\n\n\ndef expand_links(raw: str) -> str:\n    return _LINK.sub(r'\\1', raw)\n",
                     "explain_md": "`<a\\s` requires whitespace after the `a`, so `<abbr>` does not match. `[^>]*` keeps the attribute search inside the tag. The lazy `.*?</a>` stops at the first closing tag; a greedy `.*` would swallow everything from the first link to the last. The replacement `\\1` is the captured `href`."},
                    {"id": "d10-h5", "type": "mcq", "topic": "stack",
                     "prompt_md": "StackScout's nightly import calls 40 job boards. One board starts answering 503, and a teammate \"fixes\" the failing job: every request that does not return 200 is repeated immediately, up to 50 times. The board's operator then blocks your IP address. Which replacement is best?",
                     "options": [
                         "Keep 50 attempts, but wait exactly one second between them",
                         "Remove retries completely and let the whole import fail on the first error",
                         "Retry only timeouts, 429 and 5xx, a few times, with exponential backoff, jitter and `Retry-After`; then record the board as failed and continue with the others",
                         "Run the 50 attempts in parallel, so the outage is over sooner",
                     ], "answer": 2,
                     "explain_md": "Good retries are selective (404 and 401 never heal), limited, and spread out, so a struggling server gets room to recover. One broken source should not cost you the other 39. A fixed one-second pause still repeats hopeless requests, and all your workers would hit the server in step."},
                    {"id": "d10-h6", "type": "mcq", "topic": "react",
                     "prompt_md": md('''
                        Users report that "Could not load jobs" flashes whenever they switch job boards quickly; the right
                        jobs appear a moment later. The effect in `useJobs(url)`:

                        ```tsx
                        useEffect(() => {
                          const controller = new AbortController()
                          setLoading(true)
                          setError(null)
                          fetch(url, { signal: controller.signal })
                            .then((res) => {
                              if (!res.ok) throw new Error(`HTTP ${res.status}`)
                              return res.json()
                            })
                            .then(setJobs)
                            .catch((err) => setError(err.message))
                            .finally(() => setLoading(false))
                          return () => controller.abort()
                        }, [url])
                        ```

                        What is the correct fix?
                     '''),
                     "options": [
                         "In `catch` and `finally`, do nothing if `controller.signal.aborted` is true",
                         "Remove the cleanup function, so requests are no longer aborted",
                         "Add `error` to the dependency array",
                         "Hide the error message for the first 500 ms",
                     ], "answer": 0,
                     "explain_md": "Changing `url` aborts the old request, whose `fetch` rejects with an `AbortError`. Its `catch` then sets an error, and its `finally` ends `loading`, although the new request is still running. An abort you caused is not a failure. Removing the cleanup would bring back the race in which a slow old answer overwrites the new one."},
                ],
            },
        ],
    },
})
