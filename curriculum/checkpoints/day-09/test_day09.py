"""Forge checkpoint - Day 9: timed decorator (utils.py) and regex extractors (extract.py).

The JobList component is checked by JobList.test.tsx in this folder (vitest).
"""
import importlib
import json
import time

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
def utils():
    return load_module("stackscout.utils", "backend/stackscout/utils.py")


@pytest.fixture(scope="module")
def extract():
    return load_module("stackscout.extract", "backend/stackscout/extract.py")


@pytest.fixture(scope="module")
def sample_texts(samples):
    records = json.loads((samples / "jobs.json").read_text(encoding="utf-8"))
    return {r["id"]: r["text"] for r in records}


# ---------- timed ----------

def test_timed_returns_the_result_and_passes_arguments(utils):
    @utils.timed
    def add(a, b=0, *, c=0):
        return a + b + c

    got = add(1, 2, c=3)
    check(got == 6, f"the wrapper must call func(*args, **kwargs) and return its result; add(1, 2, c=3) gave {got!r}")


def test_timed_preserves_name_and_doc(utils):
    @utils.timed
    def fetch_jobs():
        """Fetch the jobs."""

    check(fetch_jobs.__name__ == "fetch_jobs", f"__name__ is {fetch_jobs.__name__!r} - decorate the wrapper with @functools.wraps(func)")
    check(fetch_jobs.__doc__ == "Fetch the jobs.", "__doc__ was lost - use @functools.wraps(func)")


def test_timed_sets_last_duration_after_each_call(utils):
    @utils.timed
    def nap(seconds):
        time.sleep(seconds)
        return "done"

    check(nap(0.05) == "done", "the wrapper must return func's result")
    first = getattr(nap, "last_duration", None)
    check(isinstance(first, float), f"wrapper.last_duration must be a float (seconds) after a call, got {first!r}")
    check(first >= 0.04, f"nap(0.05) slept 50 ms but last_duration is {first} - measure with time.perf_counter()")
    nap(0)
    second = nap.last_duration
    check(isinstance(second, float) and 0 <= second < first,
          f"last_duration must be updated on every call (got {second!r} after a 0 s call, {first!r} before)")


def test_timed_keeps_a_duration_per_function(utils):
    @utils.timed
    def slow():
        time.sleep(0.03)

    @utils.timed
    def fast():
        return None

    slow()
    fast()
    check(slow.last_duration >= 0.02 and fast.last_duration < slow.last_duration,
          "each decorated function needs its own last_duration (store it on the wrapper, not in a global)")


def test_timed_lets_exceptions_propagate(utils):
    @utils.timed
    def boom():
        raise KeyError("boom")

    try:
        boom()
    except KeyError:
        return
    pytest.fail("the wrapper must not swallow exceptions raised by func", pytrace=False)


# ---------- extract_salary ----------

@pytest.mark.parametrize("text, expected", [
    ("$120k - $150k", (120000, 150000)),
    ("$120,000-$150,000", (120000, 150000)),
    ("120k-150k USD", (120000, 150000)),
    ("€90k–€110k", (90000, 110000)),
    ("€110k – €140k plus bonus", (110000, 140000)),
    ("Salary: $90k - $120k + equity.", (90000, 120000)),
    ("Base: $150,000-$190,000.", (150000, 190000)),
    ("$130k", (130000, 130000)),
])
def test_extract_salary(extract, text, expected):
    got = extract.extract_salary(text)
    check(got == expected, f"extract_salary({text!r}) returned {got!r}, expected {expected!r}")
    check(isinstance(got, tuple) and all(type(v) is int for v in got), f"return a tuple of two ints, got {got!r}")


@pytest.mark.parametrize("text", [
    "",
    "Competitive salary and great snacks",
    "2+ years of experience with React 19",
    "Own CI/CD for 40 services on k8s",
])
def test_extract_salary_returns_none_without_a_salary(extract, text):
    got = extract.extract_salary(text)
    check(got is None, f"extract_salary({text!r}) should be None (no salary there), got {got!r}")


def test_extract_salary_on_the_sample_jobs(extract, sample_texts):
    expected = {
        "job-001": (90000, 120000), "job-003": (150000, 190000), "job-004": (70000, 85000),
        "job-006": (120000, 150000), "job-007": None, "job-008": (130000, 130000), "job-009": None,
        "job-010": None, "job-011": (110000, 140000), "job-012": (110000, 140000),
    }
    wrong = {jid: extract.extract_salary(sample_texts[jid]) for jid, want in expected.items()
             if extract.extract_salary(sample_texts[jid]) != want}
    check(not wrong, f"wrong salaries for sample jobs: {wrong}; expected {({j: expected[j] for j in wrong})}")


# ---------- is_remote ----------

@pytest.mark.parametrize("text, expected", [
    ("Remote (India)", True),
    ("REMOTE across EU time zones", True),
    ("Remote-first team.", True),
    ("We are fully remote.", True),
    ("Hybrid in Pune", False),
    ("On-site in Berlin, 5 days a week", False),
    ("", False),
])
def test_is_remote(extract, text, expected):
    got = extract.is_remote(text)
    check(got is expected, f"is_remote({text!r}) returned {got!r}, expected {expected!r} (return a real bool)")


def test_is_remote_on_the_sample_jobs(extract, sample_texts):
    expected = {"job-002": True, "job-006": True, "job-010": True, "job-012": True,
                "job-004": False, "job-005": False, "job-007": False, "job-009": False}
    wrong = {jid: extract.is_remote(sample_texts[jid]) for jid, want in expected.items()
             if extract.is_remote(sample_texts[jid]) is not want}
    check(not wrong, f"is_remote gave the wrong answer for these sample job texts: {wrong}")
