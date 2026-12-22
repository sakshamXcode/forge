"""Forge checkpoint - Day 12: an installable package with a `stackscout` command (backend/pyproject.toml).

The useDebounce hook is checked by useDebounce.test.tsx in this folder (vitest).
"""
import importlib
import os
import re
import subprocess
import sys
import tomllib

import pytest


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
def pyproject(repo):
    path = repo / "backend" / "pyproject.toml"
    check(path.is_file(), "create backend/pyproject.toml")
    try:
        return tomllib.loads(path.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as exc:
        pytest.fail(f"backend/pyproject.toml is not valid TOML: {exc}", pytrace=False)


@pytest.fixture(scope="module")
def project(pyproject):
    table = pyproject.get("project")
    check(isinstance(table, dict), "pyproject.toml needs a [project] table")
    return table


@pytest.fixture(scope="module")
def version():
    pkg = load_module("stackscout", "backend/stackscout/__init__.py")
    value = getattr(pkg, "__version__", None)
    check(isinstance(value, str) and value, "stackscout/__init__.py must define __version__ (a str)")
    return value


def call_main(argv):
    cli = load_module("stackscout.cli", "backend/stackscout/cli.py")
    try:
        return cli.main(argv)
    except SystemExit as exc:
        return 0 if exc.code is None else exc.code


def test_project_name(project):
    check(project.get("name") == "stackscout", f"[project] name must be 'stackscout', got {project.get('name')!r}")


def test_project_declares_a_version(project):
    check("version" in project or "version" in project.get("dynamic", []),
          "[project] needs version = \"0.1.0\" (or dynamic = [\"version\"]) - pip cannot install it otherwise")


def test_console_script(project):
    scripts = project.get("scripts")
    check(isinstance(scripts, dict), "add a [project.scripts] table to pyproject.toml")
    target = re.sub(r"\s+", "", str(scripts.get("stackscout", "")))
    check(target == "stackscout.cli:main",
          f"[project.scripts] must contain stackscout = \"stackscout.cli:main\", got {scripts.get('stackscout')!r}")


def test_version_flag(version, capsys):
    code = call_main(["--version"])
    captured = capsys.readouterr()
    printed = (captured.out + captured.err).strip()
    check(code == 0, f"--version must exit with code 0, got {code!r}")
    check(printed == f"stackscout {version}",
          f"--version must print 'stackscout {version}', it printed {printed!r} - "
          "parser.add_argument('--version', action='version', version=f'stackscout {__version__}')")


def test_python_dash_m_stackscout_version(repo, version):
    backend = repo / "backend"
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    env["PYTHONPATH"] = str(backend) + os.pathsep + env.get("PYTHONPATH", "")
    proc = subprocess.run([sys.executable, "-m", "stackscout", "--version"], cwd=str(backend), env=env,
                          capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    printed = (proc.stdout + proc.stderr).strip()
    check(proc.returncode == 0 and printed == f"stackscout {version}",
          f"python -m stackscout --version gave exit code {proc.returncode} and {printed[-300:]!r}")


def test_match_still_works(samples, capsys):
    code = call_main(["match", "--resume", str(samples / "resume.txt"), "--jobs", str(samples / "jobs.json"), "--top", "2"])
    out = capsys.readouterr().out
    lines = [line for line in out.splitlines() if re.match(r"^\s*\d+\.\s+\S+\s+\d+(?:\.\d+)?%", line)]
    check(code == 0 and len(lines) == 2, f"adding --version must not break 'match' (exit {code!r}, printed {out[:300]!r})")
