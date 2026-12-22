"""Forge checkpoint - Day 5: the stackscout CLI (errors.py, cli.py, __main__.py) and your own tests."""
import importlib
import os
import re
import subprocess
import sys

import pytest

# '<rank>. <id> <score>% matched: a, b | missing: c'  (the score may be printed as 83.3 or 100.0)
LINE = re.compile(r"^\s*(\d+)\.\s+(\S+)\s+(\d+(?:\.\d+)?)%\s+matched:\s*(.*?)\s*\|\s*missing:\s*(.*?)\s*$")
FORMAT_HINT = "each result line must look like '1. job-012 85.7% matched: react, typescript | missing: nodejs'"


def check(condition, message: str) -> None:
    """Fail with a short, learner-facing message (shown on Forge's Build page)."""
    if not condition:
        pytest.fail(message, pytrace=False)


def load_module(name: str, where: str):
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as exc:
        if not (exc.name and name.startswith(exc.name)):
            raise  # something your module imports is missing - show the real error
        missing = exc
    pytest.fail(f"{where} not found - create it (import {name} failed: {missing})", pytrace=False)


@pytest.fixture(scope="module")
def cli():
    return load_module("stackscout.cli", "backend/stackscout/cli.py")


@pytest.fixture(scope="module")
def files(samples):
    resume, jobs = samples / "resume.txt", samples / "jobs.json"
    for f in (resume, jobs):
        check(f.is_file(), f"{f} is missing - copy the provided sample files into data/samples/")
    return str(resume), str(jobs)


@pytest.fixture(scope="module")
def expected(files):
    """What the CLI should print, computed with your own day 2-4 functions."""
    skills = load_module("stackscout.skills", "backend/stackscout/skills.py")
    jobs_mod = load_module("stackscout.jobs", "backend/stackscout/jobs.py")
    match = load_module("stackscout.match", "backend/stackscout/match.py")
    resume_path, jobs_path = files
    with open(resume_path, encoding="utf-8") as fh:
        resume_skills = skills.extract_skills(fh.read())
    jobs = jobs_mod.load_jobs(jobs_path)
    return lambda top: match.rank_jobs(resume_skills, jobs, top)


def call_main(cli, argv):
    """Run main(argv); return its exit code whether it returns or raises SystemExit."""
    try:
        return cli.main(argv)
    except SystemExit as exc:
        return 0 if exc.code is None else exc.code


def items(text: str) -> list[str]:
    if text.strip().lower() in ("", "-", "none", "(none)"):
        return []
    return [part.strip() for part in text.split(",") if part.strip()]


def result_lines(out: str) -> list[re.Match]:
    return [m for m in (LINE.match(line) for line in out.splitlines()) if m]


def test_errors_module():
    errors = load_module("stackscout.errors", "backend/stackscout/errors.py")
    error_cls = getattr(errors, "StackScoutError", None)
    check(isinstance(error_cls, type) and issubclass(error_cls, Exception),
          "define class StackScoutError(Exception) in backend/stackscout/errors.py")


def test_match_prints_the_top_3_by_default(cli, files, expected, capsys):
    resume, jobs = files
    code = call_main(cli, ["match", "--resume", resume, "--jobs", jobs])
    out = capsys.readouterr().out
    check(code == 0, f"main() must return 0 after printing the matches, got {code!r}")
    found = result_lines(out)
    check(len(found) == 3, f"expected 3 result lines (default --top 3); {FORMAT_HINT}. You printed: {out[:400]!r}")
    check([int(m.group(1)) for m in found] == [1, 2, 3], "ranks must be 1, 2, 3 in order")
    want = expected(3)
    got_ids, want_ids = [m.group(2) for m in found], [r["id"] for r in want]
    check(got_ids == want_ids, f"job ids should be {want_ids} (the order rank_jobs returns), you printed {got_ids}")
    for m, r in zip(found, want):
        check(abs(float(m.group(3)) - r["score"]) <= 0.5,
              f"{r['id']}: you printed {m.group(3)}%, but its score is {r['score']}")


def test_match_lists_matched_and_missing_skills(cli, files, expected, capsys):
    resume, jobs = files
    call_main(cli, ["match", "--resume", resume, "--jobs", jobs, "--top", "5"])
    found = result_lines(capsys.readouterr().out)
    check(len(found) == 5, f"--top 5 must print 5 result lines; {FORMAT_HINT}")
    for m, r in zip(found, expected(5)):
        check(items(m.group(4)) == r["matched"],
              f"{r['id']}: 'matched:' should list '{', '.join(r['matched'])}', you printed '{m.group(4)}'")
        check(items(m.group(5)) == r["missing"],
              f"{r['id']}: 'missing:' should list '{', '.join(r['missing'])}', you printed '{m.group(5)}'")


