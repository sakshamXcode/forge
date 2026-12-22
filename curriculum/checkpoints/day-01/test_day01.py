"""Forge checkpoint - Day 1: the text normaliser (backend/stackscout/text.py)."""
import importlib

import pytest


def test_package_has_version():
    pkg = importlib.import_module("stackscout")
    assert isinstance(getattr(pkg, "__version__", None), str), \
        'define __version__ = "0.1.0" in backend/stackscout/__init__.py'


@pytest.fixture(scope="module")
def text():
    return importlib.import_module("stackscout.text")


@pytest.mark.parametrize("raw, expected", [
    ("  Senior/Lead  Python\tDev\n", "senior lead python dev"),
    ("PYTHON", "python"),
    ("a|b", "a b"),
    ("React\n\n\nNode", "react node"),
    ("   ", ""),
    ("", ""),
])
def test_normalize(text, raw, expected):
    assert text.normalize(raw) == expected


@pytest.mark.parametrize("raw, expected", [
    ("Python, React.js & C++!", ["python", "react.js", "c++"]),
    ("We use Go.", ["we", "use", "go"]),
    ("C# (remote).", ["c#", "remote"]),
    ('Node.js; TypeScript: "Next.js"', ["node.js", "typescript", "next.js"]),
    ("Senior/Lead Python|Django", ["senior", "lead", "python", "django"]),
    ("python python PYTHON", ["python", "python", "python"]),
    ("--- & ...", []),
    ("", []),
])
def test_tokenize(text, raw, expected):
    assert text.tokenize(raw) == expected


def test_tokenize_returns_a_list(text):
    assert isinstance(text.tokenize("a b"), list)


def test_normalize_does_not_change_input_type(text):
    assert isinstance(text.normalize("X"), str)
