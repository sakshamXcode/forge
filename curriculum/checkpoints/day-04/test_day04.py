"""Forge checkpoint - Day 4: the explainable match score (backend/stackscout/match.py)."""
import copy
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
def match():
    return load_module("stackscout.match", "backend/stackscout/match.py")


JOBS = [
    {"id": "j3", "skills": ["aws", "python"]},      # 50.0
    {"id": "j1", "skills": ["python", "react"]},    # 100.0
    {"id": "j2", "skills": ["go", "rust"]},         # 0.0
    {"id": "j0", "skills": ["docker", "python"]},   # 50.0 - ties with j3, j0 comes first
]


def test_score_matched_and_missing(match):
    got = match.match_score({"python", "react", "docker"}, {"python", "docker", "aws", "redis"})
    check(isinstance(got, dict), "match_score must return a dict")
    check(got.get("score") == 50.0, f"2 of 4 job skills matched -> score 50.0, got {got.get('score')!r}")
    check(got.get("matched") == ["docker", "python"],
          f"'matched' must be the sorted list ['docker', 'python'], got {got.get('matched')!r}")
    check(got.get("missing") == ["aws", "redis"],
          f"'missing' must be the sorted job skills the resume lacks ['aws', 'redis'], got {got.get('missing')!r}")


@pytest.mark.parametrize("resume, job_skills, expected", [
    ({"a"}, {"a", "b", "c"}, 33.3),
    ({"a", "b"}, {"a", "b", "c"}, 66.7),
    ({"a", "b", "c", "z"}, {"a", "b", "c"}, 100.0),
    (set(), {"a", "b"}, 0.0),
    ({"x", "y"}, {"a"}, 0.0),
])
def test_score_is_a_float_rounded_to_one_decimal(match, resume, job_skills, expected):
    score = match.match_score(resume, job_skills)["score"]
    check(isinstance(score, float), f"score must be a float, got {type(score).__name__}")
    check(score == expected, f"match_score({sorted(resume)}, {sorted(job_skills)}) score should be {expected}, got {score}")


def test_weights_change_the_score(match):
    job_skills = {"python", "aws"}
    got = match.match_score({"python"}, job_skills, weights={"python": 3.0})["score"]
    check(got == 75.0, f"python weighs 3.0 and aws defaults to 1.0, so matching python = 3/4 = 75.0; got {got}")
    got = match.match_score({"aws"}, job_skills, weights={"python": 3.0})["score"]
    check(got == 25.0, f"only aws (weight 1.0) matched out of a total weight of 4.0 -> 25.0; got {got}")
    got = match.match_score({"python"}, job_skills, weights={"rust": 10.0})["score"]
    check(got == 50.0, f"weights of skills the job does not ask for must not count -> 50.0; got {got}")


def test_empty_job_scores_zero(match):
    for weights in (None, {"python": 2.0}):
        got = match.match_score({"python"}, set(), weights)
        check(got.get("score") == 0.0 and got.get("matched") == [] and got.get("missing") == [],
              f"a job with no skills must give score 0.0 and empty lists, got {got}")


def test_inputs_are_not_mutated(match):
    resume, job_skills, weights = {"python", "react"}, {"python", "aws"}, {"python": 2.0}
    before = (set(resume), set(job_skills), dict(weights))
    match.match_score(resume, job_skills, weights)
    check((resume, job_skills, weights) == before, "match_score must not modify its arguments")


def test_rank_jobs_orders_by_score_then_id(match):
    ranked = match.rank_jobs({"python", "react"}, JOBS)
    ids = [r.get("id") for r in ranked]
    check(ids == ["j1", "j0", "j3"],
          f"expected ['j1', 'j0', 'j3'] (top 3, score descending, ties by id ascending), got {ids}")
    scores = [r.get("score") for r in ranked]
    check(scores == [100.0, 50.0, 50.0], f"expected scores [100.0, 50.0, 50.0], got {scores}")


def test_rank_jobs_result_shape(match):
    best = match.rank_jobs({"python", "react"}, JOBS, top=1)
    check(len(best) == 1, f"top=1 must return one result, got {len(best)}")
    result = best[0]
    check({"id", "score", "matched", "missing"} <= set(result),
          f"each result needs the keys id, score, matched, missing - got {sorted(result)}")
    got = (result["id"], result["score"], result["matched"], result["missing"])
    check(got == ("j1", 100.0, ["python", "react"], []), f"expected j1 with 100.0, ['python', 'react'], []; got {got}")


def test_rank_jobs_top(match):
    check(len(match.rank_jobs({"python"}, JOBS, top=2)) == 2, "top=2 must return 2 results")
    check(len(match.rank_jobs({"python"}, JOBS, top=10)) == 4, "asking for more jobs than exist returns them all")
    check(match.rank_jobs({"python"}, []) == [], "no jobs -> empty list")


def test_rank_jobs_does_not_mutate_jobs(match):
    jobs = copy.deepcopy(JOBS)
    match.rank_jobs({"python"}, jobs)
    check(jobs == JOBS, "rank_jobs must not modify the job dicts")


def test_rank_jobs_on_the_sample_data(match, samples):
    jobs_mod = load_module("stackscout.jobs", "backend/stackscout/jobs.py")
    skills_mod = load_module("stackscout.skills", "backend/stackscout/skills.py")
    jobs = jobs_mod.load_jobs(samples / "jobs.json")
    resume = skills_mod.extract_skills((samples / "resume.txt").read_text(encoding="utf-8"))
    ranked = match.rank_jobs(resume, jobs, top=5)
    check(len(ranked) == 5, f"rank_jobs(resume, sample_jobs, top=5) returned {len(ranked)} results")
    keys = [(-r["score"], r["id"]) for r in ranked]
    check(keys == sorted(keys), f"results must be sorted by score descending, then id: {[r['id'] for r in ranked]}")
    best = sorted((match.match_score(resume, set(j["skills"]))["score"] for j in jobs), reverse=True)[:5]
    check([r["score"] for r in ranked] == best, f"rank_jobs must return the 5 highest scores {best}")