def test_top_option(cli, files, capsys):
    resume, jobs = files
    check(call_main(cli, ["match", "--resume", resume, "--jobs", jobs, "--top", "5"]) == 0, "--top 5 must return 0")
    found = result_lines(capsys.readouterr().out)
    check([int(m.group(1)) for m in found] == [1, 2, 3, 4, 5], f"--top 5 must print ranks 1-5; {FORMAT_HINT}")
    check(call_main(cli, ["match", "--resume", resume, "--jobs", jobs, "--top", "1"]) == 0, "--top 1 must return 0")
    check(len(result_lines(capsys.readouterr().out)) == 1, "--top 1 must print exactly one result line")


@pytest.mark.parametrize("which", ["resume", "jobs"])
def test_missing_file_is_a_friendly_error(cli, files, tmp_path, capsys, caplog, which):
    resume, jobs = files
    ghost = str(tmp_path / f"no-such-{which}.file")
    argv = ["match", "--resume", ghost if which == "resume" else resume, "--jobs", ghost if which == "jobs" else jobs]
    try:
        code = call_main(cli, argv)
    except Exception as exc:  # noqa: BLE001 - report any crash as a friendly failure
        pytest.fail(f"a missing --{which} file must not raise ({type(exc).__name__}: {exc}); "
                    "print a message to stderr and return 2", pytrace=False)
    captured = capsys.readouterr()
    stderr = captured.err + caplog.text  # print(..., file=sys.stderr) or logging both count
    check(code == 2, f"a missing --{which} file must make main() return 2, got {code!r}")
    check("not found" in stderr.lower(), f"stderr must contain 'not found' for a missing --{which} file, got {captured.err!r}")
    check("Traceback" not in stderr, "no traceback for user errors - catch the error and print a message")
    check(not result_lines(captured.out), "do not print result lines when an input file is missing")


@pytest.mark.parametrize("argv", [[], ["frobnicate"]], ids=["no-subcommand", "unknown-subcommand"])
def test_bad_usage_is_an_argparse_error(cli, capsys, argv):
    code = call_main(cli, argv)
    capsys.readouterr()
    check(code == 2, f"main({argv}) must be an argparse error (SystemExit 2), got {code!r} - "
                     "use add_subparsers(dest='command', required=True)")


def run_module(repo, *args):
    backend = repo / "backend"
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    env["PYTHONPATH"] = str(backend) + os.pathsep + env.get("PYTHONPATH", "")
    return subprocess.run([sys.executable, "-m", "stackscout", *args], cwd=str(backend), env=env,
                          capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)


def test_python_dash_m_stackscout(repo, files):
    main_py = repo / "backend" / "stackscout" / "__main__.py"
    check(main_py.is_file(), "create backend/stackscout/__main__.py containing: raise SystemExit(main())")
    resume, jobs = files
    proc = run_module(repo, "match", "--resume", resume, "--jobs", jobs)
    check(proc.returncode == 0,
          f"python -m stackscout match ... exited with {proc.returncode}: {proc.stderr.strip()[-400:]!r}")
    check(len(result_lines(proc.stdout)) == 3, f"python -m stackscout should print 3 result lines, got {proc.stdout[:400]!r}")


def test_python_dash_m_exit_code_for_missing_file(repo, files, tmp_path):
    _, jobs = files
    proc = run_module(repo, "match", "--resume", str(tmp_path / "ghost.txt"), "--jobs", jobs)
    check(proc.returncode == 2,
          f"python -m stackscout must exit with code 2 for a missing file, got {proc.returncode} "
          "(__main__.py should do: raise SystemExit(main()))")
    check("not found" in proc.stderr.lower() and "Traceback" not in proc.stderr,
          f"expected a short 'not found' message on stderr, got {proc.stderr.strip()[-400:]!r}")


def test_you_wrote_at_least_three_tests(repo):
    tests_dir = repo / "backend" / "tests"
    check(tests_dir.is_dir(), "create backend/tests/ with at least 3 of your own pytest tests")
    count = 0
    for path in tests_dir.rglob("*.py"):
        if path.name.startswith("test_") or path.name.endswith("_test.py"):
            source = path.read_text(encoding="utf-8", errors="replace")
            count += len(re.findall(r"^\s*(?:async\s+)?def\s+test\w*\s*\(", source, re.MULTILINE))
    check(count >= 3, f"found {count} test function(s) in backend/tests/test_*.py - write at least 3")
