"""Day 5 - Errors, CLIs & first tests."""
from _build import md, write_day

write_day({
    "day": 5,
    "week": 1,
    "phase": 1,
    "kind": "learn",
    "title": "Errors, CLIs & first tests",
    "tagline": "Users see messages, not tracebacks - and every promise you make gets a test.",
    "summary_md": md("""
        Today you learn to fail well (exceptions, chaining, logging), meet TypeScript - the default language of
        startup frontends - and write your first real pytest tests. **Ship:** the `stackscout` CLI:
        `python -m stackscout match --resume FILE --jobs FILE --top N` with friendly errors and exit codes, plus at
        least three tests of your own in `backend/tests/`.
    """),
    "minutes": {"learn": 65, "build": 75, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Exceptions & logging",
            "minutes": 25,
            "why_md": md("""
                A missing file should produce "resume file not found: cv.txt" and exit code 2, not a 30-line
                traceback - while a genuine bug should still crash loudly. Knowing which errors to catch, how to chain
                them and how to log is what separates a script from a tool. Today's CLI needs all of it.
            """),
            "body_md": md("""
                ### 1. try / except / else / finally
                ```python
                import json
                from pathlib import Path

                def read_jobs(path: Path) -> list[dict]:
                    try:
                        text = path.read_text(encoding="utf-8")
                    except FileNotFoundError:
                        print(f"{path} not found")
                        return []
                    else:                          # runs only if the try block raised nothing
                        return json.loads(text)
                    finally:                       # runs no matter what - cleanup goes here
                        print("read attempt finished")
                ```
                Keep `try` blocks small and catch **specific** exceptions. A bare `except:` even swallows Ctrl+C
                (`KeyboardInterrupt`) and `SystemExit`.

                Part of the hierarchy you will meet:
                ```text
                BaseException
                 +-- SystemExit, KeyboardInterrupt          (never catch these by accident)
                 +-- Exception
                      +-- ValueError  (json.JSONDecodeError is a subclass)
                      +-- OSError     (FileNotFoundError, PermissionError)
                      +-- KeyError, TypeError, ...
                ```

                ### 2. Raising your own exceptions
                ```python
                class StackScoutError(Exception):
                    \"\"\"Base class for errors we report to the user without a traceback.\"\"\"

                class InputFileError(StackScoutError):
                    pass

                def require_file(path: Path, what: str) -> Path:
                    if not path.is_file():
                        raise InputFileError(f"{what} file not found: {path}")
                    return path
                ```
                One base class per application lets the entry point catch every *expected* problem in one place
                (`except StackScoutError`) while real bugs - a `KeyError` in your own code - still crash with a
                traceback you can debug.

                ### 3. Exception chaining: `raise ... from ...`
                ```python
                def load_resume(path: Path) -> str:
                    try:
                        return path.read_text(encoding="utf-8")
                    except FileNotFoundError as err:
                        raise StackScoutError(f"resume file not found: {path}") from err
                ```
                `from err` stores the original as `__cause__`; tracebacks then say *"The above exception was the
                direct cause of the following exception"*. Without `from`, Python still links them but prints
                *"During handling of the above exception, another exception occurred"*, which reads like your handler
                is broken. `raise ... from None` hides the original entirely.

                ### 4. Logging instead of print
                ```python
                import logging

                log = logging.getLogger(__name__)        # one logger per module, e.g. 'stackscout.cli'

                def main() -> None:
                    logging.basicConfig(level=logging.INFO,
                                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
                    log.debug("parsed %d jobs", 12)           # hidden at INFO level
                    log.info("ranking %d jobs", 12)
                    log.warning("job %s has no skills", "job-099")
                    try:
                        1 / 0
                    except ZeroDivisionError:
                        log.exception("ranking failed")       # ERROR level + full traceback
                ```
                - Levels: DEBUG < INFO < WARNING < ERROR < CRITICAL. The root logger's default is **WARNING**.
                - Call `basicConfig` once, in the entry point - never in library modules.
                - Pass values as arguments (`log.info("x=%s", x)`), not f-strings: formatting happens only if the
                  record is actually emitted.
                - Logging writes to **stderr** by default, so `stackscout match ... > results.txt` keeps the results
                  file clean. Rule: `print` for the program's *output*, `logging` for *diagnostics*.

                ### 5. Fail fast or recover?
                | Situation | Do this |
                |---|---|
                | Bad user input (missing file, bad flag) | Clear one-line message on stderr, exit code 2, no traceback |
                | One malformed record among 10,000 | Log a warning, skip it, count the skips |
                | A bug in your code | Let it crash (or `log.exception` and re-raise) - never hide it |
                | Transient network error | Retry with backoff (day 10, day 30) |
                Exit codes: `0` success, `1` generic failure, `2` usage error (argparse's convention).

                **Interview angle:** "When is `except Exception` acceptable?" Only at a boundary - CLI `main`, an HTTP
                handler, a Celery task - to log the error and turn it into a response or exit code. Deep inside your
                code it silently hides bugs.
            """),
            "key_points": [
                "Catch specific exceptions; keep try blocks small",
                "`else` runs when no exception happened; `finally` always runs",
                "One app base exception (StackScoutError) caught at the boundary",
                "`raise NewError(...) from err` keeps the real cause in the traceback",
                "`log = logging.getLogger(__name__)`; `basicConfig` only in the entry point",
                "print = program output (stdout); logging = diagnostics (stderr)",
                "Exit codes: 0 ok, 1 failure, 2 usage error",
            ],
            "resources": [
                {"title": "The Python Tutorial - Errors and Exceptions", "url": "https://docs.python.org/3/tutorial/errors.html", "kind": "docs"},
                {"title": "Built-in exceptions - the exception hierarchy", "url": "https://docs.python.org/3/library/exceptions.html#exception-hierarchy", "kind": "docs"},
                {"title": "Logging HOWTO", "url": "https://docs.python.org/3/howto/logging.html", "kind": "docs"},
                {"title": "Argparse Tutorial (for today's mission)", "url": "https://docs.python.org/3/howto/argparse.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Python Tutorial: Using Try/Except Blocks for Error Handling", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=NIWwJbo-9_8", "minutes": 10, "watch": "Whole video - else and finally explained well."},
                {"title": "Python Tutorial: Logging Basics - Logging to Files, Setting Levels, and Formatting", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=-ARI4Cz-awo", "minutes": 16, "watch": "Whole video."},
                {"title": "Modern Python logging", "channel": "mCoding", "url": "https://www.youtube.com/watch?v=9L77QExPmI0", "watch": "Optional: how production apps configure logging (handlers, JSON logs)."},
            ],
            "practice_md": md("""
                In `scratch/day05.py`: define `class ConfigError(Exception)` and a function that parses a JSON string,
                re-raising `json.JSONDecodeError` as `ConfigError` **with** `from err`. Trigger it, read the traceback,
                then try it without `from err` and compare the two messages. Finally add `logging.basicConfig` and log
                one INFO and one WARNING line - and confirm with `python scratch/day05.py > out.txt` that the log lines
                did not go into `out.txt`.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "TypeScript basics",
            "minutes": 25,
            "why_md": md("""
                Almost every startup frontend - and a growing share of backends - is TypeScript. It turns
                "undefined is not a function" in production into a red squiggle in your editor, makes refactors safe
                and documents data shapes. From tomorrow every React file you write is `.tsx`.
            """),
            "body_md": md("""
                ### Why teams pick TypeScript
                - Catches null/undefined and typo bugs at compile time instead of in a user's browser.
                - Refactors are safe: rename a field and the compiler lists every place to fix.
                - Types are living documentation of API shapes, props and state.
                - It is the default in Vite's `react-ts` template and in Next.js.
                Types are **erased** before the code runs: TypeScript checks, it does not validate data at runtime.

                ### Basic types and inference
                ```ts
                let title: string = "Backend Engineer";
                let score = 87.5;                         // inferred: number
                const remote = true;                      // literal type: true
                const tags: string[] = ["python", "redis"];
                const pair: [string, number] = ["job-001", 87.5];   // tuple
                const parsed: unknown = JSON.parse("{}");           // unknown: must be checked before use
                ```
                Let inference work for locals; annotate function parameters, return types and exported APIs. Avoid
                `any` - it switches checking off. `unknown` is the safe "I don't know yet".

                ### Object types: interface vs type
                ```ts
                interface Job {
                  id: string;
                  title: string;
                  company: string;
                  skills: string[];
                  salary?: { min: number; max: number };   // optional property
                  readonly source: "hn" | "sample";        // literal union, cannot be reassigned
                }

                type MatchResult = { jobId: string; score: number; matched: string[]; missing: string[] };
                type RankedJob = Job & { score: number };  // intersection: compose types
                ```
                Both describe object shapes. `interface` can be extended and merged; `type` can also express unions,
                tuples and computed types. Pick one convention per codebase (React codebases often use `type` for props).

                ### Unions and literal types
                ```ts
                type Status = "idle" | "loading" | "success" | "error";
                function label(s: Status): string {
                  return s === "loading" ? "Loading..." : s;
                }
                label("done");
                // error TS2345: Argument of type '"done"' is not assignable to parameter of type 'Status'.
                ```

                ### Narrowing: proving to the compiler what a value is
                ```ts
                function formatSalary(salary: number | string | null): string {
                  if (salary === null) return "n/a";                              // null is gone below
                  if (typeof salary === "number") return `$${salary / 1000}k`;   // number here
                  return salary;                                                  // only string is left
                }

                type Result = { ok: true; jobs: Job[] } | { ok: false; error: string };   // discriminated union
                function render(r: Result): string {
                  if (r.ok) return `${r.jobs.length} jobs`;   // TS knows `jobs` exists here
                  return r.error;                              // ...and `error` here
                }
                ```
                Narrowing tools: `=== null`, `typeof`, `Array.isArray`, `"key" in obj`, `instanceof`, and a shared
                literal field such as `ok` or `status` (the discriminated union - you will model API states this way).

                ### Checking vs running
                ```powershell
                cd C:\\Users\\you\\StackScout\\scratch
                mkdir ts; cd ts
                npm init -y
                npm install -D typescript
                npx tsc --noEmit --strict day05.ts    # type-check only, write no .js files
                node day05.ts                         # Node 24 strips the types and runs it - WITHOUT checking them
                ```
                Real errors from `tsc --strict` on a buggy file look like this:
                ```text
                bad.ts(6,13): error TS18048: 'job.salary' is possibly 'undefined'.
                bad.ts(7,42): error TS18047: 'x' is possibly 'null'.
                bad.ts(9,1): error TS18046: 'data' is of type 'unknown'.
                ```
                The same file still *runs* under `node` - until it crashes at runtime. In Vite projects the bundler
                also just strips types; `tsc` (run by `npm run build`) is what actually checks them. Note: the
                current Vite template installs TypeScript 7 (the much faster native compiler); the language is the
                same TypeScript.

                ### Gotchas
                - `as Job` is an assertion, not a conversion - it silences the compiler and can lie.
                - `value!` (non-null assertion) does the same for null checks. Prefer real narrowing.
                - Data from `fetch` or `JSON.parse` is not checked by TS - validate it at runtime (day 11 does this in
                  Python with Pydantic).

                **Interview angle:** "`unknown` vs `any`?" Both accept anything, but `unknown` forces you to narrow
                before use; `any` disables checking. "What is a discriminated union and why use it for request state?"
            """),
            "key_points": [
                "TypeScript checks at compile time; types are erased at runtime",
                "Let inference type locals; annotate params, returns and exports",
                "`unknown` over `any`; narrow with typeof / === null / in / Array.isArray",
                "`?` optional, `readonly`, literal unions like `\"idle\" | \"loading\"`",
                "Discriminated unions model states: `{ ok: true; ... } | { ok: false; ... }`",
                "`tsc --noEmit` checks; `node file.ts` / Vite only strip types",
            ],
            "resources": [
                {"title": "TypeScript Handbook - The Basics", "url": "https://www.typescriptlang.org/docs/handbook/2/basic-types.html", "kind": "docs"},
                {"title": "TypeScript Handbook - Everyday Types", "url": "https://www.typescriptlang.org/docs/handbook/2/everyday-types.html", "kind": "docs"},
                {"title": "TypeScript Handbook - Narrowing", "url": "https://www.typescriptlang.org/docs/handbook/2/narrowing.html", "kind": "docs"},
                {"title": "TypeScript Playground", "url": "https://www.typescriptlang.org/play", "kind": "tool"},
            ],
            "videos": [
                {"title": "TypeScript in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=zQnBQ4tB3ZA", "minutes": 3, "watch": "Whole video."},
                {"title": "TypeScript - The Basics", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=ahCwqrYpIuM", "minutes": 12, "watch": "Whole video."},
                {"title": "TypeScript Tutorial for Beginners", "channel": "Programming with Mosh", "url": "https://www.youtube.com/watch?v=d56mG7DezGs", "watch": "Reference: the chapters on types, unions and narrowing if you want more depth."},
            ],
            "practice_md": md("""
                Follow the "Checking vs running" commands to create `scratch/ts`, then write `day05.ts` with the `Job`
                interface, `formatSalary` and the `Result` union from above. Run `npx tsc --noEmit --strict day05.ts`
                until it is clean. Then add a deliberate bug (`job.salary.min` without `?.`) and see `tsc` catch it
                while `node day05.ts` happily runs until it crashes.
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Testing mindset & pytest basics",
            "minutes": 15,
            "why_md": md("""
                Startups move fast because tests let them change code without fear - and "how do you test this?" is
                asked in every interview. Today you write the first tests of your own, for the CLI you build in the
                mission. Forge's checkpoints are tests too; from now on you will also check yourself.
            """),
            "body_md": md("""
                ### What to test
                - The **contract** of public functions: given these inputs, this output (`match_score`, `main(argv)`).
                - **Edge cases**: empty input, one item, duplicates, unicode, ties.
                - **Error paths**: missing file -> exit code 2 and a message on stderr.
                - Every bug you fix gets a **regression test** so it never comes back.
                Skip: private helper internals, the standard library, third-party code.

                ### Arrange - Act - Assert
                ```python
                from stackscout.match import match_score

                def test_match_score_lists_missing_skills():
                    # Arrange
                    resume, job = {"python", "react"}, {"python", "aws"}
                    # Act
                    result = match_score(resume, job)
                    # Assert
                    assert result["missing"] == ["aws"]
                    assert result["score"] == 50.0
                ```
                One behaviour per test, and a name that reads like a sentence of the spec.

                ### Discovery and plain `assert`
                pytest collects files named `test_*.py` (or `*_test.py`), functions named `test_*` and classes named
                `Test*`. No base classes, no `self.assertEqual` - plain `assert`, which pytest rewrites to explain
                failures:
                ```text
                >       assert match_missing({"python"}, {"python", "aws"}) == ["aws", "docker"]
                E       AssertionError: assert ['aws'] == ['aws', 'docker']
                E         Right contains one more item: 'docker'
                ```
                Run from `backend/` as `python -m pytest`: the `-m` form puts the current folder on `sys.path`, so
                `import stackscout` works inside your tests.

                ### Testing exceptions with pytest.raises
                ```python
                import pytest
                from stackscout.errors import StackScoutError

                def test_missing_resume_raises(tmp_path):
                    with pytest.raises(StackScoutError, match="not found"):
                        load_resume(tmp_path / "nope.txt")      # tmp_path: a fresh empty folder per test
                ```
                `match=` is a regular expression searched in `str(exception)`. The test **fails** if nothing is raised.

                ### Testing a CLI without a subprocess
                Because `main` takes `argv`, a test can call it directly and capture the output with `capsys`:
                ```python
                from pathlib import Path
                from stackscout.cli import main

                SAMPLES = Path(__file__).resolve().parents[2] / "data" / "samples"   # tests -> backend -> repo

                def test_match_prints_three_results(capsys):
                    code = main(["match", "--resume", str(SAMPLES / "resume.txt"), "--jobs", str(SAMPLES / "jobs.json")])
                    out = capsys.readouterr().out
                    assert code == 0
                    assert out.startswith("1. ")
                    assert len(out.strip().splitlines()) == 3
                ```
                Building paths from `__file__` keeps the test working no matter which folder you run pytest from.

                ### Running exactly what you need
                ```powershell
                python -m pytest -q                                      # everything, quiet
                python -m pytest tests/test_cli.py                       # one file
                python -m pytest tests/test_cli.py::test_match_prints_three_results   # one test (node id)
                python -m pytest -k "missing and not jobs"               # tests whose names match an expression
                python -m pytest -x --lf                                 # stop at first failure / rerun last failures
                python -m pytest -v                                      # one line per test
                ```

                **Interview angle:** "What makes a good unit test?" Fast, isolated (no network, no shared state),
                deterministic, one reason to fail, and a name that explains the behaviour. "How do you test code that
                prints or exits?" Call it with arguments and capture output (`capsys`), or use `pytest.raises(SystemExit)`.
            """),
            "key_points": [
                "Test contracts, edge cases, error paths and every fixed bug",
                "Arrange - Act - Assert; one behaviour per test",
                "pytest finds `test_*.py` files and `test_*` functions; plain `assert` is enough",
                "`pytest.raises(Error, match=\"regex\")` for expected exceptions",
                "`capsys.readouterr()` captures stdout/stderr; `tmp_path` gives a temp folder",
                "Run one test with `file.py::test_name`; `-k`, `-x`, `--lf` to focus",
            ],
            "resources": [
                {"title": "pytest - Get started", "url": "https://docs.pytest.org/en/stable/getting-started.html", "kind": "docs"},
                {"title": "pytest - How to write and report assertions", "url": "https://docs.pytest.org/en/stable/how-to/assert.html", "kind": "docs"},
                {"title": "pytest - How to invoke pytest", "url": "https://docs.pytest.org/en/stable/how-to/usage.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Pytest Tutorial – How to Test Python Code", "channel": "freeCodeCamp.org", "url": "https://www.youtube.com/watch?v=cHYq1MRoyI0", "watch": "First ~40 minutes: writing tests, asserts, running subsets, testing exceptions."},
                {"title": "How To Write Unit Tests For Existing Python Code // Part 1 of 2", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=ULxMQ57engo", "watch": "Whole video - how to decide what to test in real code."},
            ],
            "practice_md": md("""
                Before the mission, write `backend/tests/test_text.py` with two tests for `normalize` and `tokenize`
                from day 1 (one normal case, one edge case such as an empty string). Run them with
                `python -m pytest -q tests` from `backend/`, break one on purpose to read pytest's failure output, then
                run just that test by its node id.
            """),
        },
    ],
    "mission": {
        "title": "The stackscout CLI",
        "goal_md": md("""
            Your engine (tokenize -> skills -> load -> match) becomes a real tool:
            `python -m stackscout match --resume FILE --jobs FILE --top N`. Users get ranked jobs, a clear message
            when a file is missing, and correct exit codes - and you prove it works with your first tests.
        """),
        "steps": [
            {"title": "errors.py", "detail_md": md("""
                Create `backend/stackscout/errors.py` with `class StackScoutError(Exception)` and a one-line docstring.
                Every expected, user-facing failure in StackScout will be (a subclass of) this.
            """)},
            {"title": "Build the parser", "detail_md": md("""
                In `backend/stackscout/cli.py`:
                ```python
                import argparse
                import pathlib
                import sys

                def build_parser() -> argparse.ArgumentParser:
                    parser = argparse.ArgumentParser(prog="stackscout", description="Match your resume to startup jobs.")
                    sub = parser.add_subparsers(dest="command", required=True)   # no sub-command -> usage error, exit 2
                    match = sub.add_parser("match", help="rank jobs against a resume")
                    match.add_argument("--resume", required=True, type=pathlib.Path)
                    # ... --jobs (Path, required) and --top (int, default 3)
                    return parser
                ```
            """)},
            {"title": "main() and the error boundary", "detail_md": md("""
                ```python
                def main(argv: list[str] | None = None) -> int:
                    args = build_parser().parse_args(argv)   # argv=None means "use sys.argv[1:]"
                    try:
                        return run_match(args)
                    except StackScoutError as err:
                        ...  # print a one-line message to sys.stderr, return 2
                ```
                Let argparse's own `SystemExit(2)` propagate for bad usage - do not catch it. Do not catch
                `Exception` either: real bugs must still show a traceback.
            """)},
            {"title": "run_match()", "detail_md": md("""
                - Read the resume with `encoding="utf-8"`; turn `FileNotFoundError` into
                  `StackScoutError(f"resume file not found: {path}")` with `raise ... from err`.
                - Do the same for the jobs file (check `path.exists()` or catch the error from `load_jobs`).
                - `rank_jobs(extract_skills(resume_text), load_jobs(args.jobs), args.top)`, then print one line per
                  result with `enumerate(..., start=1)`:
                ```python
                print(f"{rank}. {r['id']} {r['score']}% matched: {', '.join(r['matched'])} | missing: {', '.join(r['missing'])}")
                ```
                Return 0.
            """)},
            {"title": "__main__.py", "detail_md": md("""
                `backend/stackscout/__main__.py` is what `python -m stackscout` runs:
                ```python
                from stackscout.cli import main

                raise SystemExit(main())
                ```
                `SystemExit(main())` turns your return value into the process exit code.
            """)},
            {"title": "Try it", "detail_md": md("""
                From `backend/` with the venv active:
                ```powershell
                python -m stackscout match --resume ../data/samples/resume.txt --jobs ../data/samples/jobs.json
                python -m stackscout match --resume nope.txt --jobs ../data/samples/jobs.json; $LASTEXITCODE   # 2
                python -m stackscout; $LASTEXITCODE                                                            # usage error: 2
                ```
                (In Git Bash read the exit code with `echo $?`.)
            """)},
            {"title": "Write your own tests", "detail_md": md("""
                Create `backend/tests/test_cli.py` with **at least three** tests, for example: the happy path prints
                three lines starting with `1. `, a missing `--resume` returns 2 with "not found" on stderr, and a missing
                `--jobs` does the same. Use the `SAMPLES` path trick and `capsys` from today's lesson. Run
                `python -m pytest -q tests` from `backend/` until green.
            """)},
            {"title": "Checks, commit, push", "detail_md": md("""
                Press **Run checks** (Forge runs its day-05 suite *and* your own tests), then:
                ```bash
                git add backend/stackscout backend/tests
                git commit -m "feat(cli): stackscout match command + first tests (day 5)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/errors.py`**: `class StackScoutError(Exception)`.

            **`backend/stackscout/cli.py`**: `main(argv: list[str] | None = None) -> int`. Sub-command `match` with
            `--resume PATH` (text file), `--jobs PATH` (jobs.json), `--top N` (default 3). It prints one line per ranked
            job in the form `'<rank>. <id> <score>% matched: a, b | missing: c'` and returns 0. If a file does not exist
            it prints a message containing `'not found'` to stderr and returns 2 (no traceback). Unknown sub-command or
            no sub-command: argparse error (`SystemExit` 2).
            Example line: `1. job-012 85.7% matched: llm, mongodb, nextjs, react, tailwind, typescript | missing: nodejs`.

            **`backend/stackscout/__main__.py`** calls `raise SystemExit(main())`.

            **`backend/tests/`**: at least 3 of your own tests (pytest) - checked by running
            `python -m pytest -q backend/tests`; Forge runs it as `python -m pytest -q tests` from inside `backend/`,
            which is where you should run it too.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "CLI files and tests folder exist", "required": True,
             "paths": ["backend/stackscout/errors.py", "backend/stackscout/cli.py", "backend/stackscout/__main__.py", "backend/tests"]},
            {"id": "tests", "type": "pytest", "suite": "day-05", "label": "Forge day-05 tests pass", "required": True},
            {"id": "own-tests", "type": "command", "cmd": "python -m pytest -q tests", "cwd": "backend",
             "label": "Your own tests in backend/tests pass", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Add a `--verbose` flag that sets the log level to DEBUG and logs how many jobs and resume skills were found.",
            "Reject `--top 0` or negative values with a custom `type=` function that raises `argparse.ArgumentTypeError`.",
            "Add a `skills` sub-command that prints `top_skills()` for a jobs file.",
        ],
        "commit_message": "feat(cli): stackscout match command + first tests (day 5)",
        "demo_md": md("""
            From `backend/` with the venv active (minimum alias table from day 2):
            ```text
            > python -m stackscout match --resume ../data/samples/resume.txt --jobs ../data/samples/jobs.json
            1. job-003 100.0% matched: fastapi, llm, python, react | missing:
            2. job-004 100.0% matched: react, tailwind, typescript | missing:
            3. job-012 85.7% matched: llm, mongodb, nextjs, react, tailwind, typescript | missing: nodejs
            > python -m stackscout match --resume nope.txt --jobs ../data/samples/jobs.json
            error: resume file not found: nope.txt
            ```
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d05-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "In `try / except / else / finally`, which block runs **only if the try block raised no exception**?",
                     "options": ["except", "else", "finally", "None of them"], "answer": 1,
                     "explain_md": "`else` runs only on success; `finally` runs in every case (success, exception, even `return`). Keeping code in `else` instead of `try` avoids catching errors you did not expect."},
                    {"id": "d05-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "Without any configuration, which is the lowest level the root logger prints?",
                     "options": ["DEBUG", "INFO", "WARNING", "ERROR"], "answer": 2,
                     "explain_md": "The root logger defaults to WARNING, so `log.info(...)` prints nothing until you call `logging.basicConfig(level=logging.INFO)`."},
                    {"id": "d05-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "You parse JSON from an API in TypeScript and have not checked it yet. Which type should the value have?",
                     "options": ["any", "unknown", "object", "never"], "answer": 1,
                     "explain_md": "`unknown` accepts anything but forces you to narrow before using it. `any` turns type checking off, so mistakes slip through silently."},
                    {"id": "d05-e4", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which file will pytest collect by default?",
                     "options": ["cli_tests.txt", "test_cli.py", "check_cli.py", "cli.py"], "answer": 1,
                     "explain_md": "pytest collects `test_*.py` and `*_test.py` files, and inside them functions named `test_*`."},
                    {"id": "d05-e5", "type": "fill", "topic": "stack",
                     "prompt_md": "Fill the blank so the test passes only if `load_resume` raises `StackScoutError`:\n\n```python\nwith pytest.______(StackScoutError):\n    load_resume(tmp_path / \"nope.txt\")\n```",
                     "answers": ["raises"], "match": "ci",
                     "explain_md": "`pytest.raises` is a context manager that fails the test if the block does not raise the given exception type. Add `match=\"...\"` to also check the message."},
                    {"id": "d05-e6", "type": "mcq", "topic": "mission",
                     "prompt_md": "By convention (and argparse's behaviour), which exit code signals a **command-line usage error**?",
                     "options": ["0", "1", "2", "127"], "answer": 2,
                     "explain_md": "argparse exits with 2 for usage errors, and StackScout uses 2 for bad input files as well. 0 means success, 1 a generic failure, 127 is the shell's 'command not found'."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d05-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ndef f(x):\n    try:\n        print(\"try\", end=\" \")\n        1 / x\n    except ZeroDivisionError:\n        print(\"except\", end=\" \")\n        return \"E\"\n    else:\n        print(\"else\", end=\" \")\n        return \"OK\"\n    finally:\n        print(\"finally\", end=\" \")\n\nprint(f(0), f(1))\n```",
                     "answers": ["try except finally try else finally E OK"],
                     "explain_md": "Both calls run before `print` prints its arguments. `f(0)` hits the except branch and `finally` still runs before the return completes; `f(1)` takes the else branch, then finally. Only then does `print` output `E OK`."},
                    {"id": "d05-m2", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nclass StackScoutError(Exception):\n    pass\n\ntry:\n    try:\n        {}[\"resume\"]\n    except KeyError as err:\n        raise StackScoutError(\"resume missing\") from err\nexcept StackScoutError as e:\n    print(type(e.__cause__).__name__, e)\n```",
                     "answers": ["KeyError resume missing"],
                     "explain_md": "`raise ... from err` stores the original exception in `__cause__`. Printing an exception shows its message."},
                    {"id": "d05-m3", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\nimport logging, sys\nlogging.basicConfig(level=logging.WARNING, stream=sys.stdout, format=\"%(levelname)s:%(message)s\")\nlog = logging.getLogger(\"stackscout\")\nlog.info(\"loading\")\nlog.warning(\"job %s has no skills\", \"job-099\")\nlog.error(\"boom\")\n```",
                     "answers": ["WARNING:job job-099 has no skills\nERROR:boom"],
                     "explain_md": "INFO is below the configured WARNING level, so it is dropped. The %-style argument is filled in only for records that are emitted."},
                    {"id": "d05-m4", "type": "mcq", "topic": "react",
                     "prompt_md": "```ts\nfunction f(x: string | number | null) {\n  if (typeof x === \"string\") return x.toUpperCase();\n  if (x) return x.toFixed(1);\n  return \"none\";\n}\n```\nWhich calls return `\"none\"`?",
                     "options": ["Only f(null)", "f(null) and f(0)", "f(null), f(0) and f(\"\")", "None - TypeScript prevents it"], "answer": 1,
                     "explain_md": "`\"\"` is a string, so it takes the first branch. `if (x)` is a truthiness check: it filters out `null` **and** `0`. Truthiness narrowing on numbers is a classic bug - use `x !== null` when 0 is valid."},
                    {"id": "d05-m5", "type": "multi", "topic": "python",
                     "prompt_md": "Select all that apply: which are good reasons to catch an exception?",
                     "options": [
                         "Turning a missing input file into a one-line message and exit code 2 at the CLI boundary",
                         "Retrying a request that failed with a transient network error",
                         "Wrapping every function in `try/except Exception: pass` so the program never crashes",
                         "Hiding a KeyError from your own code so the demo keeps running",
                     ],
                     "answers": [0, 1],
                     "explain_md": "Catch errors you can handle meaningfully: report bad input clearly, retry transient failures. Swallowing exceptions hides bugs and corrupts data silently - a crash with a traceback is far easier to fix."},
                    {"id": "d05-m6", "type": "mcq", "topic": "stack",
                     "prompt_md": "Why can tests call `main([\"match\", \"--resume\", ...])` directly instead of running a subprocess?",
                     "options": [
                         "pytest automatically converts subprocess calls",
                         "`main` accepts `argv` as a parameter (falling back to sys.argv when None) and returns an exit code instead of calling sys.exit itself",
                         "Because `__main__.py` is imported by pytest",
                         "They cannot - CLIs must be tested in a subprocess",
                     ], "answer": 1,
                     "explain_md": "Designing `main(argv=None) -> int` makes the CLI a plain function: tests pass any arguments, capture output with `capsys`, and assert on the return value. Only `__main__.py` turns it into a process exit code."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d05-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `read_config(raw: str) -> dict` and `class ConfigError(ValueError)`.
                        - Parse `raw` as JSON. Invalid JSON -> raise `ConfigError` whose message contains `invalid JSON`,
                          **chained** from the original `json.JSONDecodeError` (so `err.__cause__` is that error).
                        - The result must contain key `"top"` -> otherwise `ConfigError` with `missing` in the message.
                        - `top` must be an `int` >= 1 -> otherwise `ConfigError` with `top` in the message.
                        - Return the parsed dict.

                        `read_config('{"top": 5}')` -> `{"top": 5}`
                     """),
                     "starter": "import json\n\n\nclass ConfigError(ValueError):\n    pass\n\n\ndef read_config(raw: str) -> dict:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "valid config", "code": "assert read_config('{\"top\": 5}') == {'top': 5}"},
                         {"name": "invalid JSON is chained", "code": "import json\ntry:\n    read_config('{oops')\nexcept ConfigError as e:\n    assert 'invalid json' in str(e).lower(), str(e)\n    assert isinstance(e.__cause__, json.JSONDecodeError), 'use raise ... from err'\nelse:\n    raise AssertionError('expected ConfigError')"},
                         {"name": "missing top", "code": "try:\n    read_config('{\"limit\": 3}')\nexcept ConfigError as e:\n    assert 'missing' in str(e).lower(), str(e)\nelse:\n    raise AssertionError('expected ConfigError')"},
                         {"name": "bad top values", "code": "for raw in ('{\"top\": 0}', '{\"top\": \"3\"}', '{\"top\": -2}'):\n    try:\n        read_config(raw)\n    except ConfigError as e:\n        assert 'top' in str(e).lower(), str(e)\n    else:\n        raise AssertionError('expected ConfigError for ' + raw)"},
                         {"name": "is a ValueError", "code": "assert issubclass(ConfigError, ValueError)"},
                     ],
                     "solution": "import json\n\n\nclass ConfigError(ValueError):\n    pass\n\n\ndef read_config(raw: str) -> dict:\n    try:\n        data = json.loads(raw)\n    except json.JSONDecodeError as err:\n        raise ConfigError(f\"invalid JSON: {err.msg}\") from err\n    if \"top\" not in data:\n        raise ConfigError(\"missing required key: top\")\n    top = data[\"top\"]\n    if not isinstance(top, int) or isinstance(top, bool) or top < 1:\n        raise ConfigError(f\"top must be an integer >= 1, got {top!r}\")\n    return data\n",
                     "explain_md": "Keep the `try` around `json.loads` only, and chain with `from err` so the traceback shows the real parse error. Validation errors are raised directly with messages that name the problem. (`bool` is a subclass of `int` in Python, so `True` would otherwise count as 1.)"},
                    {"id": "d05-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        TypeScript types vanish at runtime, so data from an API must be checked by code. Write
                        `isJob(value)` returning `true` only when `value` is a plain object (not `null`, not an array) whose
                        `id`, `title` and `company` are strings and whose `skills` is an array of strings.

                        `isJob({ id: "a", title: "Dev", company: "Acme", skills: ["go"] })` -> `true`;
                        `isJob({ id: "a", title: "Dev", company: "Acme", skills: ["go", 3] })` -> `false`
                     """),
                     "starter": "function isJob(value) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "valid job", "code": "assert.strictEqual(isJob({ id: 'a', title: 'Dev', company: 'Acme', skills: ['go'] }), true)\nassert.strictEqual(isJob({ id: 'b', title: 'Dev', company: 'Acme', skills: [] }), true)"},
                         {"name": "null and arrays", "code": "assert.strictEqual(isJob(null), false)\nassert.strictEqual(isJob([]), false)\nassert.strictEqual(isJob('job'), false)"},
                         {"name": "wrong field types", "code": "assert.strictEqual(isJob({ id: 1, title: 'Dev', company: 'Acme', skills: [] }), false)\nassert.strictEqual(isJob({ id: 'a', title: 'Dev', company: 'Acme', skills: ['go', 3] }), false)"},
                         {"name": "missing fields", "code": "assert.strictEqual(isJob({ id: 'a', title: 'Dev', skills: [] }), false)\nassert.strictEqual(isJob({ id: 'a', title: 'Dev', company: 'Acme' }), false)"},
                     ],
                     "solution": "function isJob(value) {\n  return (\n    typeof value === 'object' &&\n    value !== null &&\n    !Array.isArray(value) &&\n    typeof value.id === 'string' &&\n    typeof value.title === 'string' &&\n    typeof value.company === 'string' &&\n    Array.isArray(value.skills) &&\n    value.skills.every((s) => typeof s === 'string')\n  );\n}\n",
                     "explain_md": "`typeof null === 'object'` and arrays are objects too, so both need explicit checks. Then check each field's runtime type; `every` handles the skills array (and is `true` for an empty one). In TypeScript this function would be a type guard: `function isJob(v: unknown): v is Job`."},
                    {"id": "d05-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": "A teammate wraps the whole `match` command in `except Exception: print(\"something went wrong\"); return 2`. What is the problem?",
                     "options": [
                         "Nothing - users should never see tracebacks",
                         "It turns genuine bugs (a KeyError in your own code) into a vague message with no traceback, so they look like user errors and are very hard to debug",
                         "`except Exception` does not catch FileNotFoundError",
                         "Exit code 2 is reserved for argparse",
                     ], "answer": 1,
                     "explain_md": "Catch the errors you *expect* (StackScoutError, raised for bad input) and report them nicely. Unexpected exceptions are bugs: let them crash with a traceback, or `log.exception(...)` and re-raise at the boundary."},
                    {"id": "d05-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "A user runs `python -m stackscout match ... > results.txt`. Your code prints results with `print()` and warnings with `logging`. What ends up in `results.txt`?",
                     "options": [
                         "Results and warnings, interleaved",
                         "Only the results - logging writes to stderr by default, which is not redirected by `>`",
                         "Only the warnings",
                         "Nothing - redirection disables print",
                     ], "answer": 1,
                     "explain_md": "`>` redirects stdout only. Logging's default handler writes to stderr, so warnings still appear in the terminal and the results file stays machine-readable. This is why the contract puts the 'not found' message on stderr."},
                ],
            },
        ],
    },
})
