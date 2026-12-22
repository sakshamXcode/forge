"""Forge checkpoint - Day 8: streaming JSON Lines (backend/stackscout/stream.py).

The SkillFilter component is checked by SkillFilter.test.tsx in this folder (vitest).
"""
import importlib
import json
import re
from collections.abc import Iterator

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
def stream():
    return load_module("stackscout.stream", "backend/stackscout/stream.py")


@pytest.fixture
def write(tmp_path):
    def _write(lines, name="jobs.jsonl"):
        path = tmp_path / name
        path.write_bytes("".join(lines).encode("utf-8"))  # exact control over newlines
        return path
    return _write


def value_error(fn):
    try:
        fn()
    except ValueError as exc:
        return exc
    pytest.fail("invalid JSON must raise ValueError (with the line number in the message)", pytrace=False)


def mentions_line(exc, n: int) -> bool:
    return re.search(rf"\bline\s*{n}\b", str(exc), re.IGNORECASE) is not None


def test_iter_jobs_yields_one_dict_per_line(stream, write):
    path = write(['{"id": "a", "n": 1}\n', '{"id": "b", "n": 2}\n', '{"id": "c", "n": 3}'])  # no final newline
    got = list(stream.iter_jobs(path))
    check(got == [{"id": "a", "n": 1}, {"id": "b", "n": 2}, {"id": "c", "n": 3}], f"iter_jobs yielded {got}")


def test_iter_jobs_returns_an_iterator(stream, write):
    gen = stream.iter_jobs(write(['{"id": "a"}\n']))
    check(isinstance(gen, Iterator), f"iter_jobs must be a generator (use yield), it returned {type(gen).__name__}")


def test_iter_jobs_is_lazy(stream, write):
    it = stream.iter_jobs(write(['{"id": "a"}\n', '{"id": "b"}\n', 'not json\n']))
    check(next(it) == {"id": "a"}, "the first next() must yield the first record")
    check(next(it) == {"id": "b"}, "records before a bad line must still be yielded - parse one line at a time")
    exc = value_error(lambda: next(it))
    check(mentions_line(exc, 3), f"the error message must contain 'line 3', got {str(exc)!r}")


def test_iter_jobs_skips_blank_lines_and_handles_crlf(stream, write):
    path = write(['{"id": "a"}\r\n', '\r\n', '   \n', '{"id": "b"}\n', '\n'])
    got = [r.get("id") for r in stream.iter_jobs(path)]
    check(got == ["a", "b"], f"blank and whitespace-only lines must be skipped, got ids {got}")


@pytest.mark.parametrize("lines, bad_line", [
    (['{"id": "a"}\n', '{broken\n', '{"id": "c"}\n'], 2),
    (['{"id": "a"}\n', '\n', '{"id": oops}\n'], 3),
], ids=["bad-line-2", "blank-line-counts-too"])
def test_iter_jobs_error_has_the_1_based_line_number(stream, write, lines, bad_line):
    exc = value_error(lambda: list(stream.iter_jobs(write(lines))))
    check(mentions_line(exc, bad_line),
          f"the bad JSON is on line {bad_line} of the file (blank lines count), but the message was {str(exc)!r}")


def test_iter_jobs_reads_utf8_and_str_paths(stream, write):
    path = write(['{"city": "Zürich", "pay": "€90k"}\n'])
    got = list(stream.iter_jobs(str(path)))
    check(got == [{"city": "Zürich", "pay": "€90k"}], f"open the file with encoding='utf-8'; got {got}")


@pytest.mark.parametrize("items, size, expected", [
    (range(7), 3, [[0, 1, 2], [3, 4, 5], [6]]),
    (range(6), 3, [[0, 1, 2], [3, 4, 5]]),
    ([], 3, []),
    ("abc", 1, [["a"], ["b"], ["c"]]),
    ([1, 2], 5, [[1, 2]]),
])
def test_batched(stream, items, size, expected):
    got = list(stream.batched(items, size))
    check(all(isinstance(b, list) for b in got), f"batched must yield lists (itertools.batched yields tuples), got {got}")
    check(got == expected, f"batched({items!r}, {size}) gave {got}, expected {expected}")


@pytest.mark.parametrize("size", [0, -1])
def test_batched_rejects_size_below_one(stream, size):
    try:
        list(stream.batched([1, 2, 3], size))
    except ValueError:
        return
    pytest.fail(f"batched(..., {size}) must raise ValueError", pytrace=False)


def test_batched_is_lazy(stream):
    pulled = []

    def endless():
        n = 0
        while True:
            if n >= 50:
                raise RuntimeError("batched() read far ahead - it must pull items lazily (use a generator)")
            pulled.append(n)
            yield n
            n += 1

    first = next(iter(stream.batched(endless(), 2)))
    check(first == [0, 1], f"the first batch of 2 should be [0, 1], got {first}")
    check(len(pulled) <= 3, f"batched pulled {len(pulled)} items to build the first batch of 2 - it must be lazy")


def test_batched_works_with_iter_jobs(stream, write):
    path = write([json.dumps({"id": i}) + "\n" for i in range(5)])
    got = [[r["id"] for r in batch] for batch in stream.batched(stream.iter_jobs(path), 2)]
    check(got == [[0, 1], [2, 3], [4]], f"batched(iter_jobs(path), 2) gave ids {got}")
