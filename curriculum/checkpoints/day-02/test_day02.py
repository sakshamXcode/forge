"""Forge checkpoint - Day 2: the skill extractor (backend/stackscout/skills.py)."""
import importlib

import pytest

REQUIRED_CANONICAL = [
    "python", "javascript", "typescript", "react", "nextjs", "nodejs", "fastapi", "django", "flask",
    "postgresql", "mysql", "mongodb", "redis", "celery", "docker", "kubernetes", "aws", "gcp", "azure",
    "git", "linux", "sql", "graphql", "tailwind", "redux", "java", "c++", "go", "rust", "llm", "pytorch",
]

REQUIRED_ALIASES = {
    "py": "python", "js": "javascript", "ts": "typescript", "react.js": "react", "reactjs": "react",
    "next.js": "nextjs", "node": "nodejs", "node.js": "nodejs", "postgres": "postgresql",
    "mongo": "mongodb", "k8s": "kubernetes", "golang": "go", "tailwindcss": "tailwind",
}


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
def skills():
    return load_module("stackscout.skills", "backend/stackscout/skills.py")


@pytest.fixture(scope="module")
def table(skills):
    value = getattr(skills, "SKILL_ALIASES", None)
    check(isinstance(value, dict), "define SKILL_ALIASES: dict[str, str] at module level in skills.py")
    return value


def test_aliases_are_lowercase_strings(table):
    bad = [(k, v) for k, v in table.items()
           if not (isinstance(k, str) and isinstance(v, str) and k == k.lower() and v == v.lower())]
    check(not bad, f"SKILL_ALIASES keys and values must be lowercase strings; these are not: {bad[:5]}")


def test_required_canonical_skills_are_present(table):
    missing = [s for s in REQUIRED_CANONICAL if table.get(s) != s]
    check(not missing, "these canonical skills must be keys of SKILL_ALIASES that map to themselves "
                       f"(e.g. 'python': 'python'): {missing}")


def test_required_aliases(table):
    wrong = {alias: table.get(alias) for alias, canonical in REQUIRED_ALIASES.items() if table.get(alias) != canonical}
    expected = {alias: REQUIRED_ALIASES[alias] for alias in wrong}
    check(not wrong, f"aliases missing or mapped wrongly - you have {wrong}, expected {expected}")


def test_every_canonical_name_maps_to_itself(table):
    bad = sorted({v for v in table.values() if isinstance(v, str) and table.get(v) != v})
    check(not bad, f"every canonical name must also be a key that maps to itself; add: {bad}")


@pytest.mark.parametrize("token, expected", [
    ("python", "python"),
    ("Py", "python"),
    ("  React.JS  ", "react"),
    ("K8S", "kubernetes"),
    ("Golang", "go"),
    ("c++", "c++"),
    ("banana", None),
])
def test_canonical_skill(skills, token, expected):
    got = skills.canonical_skill(token)
    check(got == expected, f"canonical_skill({token!r}) returned {got!r}, expected {expected!r} "
                           "(strip whitespace, lowercase, look it up in SKILL_ALIASES, None if unknown)")


def test_extract_skills_contract_example(skills):
    text = "Senior Python/Django dev, Postgres + React.js, k8s nice to have"
    got = skills.extract_skills(text)
    want = {"python", "django", "postgresql", "react", "kubernetes"}
    check(got == want, f"extract_skills({text!r}) returned {got!r}, expected {want!r}")


def test_extract_skills_empty_text(skills):
    got = skills.extract_skills("")
    check(got == set() and isinstance(got, set), f"extract_skills('') must return an empty set, got {got!r}")


def test_extract_skills_without_skills_returns_empty_set(skills):
    got = skills.extract_skills("Friendly team, great coffee, flexible hours")
    check(got == set(), f"there are no skills in this text, but extract_skills returned {got!r}")


@pytest.mark.parametrize("text, expected", [
    ("JS and TS on Node.js", {"javascript", "typescript", "nodejs"}),
    ("Golang, Tailwindcss & Mongo.", {"go", "tailwind", "mongodb"}),
    ("We love C++ (and Rust)!", {"c++", "rust"}),
    ("python PYTHON Python", {"python"}),
])
def test_extract_skills_returns_canonical_names(skills, text, expected):
    got = skills.extract_skills(text)
    check(isinstance(got, set), f"extract_skills must return a set, got {type(got).__name__}")
    check(got == expected, f"extract_skills({text!r}) returned {got!r}, expected {expected!r}")


def test_extract_skills_checks_two_word_phrases(skills, table, monkeypatch):
    text_mod = importlib.import_module("stackscout.text")

    def only_found_as_a_phrase(key: str) -> bool:
        words = key.split()
        return (len(words) == 2 and " ".join(text_mod.tokenize(key)) == key
                and all(table.get(w) != table[key] for w in words))

    phrases = [k for k in table if isinstance(k, str) and " " in k and only_found_as_a_phrase(k)]
    if phrases:
        phrase = phrases[0]
    else:  # no two-word alias yet - add one for this test only (to the table and to canonical_skill)
        phrase = "machine learning"
        monkeypatch.setitem(table, phrase, phrase)
        original = skills.canonical_skill
        monkeypatch.setattr(skills, "canonical_skill",
                            lambda token: phrase if token.strip().lower() == phrase else original(token))
    expected = table[phrase]
    text = f"Looking for {phrase.title()} experience"
    got = skills.extract_skills(text)
    check(expected in got, f"extract_skills({text!r}) should find the two-word phrase {phrase!r} -> {expected!r}: "
                           f"also look up each pair of neighbouring tokens joined by a space (got {got!r})")
