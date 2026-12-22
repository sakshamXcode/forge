"""Day 3 - Dicts, JSON & the job loader."""
from _build import md, write_day

write_day({
    "day": 3,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Dicts, JSON & the job loader",
    "tagline": "Real data arrives as JSON with euro signs in it. Load it safely, count it honestly.",
    "summary_md": md("""
        Today you master Python dicts, `Counter`, JSON and `pathlib` (plus the Windows encoding trap), learn
        JavaScript modules and safe property access (`?.`, `??`), and see what really happens in an HTTP request.
        **Ship:** `backend/stackscout/jobs.py` - load `data/samples/jobs.json`, attach skills to every job and
        answer the first product question: which skills do these startups want most?
    """),
    "minutes": {"learn": 65, "build": 65, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Dictionaries, JSON & files with pathlib",
            "minutes": 30,
            "why_md": md("""
                API payloads, config files, MongoDB documents, LLM tool calls - all dicts and JSON. Today StackScout
                reads its first data file: a JSON list of job dicts. You will load it with `pathlib`, count skill
                demand with `Counter`, and learn why forgetting `encoding="utf-8"` on Windows silently corrupts the
                euro sign in job-004.
            """),
            "body_md": md("""
                ### 1. Dicts: the most important Python type
                ```python
                job = {"id": "job-004", "title": "Frontend Engineer (React)", "company": "Pixelwise"}
                job["company"]              # 'Pixelwise'
                job["salary"]               # KeyError: 'salary'
                job.get("salary")           # None - use get() when absence is normal
                job.get("salary", "n/a")    # 'n/a'
                job["remote"] = False       # add or overwrite
                "title" in job              # True - `in` checks keys
                for key, value in job.items():
                    print(f"{key}={value}")
                ```
                Dicts keep insertion order (guaranteed since Python 3.7) and look keys up in O(1) on average -
                they are hash tables, which is why keys must be hashable (str, int, tuple - not list).

                ### 2. Counting and grouping
                ```python
                counts: dict[str, int] = {}
                for skill in ["python", "react", "python"]:
                    counts[skill] = counts.get(skill, 0) + 1          # {'python': 2, 'react': 1}

                by_company: dict[str, list[str]] = {}
                for job_id, company in [("j1", "Nimbus"), ("j2", "Kite"), ("j3", "Nimbus")]:
                    by_company.setdefault(company, []).append(job_id)  # {'Nimbus': ['j1', 'j3'], 'Kite': ['j2']}

                copy = {**job, "remote": True}       # new dict, one key overridden (like JS spread)
                merged = job | {"remote": True}      # same thing with the | operator (3.9+)
                ```
                `setdefault(key, default)` returns the existing value or inserts the default first - ideal for
                grouping. `collections.defaultdict(list)` does the same automatically.

                ### 3. collections.Counter
                ```python
                from collections import Counter
                c = Counter(["python", "react", "python", "go"])
                c["python"]               # 2
                c["rust"]                 # 0 - missing keys count as zero, no KeyError
                c.most_common(2)          # [('python', 2), ('react', 1)]
                c.update({"go", "python"})    # add one per item of another iterable
                ```
                **Tie trap:** `most_common` breaks ties by *insertion order* (whatever order the file happened to
                list jobs in). When a spec says "count descending, then name ascending", sort explicitly:
                ```python
                sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))   # negate the count to sort it descending
                ```
                That one line is the core of today's `top_skills`.

                ### 4. JSON <-> Python
                | JSON | Python |
                |---|---|
                | object `{}` | `dict` |
                | array `[]` | `list` |
                | string | `str` |
                | number | `int` / `float` |
                | `true` / `false` | `True` / `False` |
                | `null` | `None` |

                ```python
                import json
                data = json.loads('{"id": "job-001", "remote": false, "salary": null, "skills": ["python"]}')
                data["remote"], data["salary"]                  # (False, None)
                json.dumps(data)                                # compact str
                json.dumps(data, indent=2, ensure_ascii=False)  # pretty, keeps '€' instead of '\\u20ac'
                json.dumps({1: "a"})                            # '{"1": "a"}' - JSON keys are always strings
                json.dumps({"skills": {"python"}})              # TypeError: Object of type set is not JSON serializable
                ```
                `loads`/`dumps` work on strings ("s" for string); `load`/`dump` work on open file objects.

                ### 5. Files with pathlib - and the Windows encoding trap
                ```python
                from pathlib import Path
                path = Path("data") / "samples" / "jobs.json"     # / joins path parts on every OS
                path.exists(), path.name, path.suffix             # (True, 'jobs.json', '.json')
                records = json.loads(path.read_text(encoding="utf-8"))
                Path("scratch").mkdir(exist_ok=True)
                Path("scratch/two.json").write_text(json.dumps(records[:2], indent=2, ensure_ascii=False), encoding="utf-8")
                ```
                **Always pass `encoding="utf-8"`.** On Windows with Python 3.12 the default is the locale encoding
                (cp1252), so UTF-8 bytes are misread: `€70k–€85k` becomes `â‚¬70kâ€“â‚¬85k` and `Zürich` becomes
                `ZÃ¼rich` - no error, just corrupted data. (PEP 686 makes UTF-8 the default only from Python 3.15.)

                Relative paths resolve against the current working directory. To find files next to your code
                regardless of where you run it, start from the module itself:
                ```python
                HERE = Path(__file__).resolve().parent              # backend/stackscout
                SAMPLES = HERE.parents[1] / "data" / "samples"      # repo root / data / samples
                ```

                ### Gotchas
                - `dict(record)` and `{**record}` are **shallow** copies: nested lists are still shared.
                - Changing a dict's size while looping over it raises `RuntimeError`; loop over `list(d)` instead.
                - Sets and datetimes are not JSON-serialisable - convert (`sorted(s)`, `dt.isoformat()`) first.

                **Interview angle:** "How would you count word frequencies in a 10 GB log file?" Stream it line by
                line (never `read()` it all), update a `Counter` per line, then `most_common(k)` - O(n) time and
                memory proportional to the number of distinct words. Day 8 makes the streaming part formal.
            """),
            "key_points": [
                "`d[k]` raises KeyError; `d.get(k, default)` does not",
                "`setdefault(k, [])` / `defaultdict(list)` for grouping",
                "`Counter` counts; `most_common` breaks ties by insertion order",
                "Sort by count desc then name: `key=lambda kv: (-kv[1], kv[0])`",
                "`loads`/`dumps` = strings; `load`/`dump` = files; `ensure_ascii=False` keeps € readable",
                "Always `encoding=\"utf-8\"` on Windows (default is cp1252 until Python 3.15)",
                "`Path(__file__).resolve().parent` finds files next to your code",
            ],
            "resources": [
                {"title": "The Python Tutorial - Dictionaries", "url": "https://docs.python.org/3/tutorial/datastructures.html#dictionaries", "kind": "docs"},
                {"title": "collections - Counter and defaultdict", "url": "https://docs.python.org/3/library/collections.html#collections.Counter", "kind": "docs"},
                {"title": "json - JSON encoder and decoder", "url": "https://docs.python.org/3/library/json.html", "kind": "docs"},
                {"title": "pathlib - Object-oriented filesystem paths", "url": "https://docs.python.org/3/library/pathlib.html", "kind": "docs"},
                {"title": "PEP 686 - Make UTF-8 mode default", "url": "https://peps.python.org/pep-0686/", "kind": "article"},
            ],
            "videos": [
                {"title": "Python Tutorial for Beginners 5: Dictionaries - Working with Key-Value Pairs", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=daefaLgNkw0", "minutes": 10, "watch": "Whole video."},
                {"title": "Python Tutorial: Working with JSON Data using the json Module", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=9N6a-VLBa2I", "minutes": 21, "watch": "Whole video - loads/dumps and reading JSON files."},
                {"title": "Python Tutorial: Pathlib - The Modern Way to Handle File Paths", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=yxa-DJuuTBI", "watch": "First half: building paths, reading and writing text."},
            ],
            "practice_md": md("""
                In the venv REPL from `backend/`: load `../data/samples/jobs.json` with `Path.read_text(encoding="utf-8")`.
                Build `{company: location}` with a dict comprehension, count jobs whose location contains "Remote"
                with `sum(...)`, and group job ids by the first word of the location with `setdefault`. Then reload the
                file with `encoding="cp1252"` and print job-004's text to see the corruption for yourself.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "JavaScript modules, JSON & safe access",
            "minutes": 20,
            "why_md": md("""
                A React app is hundreds of modules importing each other, and API data is JSON full of optional
                fields. `export default function JobCard` (day 6), `job.salary?.min ?? "n/a"` and `onSave?.(id)` are
                in almost every component you will write - and `||` vs `??` is a classic interview trap.
            """),
            "body_md": md("""
                ### ES modules: named vs default exports
                ```js
                // skills.mjs
                export const ALIASES = { js: "javascript", ts: "typescript" };      // named export
                export function canonical(token) {                                 // named export
                  const t = token.trim().toLowerCase();
                  return ALIASES[t] ?? t;
                }
                export default function extractSkills(text) {                      // ONE default per file
                  return text.split(/\\s+/).filter(Boolean).map(canonical);
                }

                // main.mjs
                import extractSkills, { ALIASES, canonical as canon } from "./skills.mjs";
                import * as skills from "./skills.mjs";      // namespace object: skills.canonical(...)
                ```
                - Named imports must use the exported name (rename with `as`); a default import can take any name.
                - House style in this course (and the Forge checks): **components** are default exports
                  (`export default function JobCard`), **hooks and utilities** are named (`export function useJobs`).
                - Node treats `.mjs` files (or any `.js` when package.json has `"type": "module"`) as ES modules and
                  needs the file extension in relative imports. Vite/TypeScript projects let you omit it.

                ### JSON in JavaScript
                ```js
                const job = JSON.parse('{"id":"job-001","remote":false,"salary":null}');  // throws SyntaxError if invalid
                JSON.stringify(job);                        // compact string
                JSON.stringify(job, null, 2);               // pretty-printed
                JSON.stringify({ when: new Date(0) });      // '{"when":"1970-01-01T00:00:00.000Z"}' - Dates become strings
                JSON.stringify({ a: undefined, f() {} });   // '{}' - undefined and functions are dropped
                ```
                `JSON.parse(JSON.stringify(x))` is a lossy deep copy (Dates turn into strings, `undefined` vanishes);
                prefer `structuredClone(x)`.

                ### Optional chaining `?.`
                ```js
                const job = { id: "job-002", company: { name: "Kite Health" }, salary: null };
                job.company.name;         // 'Kite Health'
                job.salary.min;           // TypeError: Cannot read properties of null (reading 'min')
                job.salary?.min;          // undefined - stops at null/undefined instead of crashing
                job.tags?.[0];            // undefined - works for indexing too
                job.onSave?.("job-002");  // calls the function only if it exists - you will write onSave?.(job.id)
                ```

                ### Nullish coalescing `??` vs `||`
                ```js
                const remoteDays = 0;
                remoteDays || 5;    // 5 - || falls back on ANY falsy value
                remoteDays ?? 5;    // 0 - ?? falls back only on null or undefined
                ```
                Falsy values in JS: `false, 0, -0, 0n, "", null, undefined, NaN`. Everything else is truthy -
                including `"0"`, `"false"`, `[]` and `{}`.

                | value | Python | JavaScript |
                |---|---|---|
                | `[]` / `{}` (empty) | falsy | **truthy** |
                | `""` | falsy | falsy |
                | `0` | falsy | falsy |
                | `"0"` | truthy | truthy |
                | `None` / `null`, `undefined` | falsy | falsy |

                React preview: `{jobs.length && <JobList />}` renders a literal `0` when the list is empty, because
                `0` is falsy but still renderable. Write `jobs.length > 0 && ...` (day 9).

                **Interview angle:** "What is the difference between `??` and `||`?" `||` replaces every falsy value,
                `??` only `null`/`undefined` - so `??` is right for numbers and strings where `0` or `""` are valid.
                "Named or default exports?" Named exports are refactor- and autocomplete-friendly; default exports
                suit "one main thing per file" such as a component.
            """),
            "key_points": [
                "Named exports: exact names, `as` to rename; default export: any name, one per file",
                "Components default-export; hooks/utilities named-export",
                "`JSON.parse` throws on bad input; `JSON.stringify` drops undefined and functions",
                "`a?.b` stops at null/undefined; `fn?.()` calls only if defined",
                "`??` falls back on null/undefined only; `||` on any falsy value",
                "`[]` and `{}` are truthy in JS but falsy in Python",
            ],
            "resources": [
                {"title": "MDN - JavaScript modules", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules", "kind": "docs"},
                {"title": "MDN - Optional chaining (?.)", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining", "kind": "docs"},
                {"title": "MDN - Nullish coalescing operator (??)", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Nullish_coalescing", "kind": "docs"},
                {"title": "MDN - JSON.stringify()", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify", "kind": "docs"},
                {"title": "MDN - Truthy (glossary)", "url": "https://developer.mozilla.org/en-US/docs/Glossary/Truthy", "kind": "docs"},
            ],
            "videos": [
                {"title": "JavaScript Modules in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=qgRUr-YUk1Q", "minutes": 3, "watch": "Whole video."},
                {"title": "JavaScript ES6 Modules", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=cRHQNNcYf6s", "minutes": 10, "watch": "Whole video - named vs default exports."},
                {"title": "Learn JSON in 10 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=iiADhChRriM", "minutes": 12, "watch": "Optional if JSON syntax is already familiar."},
            ],
            "practice_md": md("""
                Create `scratch/day03/skills.mjs` (copy the module above) and `scratch/day03/main.mjs` that imports the
                default and a named export, prints `canon(" TS ")`, and prints
                `JSON.stringify({ salary: null, remoteDays: 0, note: undefined })`. Then print
                `0 || 5`, `0 ?? 5` and `null?.x ?? "n/a"` and explain each result. Run `node scratch/day03/main.mjs`.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "How the web works",
            "minutes": 15,
            "why_md": md("""
                On day 10 StackScout fetches real job posts over HTTP; on day 15 it serves its own API. Every API bug
                you will chase - 401 vs 403, a 404 from a typo'd path, a 429 rate limit, a slow DNS lookup - is solved
                by reading requests and responses. "What happens when you type a URL?" is also the most common
                fundamentals interview question.
            """),
            "body_md": md("""
                ### What happens when you open a URL
                1. **DNS** turns `hn.algolia.com` into an IP address (cached by the browser, OS and resolver).
                2. **TCP + TLS** handshakes open an encrypted connection to port 443 (HTTPS).
                3. The browser sends an **HTTP request**; the server sends back an **HTTP response**.
                4. For a web page, the HTML references CSS, JS and images - each one is another request.

                ### Anatomy of a request and a response
                ```http
                GET /api/v1/search?query=fastapi&tags=story&hitsPerPage=1 HTTP/1.1
                Host: hn.algolia.com
                Accept: application/json
                User-Agent: curl/8.11.0

                HTTP/1.1 200 OK
                content-type: application/json
                access-control-allow-origin: *

                {"hits": [ ... ], "nbHits": 3588, "page": 0}
                ```
                Request = **method + path + query string + headers + optional body**. Response = **status code +
                headers + body**. Headers carry metadata: content type, auth tokens, caching rules, CORS permissions.

                | Method | Meaning | Idempotent? |
                |---|---|---|
                | GET | read | yes (and "safe": no side effects) |
                | POST | create / trigger an action | **no** |
                | PUT | replace a resource | yes |
                | PATCH | partial update | not necessarily |
                | DELETE | remove | yes |
                Idempotent = sending it twice has the same effect as once - which is why clients may safely retry a
                GET after a timeout but must be careful retrying a POST.

                ### Status codes worth memorising
                | Class | Meaning | Common codes |
                |---|---|---|
                | 2xx | success | 200 OK, 201 Created, 204 No Content |
                | 3xx | redirect / cache | 301 Moved Permanently, 304 Not Modified |
                | 4xx | **client** made a bad request | 400 Bad Request, 401 not authenticated, 403 authenticated but not allowed, 404 Not Found, 422 validation failed (FastAPI), 429 Too Many Requests |
                | 5xx | **server** failed | 500 Internal Server Error, 502 Bad Gateway, 503 Service Unavailable |

                ### curl: HTTP from the terminal
                ```bash
                curl -i "https://hn.algolia.com/api/v1/search?query=fastapi&tags=story&hitsPerPage=1"  # -i: status line + headers
                curl -s "https://hn.algolia.com/api/v1/items/1" | python -m json.tool | head -15       # pretty-print JSON
                curl -s -o /dev/null -w "%{http_code}\\n" "https://hn.algolia.com/api/v1/items/0"     # just the status: 404
                curl -X POST https://httpbin.org/post -H "Content-Type: application/json" -d '{"skill": "python"}'
                ```
                **Windows gotcha:** in Windows PowerShell 5.1, `curl` is an alias for `Invoke-WebRequest`, which takes
                different flags. Type `curl.exe` there, or use Git Bash (quoting JSON is also easier in bash).

                ### Browser DevTools - the Network tab
                Press F12 -> **Network**, then reload. Every row is one request. Click one to see **Headers** (request
                and response), **Response** (body), and **Timing** (DNS, connection, TLS, waiting for the server).
                Filter by **Fetch/XHR** to see only API calls; tick **Disable cache** while debugging; right-click a
                request -> **Copy as cURL** to replay it in the terminal. You will live in this tab from day 10.

                **Interview angle:** "401 vs 403?" 401 means "who are you?" (missing/invalid credentials); 403 means
                "I know who you are and the answer is no". "Is POST idempotent?" No - which is why payment APIs ask
                for an idempotency key so retries do not charge twice.
            """),
            "key_points": [
                "URL -> DNS -> TCP+TLS -> HTTP request -> HTTP response",
                "Request: method, path, query, headers, body; response: status, headers, body",
                "GET/PUT/DELETE are idempotent; POST is not",
                "4xx = client's fault (401 who are you, 403 not allowed, 429 slow down); 5xx = server's fault",
                "`curl -i` shows headers; in PowerShell 5.1 type `curl.exe`",
                "DevTools Network: Headers, Response, Timing, Copy as cURL",
            ],
            "resources": [
                {"title": "MDN - An overview of HTTP", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview", "kind": "docs"},
                {"title": "MDN - HTTP response status codes", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status", "kind": "docs"},
                {"title": "MDN - HTTP request methods", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods", "kind": "docs"},
                {"title": "curl - tutorial", "url": "https://curl.se/docs/tutorial.html", "kind": "docs"},
                {"title": "Chrome DevTools - Network features reference", "url": "https://developer.chrome.com/docs/devtools/network/reference", "kind": "docs"},
            ],
            "videos": [
                {"title": "What happens when you type a URL into your browser?", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=AlkDbnbv7dk", "watch": "Whole video - the interview answer in 5 minutes."},
                {"title": "HTTP Crash Course & Exploration", "channel": "Traversy Media", "url": "https://www.youtube.com/watch?v=iYM2zFP3Zn0", "minutes": 38, "watch": "First 20 minutes: methods, headers, status codes; then watch him use the Network tab."},
                {"title": "HTTP Status Codes Explained In 5 Minutes", "channel": "ByteByteGo", "url": "https://www.youtube.com/watch?v=qmpUfWN7hh4", "minutes": 5, "watch": "Whole video."},
            ],
            "practice_md": md("""
                In Git Bash run `curl -i "https://hn.algolia.com/api/v1/search?query=stackscout&hitsPerPage=1"` and
                point out the status line, the `content-type` header and the body. Open the same URL in the browser
                with DevTools -> Network open and read its Timing tab. Finally request
                `https://hn.algolia.com/api/v1/items/0` and note the status code.
            """),
        },
    ],
    "mission": {
        "title": "Load sample jobs and count skill demand",
        "goal_md": md("""
            Days 1 and 2 gave you text cleaning and skill extraction. Today they become a pipeline: read the 12
            sample startup jobs in `data/samples/jobs.json`, attach canonical skills to every job, and report which
            skills are most in demand - the first question StackScout answers for a job seeker.
        """),
        "steps": [
            {"title": "Look at the data", "detail_md": md("""
                Open `data/samples/jobs.json` in VS Code. It is a JSON **list** of 12 objects with keys
                `id, title, company, location, text`. Notice the `€`, `£` and en dash characters - they are why the
                encoding matters. Quick count from Git Bash: `grep -c '"id"' data/samples/jobs.json` -> `12`.
            """)},
            {"title": "Write load_jobs()", "detail_md": md("""
                Create `backend/stackscout/jobs.py`:
                ```python
                import json
                import pathlib
                from collections import Counter

                from stackscout.skills import extract_skills

                def load_jobs(path: str | pathlib.Path) -> list[dict]:
                    ...
                ```
                Hints: `pathlib.Path(path)` accepts both str and Path; read with `encoding="utf-8"`; for each record
                make a **copy** (`dict(record)`) and add `"skills"` as a **sorted list** - skill extraction runs on
                `record["title"] + " " + record["text"]` (some skills only appear in the title).
            """)},
            {"title": "Write skill_counts()", "detail_md": md("""
                ```python
                def skill_counts(jobs: list[dict]) -> dict[str, int]:
                    ...
                ```
                A skill counts **once per job**, even if a job's list repeats it: feed `set(job["skills"])` into a
                `Counter`. Returning the `Counter` is fine - it is a dict subclass.
            """)},
            {"title": "Write top_skills()", "detail_md": md("""
                ```python
                def top_skills(jobs: list[dict], n: int = 5) -> list[tuple[str, int]]:
                    ...
                ```
                Do **not** rely on `most_common(n)` for ordering - its ties follow insertion order. Sort the
                `(skill, count)` pairs with `key=lambda kv: (-kv[1], kv[0])` and slice the first `n`.
            """)},
            {"title": "Try it", "detail_md": md("""
                From `backend/` with the venv active:
                ```powershell
                python -c "from stackscout.jobs import load_jobs, top_skills; print(top_skills(load_jobs('../data/samples/jobs.json')))"
                ```
                With the minimum alias table from day 2 you get
                `[('python', 6), ('react', 5), ('aws', 4), ('docker', 4), ('kubernetes', 4)]` - note aws, docker and
                kubernetes tie at 4 and come out alphabetically. Extra aliases you added may change the tail.
            """)},
            {"title": "See the encoding bug once", "detail_md": md("""
                ```powershell
                python -c "import json; print(json.loads(open('../data/samples/jobs.json', encoding='cp1252').read())[3]['text'][-45:])"
                ```
                You will see `â‚¬70kâ€“â‚¬85k` instead of `€70k–€85k`. That is what every Windows user of your code
                gets if you forget `encoding="utf-8"` - and the checkpoint tests for it.
            """)},
            {"title": "Run the checkpoint", "detail_md": md("""
                Press **Run checks** on the Build page. The day-03 tests load the real sample file, compare every job's
                skills with your own `extract_skills`, and check tie-breaking with hand-made job lists.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                git add backend/stackscout/jobs.py
                git commit -m "feat(jobs): load sample jobs + skill demand (day 3)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **Data:** `data/samples/jobs.json` is provided (a JSON list of objects with keys `id, title, company,
            location, text`).

            **`backend/stackscout/jobs.py`**
            - `load_jobs(path: str | pathlib.Path) -> list[dict]` - read the JSON list (utf-8); return a list of dicts,
              each a copy of the record plus key `'skills'` = sorted list of canonical skills from
              `extract_skills(record['title'] + ' ' + record['text'])`.
            - `skill_counts(jobs: list[dict]) -> dict[str, int]` - number of jobs mentioning each skill (a skill counts
              once per job). Example: jobs with skills `['python', 'react', 'python']` and `['python']` give
              `{'python': 2, 'react': 1}`.
            - `top_skills(jobs: list[dict], n: int = 5) -> list[tuple[str, int]]` - the `n` most common skills as
              `(skill, count)`, sorted by count descending then skill name ascending. Example: jobs with skills
              `['react', 'python', 'go']`, `['python', 'go']` and `['sql']` give
              `top_skills(jobs, 3) == [('go', 2), ('python', 2), ('react', 1)]`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "jobs.py and the sample data exist", "required": True,
             "paths": ["backend/stackscout/jobs.py", "data/samples/jobs.json"]},
            {"id": "tests", "type": "pytest", "suite": "day-03", "label": "Forge day-03 tests pass", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add `skills_by_company(jobs) -> dict[str, list[str]]` (sorted, unique skills per company) using `setdefault`.",
            "Give `load_jobs` a default path built from `Path(__file__)` so `load_jobs()` works from any folder.",
            "Write `scratch/demand.json` with `json.dumps(skill_counts(jobs), indent=2, sort_keys=True)` and open it.",
        ],
        "commit_message": "feat(jobs): load sample jobs + skill demand (day 3)",
        "demo_md": md("""
            From `backend/` with the venv active:
            ```text
            > python -c "from stackscout.jobs import load_jobs, top_skills; print(top_skills(load_jobs('../data/samples/jobs.json')))"
            [('python', 6), ('react', 5), ('aws', 4), ('docker', 4), ('kubernetes', 4)]
            ```
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d03-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "`job = {\"id\": \"job-001\"}`. What does `job.get(\"salary\")` return?",
                     "options": ["It raises KeyError", "None", "\"\" (empty string)", "0"], "answer": 1,
                     "explain_md": "`dict.get(key)` returns `None` (or the default you pass as the second argument) when the key is missing. Only `job[\"salary\"]` raises `KeyError`."},
                    {"id": "d03-e2", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank to parse a JSON **string** into Python objects:\n\n```python\nimport json\ndata = json.____('{\"remote\": true}')\n```",
                     "answers": ["loads"], "match": "ci",
                     "explain_md": "`json.loads` parses a string (\"s\" for string). `json.load` reads from an open file object; `dumps`/`dump` go the other way."},
                    {"id": "d03-e3", "type": "mcq", "topic": "python",
                     "prompt_md": "Which dict method returns the existing value for a key, or inserts a default and returns it - the classic grouping helper?",
                     "options": ["get", "setdefault", "update", "pop"], "answer": 1,
                     "explain_md": "`d.setdefault(k, [])` returns `d[k]` if present, otherwise stores `[]` under `k` and returns it - so `.append(...)` works in one line. `get` never inserts."},
                    {"id": "d03-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "When does `a ?? b` evaluate to `b`?",
                     "options": ["When `a` is any falsy value", "Only when `a` is `null` or `undefined`", "When `a` is `0` or `\"\"`", "When `b` is truthy"], "answer": 1,
                     "explain_md": "`??` (nullish coalescing) only falls back for `null`/`undefined`. `||` falls back for every falsy value, including `0` and `\"\"`."},
                    {"id": "d03-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "A request fails because the user is **not logged in** (no valid token). Which status code fits best?",
                     "options": ["400", "401", "403", "404"], "answer": 1,
                     "explain_md": "401 Unauthorized really means *unauthenticated*: credentials are missing or invalid. 403 is for a known user who is not allowed to do this."},
                    {"id": "d03-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which part of an HTTP exchange tells the client what format the body is in?",
                     "options": ["The status code", "The `Content-Type` header", "The URL path", "The HTTP method"], "answer": 1,
                     "explain_md": "`Content-Type` (for example `application/json`) describes the body. The status code says whether it worked; the method says what the client wanted."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d03-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nfrom collections import Counter\nc = Counter([\"react\", \"python\", \"go\", \"python\", \"go\"])\nprint(c.most_common(2), sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[:2])\n```",
                     "answers": ["[('python', 2), ('go', 2)] [('go', 2), ('python', 2)]"],
                     "explain_md": "python and go tie at 2. `most_common` keeps insertion order for ties (python was seen first), while the explicit sort breaks ties alphabetically, putting go first. That is why `top_skills` sorts explicitly."},
                    {"id": "d03-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nimport json\ndata = json.loads('{\"remote\": false, \"salary\": null}')\nprint(data[\"remote\"], data[\"salary\"], json.dumps({1: \"x\", \"ok\": True}))\n```",
                     "answers": ["False None {\"1\": \"x\", \"ok\": true}"],
                     "explain_md": "JSON `false`/`null` become `False`/`None`. Going back, `json.dumps` turns the int key `1` into the string `\"1\"` (JSON keys are always strings) and `True` into `true`."},
                    {"id": "d03-m3", "type": "output", "topic": "react",
                     "prompt_md": "What does this print?\n\n```js\nconst job = { salary: null, remoteDays: 0, tags: [] };\nconsole.log(job.salary?.min ?? \"n/a\", job.remoteDays || 5, job.remoteDays ?? 5, job.tags ? \"truthy\" : \"falsy\");\n```",
                     "answers": ["n/a 5 0 truthy"],
                     "explain_md": "`job.salary?.min` short-circuits to `undefined`, so `??` gives `\"n/a\"`. `0 || 5` is 5 because 0 is falsy, but `0 ?? 5` is 0. An empty array is **truthy** in JavaScript (unlike Python)."},
                    {"id": "d03-m4", "type": "output", "topic": "react",
                     "prompt_md": "What does this print?\n\n```js\nconsole.log(JSON.stringify({ a: undefined, b: null, c: [undefined] }));\n```",
                     "answers": ["{\"b\":null,\"c\":[null]}"],
                     "explain_md": "Object properties whose value is `undefined` are dropped, `null` is kept, and inside arrays `undefined` becomes `null` (arrays cannot have holes in JSON)."},
                    {"id": "d03-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "On Windows, `open(\"jobs.json\").read()` turns `Zürich` into `ZÃ¼rich` without raising any error. Why?",
                     "options": [
                         "The JSON file is corrupted",
                         "Without `encoding=`, Python 3.12 on Windows uses the locale encoding (cp1252) and misreads the UTF-8 bytes",
                         "`read()` cannot handle non-ASCII characters",
                         "`json` should have been imported first",
                     ], "answer": 1,
                     "explain_md": "`ü` is two bytes in UTF-8 (C3 BC); cp1252 decodes them as two characters `Ã¼`. Always pass `encoding=\"utf-8\"` (it becomes the default only in Python 3.15)."},
                    {"id": "d03-m6", "type": "mcq", "topic": "stack",
                     "prompt_md": "You call an API with a valid token for a regular user and try to delete another team's project. Which response is correct?",
                     "options": ["401 Unauthorized", "403 Forbidden", "404 Not Found", "500 Internal Server Error"], "answer": 1,
                     "explain_md": "The server knows who you are (so not 401) but you are not allowed to do this: 403. Some APIs deliberately return 404 to hide that the resource exists - a valid choice, but 403 is the textbook answer."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d03-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `invert(aliases)`. `aliases` maps alias -> canonical name (like `SKILL_ALIASES`). Return a dict
                        mapping **every canonical name** to the **sorted** list of its aliases, *excluding* the canonical name
                        itself.

                        `invert({"py": "python", "python": "python", "js": "javascript", "golang": "go", "go": "go"})`
                        -> `{"python": ["py"], "javascript": ["js"], "go": ["golang"]}`
                     """),
                     "starter": "def invert(aliases: dict[str, str]) -> dict[str, list[str]]:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "example", "code": "assert invert({'py': 'python', 'python': 'python', 'js': 'javascript', 'golang': 'go', 'go': 'go'}) == {'python': ['py'], 'javascript': ['js'], 'go': ['golang']}"},
                         {"name": "sorted aliases", "code": "assert invert({'reactjs': 'react', 'react.js': 'react', 'react': 'react'}) == {'react': ['react.js', 'reactjs']}"},
                         {"name": "canonical with no aliases", "code": "assert invert({'rust': 'rust'}) == {'rust': []}"},
                         {"name": "empty", "code": "assert invert({}) == {}"},
                     ],
                     "solution": "def invert(aliases: dict[str, str]) -> dict[str, list[str]]:\n    out: dict[str, list[str]] = {}\n    for alias, canonical in aliases.items():\n        bucket = out.setdefault(canonical, [])\n        if alias != canonical:\n            bucket.append(alias)\n    return {name: sorted(found) for name, found in out.items()}\n",
                     "explain_md": "`setdefault` creates every canonical key (even one with no aliases), the `if` skips the self-mapping, and a final dict comprehension sorts each list. One pass, O(n log n) only for the sorting."},
                    {"id": "d03-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `safeGet(obj, path, fallback)`. `path` is a dot-separated string such as `"salary.min"`. Walk
                        the path; if any step is `null` or `undefined`, return `fallback`. Real values such as `0`, `""` and
                        `false` must be returned, not replaced.

                        `safeGet({ salary: { min: 0 } }, "salary.min", 99)` -> `0`;
                        `safeGet({ salary: null }, "salary.min", "n/a")` -> `"n/a"`
                     """),
                     "starter": "function safeGet(obj, path, fallback) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "nested value", "code": "assert.strictEqual(safeGet({ company: { name: 'Kite' } }, 'company.name', 'x'), 'Kite')"},
                         {"name": "null in the middle", "code": "assert.strictEqual(safeGet({ salary: null }, 'salary.min', 'n/a'), 'n/a')"},
                         {"name": "missing key", "code": "assert.strictEqual(safeGet({}, 'a.b.c', 7), 7)"},
                         {"name": "keeps 0, empty string and false", "code": "assert.strictEqual(safeGet({ salary: { min: 0 } }, 'salary.min', 99), 0)\nassert.strictEqual(safeGet({ note: '' }, 'note', 'x'), '')\nassert.strictEqual(safeGet({ remote: false }, 'remote', true), false)"},
                     ],
                     "solution": "function safeGet(obj, path, fallback) {\n  const value = path.split('.').reduce((current, key) => current?.[key], obj);\n  return value ?? fallback;\n}\n",
                     "explain_md": "`reduce` walks the keys; `current?.[key]` turns any null/undefined step into `undefined` instead of throwing. `??` then substitutes the fallback only for null/undefined, so `0`, `\"\"` and `false` survive - `||` would wrongly replace them."},
                    {"id": "d03-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "Your ingestion script starts receiving `429 Too Many Requests` from a public jobs API. What is the right response?",
                     "options": [
                         "Retry immediately in a tight loop until it succeeds",
                         "Rotate User-Agent headers so the API cannot tell it is you",
                         "Honour the `Retry-After` header (or back off exponentially), cache responses and lower your request rate",
                         "Treat it as a server bug and report it",
                     ], "answer": 2,
                     "explain_md": "429 means *you* are sending too much. Responsible clients wait (Retry-After or exponential backoff with jitter), cache what they already fetched and slow down. Hammering or disguising yourself gets you blocked - and is against most API terms."},
                    {"id": "d03-h4", "type": "mcq", "topic": "mission",
                     "prompt_md": "Why does `top_skills` sort with `key=lambda kv: (-kv[1], kv[0])` instead of returning `Counter.most_common(n)`?",
                     "options": [
                         "`most_common` is O(n^2) and too slow",
                         "`most_common` breaks ties by insertion order, which depends on the order of jobs in the file; the explicit key makes ties alphabetical, so results are deterministic and match the contract",
                         "`most_common` returns a dict, not a list of tuples",
                         "`most_common` ignores skills that appear only once",
                     ], "answer": 1,
                     "explain_md": "Counts are equal for many skills (aws, docker, kubernetes all have 4). With `most_common`, their order changes whenever the input order changes - flaky tests and unstable UI. Negating the count sorts it descending while the name sorts ascending."},
                ],
            },
        ],
    },
})
