"""Day 6 - Dataclasses & your first React component."""
from _build import md, write_day

write_day({
    "day": 6,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Dataclasses & your first React component",
    "tagline": "Typed data on the backend, typed props on the frontend - the same idea in two languages.",
    "summary_md": md("""
        Today the engine stops passing loose dicts around: you learn classes, dunder methods, properties and
        `@dataclass`, then meet React with Vite + TypeScript and the npm tooling underneath it.
        **Ship:** `Job` and `MatchResult` dataclasses in `backend/stackscout/models.py`, a new `frontend/` Vite app
        and a tested `JobCard` component, pushed to GitHub.
    """),
    "minutes": {"learn": 75, "build": 80, "assess": 25},
    "lessons": [
        # ------------------------------------------------------------------ python
        {
            "id": "py",
            "track": "python",
            "title": "OOP: classes, dataclasses, dunder methods & properties",
            "minutes": 30,
            "why_md": md("""
                Dicts with string keys fail silently: a typo like `job["skils"]` is a runtime `KeyError` three calls
                away from the bug. Startups model their domain with small typed classes - dataclasses in plain
                Python, Pydantic models at the API edge (day 15+). Today's mission turns StackScout's job dicts into
                a `Job` dataclass with a `from_dict` constructor and makes match results sortable with one decorator.
            """),
            "body_md": md("""
                ### 1. Classes in 60 seconds
                ```python
                class Job:
                    source = "jobs.json"                # class attribute: ONE value shared by every Job

                    def __init__(self, id: str, title: str) -> None:
                        self.id = id                    # instance attributes: one per object
                        self.title = title

                    def label(self) -> str:             # method: self is the instance
                        return f"{self.id}: {self.title}"

                job = Job("job-001", "Backend Engineer")
                job.label()        # 'job-001: Backend Engineer'  (same as Job.label(job))
                ```
                Attribute lookup checks the **instance first, then the class**. So `job.source = "x"` creates an
                instance attribute that *shadows* the class one, while `Job.tags.append(...)` on a mutable class
                attribute changes it for every instance - the class-level twin of day 4's mutable-default trap.

                ### 2. Dunder methods plug your class into Python's syntax
                | You write | Python calls |
                |---|---|
                | REPL echo, `repr(x)`, items inside a printed list | `__repr__` |
                | `print(x)`, `str(x)`, f-strings | `__str__` (falls back to `__repr__`) |
                | `a == b` | `__eq__` (default: identity, like `is`) |
                | `a < b`, `sorted()`, `max()` | `__lt__`, `__gt__`, ... |
                | `len(x)`, `item in x`, `for i in x` | `__len__`, `__contains__`, `__iter__` |
                | `hash(x)`, set member, dict key | `__hash__` |

                ```python
                class Skill:
                    def __init__(self, name: str) -> None:
                        self.name = name.lower()

                    def __repr__(self) -> str:
                        return f"Skill({self.name!r})"

                    def __eq__(self, other: object) -> bool:
                        if not isinstance(other, Skill):
                            return NotImplemented       # not False: lets Python try the other operand
                        return self.name == other.name

                    def __hash__(self) -> int:          # defining __eq__ sets __hash__ to None unless you add one
                        return hash(self.name)

                print({Skill("Python"), Skill("python")})   # {Skill('python')}
                ```

                ### 3. `@property` - computed values with attribute syntax
                ```python
                class Salary:
                    def __init__(self, low_k: int, high_k: int) -> None:
                        self.low_k, self.high_k = low_k, high_k

                    @property
                    def mid_k(self) -> float:
                        return (self.low_k + self.high_k) / 2

                s = Salary(90, 120)
                s.mid_k            # 105.0 - no parentheses, always up to date
                s.mid_k = 100      # AttributeError: no setter
                ```
                Use properties for derived values, or to add validation later (`@mid_k.setter`) without changing
                callers. Keep them cheap: readers assume attribute access is fast.

                ### 4. `@classmethod` - alternative constructors
                ```python
                class Salary:
                    ...
                    @classmethod
                    def parse(cls, text: str) -> "Salary":      # "90-120" -> Salary(90, 120)
                        low, _, high = text.partition("-")
                        return cls(int(low), int(high or low))
                ```
                `cls` is the class the method was called on, so a subclass gets its own type back. `@staticmethod`
                receives neither `self` nor `cls` - just a function filed under the class. Standard-library examples:
                `dict.fromkeys`, `datetime.fromisoformat`, `int.from_bytes`.

                ### 5. `@dataclass` writes the boilerplate
                ```python
                from dataclasses import dataclass, field

                @dataclass(order=True, frozen=True)
                class Version:
                    major: int
                    minor: int = 0
                    patch: int = 0
                    label: str = field(default="", compare=False)   # ignored by == and <

                    @classmethod
                    def parse(cls, s: str) -> "Version":
                        return cls(*map(int, s.split(".")))

                sorted(["1.10.0", "1.9.2"])                     # ['1.10.0', '1.9.2']  string order: wrong
                sorted(map(Version.parse, ["1.10.0", "1.9.2"]))  # 1.9.2 first: tuple order (1, 9, 2) < (1, 10, 0)
                ```
                Always generated: `__init__`, `__repr__`, `__eq__`. The options:

                | Option | Effect |
                |---|---|
                | `order=True` | adds `< <= > >=`, comparing the `compare=True` fields **as a tuple, in definition order** |
                | `frozen=True` | assigning a field raises `FrozenInstanceError`; you get a `__hash__` |
                | `slots=True` | `__slots__`: less memory, typo'd attributes raise |
                | `field(default_factory=set)` | a **new** mutable default per instance |
                | `field(compare=False)` | excluded from `==` and ordering |
                | `field(init=False)` | not an `__init__` parameter - set it in `__post_init__` |

                `__post_init__(self)` runs at the end of the generated `__init__` - the place for derived fields
                and normalisation (`self.skills = {s.lower() for s in self.skills}`).

                ### Gotchas that bite
                1. `skills: set[str] = set()` raises `ValueError` **when the class is defined** - use
                   `field(default_factory=set)`. A plain class gives you no such warning.
                2. A field without a default after one with a default is a `TypeError` (same rule as function args).
                3. `@dataclass` (eq on, not frozen) sets `__hash__ = None`: instances cannot go in a set. `frozen=True`
                   only helps if every field is hashable - a `set` field still breaks `hash()`.
                4. Type hints are **not enforced**: `Job(1, None, 3)` runs. Runtime validation is Pydantic's job.

                ### Interview angle
                *"dataclass, Pydantic model, NamedTuple or dict?"* - dict for throwaway data; `NamedTuple` for small
                immutable tuples; dataclass for internal domain objects (fast, stdlib, no validation); Pydantic at
                trust boundaries (HTTP bodies, LLM output, config) where you must validate and coerce.
            """),
            "key_points": [
                "Lookup order: instance attributes first, then the class",
                "`__repr__` for developers, `__str__` for users; `__eq__` should return NotImplemented for foreign types",
                "Defining `__eq__` sets `__hash__` to None unless you define it",
                "`@property` = computed attribute; `@classmethod` gets `cls` and powers `from_*` constructors",
                "`@dataclass` generates `__init__`, `__repr__`, `__eq__`; `order=True` compares fields as a tuple in order",
                "Mutable defaults need `field(default_factory=...)`",
                "`field(compare=False)` / `field(init=False)` + `__post_init__` shape comparisons and derived fields",
            ],
            "resources": [
                {"title": "dataclasses - Data Classes (reference)", "url": "https://docs.python.org/3/library/dataclasses.html", "kind": "docs"},
                {"title": "The Python Tutorial - Classes", "url": "https://docs.python.org/3/tutorial/classes.html", "kind": "docs"},
                {"title": "Data model - Special method names", "url": "https://docs.python.org/3/reference/datamodel.html#special-method-names", "kind": "docs"},
                {"title": "Real Python - Data Classes in Python", "url": "https://realpython.com/python-data-classes/", "kind": "article"},
            ],
            "videos": [
                {"title": "Python dataclasses will save you HOURS, also featuring attrs", "channel": "mCoding", "url": "https://www.youtube.com/watch?v=vBH6GRJ1REM", "watch": "Whole video - default_factory, order, frozen and slots in one go."},
                {"title": "Python OOP Tutorial 3: classmethods and staticmethods", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=rq8cL2XMM5M", "watch": "The from_string alternative constructor part is exactly today's from_dict."},
                {"title": "Python OOP Tutorial 6: Property Decorators - Getters, Setters, and Deleters", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=jCzT9XFZ5bw", "watch": "Optional - getters and setters with @property."},
            ],
            "practice_md": md("""
                In `scratch/day06.py` write the frozen `Version` dataclass from section 5 with a `parse` classmethod.
                Sort `["1.10.0", "1.9.2", "1.9.10", "2.0.0"]` as versions, try `v.major = 3` (read the error), and put
                two equal versions in a set. Then add a `label: list[str] = []` field and read the error you get.
            """),
        },
        # ------------------------------------------------------------------ react
        {
            "id": "react",
            "track": "react",
            "title": "React fundamentals with Vite + TypeScript",
            "minutes": 25,
            "why_md": md("""
                React is the default frontend at most startups, and Vite is how new React apps are created now
                (Create React App is deprecated). A component is a function from typed props to UI - today you build
                `JobCard`, the piece every StackScout screen reuses, and Forge tests it the way a user sees it.
            """),
            "body_md": md("""
                ### 1. Scaffold with Vite
                ```powershell
                cd C:\\Users\\you\\StackScout
                npm create vite@latest frontend -- --template react-ts
                cd frontend
                npm install
                npm run dev          # http://localhost:5173 - edits appear instantly (HMR)
                ```
                The `--` passes `--template` through npm to the `create-vite` package.

                | File | Role |
                |---|---|
                | `index.html` | the real entry: `<div id="root">` + `<script type="module" src="/src/main.tsx">` |
                | `src/main.tsx` | `createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)` |
                | `src/App.tsx` | your root component |
                | `vite.config.ts` | plugins; today also the Vitest config |
                | `tsconfig.app.json` | strict TypeScript settings for `src/` |

                ### 2. JSX is JavaScript
                `<h3 className="title">{job.title}</h3>` compiles to a function call roughly like
                `jsx("h3", { className: "title", children: job.title })`. That explains every rule:
                - **One root** per `return` - wrap siblings in a fragment `<>...</>`.
                - **Close every tag**: `<img />`, `<input />`, `<br />`.
                - **JS names**: `className` (not `class`), `htmlFor`, camelCase events `onClick`, `style={{ marginTop: 8 }}`.
                - **`{}` holds an expression**, never a statement: use `cond ? a : b`, `cond && a`, `.map()`.
                - **Capitalised** tags are components; lowercase tags are HTML elements.

                ### 3. Components and typed props
                ```tsx
                type BadgeProps = { label: string; tone?: 'ok' | 'warn' }

                export default function Badge({ label, tone = 'ok' }: BadgeProps) {
                  return <span className={`badge badge-${tone}`}>{label}</span>
                }

                <Badge label="python" />            // ok
                <Badge label="aws" tone="warn" />   // ok
                <Badge tone="bad" />                // TS errors: label missing, "bad" not assignable
                ```
                Props are read-only inputs; never mutate them. Type the props object directly - `React.FC` adds
                nothing. For nested content use `children: ReactNode` with `import type { ReactNode } from 'react'`
                (the Vite template enables `verbatimModuleSyntax`, so type-only imports **must** say `import type`).

                Callbacks are props too:
                ```tsx
                type RowProps = { id: string; onRemove?: (id: string) => void }

                function Row({ id, onRemove }: RowProps) {
                  return <button type="button" onClick={() => onRemove?.(id)}>Remove</button>
                }
                ```
                Gotcha: `onClick={onRemove(id)}` **calls** the function during render and passes its return value.
                You want a function: `onClick={() => onRemove?.(id)}`. `?.` makes an optional callback safe.

                ### 4. Rendering lists and conditions
                ```tsx
                const skills = ['python', 'fastapi', 'redis']

                <ul>
                  {skills.map((s) => <li key={s}>{s}</li>)}
                </ul>
                {skills.length === 0 ? <p>No skills listed</p> : null}
                ```
                - `key` must be **stable and unique among siblings** - use an id from the data. Index keys break
                  when the list is filtered or reordered: React reuses the wrong element and its state sticks to the
                  wrong row. `key` is not passed to the component as a prop.
                - `{count && <p>{count} jobs</p>}` renders a literal **0** when `count` is 0 - use `count > 0 &&`.

                ### 5. Accessible markup is testable markup
                Testing Library queries the DOM the way a user (or screen reader) does:
                ```tsx
                render(<JobCard job={job} onSave={onSave} />)
                screen.getByRole('heading', { name: 'Senior Backend Engineer' })
                fireEvent.click(screen.getByRole('button', { name: 'Save' }))
                ```
                A real `<h3>` and `<button>` are found by role; a clickable `<div>` is not (and is not keyboard
                accessible). Forge's day-06 test uses exactly these queries on your `JobCard`.

                ### Interview angle
                *"Why do lists need keys, and why not the index?"* - keys let React match elements between renders;
                index keys mis-match after inserts/deletes/sorts, causing stale state and extra DOM work.
            """),
            "key_points": [
                "`npm create vite@latest app -- --template react-ts`; CRA is deprecated",
                "JSX compiles to function calls: one root, close all tags, `className`, expressions only in `{}`",
                "A component is a capitalised function of typed, read-only props",
                "`onClick={() => fn(id)}`, never `onClick={fn(id)}`; `onSave?.(id)` for optional callbacks",
                "List items need a stable unique `key` from the data, not the index",
                "`{0 && <p/>}` renders 0 - compare explicitly",
                "Use real `<button>`/`<h3>` elements: accessible and queryable with getByRole",
            ],
            "resources": [
                {"title": "React - Your First Component", "url": "https://react.dev/learn/your-first-component", "kind": "docs"},
                {"title": "React - Writing Markup with JSX", "url": "https://react.dev/learn/writing-markup-with-jsx", "kind": "docs"},
                {"title": "React - Passing Props to a Component", "url": "https://react.dev/learn/passing-props-to-a-component", "kind": "docs"},
                {"title": "React - Rendering Lists", "url": "https://react.dev/learn/rendering-lists", "kind": "docs"},
                {"title": "Vite - Getting Started", "url": "https://vite.dev/guide/", "kind": "docs"},
            ],
            "videos": [
                {"title": "React in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=Tn6-PIqc4UM", "minutes": 3, "watch": "The mental model first."},
                {"title": "Vite in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=KCrXgy8qtjM", "minutes": 3, "watch": "Why Vite is fast in dev."},
                {"title": "React Tutorial for Beginners", "channel": "Programming with Mosh", "url": "https://www.youtube.com/watch?v=SqcY0GlETPk", "watch": "The sections on creating a component, rendering lists and passing data via props (skip the setup with older tools)."},
            ],
            "practice_md": md("""
                After scaffolding `frontend/` (mission step 5), add a tiny `SkillBadge({ label }: { label: string })`
                component inside `App.tsx` and render five skills with `.map`. Open the browser DevTools console,
                remove the `key`, and read React's warning. Then try `<SkillBadge />` without `label` and read the
                TypeScript error in VS Code. Undo both.
            """),
        },
        # ------------------------------------------------------------------ stack
        {
            "id": "stack",
            "track": "stack",
            "title": "npm, package.json & semver",
            "minutes": 20,
            "why_md": md("""
                Half of "works on my machine" bugs in JavaScript are dependency drift. Knowing what `^` allows, why the
                lockfile is committed and when to use `npm ci` is daily startup work - and today you add your first
                devDependencies (Vitest, Testing Library, jsdom) and an npm script to the new frontend.
            """),
            "body_md": md("""
                ### 1. package.json anatomy
                ```json
                {
                  "name": "frontend",
                  "private": true,
                  "type": "module",
                  "scripts": { "dev": "vite", "build": "tsc -b && vite build", "test": "vitest" },
                  "dependencies": { "react": "^19.3.1", "react-dom": "^19.3.1" },
                  "devDependencies": { "vite": "^8.4.5", "vitest": "^5.1.2", "typescript": "~7.1.2" }
                }
                ```
                `"private": true` stops an accidental `npm publish`. `"type": "module"` makes `.js` files ES modules.
                (Version numbers here are examples - yours will be whatever is current.)

                ### 2. dependencies vs devDependencies
                ```powershell
                npm install zod                    # -> dependencies   (needed when the app RUNS)
                npm install -D vitest jsdom        # -> devDependencies (needed to BUILD or TEST)
                npm uninstall zod
                ```
                For a Vite SPA everything is bundled anyway, so the split documents intent. It matters for real for
                Node servers and Docker images (`npm ci --omit=dev` skips devDependencies) and for libraries
                (consumers install your `dependencies`, never your `devDependencies`).

                ### 3. npm scripts
                `npm run <name>` runs a script with `node_modules/.bin` on PATH, so `"test": "vitest"` works without a
                global install. `npm test` and `npm start` are shortcuts; everything else needs `run`. Extra args go
                after `--`: `npm test -- --run`.

                ### 4. Semantic versioning
                `MAJOR.MINOR.PATCH` - breaking change . new feature . bug fix.

                | Range | Means | Allows `1.5.0`? | Allows `2.0.0`? |
                |---|---|---|---|
                | `1.4.2` | exactly 1.4.2 | no | no |
                | `~1.4.2` | `>=1.4.2 <1.5.0` (patches) | no | no |
                | `^1.4.2` | `>=1.4.2 <2.0.0` (minors + patches) | yes | no |
                | `^0.4.2` | `>=0.4.2 <0.5.0` - below 1.0 the **minor** is treated as breaking | no | no |
                | `^0.0.3` | `>=0.0.3 <0.0.4` - effectively exact | no | no |

                `npm install x` saves `^` by default; `npm install -E x` pins exactly. Versions compare **numerically
                per part**: `1.10.0 > 1.9.0`, even though the string `"1.10.0" < "1.9.0"`.

                ### 5. Lockfiles: commit them
                `package.json` holds **ranges**; `package-lock.json` records the **exact** resolved version of every
                package in the tree (including transitive ones) plus integrity hashes.
                | Command | Uses | Use it |
                |---|---|---|
                | `npm install` | package.json, updates the lock if needed | adding/upgrading packages |
                | `npm ci` | the lock only; deletes `node_modules` first; fails if lock and package.json disagree | CI, Docker, fresh clones |

                Never commit `node_modules/`; always commit `package-lock.json`. Don't mix package managers in one
                repo (one lockfile: npm, pnpm *or* yarn). Deleting the lockfile to "fix" an error just rerolls every
                transitive version.

                ### 6. npx
                `npx <bin>` runs a package binary: from `node_modules/.bin` if installed, otherwise it downloads it
                temporarily (it asks first). `npx vitest run`, `npx tsc --noEmit`.
                `npm create vite@latest` is shorthand for `npx create-vite@latest`.

                ### Useful commands
                ```powershell
                npm ls --depth=0          # what is installed at the top level
                npm view vitest version   # latest published version
                npm outdated              # what could be upgraded (Wanted = within your range)
                npm audit                 # known vulnerabilities in the tree
                ```

                ### Interview angle
                *"CI passes, prod breaks after a fresh install - why?"* Ranges let a transitive dependency move.
                Commit the lockfile, install with `npm ci` everywhere, and upgrade deliberately (`npm outdated`, a PR,
                tests).
            """),
            "key_points": [
                "dependencies = needed at runtime; devDependencies (`-D`) = build/test tools",
                "`npm run x` puts `node_modules/.bin` on PATH; `npm test`/`npm start` need no `run`",
                "`^1.4.2` = <2.0.0, `~1.4.2` = <1.5.0, `^0.4.2` = <0.5.0",
                "Commit package-lock.json, never node_modules",
                "`npm ci` = exact, clean install from the lockfile (CI, Docker)",
                "`npx` runs package binaries; `npm create x` = `npx create-x`",
            ],
            "resources": [
                {"title": "npm Docs - package.json", "url": "https://docs.npmjs.com/cli/v11/configuring-npm/package-json", "kind": "docs"},
                {"title": "npm Docs - npm ci", "url": "https://docs.npmjs.com/cli/v11/commands/npm-ci", "kind": "docs"},
                {"title": "npm Docs - About semantic versioning", "url": "https://docs.npmjs.com/about-semantic-versioning", "kind": "docs"},
                {"title": "Semantic Versioning 2.0.0", "url": "https://semver.org/", "kind": "docs"},
                {"title": "npm semver calculator", "url": "https://semver.npmjs.com/", "kind": "tool"},
            ],
            "videos": [
                {"title": "NPM Crash Course", "channel": "Traversy Media", "url": "https://www.youtube.com/watch?v=jHDhaSSKmB0", "watch": "Sections on package.json, dev dependencies, versioning (^ and ~) and npm scripts; skip global installs."},
                {"title": "YouTube search: npm semver caret tilde explained", "channel": "YouTube search", "url": "https://www.youtube.com/results?search_query=npm+semver+caret+tilde+explained", "watch": "Any short (under 10 min) explainer, if the table above did not click."},
            ],
            "practice_md": md("""
                In `frontend/` after the mission's installs: run `npm ls --depth=0`, then open `package-lock.json` and
                find the exact version installed for `vitest`. On https://semver.npmjs.com/ check which versions of
                `react` match `^19.0.0` and which versions of a 0.x package (try `@tanstack/router-devtools` or any
                0.x package) match `^0.4.0`.
            """),
        },
    ],
    # ---------------------------------------------------------------------- mission
    "mission": {
        "title": "Typed models + JobCard component",
        "goal_md": md("""
            Give the engine real types and give StackScout a face. On the backend, `Job` and `MatchResult`
            dataclasses replace loose dicts (the API on day 15+ and the database on day 16+ build on them). On the
            frontend, you scaffold the Vite + React + TypeScript app that grows into the dashboard, add a test
            toolchain, and build `JobCard` - the component every job list from day 8 onward renders.
        """),
        "steps": [
            {"title": "The Job dataclass", "detail_md": md("""
                Create `backend/stackscout/models.py`:
                ```python
                from dataclasses import dataclass, field
                from typing import Any

                @dataclass
                class Job:
                    id: str
                    title: str
                    company: str
                    # text: str with default ""
                    # skills: set[str] defaulting to a NEW empty set per instance (not = set()!)
                ```
                Field order matters - Forge checks `id, title, company, text, skills`.
            """)},
            {"title": "Job.from_dict()", "detail_md": md("""
                ```python
                    @classmethod
                    def from_dict(cls, d: dict[str, Any]) -> "Job":
                        ...
                ```
                Required keys: `id`, `title`, `company`. Optional: `text` (default `""`) and `skills` (default empty;
                may be a list or a set - always store a **new** `set`, e.g. `set(d.get("skills", ()))`). Ignore extra
                keys such as `location`, and never modify `d`. It must work on every record that day 3's
                `load_jobs()` returns.
            """)},
            {"title": "The MatchResult dataclass", "detail_md": md("""
                ```python
                @dataclass(order=True)
                class MatchResult:
                    sort_score: float = field(init=False, repr=False)   # compared
                    job_id: str = field(compare=False)
                    # score, matched, missing: also compare=False
                    def __post_init__(self) -> None:
                        ...   # sort_score mirrors score
                ```
                `order=True` compares the `compare=True` fields as a tuple - here only `sort_score` - so
                `sorted(results, reverse=True)` puts the best match first and `max(results)` is the best.
                (Passing `sort_score` explicitly as an `__init__` argument is also accepted, but `init=False` +
                `__post_init__` means callers can never get it out of sync.)
            """)},
            {"title": "Try it in the REPL", "detail_md": md("""
                From `backend/` with the venv active:
                ```powershell
                python -c "from stackscout.models import Job; print(Job.from_dict({'id': 'j1', 'title': 'Dev', 'company': 'Acme', 'skills': ['python', 'python']}))"
                ```
                Expect `Job(id='j1', title='Dev', company='Acme', text='', skills={'python'})`. Then build three
                `MatchResult`s by hand and check `max(...)` returns the highest score.
            """)},
            {"title": "Scaffold the frontend", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout
                npm create vite@latest frontend -- --template react-ts
                cd frontend
                npm install
                npm run dev        # open http://localhost:5173, then Ctrl+C
                ```
                If `create-vite` asks extra questions (for example whether to install and start now), answering
                *No* and running the commands above yourself is the clearest path. Vite's template ships its own
                `frontend/.gitignore` covering `node_modules` and `dist`.
            """)},
            {"title": "Add the test toolchain", "detail_md": md("""
                ```powershell
                npm install -D vitest @testing-library/react @testing-library/dom jsdom
                ```
                In `vite.config.ts` add the type reference on line 1 and a `test` block (keep the plugin import the
                template generated):
                ```ts
                /// <reference types="vitest/config" />
                // ...existing imports
                export default defineConfig({
                  plugins: [react()],
                  test: { environment: 'jsdom' },
                })
                ```
                In `package.json` add the script `"test": "vitest"`. All four packages must land in
                **devDependencies** (`-D`).
            """)},
            {"title": "Build JobCard", "detail_md": md("""
                Create `frontend/src/components/JobCard.tsx`:
                ```tsx
                export type JobSummary = { id: string; title: string; company: string; skills: string[] }
                type JobCardProps = { job: JobSummary; onSave?: (id: string) => void }

                export default function JobCard({ job, onSave }: JobCardProps) {
                  return (
                    <article>
                      {/* title in an <h3>, company in a <p>, skills as <ul> with one <li key=...> each,
                          and a <button type="button"> whose text is exactly Save */}
                    </article>
                  )
                }
                ```
                The tricky line is the click handler: it must call `onSave` with `job.id` **only when clicked** and
                must not crash when `onSave` is missing. A job with `skills: []` must still render.
            """)},
            {"title": "Render it in App.tsx", "detail_md": md("""
                Replace the template's demo in `src/App.tsx` with an `<h1>StackScout</h1>` and two or three
                hard-coded jobs (copy ids, titles and companies from `data/samples/jobs.json`) rendered with
                `jobs.map((job) => <JobCard key={job.id} job={job} onSave={...} />)`. Log the id on save and check the
                browser console with `npm run dev`. Delete the unused template files (`App.css`, `assets/`) if you
                no longer import them.
            """)},
            {"title": "Run the checks", "detail_md": md("""
                ```powershell
                npm run build      # tsc -b type-checks, then vite builds - must succeed
                ```
                Then press **Run checks** on the Build page. Forge runs its day-06 pytest suite on `models.py`, and
                copies its `JobCard.test.tsx` into `frontend/src/__forge__/day-06/` for one `vitest run` (it removes
                the folder afterwards - do not commit it).
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git status                    # node_modules/ and dist/ must NOT be listed
                git add backend/stackscout/models.py frontend
                git commit -m "feat(models,web): dataclass models + Vite app with JobCard (day 6)"
                git push
                ```
                `frontend/package-lock.json` **is** committed - check it is in the commit (`git show --stat`).
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/models.py`**
            - `@dataclass class Job`: fields in this order - `id: str`, `title: str`, `company: str`, `text: str = ''`,
              `skills: set[str] = field(default_factory=set)`.
            - `@classmethod Job.from_dict(d: dict) -> Job`: missing optional keys (`text`, `skills`) use the
              defaults; `skills` may be a list or a set and is stored as a `set`; extra keys are ignored; `d` is not
              modified. Works on every record returned by `stackscout.jobs.load_jobs()`.
            - `@dataclass(order=True) class MatchResult`: first field `sort_score: float` (always equal to `score`,
              `compare=True`), followed by `job_id: str`, `score: float`, `matched: list[str]`, `missing: list[str]`
              (all `field(compare=False)`). `sort_score` may be set in `__post_init__` (`field(init=False)`) or passed
              to `__init__`. So `sorted(results)` orders by score ascending, `max(results)` is the best score, and
              two results with the same score compare equal.

            **`frontend/`**: a Vite React TypeScript app with `vitest`, `@testing-library/react` and `jsdom`
            installed as **devDependencies** (plus `@testing-library/dom`, its peer dependency).

            **`frontend/src/components/JobCard.tsx`**: `export default function JobCard({ job, onSave }: { job: { id:
            string; title: string; company: string; skills: string[] }; onSave?: (id: string) => void })`. Renders
            the title inside a heading element (`h2` or `h3`), the company name, one element per skill showing the
            skill text, and a button with accessible name `Save` that calls `onSave(job.id)` once per click.
            `onSave` is optional (clicking Save without it must not throw) and `skills: []` must render.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "models.py, the frontend app and JobCard.tsx exist", "required": True,
             "paths": ["backend/stackscout/models.py", "frontend/package.json", "frontend/package-lock.json",
                       "frontend/src/components/JobCard.tsx"]},
            {"id": "tests", "type": "pytest", "suite": "day-06", "label": "Forge day-06 tests pass (models)", "required": True},
            {"id": "vitest", "type": "vitest", "suite": "day-06", "label": "Forge day-06 JobCard tests pass (vitest)", "required": True},
            {"id": "devdeps", "type": "grep", "path": "frontend/package.json",
             "pattern": r'"devDependencies"\s*:\s*\{(?=[^}]*"vitest")(?=[^}]*"@testing-library/react")(?=[^}]*"jsdom")',
             "label": "vitest, @testing-library/react and jsdom are devDependencies", "required": True},
            {"id": "build", "type": "command", "cmd": "npm run build", "cwd": "frontend",
             "label": "Frontend type-checks and builds (npm run build)", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Write your own `frontend/src/components/JobCard.test.tsx` (import `describe`/`it`/`expect` from 'vitest') with two tests, and run `npm test -- --run`.",
            "Add a `@property def skill_count(self) -> int` to `Job` and a `to_dict()` that round-trips with `from_dict` (skills as a sorted list); test it in `backend/tests/test_models.py`.",
            "Make `rank_jobs` build `MatchResult` objects internally and use `sorted(..., reverse=True)` - keep its public dict output unchanged so day-4 tests still pass.",
        ],
        "commit_message": "feat(models,web): dataclass models + Vite app with JobCard (day 6)",
        "demo_md": md("""
            ```text
            > python -c "from stackscout.models import MatchResult as M; rs=[M('a', 50.0, [], []), M('b', 90.0, ['python'], [])]; print(max(rs).job_id, sorted(rs)[0].job_id)"
            b a
            ```
            (If you pass `sort_score` to `__init__` instead, the call takes it as the first argument.)
            `npm run dev` shows the StackScout heading and a card per job - title, company, skill chips and a
            **Save** button that logs the job id in the browser console.
        """),
    },
    # ---------------------------------------------------------------------- assessment
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d06-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "In a `@dataclass`, how do you give every instance its **own** empty set as the default for `skills`?",
                     "options": ["skills: set[str] = set()", "skills: set[str] = field(default_factory=set)",
                                 "skills: set[str] = field(default=set())", "skills: set[str] = None"],
                     "answer": 1,
                     "explain_md": "`default_factory` is called once per instance, so each `Job` gets a fresh set. `= set()` is rejected by `@dataclass` with a `ValueError` (mutable default), and `field(default=set())` is the same mistake spelled differently."},
                    {"id": "d06-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "What does the first parameter of a `@classmethod` receive?",
                     "options": ["The instance the method was called on", "The class the method was called on",
                                 "Nothing - classmethods take no implicit argument", "The module the class lives in"],
                     "answer": 1,
                     "explain_md": "A classmethod receives the class (`cls`), which is why `cls(...)` inside `from_dict` builds the right type - even for subclasses. Methods receive the instance (`self`); staticmethods receive nothing."},
                    {"id": "d06-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "Which command scaffolds a new React + TypeScript app named `frontend` with Vite?",
                     "options": ["npx create-react-app frontend --template typescript",
                                 "npm create vite@latest frontend -- --template react-ts",
                                 "npm install vite react typescript",
                                 "npm init react-app frontend"],
                     "answer": 1,
                     "explain_md": "`npm create vite@latest` runs the `create-vite` package; the `--` forwards `--template react-ts` to it. Create React App is deprecated, and `npm install` only adds packages to an existing project."},
                    {"id": "d06-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "In JSX, which attribute sets an element's CSS class?",
                     "options": ["class", "className", "cssClass", "styleClass"],
                     "answer": 1,
                     "explain_md": "JSX becomes JavaScript, where `class` is a reserved word, so React uses the DOM property name `className` (likewise `htmlFor` instead of `for`)."},
                    {"id": "d06-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "You add Vitest to a project. Which command records it in the right section of `package.json`?",
                     "options": ["npm install vitest", "npm install -D vitest", "npm install -g vitest", "npx vitest"],
                     "answer": 1,
                     "explain_md": "Test tools are only needed to build/test, so they belong in `devDependencies` (`-D` / `--save-dev`). Plain `npm install` saves to `dependencies`; `-g` installs globally and records nothing; `npx` just runs a binary."},
                    {"id": "d06-e6", "type": "fill", "topic": "stack",
                     "prompt_md": "Fill the blank: in CI you want a clean install of the **exact** versions in `package-lock.json`, failing if the lockfile and `package.json` disagree.\n\n```powershell\nnpm ____\n```",
                     "answers": ["ci"], "match": "ci",
                     "explain_md": "`npm ci` deletes `node_modules`, installs exactly what the lockfile says and errors on a mismatch. `npm install` may update the lockfile instead."},
                    {"id": "d06-e7", "type": "fill", "topic": "react",
                     "prompt_md": "Fill the blank: each element returned from `.map()` in JSX needs a stable, unique `____` prop, e.g. `skills.map((s) => <li ____={s}>{s}</li>)`.",
                     "answers": ["key"], "match": "ci",
                     "explain_md": "`key` lets React match list items between renders. Use an id from the data; the array index breaks when items are inserted, removed or reordered."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d06-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        class Job:
                            tags = []
                            remote = False

                        a, b = Job(), Job()
                        a.tags.append("python")
                        a.remote = True
                        print(b.tags, b.remote, Job.remote)
                        ```
                     """),
                     "answers": ["['python'] False False"],
                     "explain_md": "`a.tags.append` mutates the **class** list shared by all instances, so `b.tags` sees it. `a.remote = True` creates an instance attribute on `a` only - it shadows the class attribute, which stays `False` for `b` and `Job`."},
                    {"id": "d06-m2", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        from dataclasses import dataclass, field

                        @dataclass(order=True)
                        class Result:
                            score: float
                            job_id: str = field(compare=False)

                        rs = [Result(70.0, "b"), Result(90.0, "a"), Result(70.0, "c")]
                        print([r.job_id for r in sorted(rs, reverse=True)], Result(70.0, "x") == Result(70.0, "y"))
                        ```
                     """),
                     "answers": ["['a', 'b', 'c'] True"],
                     "explain_md": "Only `score` is compared. `sorted` is stable even with `reverse=True`, so the two 70.0 results keep their original order (`b` before `c`). Because `job_id` has `compare=False`, `==` ignores it too: equal scores are equal."},
                    {"id": "d06-m3", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        class Salary:
                            def __init__(self, low, high):
                                self.low, self.high = low, high

                            @property
                            def mid(self):
                                return (self.low + self.high) / 2

                        s = Salary(90, 120)
                        s.high = 130
                        print(s.mid)
                        try:
                            s.mid = 100
                        except AttributeError:
                            print("read-only")
                        ```
                     """),
                     "answers": ["110.0\nread-only"],
                     "explain_md": "A property is recomputed on every access, so it sees `high = 130`: (90 + 130) / 2 = `110.0` (true division gives a float). With no setter defined, assigning to `s.mid` raises `AttributeError`."},
                    {"id": "d06-m4", "type": "mcq", "topic": "python",
                     "prompt_md": md("""
                        What happens when Python runs this module?

                        ```python
                        from dataclasses import dataclass

                        @dataclass
                        class Job:
                            id: str
                            skills: set[str] = set()
                        ```
                     """),
                     "options": ["It works; every Job shares one set (a silent bug)",
                                 "It works; every Job gets its own set",
                                 "ValueError at class definition: mutable default is not allowed, use default_factory",
                                 "TypeError only when you create the first Job"],
                     "answer": 2,
                     "explain_md": "`@dataclass` refuses unhashable defaults such as `list`, `dict` and `set` when the class is created, pointing you to `field(default_factory=set)`. A plain class with a mutable class attribute would give you the silent shared-state bug instead."},
                    {"id": "d06-m5", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        `jobs` is an empty array. What does this component show?

                        ```tsx
                        function JobCount({ jobs }: { jobs: string[] }) {
                          return <div>{jobs.length && <p>{jobs.length} jobs</p>}</div>
                        }
                        ```
                     """),
                     "options": ["Nothing - the div is empty", "The text 0", "The text 0 jobs", "It throws a render error"],
                     "answer": 1,
                     "explain_md": "`0 && x` evaluates to `0`, and React renders numbers - so a stray `0` appears. `false`, `null` and `undefined` render nothing. Write `jobs.length > 0 && ...` or use a ternary."},
                    {"id": "d06-m6", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What is wrong with this component?

                        ```tsx
                        function JobCard({ job, onSave }: Props) {
                          return <button type="button" onClick={onSave(job.id)}>Save</button>
                        }
                        ```
                     """),
                     "options": ["Nothing - it calls onSave when clicked",
                                 "onSave runs during every render and its return value becomes the click handler",
                                 "Buttons cannot have an onClick in React",
                                 "job.id must be converted with String() first"],
                     "answer": 1,
                     "explain_md": "`onSave(job.id)` is a call expression evaluated while rendering. React needs a function: `onClick={() => onSave?.(job.id)}`, which also tolerates a missing optional callback."},
                    {"id": "d06-m7", "type": "multi", "topic": "stack",
                     "prompt_md": "`package.json` lists `\"some-lib\": \"^0.4.2\"`. Which versions can `npm install` pick? Select all that apply.",
                     "options": ["0.4.2", "0.4.9", "0.5.0", "1.0.0", "0.4.1"],
                     "answers": [0, 1],
                     "explain_md": "Below 1.0.0 the caret treats the **minor** as the breaking part: `^0.4.2` means `>=0.4.2 <0.5.0`. So 0.5.0 and 1.0.0 are out, and 0.4.1 is below the floor."},
                    {"id": "d06-m8", "type": "mcq", "topic": "stack",
                     "prompt_md": "CI fails with: *`npm ci` can only install packages when your package.json and package-lock.json are in sync*. Locally everything works. What is the most likely cause?",
                     "options": ["The CI machine has a different Node.js version",
                                 "You edited package.json (or ran npm install) but did not commit the updated package-lock.json",
                                 "node_modules was not committed",
                                 "npm ci does not support devDependencies"],
                     "answer": 1,
                     "explain_md": "`npm ci` installs only from the lockfile and refuses if it does not match `package.json`. Run `npm install` locally and commit the updated `package-lock.json`. Committing `node_modules` is never the fix."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d06-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Complete the `Posting` dataclass:
                        - fields `id: str`, `title: str`, `salary_min: int = 0`, `salary_max: int = 0`,
                          `tags: list[str]` defaulting to a **new** empty list per instance;
                        - a read-only property `salary_mid` returning `(salary_min + salary_max) / 2`;
                        - a classmethod `from_dict(d)` reading `id`, `title`, optional `tags` (copy the list - never
                          share the caller's list) and an optional `salary` string in thousands: `"90-120"` ->
                          min 90 / max 120, `"100"` -> both 100, missing -> both 0. It must return an instance of the
                          class it is called on (subclasses too).

                        `Posting.from_dict({"id": "j1", "title": "Dev", "salary": "90-120"}).salary_mid` -> `105.0`
                     """),
                     "starter": "from dataclasses import dataclass, field\n\n\n@dataclass\nclass Posting:\n    id: str\n    title: str\n    # add salary_min, salary_max (int, default 0) and tags (list[str], new empty list by default)\n\n    # add the salary_mid property and the from_dict classmethod\n",
                     "tests": [
                         {"name": "defaults are per instance", "code": "a, b = Posting('1', 't'), Posting('2', 't')\na.tags.append('x')\nassert b.tags == [] and (a.salary_min, a.salary_max) == (0, 0)"},
                         {"name": "salary_mid is a read-only property", "code": "p = Posting('1', 't', 90, 120)\nassert p.salary_mid == 105.0\nassert isinstance(Posting.__dict__.get('salary_mid'), property)\ntry:\n    p.salary_mid = 1\n    ok = False\nexcept AttributeError:\n    ok = True\nassert ok"},
                         {"name": "from_dict parses a range", "code": "p = Posting.from_dict({'id': 'j1', 'title': 'Dev', 'salary': '90-120', 'tags': ['py']})\nassert (p.id, p.title, p.salary_min, p.salary_max, p.tags) == ('j1', 'Dev', 90, 120, ['py'])"},
                         {"name": "single value and missing salary", "code": "assert (lambda p: (p.salary_min, p.salary_max))(Posting.from_dict({'id': 'a', 'title': 't', 'salary': '100'})) == (100, 100)\nq = Posting.from_dict({'id': 'b', 'title': 't'})\nassert (q.salary_min, q.salary_max, q.tags) == (0, 0, [])"},
                         {"name": "from_dict copies tags", "code": "src = {'id': 'a', 'title': 't', 'tags': ['go']}\np = Posting.from_dict(src)\np.tags.append('rust')\nassert src['tags'] == ['go']"},
                         {"name": "from_dict returns the subclass", "code": "class RemotePosting(Posting):\n    pass\nassert type(RemotePosting.from_dict({'id': 'r', 'title': 't'})) is RemotePosting"},
                         {"name": "dataclass equality", "code": "assert Posting.from_dict({'id': 'a', 'title': 't', 'salary': '1-3'}) == Posting('a', 't', 1, 3)"},
                     ],
                     "solution": "from dataclasses import dataclass, field\n\n\n@dataclass\nclass Posting:\n    id: str\n    title: str\n    salary_min: int = 0\n    salary_max: int = 0\n    tags: list[str] = field(default_factory=list)\n\n    @property\n    def salary_mid(self) -> float:\n        return (self.salary_min + self.salary_max) / 2\n\n    @classmethod\n    def from_dict(cls, d: dict) -> 'Posting':\n        low, _, high = d.get('salary', '0').partition('-')\n        return cls(\n            id=d['id'],\n            title=d['title'],\n            salary_min=int(low),\n            salary_max=int(high or low),\n            tags=list(d.get('tags', [])),\n        )\n",
                     "explain_md": "`field(default_factory=list)` gives each instance its own list; `list(d.get('tags', []))` copies so the caller's list is never aliased. `str.partition('-')` returns `(low, '', '')` when there is no dash, so `high or low` covers the single-value case. Calling `cls(...)` (not `Posting(...)`) is what makes subclasses come back as themselves. No setter means the property is read-only."},
                    {"id": "d06-h2", "type": "code", "lang": "javascript", "topic": "stack",
                     "prompt_md": md("""
                        Implement `satisfies(version, range)` for plain `MAJOR.MINOR.PATCH` versions (no prereleases).
                        `range` is an exact version (`"1.4.2"`), a tilde range (`"~1.4.2"` -> `>=1.4.2 <1.5.0`) or a caret
                        range with npm's rules: `"^1.4.2"` -> `<2.0.0`, `"^0.4.2"` -> `<0.5.0`, `"^0.0.3"` -> `<0.0.4`.
                        Compare numerically: `satisfies("1.10.0", "^1.9.0")` -> `true`.

                        `satisfies("1.9.0", "^1.4.2")` -> `true`, `satisfies("1.5.0", "~1.4.2")` -> `false`
                     """),
                     "starter": "function satisfies(version, range) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "caret on 1.x", "code": "assert.strictEqual(satisfies('1.9.0', '^1.4.2'), true)\nassert.strictEqual(satisfies('2.0.0', '^1.4.2'), false)\nassert.strictEqual(satisfies('1.4.1', '^1.4.2'), false)"},
                         {"name": "numeric, not string, comparison", "code": "assert.strictEqual(satisfies('1.10.0', '^1.9.0'), true)\nassert.strictEqual(satisfies('1.4.10', '~1.4.9'), true)"},
                         {"name": "tilde", "code": "assert.strictEqual(satisfies('1.4.9', '~1.4.2'), true)\nassert.strictEqual(satisfies('1.5.0', '~1.4.2'), false)"},
                         {"name": "caret below 1.0", "code": "assert.strictEqual(satisfies('0.4.9', '^0.4.2'), true)\nassert.strictEqual(satisfies('0.5.0', '^0.4.2'), false)\nassert.strictEqual(satisfies('0.0.3', '^0.0.3'), true)\nassert.strictEqual(satisfies('0.0.4', '^0.0.3'), false)"},
                         {"name": "exact version", "code": "assert.strictEqual(satisfies('1.4.2', '1.4.2'), true)\nassert.strictEqual(satisfies('1.4.3', '1.4.2'), false)"},
                     ],
                     "solution": "function satisfies(version, range) {\n  const parse = (s) => s.split('.').map(Number);\n  const cmp = (a, b) => {\n    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];\n    return 0;\n  };\n  const op = range[0] === '^' || range[0] === '~' ? range[0] : '';\n  const base = parse(op ? range.slice(1) : range);\n  const v = parse(version);\n  if (!op) return cmp(v, base) === 0;\n  if (cmp(v, base) < 0) return false;\n  let upper;\n  if (op === '~') upper = [base[0], base[1] + 1, 0];\n  else if (base[0] > 0) upper = [base[0] + 1, 0, 0];\n  else if (base[1] > 0) upper = [0, base[1] + 1, 0];\n  else upper = [0, 0, base[2] + 1];\n  return cmp(v, upper) < 0;\n}\n",
                     "explain_md": "Parse each part with `Number` and compare part by part - comparing strings would put `1.10.0` before `1.9.0`. Every range is a floor (the base version) plus an exclusive ceiling: tilde bumps the minor; caret bumps the left-most **non-zero** part, which is why `^0.4.2` stops at `0.5.0` and `^0.0.3` at `0.0.4`."},
                    {"id": "d06-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": md("""
                        StackScout's `MatchResult` is `@dataclass(order=True)` with `sort_score` first and `job_id`,
                        `score`, `matched`, `missing` all `field(compare=False)`. A teammate deletes every
                        `compare=False` "to simplify". Results `a` (job-002, 50.0) and `b` (job-001, 50.0) tie on score.
                        What changes?
                     """),
                     "options": ["Nothing - order=True only ever looks at the first field",
                                 "sorted() raises TypeError because lists cannot be compared",
                                 "Ties are now broken by job_id (b sorts before a), and a == b becomes False",
                                 "MatchResult becomes hashable and can go in a set"],
                     "answer": 2,
                     "explain_md": "`order=True` and `__eq__` compare **all** `compare=True` fields as a tuple in definition order. With every field compared, a score tie falls through to `job_id` (`'job-001' < 'job-002'`), and equal scores no longer mean equal results. Lists *are* comparable (lexicographically), so there is no TypeError - the behaviour change is silent, which is why the contract pins `compare=False`."},
                    {"id": "d06-h4", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        A list renders `jobs.map((job, i) => <JobCard key={i} job={job} />)`. Each `JobCard` keeps a
                        private "notes" text box in its own state. The user types a note on the first card, then
                        dismisses that first job (it is removed from `jobs`). What do they see?
                     """),
                     "options": ["The note disappears with the dismissed card - correct behaviour",
                                 "The note now shows on the card that moved into first place",
                                 "React throws a duplicate-key error",
                                 "Every card loses its notes because the whole list re-mounts"],
                     "answer": 1,
                     "explain_md": "With index keys, after the removal the old second job now has key `0`. React matches it to the component that had key `0` and keeps that component's state - so the note sticks to the wrong job. Keying by `job.id` makes React remove the right component."},
                    {"id": "d06-h5", "type": "mcq", "topic": "python",
                     "prompt_md": md("""
                        You load jobs from two feeds and want to drop duplicates: `unique = set(jobs)` where `jobs` is a
                        `list[Job]` (today's `Job` dataclass, with `skills: set[str]`). It raises
                        `TypeError: unhashable type: 'Job'`. What is the best fix?
                     """),
                     "options": ["Use @dataclass(frozen=True) on Job - frozen dataclasses are always hashable",
                                 "Deduplicate by id: list({job.id: job for job in jobs}.values())",
                                 "Add order=True to Job",
                                 "Define __eq__ by hand so Python generates __hash__"],
                     "answer": 1,
                     "explain_md": "A dataclass with `eq=True` and not frozen sets `__hash__ = None`. `frozen=True` adds a hash of **all** fields - but `skills` is a `set`, so `hash(job)` still raises. A dict keyed by `job.id` deduplicates by the identity you actually care about (and keeps the last record per id). Defining `__eq__` by hand also sets `__hash__` to None."},
                ],
            },
        ],
    },
})
