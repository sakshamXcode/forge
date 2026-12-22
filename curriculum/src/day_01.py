"""Day 1 - Hello, StackScout. (Gold-standard example for every other day file.)"""
from _build import md, write_day

write_day({
    "day": 1,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Hello, StackScout",
    "tagline": "Every pipeline starts with clean text - and every career starts with a first push.",
    "summary_md": md("""
        Today you set up your Python workspace, learn the string tools that clean messy job posts,
        get the JavaScript basics React is built on, and make your first real commit to StackScout.
        **Ship:** `normalize()` + `tokenize()` in `backend/stackscout/text.py`, pushed to GitHub.
    """),
    "minutes": {"learn": 60, "build": 60, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Python setup, variables, types & strings",
            "minutes": 25,
            "why_md": md("""
                Every backend you touch in this program is Python. A per-project virtual environment keeps
                dependencies from colliding (startups pin versions per service), and string handling is the
                first stage of StackScout's pipeline: job posts arrive messy - mixed case, slashes, tabs,
                punctuation - and everything downstream depends on cleaning them.
            """),
            "body_md": md("""
                ### 1. A virtual environment per project
                A **venv** is a private package folder for one project. Never `pip install` into the global Python.

                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                py -m venv .venv                  # create it once
                .venv\\Scripts\\Activate.ps1        # activate (PowerShell)
                # Git Bash:  source .venv/Scripts/activate
                python -m pip install pytest      # installs into THIS project only
                python --version                  # Python 3.12.x
                ```
                If PowerShell refuses to run the activate script: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (once).
                `.venv/` is listed in `.gitignore` - it is never committed.

                ### 2. Values and types
                Names point at objects; objects have types.
                ```python
                title = "Senior Python Developer"   # str
                years = 3                           # int
                salary_k = 120.5                    # float
                remote = True                       # bool
                equity = None                       # "no value"
                print(type(years), type(salary_k))  # <class 'int'> <class 'float'>
                print(7 / 2, 7 // 2, 7 % 2)         # 3.5 3 1
                ```
                `/` always returns a float, `//` floors, `%` is the remainder.

                ### 3. f-strings
                ```python
                company, score = "Nimbus Labs", 87.456
                print(f"{company}: {score:.1f}% match")   # Nimbus Labs: 87.5% match
                print(f"{score=}")                         # score=87.456   (debug form)
                ```

                ### 4. String methods return NEW strings (strings are immutable)
                ```python
                raw = "  Senior/Lead  PYTHON\\tDev\\n"
                raw.lower()             # '  senior/lead  python\\tdev\\n'
                raw.strip()             # 'Senior/Lead  PYTHON\\tDev'
                raw.replace("/", " ")   # '  Senior Lead  PYTHON\\tDev\\n'
                raw.split()             # ['Senior/Lead', 'PYTHON', 'Dev']   <- no argument: any whitespace run
                " ".join(["a", "b"])    # 'a b'
                "(C++!".strip("(!")     # 'C++'   strip removes ANY of these chars from both ends
                ```
                Chaining is idiomatic: `" ".join(raw.lower().split())` gives `'senior/lead python dev'`.

                ### 5. Indexing and slicing
                ```python
                s = "stackscout"
                s[0], s[-1]     # ('s', 't')
                s[:5], s[5:]    # ('stack', 'scout')
                s[::-1]         # 'tuocskcats'
                ```

                ### 6. A first loop (deeper tomorrow)
                ```python
                tokens = []
                for piece in "Python, React.js & C++!".split():
                    word = piece.strip(",!&")
                    if word:                      # '' is falsy, so empty pieces are skipped
                        tokens.append(word.lower())
                print(tokens)                     # ['python', 'react.js', 'c++']
                ```
                Checking "does this piece contain at least one letter or digit?" is
                `any(ch.isalnum() for ch in word)` - you will use exactly this in today's mission.
            """),
            "key_points": [
                "One venv per project; activate it before pip install; never commit .venv",
                "`/` returns a float, `//` floors, `%` is the remainder",
                "f\"{x:.1f}\" formats, f\"{x=}\" debugs",
                "Strings are immutable - methods return new strings",
                "`split()` with no argument splits on any whitespace and drops empty pieces",
                "'' , 0, None and [] are falsy",
            ],
            "resources": [
                {"title": "The Python Tutorial - An Informal Introduction to Python", "url": "https://docs.python.org/3/tutorial/introduction.html", "kind": "docs"},
                {"title": "Built-in string methods (reference)", "url": "https://docs.python.org/3/library/stdtypes.html#string-methods", "kind": "docs"},
                {"title": "venv - Creation of virtual environments", "url": "https://docs.python.org/3/library/venv.html", "kind": "docs"},
                {"title": "Real Python - Python's F-String for String Interpolation and Formatting", "url": "https://realpython.com/python-f-strings/", "kind": "article"},
            ],
            "videos": [
                {"title": "Python Tutorial for Beginners 2: Strings - Working with Textual Data", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=k9TUPpGqYTo", "minutes": 21, "watch": "Whole video - the best 20 minutes on strings."},
                {"title": "Python Tutorial: VENV (Windows) - How to Use Virtual Environments with the Built-In venv Module", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=APOPm01BVrk", "minutes": 10, "watch": "Watch before you create backend/.venv."},
                {"title": "Learn Python - Full Course for Beginners [Tutorial]", "channel": "freeCodeCamp.org", "url": "https://www.youtube.com/watch?v=rfscVS0vtbw", "watch": "Reference only: use the chapter list to jump to 'Working with Strings' if Corey's video was too fast."},
            ],
            "practice_md": md("""
                In the activated venv run `python` and turn `"  Full-Stack Engineer | React/Node | REMOTE  "` into
                `"full-stack engineer react node remote"` using only `replace`, `lower`, `split` and `join`.
                Then print it with an f-string that also shows its length: `f"{s} ({len(s)} chars)"`.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "JavaScript essentials I",
            "minutes": 15,
            "why_md": md("""
                React is just JavaScript. Most bugs juniors hit in React are JavaScript bugs - `==` coercion,
                reassigning `const`, confusing `undefined` and `null`. You will read this syntax in every component
                from day 6 onward.
            """),
            "body_md": md("""
                ### Declaring values
                ```js
                const company = "Nimbus Labs";   // cannot be reassigned - your default
                let count = 0;                   // reassignable
                count += 1;
                // var: function-scoped and hoisted - do not use it in modern code
                const tags = [];
                tags.push("react");              // fine: const freezes the binding, not the value
                ```

                ### Primitive types
                `string`, `number` (ints and floats share one type), `boolean`, `null`, `undefined`, `bigint`, `symbol`.
                ```js
                typeof 42          // 'number'
                typeof "hi"        // 'string'
                typeof undefined   // 'undefined'
                typeof null        // 'object'   <- a 30-year-old bug, memorise it
                0.1 + 0.2 === 0.3  // false      <- floating point, same as Python
                ```

                ### Template literals (JavaScript's f-strings)
                ```js
                const score = 87.456;
                console.log(`${company}: ${score.toFixed(1)}% match`);  // Nimbus Labs: 87.5% match
                ```

                ### Equality: always ===
                ```js
                0 == ""             // true   (type coercion!)
                0 === ""            // false
                null == undefined   // true
                null === undefined  // false
                ```

                ### Functions
                ```js
                function normalize(text) {
                  return text.toLowerCase().trim();
                }
                const tokenize = (text) => normalize(text).split(/\\s+/).filter(Boolean);
                tokenize("  React  Node ");   // ['react', 'node']
                ```
                Arrow functions are the house style in React code (`const Button = () => ...`).
                A one-expression arrow returns its value implicitly.

                ### Python -> JavaScript cheat sheet
                | Python | JavaScript |
                |---|---|
                | `s.lower()` | `s.toLowerCase()` |
                | `s.strip()` | `s.trim()` |
                | `s.split()` | `s.split(/\\s+/).filter(Boolean)` |
                | `" ".join(xs)` | `xs.join(" ")` |
                | `f"{x}"` | `` `${x}` `` |
                | `len(s)` | `s.length` |

                Run JavaScript without a browser: `node` opens a REPL, `node file.js` runs a file.
            """),
            "key_points": [
                "`const` by default, `let` when you must reassign, never `var`",
                "Always `===`, never `==`",
                "Template literals use backticks and `${}`",
                "Arrow functions: `const double = (x) => x * 2`",
                "`typeof null` is 'object'; all numbers are floating point",
            ],
            "resources": [
                {"title": "MDN - Grammar and types", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Grammar_and_types", "kind": "docs"},
                {"title": "javascript.info - Variables", "url": "https://javascript.info/variables", "kind": "docs"},
                {"title": "MDN - Functions", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions", "kind": "docs"},
            ],
            "videos": [
                {"title": "JavaScript in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=DHjqpvDnNGE", "minutes": 3, "watch": "The big picture first."},
                {"title": "JavaScript Course for Beginners – Your First Step to Web Development", "channel": "Programming with Mosh", "url": "https://www.youtube.com/watch?v=W6NZfCO5SIk", "minutes": 48, "watch": "Watch variables, constants, primitive types and functions (first ~35 minutes)."},
            ],
            "practice_md": md("""
                Create `scratch/day01.js` (the `scratch/` folder is git-ignored) with a function `initials(name)` that
                returns `"SS"` for `"sam singh"`. Use `split`, a `for...of` loop and `toUpperCase()`. Run it with
                `node scratch/day01.js`. (Round 3 of today's assessment asks for a sturdier version.)
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Git, GitHub & the terminal",
            "minutes": 20,
            "why_md": md("""
                At a startup your work only exists once it is pushed. Small, frequent, well-named commits are how
                teammates review you - and how Forge sees your progress: every mission ends with a commit and a push.
            """),
            "body_md": md("""
                ### Three places your code lives
                1. **Working tree** - the files you edit.
                2. **Staging area (index)** - what the next commit will contain (`git add`).
                3. **Repository** - the commit history (`git commit`). `git push` uploads commits to GitHub.

                ```bash
                git status                               # what changed? what is staged?
                git add backend/stackscout/text.py       # stage one file  (git add -A stages everything)
                git commit -m "feat(core): add text normalizer"
                git log --oneline -5                     # recent history
                git diff                                 # unstaged changes   (git diff --staged = staged)
                git push                                 # upload to origin/main
                ```

                ### .gitignore
                Never commit virtual environments, `node_modules`, secrets (`.env`) or build output. StackScout
                already ships a `.gitignore` covering `.venv/`, `node_modules/`, `.env`, `__pycache__/` and `scratch/`.
                If a secret is ever pushed, **rotate it first** - assume bots already scraped it.

                ### Commit messages: Conventional Commits
                `type(scope): summary` - for example `feat(core): add tokenizer`, `fix(cli): handle missing file`,
                `test: cover tokenize edge cases`, `docs: add usage section`. Small, focused commits make code review,
                changelogs and `git bisect` easy.

                ### Terminal survival kit
                | Task | Git Bash | PowerShell |
                |---|---|---|
                | where am I | `pwd` | `pwd` |
                | list files | `ls -la` | `ls` |
                | change folder | `cd backend`, `cd ..` | same |
                | make folders | `mkdir -p a/b` | `mkdir a\\b` |
                | new empty file | `touch x.py` | `ni x.py` |
                | show a file | `cat x.py` | `cat x.py` |

                Tab completes paths; the up arrow recalls history. Both save hours.
            """),
            "key_points": [
                "working tree -> `git add` -> staging -> `git commit` -> history -> `git push` -> GitHub",
                "Run `git status` before every commit",
                "Conventional Commits: feat/fix/test/docs/refactor(scope): summary",
                "Never commit .venv, node_modules or .env; rotate leaked secrets immediately",
                "Commit small, push daily",
            ],
            "resources": [
                {"title": "Pro Git - Git Basics: Getting a Git Repository (and the next sections)", "url": "https://git-scm.com/book/en/v2/Git-Basics-Getting-a-Git-Repository", "kind": "book"},
                {"title": "GitHub Docs - Hello World", "url": "https://docs.github.com/en/get-started/start-your-journey/hello-world", "kind": "docs"},
                {"title": "Conventional Commits 1.0.0", "url": "https://www.conventionalcommits.org/en/v1.0.0/", "kind": "docs"},
                {"title": "Learn Git Branching (interactive)", "url": "https://learngitbranching.js.org/", "kind": "practice"},
            ],
            "videos": [
                {"title": "Git Explained in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=hwP7WQkmECE", "minutes": 2, "watch": "Whole video."},
                {"title": "Git and GitHub for Beginners - Crash Course", "channel": "freeCodeCamp.org", "url": "https://www.youtube.com/watch?v=RGOj5yH7evk", "minutes": 69, "watch": "First 30 minutes: commits, staging and pushing."},
            ],
            "practice_md": md("""
                In a throwaway folder: `git init`, create `notes.txt`, commit it, edit it, look at `git diff`,
                stage it, commit again and read `git log --oneline`. Finally make an edit and throw it away with
                `git restore notes.txt`.
            """),
        },
    ],
    "mission": {
        "title": "Initialise the repo and build the text normaliser",
        "goal_md": md("""
            StackScout's pipeline starts with clean text. Today you create the Python package and the two functions
            every later stage depends on: `normalize()` and `tokenize()`. By tonight `main` on GitHub holds your
            first real commit.
        """),
        "steps": [
            {"title": "Open the repo", "detail_md": md("""
                Forge created `C:\\Users\\you\\StackScout` and connected it to GitHub. Open it with
                `code C:\\Users\\you\\StackScout` and read `README.md` - it is the product brief you will build for 84 days.
            """)},
            {"title": "Create the virtual environment", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                py -m venv .venv
                .venv\\Scripts\\Activate.ps1
                python -m pip install --upgrade pip pytest
                ```
                Forge's checks use `backend\\.venv` automatically.
            """)},
            {"title": "Create the package", "detail_md": md("""
                Create `backend/stackscout/__init__.py` containing:
                ```python
                __version__ = "0.1.0"
                ```
                A folder with `__init__.py` is a *package*; `import stackscout` now works from `backend/`.
            """)},
            {"title": "Write normalize()", "detail_md": md("""
                In `backend/stackscout/text.py`:
                ```python
                def normalize(text: str) -> str:
                    \"\"\"Lowercase, turn / and | into spaces, collapse whitespace, strip.\"\"\"
                    ...
                ```
                Hint: `replace` twice, then `" ".join(text.split())` collapses every whitespace run (spaces, tabs,
                newlines) and strips both ends in one move.
            """)},
            {"title": "Write tokenize()", "detail_md": md("""
                ```python
                STRIP_CHARS = ",;:!?()[]{}\\"'."

                def tokenize(text: str) -> list[str]:
                    \"\"\"Split normalized text into tokens, keeping c++, c#, node.js intact.\"\"\"
                    ...
                ```
                Normalize first, split on whitespace, `strip(STRIP_CHARS)` each piece, and keep it only if
                `any(ch.isalnum() for ch in piece)`. Order and duplicates are kept.
            """)},
            {"title": "Try it", "detail_md": md("""
                From `backend/` with the venv active:
                ```powershell
                python -c "from stackscout.text import tokenize; print(tokenize('Python, React.js & C++!'))"
                ```
                Expected: `['python', 'react.js', 'c++']`.
            """)},
            {"title": "Run the checkpoint", "detail_md": md("""
                On the **Build** page press **Run checks**. Forge runs its day-01 tests against your code and shows
                exactly which case fails and why.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git status
                git add backend/stackscout
                git commit -m "feat(core): text normalize + tokenize (day 1)"
                git push
                ```
                Or press **Commit & push** on the Build page - but typing it yourself today is the point.
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/__init__.py`** defines `__version__ = "0.1.0"` (a `str`).

            **`backend/stackscout/text.py`**
            - `normalize(text: str) -> str` - lowercase; replace every `/` and `|` with a space; collapse any run of
              whitespace (spaces, tabs, newlines) to one space; strip both ends.
              `normalize("  Senior/Lead  Python\\tDev\\n") == "senior lead python dev"`, `normalize("") == ""`.
            - `tokenize(text: str) -> list[str]` - `normalize(text)`, split on whitespace, strip the characters
              `,;:!?()[]{}"'.` from both ends of each piece, drop pieces with no letter or digit, keep order and duplicates.
              `tokenize("Python, React.js & C++!") == ["python", "react.js", "c++"]`,
              `tokenize("We use Go.") == ["we", "use", "go"]`, `tokenize("C# (remote).") == ["c#", "remote"]`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Package files exist", "required": True,
             "paths": ["backend/stackscout/__init__.py", "backend/stackscout/text.py"]},
            {"id": "tests", "type": "pytest", "suite": "day-01", "label": "Forge day-01 tests pass", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Treat the en dash and em dash like spaces in normalize() and add a test for it.",
            "Write backend/tests/test_text.py with three tests of your own (testing gets formal on day 5).",
        ],
        "commit_message": "feat(core): text normalize + tokenize (day 1)",
        "demo_md": md("""
            From `backend/` with the venv active:
            ```text
            > python -c "from stackscout.text import tokenize; print(tokenize('Senior/Lead Python, React.js & C++ (remote)!'))"
            ['senior', 'lead', 'python', 'react.js', 'c++', 'remote']
            ```
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d01-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "What does `7 // 2` evaluate to in Python?",
                     "options": ["3.5", "3", "4", "3.0"], "answer": 1,
                     "explain_md": "`//` is floor division. With two ints it returns an int: `3`. `7 / 2` would be `3.5`."},
                    {"id": "d01-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "Which command creates a virtual environment named `.venv` on Windows?",
                     "options": ["pip install venv .venv", "py -m venv .venv", "python venv --create .venv", "git init .venv"], "answer": 1,
                     "explain_md": "`py -m venv .venv` runs the standard-library `venv` module. You then activate it with `.venv\\Scripts\\Activate.ps1`."},
                    {"id": "d01-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "Which declaration should be your default in modern JavaScript?",
                     "options": ["var", "let", "const", "global"], "answer": 2,
                     "explain_md": "Use `const` by default and `let` only when you must reassign. `var` is function-scoped and hoisted - avoid it."},
                    {"id": "d01-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which command moves changes from the working tree into the staging area?",
                     "options": ["git commit", "git push", "git add", "git log"], "answer": 2,
                     "explain_md": "`git add` stages changes; `git commit` records the staged snapshot; `git push` uploads commits."},
                    {"id": "d01-e5", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank so this prints `Score: 87.5` when `score = 87.456`:\n\n```python\nprint(f\"Score: {score:____}\")\n```",
                     "answers": [".1f"], "match": "ci",
                     "explain_md": "The format spec `.1f` means fixed-point with one digit after the decimal point, rounding 87.456 to 87.5."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d01-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ns = \"stackscout\"\nprint(s[5:], s[:5].upper(), s[-3:])\n```",
                     "answers": ["scout STACK out"],
                     "explain_md": "`s[5:]` is everything from index 5 (`scout`), `s[:5]` is `stack` (uppercased), `s[-3:]` is the last three characters (`out`). `print` separates arguments with spaces."},
                    {"id": "d01-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nraw = \"  Senior/Lead  PYTHON\\tDev\\n\"\nprint(\" \".join(raw.replace(\"/\", \" \").lower().split()))\n```",
                     "answers": ["senior lead python dev"],
                     "explain_md": "`replace` turns `/` into a space, `lower()` lowercases, `split()` with no argument splits on any whitespace run (tabs and newlines too) and drops empties, and `join` glues with single spaces."},
                    {"id": "d01-m3", "type": "output", "topic": "react",
                     "prompt_md": "What does this print?\n\n```js\nconsole.log(0 == \"\", 0 === \"\", typeof null)\n```",
                     "answers": ["true false object"],
                     "explain_md": "`==` coerces `\"\"` to `0`, so it is `true`; `===` compares type too, so `false`; `typeof null` is the historical quirk `'object'`."},
                    {"id": "d01-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "You run `git add app.py`, then edit `app.py` again, then run `git commit -m \"x\"`. What does the commit contain?",
                     "options": ["Both versions merged together", "Only the version you staged with git add", "Only the latest edit", "Nothing - the commit fails"], "answer": 1,
                     "explain_md": "A commit records the **staged** snapshot. The later edit stays unstaged until you `git add` it again - check with `git status`."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d01-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement `slugify(title)` for StackScout job URLs:
                        - lowercase everything;
                        - every run of characters that are **not** letters or digits becomes a single `-`;
                        - no leading or trailing `-`.

                        `slugify("Senior Python Dev (Remote) — Bangalore!")` → `"senior-python-dev-remote-bangalore"`
                     """),
                     "starter": "def slugify(title: str) -> str:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "simple words", "code": "assert slugify('Senior Python Dev') == 'senior-python-dev'"},
                         {"name": "punctuation runs", "code": "assert slugify('  C++ / Rust Engineer!! ') == 'c-rust-engineer'"},
                         {"name": "dashes and brackets", "code": "assert slugify('Senior Python Dev (Remote) — Bangalore!') == 'senior-python-dev-remote-bangalore'"},
                         {"name": "only symbols", "code": "assert slugify('!!!') == ''"},
                     ],
                     "solution": "def slugify(title: str) -> str:\n    out = []\n    for ch in title.lower():\n        if ch.isalnum():\n            out.append(ch)\n        elif out and out[-1] != '-':\n            out.append('-')\n    return ''.join(out).strip('-')\n",
                     "explain_md": "Walk the characters once: keep alphanumerics, and append a single `-` only when the previous character was not already a dash. A final `strip('-')` removes a trailing dash. One pass, O(n)."},
                    {"id": "d01-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write `initials(name)` returning the uppercase first letter of every word, ignoring extra spaces.

                        `initials("sam singh")` → `"SS"`, `initials("  ada   lovelace byron ")` → `"ALB"`, `initials("")` → `""`.
                     """),
                     "starter": "function initials(name) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "two words", "code": "assert.strictEqual(initials('sam singh'), 'SS')"},
                         {"name": "extra spaces", "code": "assert.strictEqual(initials('  ada   lovelace byron '), 'ALB')"},
                         {"name": "empty string", "code": "assert.strictEqual(initials(''), '')"},
                     ],
                     "solution": "function initials(name) {\n  return name.trim().split(/\\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');\n}\n",
                     "explain_md": "`trim()` then `split(/\\s+/)` handles repeated spaces; `filter(Boolean)` removes the single empty string you get from `''.split(...)`; `map` takes each first letter; `join('')` glues them."},
                    {"id": "d01-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "You accidentally committed `.env` containing a real API key and pushed it to a GitHub repo. What should you do **first**?",
                     "options": ["Delete the file and push a new commit", "Revoke/rotate the API key", "Make the repository private", "Rewrite history with git filter-repo and force-push"], "answer": 1,
                     "explain_md": "Once pushed, assume the key is compromised - bots scan GitHub within minutes. Rotating it is the only real fix. Afterwards remove the file, add `.env` to `.gitignore`, and optionally scrub history."},
                ],
            },
        ],
    },
})
