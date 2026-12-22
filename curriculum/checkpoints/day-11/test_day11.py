"""Forge checkpoint - Day 11: validated schemas with Pydantic v2 (backend/stackscout/schemas.py).

The JobDetail component is checked by JobDetail.test.tsx in this folder (vitest).
"""
import importlib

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
def pydantic():
    try:
        mod = importlib.import_module("pydantic")
    except ModuleNotFoundError:
        mod = None
    check(mod is not None, "pydantic is not installed in backend/.venv - run: python -m pip install pydantic")
    check(str(mod.VERSION).startswith("2"), f"Pydantic v2 is required, found {mod.VERSION}")
    return mod


@pytest.fixture(scope="module")
def schemas(pydantic):
    mod = load_module("stackscout.schemas", "backend/stackscout/schemas.py")
    for name in ("JobPost", "ResumeProfile"):
        cls = getattr(mod, name, None)
        check(isinstance(cls, type) and issubclass(cls, pydantic.BaseModel),
              f"schemas.py must define class {name}(BaseModel)")
    return mod


def rejects(fn, message: str):
    """fn() must fail validation (pydantic.ValidationError is a subclass of ValueError)."""
    try:
        fn()
    except ValueError:
        return
    pytest.fail(message, pytrace=False)


def post(schemas, **fields):
    data = {"id": "job-1", "title": "Backend Engineer", "company": "Acme"}
    data.update(fields)
    return schemas.JobPost(**data)


def test_jobpost_defaults(schemas):
    job = post(schemas)
    got = (job.text, job.skills, job.remote, job.salary_min, job.salary_max)
    check(got == ("", [], False, None, None),
          f"defaults must be text='', skills=[], remote=False, salary_min=None, salary_max=None - got {got}")


@pytest.mark.parametrize("missing", ["id", "title", "company"])
def test_jobpost_requires_id_title_company(schemas, missing):
    data = {"id": "job-1", "title": "Backend Engineer", "company": "Acme"}
    del data[missing]
    rejects(lambda: schemas.JobPost(**data), f"JobPost without {missing!r} must fail validation ({missing}: str, no default)")


def test_jobpost_normalises_skills(schemas):
    job = post(schemas, skills=["Python", "react", "PYTHON", "Docker", "react"])
    check(job.skills == ["docker", "python", "react"],
          f"skills must be lowercased, de-duplicated and sorted -> ['docker', 'python', 'react'], got {job.skills}")


@pytest.mark.parametrize("salary_min, salary_max", [(90000, 120000), (100000, 100000), (90000, None), (None, 120000)])
def test_jobpost_accepts_valid_salaries(schemas, salary_min, salary_max):
    try:
        job = post(schemas, salary_min=salary_min, salary_max=salary_max)
    except ValueError as exc:
        pytest.fail(f"salary_min={salary_min}, salary_max={salary_max} is valid but was rejected: {exc}", pytrace=False)
    check((job.salary_min, job.salary_max) == (salary_min, salary_max), "salaries must be stored as given")


def test_jobpost_rejects_min_above_max(schemas):
    rejects(lambda: post(schemas, salary_min=150000, salary_max=120000),
            "salary_min > salary_max must raise - add a @model_validator(mode='after') that raises ValueError")


def test_jobpost_rejects_bad_types(schemas):
    rejects(lambda: post(schemas, salary_min="a lot"), "salary_min must be typed int | None ('a lot' was accepted)")
    rejects(lambda: post(schemas, remote="sometimes"), "remote must be typed bool ('sometimes' was accepted)")


def test_jobpost_model_validate_and_model_dump(schemas):
    data = {"id": "job-006", "title": "Backend Engineer (Go)", "company": "Relay Systems", "text": "Go, Redis",
            "skills": ["Redis", "Go"], "remote": True, "salary_min": 120000, "salary_max": 150000}
    job = schemas.JobPost.model_validate(data)
    dumped = job.model_dump()
    check(isinstance(dumped, dict), "model_dump() must return a dict")
    got = {k: dumped.get(k) for k in data}
    want = dict(data, skills=["go", "redis"])
    check(got == want, f"model_validate(...).model_dump() gave {got}, expected {want}")
    rejects(lambda: schemas.JobPost.model_validate(dict(data, salary_min=200000)),
            "model_validate must also reject salary_min > salary_max")


def test_resume_profile(schemas):
    profile = schemas.ResumeProfile(name="Sam", skills=["FastAPI", "python", "Python"])
    check(profile.name == "Sam", "name must be stored")
    check(profile.skills == ["fastapi", "python"],
          f"ResumeProfile skills need the same normalisation as JobPost -> ['fastapi', 'python'], got {profile.skills}")


def test_resume_profile_name_must_not_be_empty(schemas):
    rejects(lambda: schemas.ResumeProfile(name="", skills=["python"]),
            "ResumeProfile(name='') must fail validation - use Field(min_length=1)")
