"""Forge checkpoint - Day 6: dataclass models (backend/stackscout/models.py).

The JobCard component is checked by JobCard.test.tsx in this folder (vitest).
"""
import dataclasses
import importlib
import inspect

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
def models():
    mod = load_module("stackscout.models", "backend/stackscout/models.py")
    for name in ("Job", "MatchResult"):
        check(dataclasses.is_dataclass(getattr(mod, name, None)), f"models.py must define @dataclass class {name}")
    return mod


def make_result(models, job_id, score, matched=(), missing=()):
    """Build a MatchResult whether sort_score is an __init__ argument or set in __post_init__."""
    kwargs = {"job_id": job_id, "score": score, "matched": list(matched), "missing": list(missing)}
    if any(f.name == "sort_score" and f.init for f in dataclasses.fields(models.MatchResult)):
        kwargs["sort_score"] = score
    return models.MatchResult(**kwargs)


def test_job_fields_and_defaults(models):
    names = [f.name for f in dataclasses.fields(models.Job)]
    check(names[:5] == ["id", "title", "company", "text", "skills"],
          f"Job fields must be id, title, company, text, skills (in that order), got {names}")
    job = models.Job("job-1", "Backend Engineer", "Acme")
    check((job.id, job.title, job.company) == ("job-1", "Backend Engineer", "Acme"), "Job(id, title, company) positional")
    check(job.text == "", f"text must default to '', got {job.text!r}")
    check(job.skills == set() and isinstance(job.skills, set), f"skills must default to an empty set, got {job.skills!r}")


def test_job_skills_default_is_not_shared(models):
    a, b = models.Job("1", "t", "c"), models.Job("2", "t", "c")
    a.skills.add("python")
    check(b.skills == set(), "every Job needs its own skills set - use field(default_factory=set)")


def test_job_equality(models):
    a = models.Job("1", "Dev", "Acme", "Python shop", {"python"})
    b = models.Job("1", "Dev", "Acme", "Python shop", {"python"})
    check(a == b, "two Jobs with the same fields must be equal (dataclass __eq__)")
    check(a != models.Job("2", "Dev", "Acme", "Python shop", {"python"}), "Jobs with different ids must differ")


def test_from_dict_is_a_classmethod(models):
    check(isinstance(inspect.getattr_static(models.Job, "from_dict", None), classmethod),
          "Job.from_dict must be decorated with @classmethod")


def test_from_dict_full_record(models):
    record = {"id": "job-001", "title": "Senior Backend Engineer", "company": "Nimbus Labs",
              "location": "Bangalore, India", "text": "Python and Redis", "skills": ["python", "redis", "python"]}
    original = dict(record, skills=list(record["skills"]))
    job = models.Job.from_dict(record)
    check(isinstance(job, models.Job), f"Job.from_dict must return a Job, got {type(job).__name__}")
    got = (job.id, job.title, job.company, job.text)
    check(got == ("job-001", "Senior Backend Engineer", "Nimbus Labs", "Python and Redis"), f"wrong field values: {got}")
    check(isinstance(job.skills, set) and job.skills == {"python", "redis"},
          f"a skills list must be stored as a set, got {job.skills!r}")
    check(record == original, "Job.from_dict must not modify the dict it was given")


def test_from_dict_uses_defaults_for_missing_optional_keys(models):
    job = models.Job.from_dict({"id": "x", "title": "t", "company": "c"})
    check(job.text == "" and job.skills == set() and isinstance(job.skills, set),
          f"missing text/skills must fall back to '' and set(), got {job.text!r}, {job.skills!r}")


def test_from_dict_accepts_a_set(models):
    skills = {"go", "rust"}
    job = models.Job.from_dict({"id": "x", "title": "t", "company": "c", "text": "", "skills": skills})
    check(job.skills == {"go", "rust"} and isinstance(job.skills, set), f"skills may be given as a set, got {job.skills!r}")


def test_from_dict_works_on_load_jobs_output(models, samples):
    jobs_mod = load_module("stackscout.jobs", "backend/stackscout/jobs.py")
    for record in jobs_mod.load_jobs(samples / "jobs.json"):
        job = models.Job.from_dict(record)
        check(job.id == record["id"] and job.skills == set(record["skills"]),
              f"Job.from_dict(load_jobs record {record['id']}) gave {job!r} (ignore extra keys such as 'location')")


def test_match_result_fields(models):
    fields = dataclasses.fields(models.MatchResult)
    names = [f.name for f in fields]
    check(names[:5] == ["sort_score", "job_id", "score", "matched", "missing"],
          f"MatchResult fields must be sort_score, job_id, score, matched, missing (in that order), got {names}")
    compare = {f.name: f.compare for f in fields}
    check(compare["sort_score"], "sort_score must take part in comparisons (compare=True)")
    others = [n for n in ("job_id", "score", "matched", "missing") if compare[n]]
    check(not others, f"these fields must use field(compare=False): {others}")


def test_match_result_sort_score_equals_score(models):
    result = make_result(models, "job-1", 83.3, ["python"], ["aws"])
    check(result.sort_score == 83.3, f"sort_score must equal score (83.3), got {result.sort_score!r}")
    check((result.job_id, result.score, result.matched, result.missing) == ("job-1", 83.3, ["python"], ["aws"]),
          f"unexpected field values: {result!r}")


def test_match_results_sort_by_score(models):
    results = [make_result(models, "a", 50.0), make_result(models, "b", 90.0), make_result(models, "c", 10.0)]
    order = [r.job_id for r in sorted(results)]
    check(order == ["c", "a", "b"], f"sorted() must order MatchResults by score ascending, got {order} - use @dataclass(order=True)")
    check(max(results).job_id == "b", "max() must return the best score")
    check([r.job_id for r in sorted(results, reverse=True)] == ["b", "a", "c"], "sorted(..., reverse=True) = best first")


def test_match_result_compares_by_score_only(models):
    a = make_result(models, "a", 50.0, ["x"], [])
    b = make_result(models, "b", 50.0, [], ["y"])
    check(a == b, "MatchResults with the same score must compare equal (only sort_score is compared)")
    check(make_result(models, "z", 40.0) < make_result(models, "a", 50.0), "a lower score must sort first, whatever the id")
