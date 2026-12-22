"""Day 2 - Collections & the skill extractor."""
from _build import md, write_day

write_day({
    "day": 2,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Collections & the skill extractor",
    "tagline": "\"Postgres\", \"PostgreSQL\" and \"postgresql\" are one skill - teach your code that.",
    "summary_md": md("""
        Today you learn Python's workhorse collections (lists, tuples, sets, comprehensions), the JavaScript
        array and object tools every React component uses, and enough command line to find anything on your
        machine. **Ship:** `backend/stackscout/skills.py` - an alias table plus `extract_skills()` that turns a
        job post into a clean set of canonical skills.
    """),
    "minutes": {"learn": 65, "build": 70, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Lists, tuples, sets, loops & comprehensions",
            "minutes": 30,
            "why_md": md("""
                Almost every data pipeline is "take a list, filter it, transform it, deduplicate it, compare it".
                StackScout's matcher is literally set algebra: skills you have `&` skills a job wants. Picking the
                right collection decides whether a lookup costs one step or a full scan - and today's
                `extract_skills()` uses lists (tokens in order), sets (unique skills) and neighbouring pairs.
            """),
            "body_md": md("""
                ### 1. Three collections, three jobs
                | | list | tuple | set |
                |---|---|---|---|
                | literal | `["py", "go"]` | `("job-001", 87.5)` | `{"py", "go"}` |
                | ordered | yes | yes | **no** |
                | duplicates | allowed | allowed | removed |
                | mutable | yes | no | yes (items must be hashable) |
                | `x in c` | O(n) scan | O(n) scan | **O(1)** hash lookup |
                | use for | sequences you edit | fixed records, dict keys | uniqueness, membership, set maths |

                ```python
                tokens = ["senior", "python", "dev", "python"]   # list keeps order and duplicates
                tokens.append("redis")
                tokens[0] = "lead"
                record = ("job-001", 87.5)                       # tuple: a small fixed record
                job_id, score = record                           # unpacking
                skills = set(tokens)                             # dedupe -> {'lead', 'python', 'dev', 'redis'}
                empty = set()                                    # NOT {} - that is an empty dict
                print(sorted(skills))                            # ['dev', 'lead', 'python', 'redis']
                ```
                Sets have no order: always `sorted(...)` a set before you print it, compare it in a test or save it
                as JSON (sets are not JSON-serialisable at all).

                ### 2. Loops that read well
                ```python
                for i, token in enumerate(["python", "react"], start=1):
                    print(i, token)                  # 1 python / 2 react

                tokens = ["machine", "learning", "engineer"]
                for first, second in zip(tokens, tokens[1:]):
                    print(first, second)             # machine learning / learning engineer

                from itertools import pairwise       # Python 3.10+: the same neighbouring pairs, no slicing
                print(list(pairwise(tokens)))        # [('machine', 'learning'), ('learning', 'engineer')]

                queue = ["a", "b", "c"]
                while queue:                         # an empty list is falsy, so this stops by itself
                    print(queue.pop())               # c, b, a  (pop() takes from the end)
                ```
                `zip` stops at the **shortest** input. That is why `zip(tokens, tokens[1:])` yields exactly
                `len(tokens) - 1` pairs - today's mission uses this to spot two-word skills like `machine learning`.

                ### 3. Membership: what `in` really checks
                ```python
                "python" in ["go", "rust", "python"]   # True - but scans the whole list
                "python" in {"go", "rust", "python"}   # True - one hash lookup
                "py" in {"py": "python"}               # True - for a dict, `in` checks KEYS
                "java" in "javascript"                 # True - for a str, `in` is a SUBSTRING test!
                "java" in ["javascript"]               # False - list items must be equal
                ```
                That last pair is why StackScout tokenizes first and then looks up whole tokens: searching raw text
                for `"java"` or `"go"` would match `javascript` and `google`.

                ### 4. Comprehensions
                ```python
                words = ["Python", "React", "", "Go"]
                [w.lower() for w in words if w]          # ['python', 'react', 'go']
                {w.lower() for w in words if w}          # set comprehension (unique)
                {w: len(w) for w in words if w}          # {'Python': 6, 'React': 5, 'Go': 2}
                [f"{a} {b}" for a, b in zip(words, words[1:]) if a and b]   # ['Python React']
                list(dict.fromkeys(["b", "a", "b"]))     # ['b', 'a'] - dedupe but KEEP first-seen order
                ```
                Rule of thumb: one `for` and one `if` read well; beyond that, write a normal loop.

                ### 5. Set algebra - the heart of matching
                ```python
                resume = {"python", "react", "redis"}
                job = {"python", "docker", "redis", "aws"}
                resume & job            # {'python', 'redis'}            matched  (intersection)
                job - resume            # {'docker', 'aws'}              missing  (difference)
                resume | job            # everything either mentions     (union)
                resume ^ job            # in exactly one of them         (symmetric difference)
                {"python"} <= resume    # True - subset test
                ```

                ### Gotchas that bite
                - `{}` is an empty **dict**. Use `set()`.
                - Removing items from a list while looping over it skips elements. Build a new list instead.
                - `[[]] * 3` creates three references to **one** inner list; use `[[] for _ in range(3)]`.
                - Only hashable (immutable) values go in sets or dict keys: tuples yes, lists no.

                **Interview angle:** "What is the time complexity of `x in my_list` vs `x in my_set`, and why?"
                (O(n) scan vs O(1) average hash lookup.) Follow-up: "When is a tuple better than a list?" - fixed
                records, safety from mutation, and usable as dict keys or set members.
            """),
            "key_points": [
                "list = ordered and editable; tuple = fixed record; set = unique + O(1) membership",
                "`set()` is an empty set; `{}` is an empty dict",
                "`in` means substring for str, key for dict, equality scan for list",
                "`zip(xs, xs[1:])` or `itertools.pairwise(xs)` gives neighbouring pairs",
                "`&` matched, `-` missing, `|` union, `^` symmetric difference",
                "`sorted(a_set)` before printing, testing or saving as JSON",
                "`list(dict.fromkeys(xs))` dedupes while keeping order",
            ],
            "resources": [
                {"title": "The Python Tutorial - Data Structures (lists, tuples, sets, comprehensions)", "url": "https://docs.python.org/3/tutorial/datastructures.html", "kind": "docs"},
                {"title": "Built-in types - Set types (set, frozenset)", "url": "https://docs.python.org/3/library/stdtypes.html#set-types-set-frozenset", "kind": "docs"},
                {"title": "itertools - pairwise and friends", "url": "https://docs.python.org/3/library/itertools.html#itertools.pairwise", "kind": "docs"},
                {"title": "Python Wiki - Time complexity of list/set/dict operations", "url": "https://wiki.python.org/moin/TimeComplexity", "kind": "article"},
            ],
            "videos": [
                {"title": "Python Tutorial for Beginners 4: Lists, Tuples, and Sets", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=W8KRzm-HUcc", "minutes": 29, "watch": "Whole video if lists/sets are rusty; skip the first 2 minutes otherwise."},
                {"title": "Python Tutorial: Comprehensions - How they work and why you should be using them", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=3dt4OGnU5sM", "minutes": 18, "watch": "Whole video - list, set and dict comprehensions side by side."},
                {"title": "Python Tutorial for Beginners 7: Loops and Iterations - For/While Loops", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=6iF8Xb7Z3wQ", "minutes": 11, "watch": "Optional refresher on break/continue and while loops."},
            ],
            "practice_md": md("""
                In the venv REPL: `from stackscout.text import tokenize` and set
                `toks = tokenize("Senior Python/Django dev, Python + React.js")`. Produce (1) the unique tokens in
                first-seen order with `dict.fromkeys`, (2) every neighbouring pair joined by a space with `pairwise`,
                (3) a set comprehension of tokens longer than 4 characters. Predict each result before you press Enter.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "JavaScript arrays & objects",
            "minutes": 20,
            "why_md": md("""
                React props are objects, lists of jobs are arrays, and React state must be updated by creating
                *new* arrays and objects. Destructuring is how every component receives props, `map` is how every
                list renders, and a shallow-copy mistake is the most common "why didn't my UI update?" bug.
            """),
            "body_md": md("""
                ### Objects and arrays
                ```js
                const job = { id: "job-001", title: "Backend Engineer", company: "Nimbus Labs", skills: ["python", "redis"] };
                job.title;            // 'Backend Engineer'
                job["company"];       // 'Nimbus Labs' - bracket form for dynamic keys
                job.salary;           // undefined (no error, unlike Python's KeyError)
                Object.keys(job);     // ['id', 'title', 'company', 'skills']
                Object.entries({ py: 2, js: 1 });   // [['py', 2], ['js', 1]] - like dict.items()
                ```

                ### Destructuring
                ```js
                const { title, company, location = "Remote" } = job;   // default used when the key is missing
                const [first, ...rest] = job.skills;                   // 'python', ['redis']
                const { title: jobTitle } = job;                       // rename while destructuring
                function JobCard({ job, onSave }) { /* ... */ }        // exactly how React props arrive (day 6)
                ```

                ### Spread and rest
                ```js
                const updated = { ...job, title: "Senior Backend Engineer" };   // copy, then override one key
                const more = [...job.skills, "docker"];                         // copy, then append
                const sum = (...nums) => nums.reduce((a, b) => a + b, 0);       // rest parameter
                sum(1, 2, 3);                                                   // 6
                ```
                Later keys win: `{ ...job, title: "X" }` overrides, `{ title: "X", ...job }` does not.

                ### The array toolbox (you will use these daily in React)
                ```js
                const jobs = [
                  { id: "a", skills: ["python", "redis"], score: 80 },
                  { id: "b", skills: ["react"], score: 55 },
                  { id: "c", skills: ["python", "react"], score: 92 },
                ];
                jobs.map((j) => j.id);                              // ['a', 'b', 'c']
                jobs.filter((j) => j.skills.includes("python"));    // jobs a and c (a NEW array)
                jobs.find((j) => j.score > 90);                     // the object for c (or undefined)
                jobs.some((j) => j.skills.length === 0);            // false
                jobs.every((j) => j.score >= 50);                   // true
                jobs.reduce((total, j) => total + j.score, 0);      // 227
                ```
                | Python | JavaScript |
                |---|---|
                | `[f(x) for x in xs]` | `xs.map(f)` |
                | `[x for x in xs if p(x)]` | `xs.filter(p)` |
                | `next((x for x in xs if p(x)), None)` | `xs.find(p)` (returns `undefined`) |
                | `any(...)` / `all(...)` | `xs.some(p)` / `xs.every(p)` |
                | `sum(...)`, folding | `xs.reduce(fn, initial)` |
                | `x in xs` | `xs.includes(x)` |

                ### Shallow copies - the number one React state bug
                ```js
                const copy = { ...job };
                copy.skills.push("docker");      // ALSO changes job.skills - the inner array is shared!
                const safe = { ...job, skills: [...job.skills, "docker"] };   // copy every level you change
                const deep = structuredClone(job);                            // full deep copy when you need one
                ```
                Some array methods mutate in place: `push`, `pop`, `splice`, `sort`, `reverse`. Prefer the copying
                versions `toSorted()`, `toReversed()`, `toSpliced()` (ES2023) or `[...xs].sort()`. And beware the
                default sort compares **strings**: `[10, 9, 1].sort()` gives `[1, 10, 9]`; use `sort((a, b) => a - b)`.

                ### Set and Map
                ```js
                const unique = [...new Set(["python", "react", "python"])];   // ['python', 'react']
                const counts = new Map();
                for (const s of ["python", "react", "python"]) {
                  counts.set(s, (counts.get(s) || 0) + 1);
                }
                counts.get("python");    // 2
                counts.size;             // 2
                ```
                `Map` keeps insertion order and accepts any key type; plain objects turn keys into strings.

                **Interview angle:** "Is `{...obj}` a deep copy?" No - it copies one level; nested arrays/objects are
                shared. "Why does React want a new array instead of `push`?" React compares references to decide
                what changed; mutating keeps the same reference, so the UI may not update.
            """),
            "key_points": [
                "Destructure props: `function Card({ job, onSave })`",
                "Spread copies ONE level: `{ ...obj, key: v }`, `[...arr, x]`",
                "map/filter return new arrays; push/sort/splice mutate",
                "`find` returns the item or `undefined`; `some`/`every` return booleans",
                "Default `sort()` compares strings - pass `(a, b) => a - b` for numbers",
                "`[...new Set(xs)]` dedupes; `Map` for counts with any key type",
            ],
            "resources": [
                {"title": "MDN - Array (all methods, with mutating ones marked)", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array", "kind": "docs"},
                {"title": "MDN - Destructuring", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring", "kind": "docs"},
                {"title": "MDN - Spread syntax (...)", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax", "kind": "docs"},
                {"title": "javascript.info - Array methods", "url": "https://javascript.info/array-methods", "kind": "docs"},
                {"title": "MDN - Map", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map", "kind": "docs"},
            ],
            "videos": [
                {"title": "8 Must Know JavaScript Array Methods", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=R8rmfD9Y5-c", "minutes": 10, "watch": "Whole video."},
                {"title": "Why Is Array/Object Destructuring So Useful And How To Use It", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=NIq3qLaHCIs", "minutes": 13, "watch": "Whole video - you will destructure props from day 6 on."},
            ],
            "practice_md": md("""
                Create `scratch/day02.js` with three job objects like the ones above. Print, with `console.log` and
                `JSON.stringify`: (1) every unique skill, sorted; (2) a `Map` of skill -> count converted with
                `Object.fromEntries(counts)`; (3) a new array where each job gains `skillCount` - then print the
                original array to prove you did not mutate it. Run with `node scratch/day02.js`.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Command line & Linux basics",
            "minutes": 15,
            "why_md": md("""
                Every tool you will use - git, python, npm, docker, uvicorn, celery - is a command-line program, and
                every server you deploy to runs Linux. Knowing paths, PATH, environment variables, pipes and `grep`
                is how you debug "command not found", find where something is defined, and read logs fast.
            """),
            "body_md": md("""
                ### Paths
                - **Absolute** paths start at a root: `C:\\Users\\you\\StackScout` (PowerShell) or
                  `/c/Users/you/StackScout` (Git Bash spells drive `C:` as `/c`).
                - **Relative** paths start where you are: `backend/stackscout`, `.` (here), `..` (parent), `~` (home).
                - Python resolves relative paths against the **current working directory**, not the script's folder.
                  `open("data/samples/jobs.json")` works from the repo root and fails from `backend/`. Tomorrow you
                  will build paths from `pathlib.Path(__file__)` to avoid exactly this.

                ### Git Bash vs PowerShell
                | Task | Git Bash (Linux-style) | PowerShell |
                |---|---|---|
                | read a variable | `echo $HOME` | `$env:USERPROFILE` |
                | set for this session | `export STACKSCOUT_ENV=dev` | `$env:STACKSCOUT_ENV = "dev"` |
                | which program runs | `which python` | `Get-Command python` |
                | search file contents | `grep -rn "react" backend` | `Select-String -Path backend\\*.py -Pattern react` |
                | first lines | `head -5 file` | `Get-Content file -TotalCount 5` |
                | page through | `less file` (q quits) | `Get-Content file \\| more` |
                | count lines | `wc -l file` | `(Get-Content file).Count` |
                Git Bash commands work the same on Linux servers and in Docker containers - worth the muscle memory.

                ### Environment variables and PATH
                Environment variables are key/value settings every program inherits from the shell that starts it.
                `PATH` is the list of folders searched when you type a command; "command not found" / "is not
                recognized" means the program is not in any of them. **Activating a venv simply puts
                `.venv\\Scripts` first on PATH** - that is why `python` then means the venv's Python.
                ```bash
                echo $PATH | tr ':' '\\n' | head -5   # Git Bash: one folder per line
                which python                         # before and after activating the venv
                export STACKSCOUT_ENV=dev            # only this terminal and its children see it
                python -c "import os; print(os.environ.get('STACKSCOUT_ENV', 'unset'))"
                ```
                ```powershell
                $env:Path -split ';' | Select-Object -First 5
                $env:STACKSCOUT_ENV = "dev"
                ```
                Config and secrets reach apps through environment variables (you will read `GEMINI_API_KEY` this
                way in week 7). A variable set in one terminal does not exist in another; `setx` (Windows) or
                `~/.bashrc` (bash) make it permanent.

                ### Pipes and redirection
                A pipe `|` feeds one program's **stdout** into the next program's stdin. Small tools combine into
                powerful one-liners:
                ```bash
                grep -o '"company": "[^"]*"' data/samples/jobs.json | sort | uniq -c | sort -rn | head -3
                grep -c -i docker data/samples/jobs.json     # 4 lines mention Docker
                python -m pytest -q > results.txt            # stdout to a file (overwrite)
                python -m pytest -q >> results.txt           # append
                python bad.py 2> errors.txt                  # stderr (stream 2) to a file
                python bad.py > all.txt 2>&1                 # both streams to one file
                ```
                Programs print results to stdout and problems to **stderr** - your day 5 CLI will do the same.

                **Windows gotcha:** in Windows PowerShell 5.1, `>` writes **UTF-16** files. Python then fails with
                `UnicodeDecodeError: 'utf-8' codec can't decode byte 0xff`. Use Git Bash for text plumbing, or
                `| Out-File -Encoding utf8 file.txt` in PowerShell.

                ### grep essentials
                ```bash
                grep -n "k8s" backend/stackscout/skills.py     # -n line numbers
                grep -rni "postgres" data/                     # -r recursive, -i ignore case
                grep -o -i "remote[a-z-]*" data/samples/jobs.json | sort | uniq -c   # -o only the match
                grep -v "^#" notes.txt                         # -v invert: lines NOT matching
                ```

                **Interview angle:** "What happens when you type `python` and press Enter?" The shell splits the
                line, searches each PATH folder in order for an executable named `python`, starts it with the
                current environment and connects stdin/stdout/stderr to your terminal.
            """),
            "key_points": [
                "Relative paths resolve against the current working directory",
                "PATH = folders searched for commands; venv activation prepends .venv\\Scripts",
                "Env vars are inherited by child processes only; `export` (bash) / `$env:X =` (PowerShell)",
                "`|` pipes stdout; `>` overwrite, `>>` append, `2>` stderr, `2>&1` merge",
                "grep: -n lines, -r recursive, -i case, -o only match, -c count, -v invert",
                "Windows PowerShell 5.1 `>` writes UTF-16 - use Git Bash or Out-File -Encoding utf8",
            ],
            "resources": [
                {"title": "The Missing Semester (MIT) - Course overview + the shell", "url": "https://missing.csail.mit.edu/2020/course-shell/", "kind": "course"},
                {"title": "The Missing Semester (MIT) - Shell tools and scripting", "url": "https://missing.csail.mit.edu/2020/shell-tools/", "kind": "course"},
                {"title": "Ubuntu - The Linux command line for beginners", "url": "https://ubuntu.com/tutorials/command-line-for-beginners", "kind": "article"},
                {"title": "PowerShell - about_Environment_Variables", "url": "https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_environment_variables", "kind": "docs"},
                {"title": "GNU grep manual", "url": "https://www.gnu.org/software/grep/manual/grep.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Bash in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=I4EWvMFj37g", "minutes": 3, "watch": "Whole video."},
                {"title": "60 Linux Commands you NEED to know (in 10 minutes)", "channel": "NetworkChuck", "url": "https://www.youtube.com/watch?v=gd7BXuUQ91w", "minutes": 11, "watch": "Whole video; try each command in Git Bash as he types it."},
                {"title": "Linux Directories Explained in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=42iQKuQodW4", "minutes": 3, "watch": "Whole video - you will meet /etc, /var and /usr inside Docker in week 10."},
            ],
            "practice_md": md("""
                In Git Bash at the repo root: run `which python` before and after activating the venv
                (`source backend/.venv/Scripts/activate`) and explain the difference. Then count how many sample jobs
                mention Kubernetes (`grep -c -i kubernetes data/samples/jobs.json`) and list every distinct location
                with `grep -o '"location": "[^"]*"' data/samples/jobs.json | sort -u`.
            """),
        },
    ],
    "mission": {
        "title": "Skill extractor with an alias dictionary",
        "goal_md": md("""
            Job posts say "Postgres", "React.js" and "k8s"; resumes say "PostgreSQL", "React" and "Kubernetes".
            Matching is useless until both sides speak the same canonical language. Today you build
            `backend/stackscout/skills.py`: an alias table, a lookup function and `extract_skills()` - the stage
            that turns yesterday's tokens into a set of skills.
        """),
        "steps": [
            {"title": "Create skills.py with the canonical list", "detail_md": md("""
                Create `backend/stackscout/skills.py`. Start with a list of the 31 canonical names from the contract
                below and build the table with a dict comprehension so every canonical name maps to itself:
                ```python
                from stackscout.text import tokenize

                CANONICAL_SKILLS = ["python", "javascript", ...]   # all 31 from the contract
                SKILL_ALIASES: dict[str, str] = {name: name for name in CANONICAL_SKILLS}
                ```
            """)},
            {"title": "Add the aliases", "detail_md": md("""
                ```python
                SKILL_ALIASES.update({
                    "py": "python",
                    "js": "javascript",
                    # ... every alias from the contract, keys lowercase
                })
                ```
                Add your own too (`"postgresql"` variants, `"gke"` -> `"kubernetes"` ...), but avoid aliases that are
                everyday English words - they create false positives.
            """)},
            {"title": "Write canonical_skill()", "detail_md": md("""
                ```python
                def canonical_skill(token: str) -> str | None:
                    \"\"\"Case-insensitive alias lookup; None when unknown.\"\"\"
                    ...
                ```
                One line: strip, lowercase, then `dict.get` (which already returns `None` for a missing key).
            """)},
            {"title": "Write extract_skills()", "detail_md": md("""
                ```python
                def extract_skills(text: str) -> set[str]:
                    ...
                ```
                Pseudo-code: `tokens = tokenize(text)`; for each token, look it up and add hits to a set; then for
                each neighbouring pair (`zip(tokens, tokens[1:])` or `itertools.pairwise(tokens)`) look up
                `f"{a} {b}"` - that is how a two-word skill such as `"machine learning"` would be found.
            """)},
            {"title": "Try it", "detail_md": md("""
                From `backend/` with the venv active:
                ```powershell
                python -c "from stackscout.skills import extract_skills as e; print(sorted(e('Senior Python/Django dev, Postgres + React.js, k8s nice to have')))"
                ```
                Expected: `['django', 'kubernetes', 'postgresql', 'python', 'react']`. Note the `sorted(...)`: sets print
                in an arbitrary order.
            """)},
            {"title": "Audit the table with grep", "detail_md": md("""
                From the repo root in Git Bash, confirm the trickier aliases are present:
                ```bash
                grep -n -E '"(k8s|golang|tailwindcss|node\\.js)"' backend/stackscout/skills.py
                ```
                Four lines should come back. (Escaping the dot makes it literal.)
            """)},
            {"title": "Run the checkpoint", "detail_md": md("""
                On the **Build** page press **Run checks**. The day-02 tests check every required canonical name and
                alias, case/whitespace handling in `canonical_skill`, and `extract_skills` on several job snippets.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                git add backend/stackscout/skills.py
                git commit -m "feat(skills): alias table + extract_skills (day 2)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/skills.py`**
            - `SKILL_ALIASES: dict[str, str]` mapping lowercase alias -> canonical lowercase skill name. It must contain
              at least these canonical skills: `python, javascript, typescript, react, nextjs, nodejs, fastapi, django,
              flask, postgresql, mysql, mongodb, redis, celery, docker, kubernetes, aws, gcp, azure, git, linux, sql,
              graphql, tailwind, redux, java, c++, go, rust, llm, pytorch`; and at least these aliases:
              `'py'->'python'`, `'js'->'javascript'`, `'ts'->'typescript'`, `'react.js'->'react'`, `'reactjs'->'react'`,
              `'next.js'->'nextjs'`, `'node'->'nodejs'`, `'node.js'->'nodejs'`, `'postgres'->'postgresql'`,
              `'mongo'->'mongodb'`, `'k8s'->'kubernetes'`, `'golang'->'go'`, `'tailwindcss'->'tailwind'`.
              Every canonical name also maps to itself.
            - `canonical_skill(token: str) -> str | None` - case-insensitive lookup in `SKILL_ALIASES` (strip surrounding
              whitespace first); `None` if unknown. For example `canonical_skill("  React.JS ") == "react"` and
              `canonical_skill("cobol") is None`.
            - `extract_skills(text: str) -> set[str]` - `tokenize(text)` (from `stackscout.text`) and map each token with
              `canonical_skill`, also checking two-word phrases joined by a space (e.g. `'machine learning'` if you add
              it); return the set of canonical skills found.
              `extract_skills('Senior Python/Django dev, Postgres + React.js, k8s nice to have') == {'python', 'django', 'postgresql', 'react', 'kubernetes'}`;
              `extract_skills('') == set()`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "skills.py exists", "required": True,
             "paths": ["backend/stackscout/skills.py"]},
            {"id": "tests", "type": "pytest", "suite": "day-02", "label": "Forge day-02 tests pass", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add two-word skills (`'machine learning'` -> `'ml'`, `'github actions'` -> `'github-actions'`) and prove the pair check finds them.",
            "False positives: `extract_skills('We go fast')` returns `{'go'}`. Sketch (in a comment) one rule that would avoid it without losing `Go (golang)`.",
            "Write `backend/tests/test_skills.py` with three tests of your own (pytest becomes formal on day 5).",
        ],
        "commit_message": "feat(skills): alias table + extract_skills (day 2)",
        "demo_md": md("""
            From `backend/` with the venv active:
            ```text
            > python -c "from stackscout.skills import extract_skills as e; print(sorted(e('Senior Python/Django dev, Postgres + React.js, k8s nice to have')))"
            ['django', 'kubernetes', 'postgresql', 'python', 'react']
            > python -c "from stackscout.skills import canonical_skill as c; print(c(' Node.JS '), c('cobol'))"
            nodejs None
            ```
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d02-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which expression creates an **empty set** in Python?",
                     "options": ["{}", "set()", "[]", "()"], "answer": 1,
                     "explain_md": "`set()` is the only way to write an empty set. `{}` is an empty **dict** (dicts claimed the braces first), `[]` is a list and `()` a tuple."},
                    {"id": "d02-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "You check `skill in collection` millions of times. Which collection makes each check O(1) on average?",
                     "options": ["list", "tuple", "set", "str"], "answer": 2,
                     "explain_md": "Sets (and dict keys) are hash tables: one hash, one bucket lookup. Lists and tuples scan every item, so membership is O(n)."},
                    {"id": "d02-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "Which JavaScript array method returns a **new array** containing only the elements that pass a test?",
                     "options": ["map", "filter", "find", "forEach"], "answer": 1,
                     "explain_md": "`filter` keeps the elements whose callback returns truthy. `map` transforms every element, `find` returns the first match (not an array) and `forEach` returns `undefined`."},
                    {"id": "d02-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "In Git Bash, which command tells you **which** `python` executable will run when you type `python`?",
                     "options": ["which python", "cd python", "echo python", "ls python"], "answer": 0,
                     "explain_md": "`which` walks PATH the same way the shell does and prints the first match. In PowerShell the equivalent is `Get-Command python`."},
                    {"id": "d02-e5", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank so the loop prints `1 python` then `2 react`:\n\n```python\nfor i, tok in ____([\"python\", \"react\"], start=1):\n    print(i, tok)\n```",
                     "answers": ["enumerate"], "match": "ci",
                     "explain_md": "`enumerate(iterable, start=1)` yields `(index, item)` pairs, so you never need `range(len(...))`."},
                    {"id": "d02-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "What is the difference between `cmd > out.txt` and `cmd >> out.txt`?",
                     "options": ["`>` overwrites the file, `>>` appends to it", "`>` appends, `>>` overwrites", "`>>` also captures stderr", "There is no difference"], "answer": 0,
                     "explain_md": "`>` truncates and writes; `>>` appends. Neither captures stderr - that needs `2>` or `2>&1`."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d02-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nresume = {\"python\", \"react\", \"redis\"}\njob = {\"python\", \"docker\", \"redis\"}\nprint(sorted(job - resume), sorted(resume & job))\n```",
                     "answers": ["['docker'] ['python', 'redis']"],
                     "explain_md": "`job - resume` is what the job wants that the resume lacks (`docker`); `resume & job` is the overlap. `sorted` turns each set into an ordered list so the output is deterministic."},
                    {"id": "d02-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ntokens = [\"senior\", \"python\", \"dev\"]\nprint([f\"{a} {b}\" for a, b in zip(tokens, tokens[1:])])\n```",
                     "answers": ["['senior python', 'python dev']"],
                     "explain_md": "`tokens[1:]` is one shorter, and `zip` stops at the shortest input, so you get exactly the two neighbouring pairs."},
                    {"id": "d02-m3", "type": "output", "topic": "react",
                     "prompt_md": "What does this print?\n\n```js\nconst job = { title: \"Dev\", skills: [\"python\"] };\nconst copy = { ...job };\ncopy.title = \"Senior Dev\";\ncopy.skills.push(\"react\");\nconsole.log(job.title, job.skills.length);\n```",
                     "answers": ["Dev 2"],
                     "explain_md": "Spread copies one level. Reassigning `copy.title` replaces a primitive on the copy only, but `copy.skills` is the **same array** as `job.skills`, so the push shows up in both."},
                    {"id": "d02-m4", "type": "output", "topic": "react",
                     "prompt_md": "What does this print?\n\n```js\nconst counts = [\"py\", \"js\", \"py\"].reduce((acc, s) => ({ ...acc, [s]: (acc[s] || 0) + 1 }), {});\nconsole.log(JSON.stringify(counts), [10, 9, 1].sort().join(\",\"));\n```",
                     "answers": ["{\"py\":2,\"js\":1} 1,10,9"],
                     "explain_md": "`reduce` folds into an object, creating keys in first-seen order. The default `sort()` compares values as **strings**, so `\"10\" < \"9\"` and the result is `1,10,9` - pass `(a, b) => a - b` for numeric order."},
                    {"id": "d02-m5", "type": "multi", "topic": "python",
                     "prompt_md": "Select all that apply: which expressions evaluate to `True`?",
                     "options": ["\"java\" in \"javascript\"", "\"java\" in [\"javascript\"]", "\"py\" in {\"py\": \"python\"}", "1 in {\"1\"}"],
                     "answers": [0, 2],
                     "explain_md": "For a str, `in` is a substring test (true). For a list it needs an equal item (false). For a dict it checks keys (true). `1` (int) is not equal to `\"1\"` (str), so the last is false."},
                    {"id": "d02-m6", "type": "mcq", "topic": "stack",
                     "prompt_md": "`python` works in your activated terminal, but a second terminal says *'python' is not recognized*. What is the most likely explanation?",
                     "options": ["Python was uninstalled", "The second terminal's PATH does not include the venv's Scripts folder because activation only affects the terminal where it ran", "Environment variables are shared, so the venv is broken", "PowerShell cannot run Python"], "answer": 1,
                     "explain_md": "Activation changes PATH for that shell session only. A new terminal starts with the default PATH - activate again (or call `.venv\\Scripts\\python` directly)."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d02-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `ngrams(tokens, n)` returning every run of `n` consecutive tokens joined by a single space,
                        in order. If there are fewer than `n` tokens, return `[]`. Assume `n >= 1`.

                        `ngrams(["machine", "learning", "engineer"], 2)` -> `["machine learning", "learning engineer"]`
                        `ngrams(["a", "b", "c"], 3)` -> `["a b c"]`
                     """),
                     "starter": "def ngrams(tokens: list[str], n: int) -> list[str]:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "bigrams", "code": "assert ngrams(['machine', 'learning', 'engineer'], 2) == ['machine learning', 'learning engineer']"},
                         {"name": "unigrams", "code": "assert ngrams(['a', 'b', 'c'], 1) == ['a', 'b', 'c']"},
                         {"name": "exact length", "code": "assert ngrams(['a', 'b', 'c'], 3) == ['a b c']"},
                         {"name": "too short", "code": "assert ngrams(['a'], 2) == []\nassert ngrams([], 1) == []"},
                     ],
                     "solution": "def ngrams(tokens: list[str], n: int) -> list[str]:\n    return [\" \".join(tokens[i:i + n]) for i in range(len(tokens) - n + 1)]\n",
                     "explain_md": "There are `len(tokens) - n + 1` windows; slice each one and join it. When the list is shorter than `n`, the range is empty, so you get `[]` for free. Your mission's pair check is the `n = 2` case."},
                    {"id": "d02-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `groupBySkill(jobs)`. Each job is `{ id, skills }`. Return a plain object mapping each skill to
                        the array of job ids that mention it, ids in input order, each id at most once per skill.

                        `groupBySkill([{ id: "a", skills: ["python", "redis"] }, { id: "b", skills: ["python"] }])`
                        -> `{ python: ["a", "b"], redis: ["a"] }`
                     """),
                     "starter": "function groupBySkill(jobs) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "two jobs", "code": "assert.deepStrictEqual(groupBySkill([{ id: 'a', skills: ['python', 'redis'] }, { id: 'b', skills: ['python'] }]), { python: ['a', 'b'], redis: ['a'] })"},
                         {"name": "empty input", "code": "assert.deepStrictEqual(groupBySkill([]), {})"},
                         {"name": "duplicate skill in one job", "code": "assert.deepStrictEqual(groupBySkill([{ id: 'c', skills: ['go', 'go'] }]), { go: ['c'] })"},
                     ],
                     "solution": "function groupBySkill(jobs) {\n  const out = {};\n  for (const { id, skills } of jobs) {\n    for (const skill of new Set(skills)) {\n      (out[skill] ??= []).push(id);\n    }\n  }\n  return out;\n}\n",
                     "explain_md": "Destructure each job, dedupe its skills with a `Set`, and append the id to that skill's array, creating it on first use (`??=` assigns only when the key is missing; `if (!out[skill]) out[skill] = []` is equivalent)."},
                    {"id": "d02-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": "Why does `extract_skills` look up whole tokens (and neighbouring pairs) instead of checking `alias in text` for every alias?",
                     "options": [
                         "Substring checks are slower but more accurate",
                         "Substring checks produce false positives such as `java` inside `javascript` or `go` inside `google`; token lookups only match whole words",
                         "Python cannot search for substrings in long strings",
                         "Token lookups find more skills because they ignore punctuation",
                     ], "answer": 1,
                     "explain_md": "`in` on a string is a substring test, so `\"java\" in \"javascript\"` is `True`. Tokenizing first and looking up whole tokens in a dict is both faster (O(1) per token) and avoids those false matches. Pairs extend it to two-word skills."},
                    {"id": "d02-h4", "type": "mcq", "topic": "stack",
                     "prompt_md": "A teammate runs `python export.py > jobs.json` in Windows PowerShell 5.1. Loading the file with `json.load(open(\"jobs.json\", encoding=\"utf-8\"))` then fails with `UnicodeDecodeError ... byte 0xff in position 0`. What happened?",
                     "options": [
                         "export.py printed invalid JSON",
                         "PowerShell 5.1's `>` wrote the file as UTF-16 (BOM bytes FF FE), not UTF-8",
                         "json.load cannot read files larger than 1 MB",
                         "Windows locks files created by redirection",
                     ], "answer": 1,
                     "explain_md": "In Windows PowerShell 5.1 redirection uses UTF-16LE with a byte-order mark (0xFF 0xFE). Fix it by having the script write the file itself with `encoding=\"utf-8\"`, using Git Bash, or `| Out-File -Encoding utf8`."},
                ],
            },
        ],
    },
})
