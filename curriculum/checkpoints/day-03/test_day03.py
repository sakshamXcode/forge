"""Forge checkpoint - Day 3: the job loader and skill demand (backend/stackscout/jobs.py)."""
import importlib
import json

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
def jobs_mod():
    return load_module("stackscout.jobs", "backend/stackscout/jobs.py")


@pytest.fixture(scope="module")
def extract_skills():
    return load_module("stackscout.skills", "backend/stackscout/skills.py").extract_skills


@pytest.fixture(scope="module")
def jobs_file(samples):
    path = samples / "jobs.json"
    check(path.is_file(), "data/samples/jobs.json is missing - copy the provided sample file into your repo")
    return path


@pytest.fixture(scope="module")
def raw_records(jobs_file):
    return json.loads(jobs_file.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def loaded(jobs_mod, jobs_file):
    return jobs_mod.load_jobs(jobs_file)


def job(skills, **extra):
    """A job dict shaped like load_jobs() output."""
    base = {"id": "x", "title": "", "company": "", "location": "", "text": "", "skills": skills}
    base.update(extra)
    return base


def test_load_jobs_returns_one_dict_per_record(loaded, raw_records):
    check(isinstance(loaded, list), f"load_jobs must return a list, got {type(loaded).__name__}")
    check(len(loaded) == len(raw_records), f"expected {len(raw_records)} jobs, got {len(loaded)}")
    check(all(isinstance(j, dict) for j in loaded), "every job must be a dict")


def test_load_jobs_reads_utf8(loaded):
    job004 = next((j for j in loaded if j.get("id") == "job-004"), None)
    check(job004 is not None, "job-004 is missing from load_jobs() output")
    check("€70k" in job004["text"], "the euro sign came out garbled - read the file with encoding='utf-8' "
                                    "(Windows defaults to cp1252)")


def test_load_jobs_keeps_every_original_field(loaded, raw_records):
    for got, record in zip(loaded, raw_records):
        without_skills = {k: v for k, v in got.items() if k != "skills"}
        check(without_skills == record,
              f"job {record['id']}: copy every original key/value unchanged, then add 'skills'")


def test_load_jobs_attaches_sorted_skill_lists(loaded, raw_records, extract_skills):
    for got, record in zip(loaded, raw_records):
        check(isinstance(got.get("skills"), list), f"job {record['id']}: 'skills' must be a list")
        expected = sorted(extract_skills(record["title"] + " " + record["text"]))
        check(got["skills"] == expected, f"job {record['id']}: skills should be sorted(extract_skills(title + ' ' + text))"
                                         f" = {expected}, got {got['skills']}")


def test_load_jobs_sample_job_skills(loaded):
    job001 = next(j for j in loaded if j["id"] == "job-001")
    must = {"python", "fastapi", "postgresql", "redis", "docker", "celery", "kubernetes", "aws"}
    check(must <= set(job001["skills"]), f"job-001 should include {sorted(must)}, got {job001['skills']}")


def test_load_jobs_uses_the_title_and_accepts_str_paths(jobs_mod, tmp_path):
    records = [
        {"id": "a", "title": "Python Engineer", "company": "Zürich AG", "location": "Zürich", "text": "Docker and AWS."},
        {"id": "b", "title": "Barista", "company": "Beans", "location": "", "text": "Great coffee"},
    ]
    path = tmp_path / "jobs.json"
    path.write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")
    got = jobs_mod.load_jobs(str(path))
    check("python" in got[0]["skills"], "skills must come from the title AND the text ('Python' is only in the title)")
    check({"docker", "aws"} <= set(got[0]["skills"]), f"expected docker and aws in {got[0]['skills']}")
    check(got[0]["company"] == "Zürich AG", "read the file as utf-8 ('Zürich' came out garbled)")
    check(got[1]["skills"] == [], f"a job without skills must get skills == [], got {got[1]['skills']}")


def test_skill_counts_counts_a_skill_once_per_job(jobs_mod):
    jobs = [job(["python", "react", "python"], id="1"), job(["python"], id="2"), job([], id="3")]
    got = jobs_mod.skill_counts(jobs)
    check(isinstance(got, dict), "skill_counts must return a dict (a Counter is fine)")
    check(dict(got) == {"python": 2, "react": 1},
          f"expected {{'python': 2, 'react': 1}} (a skill counts once per job), got {dict(got)}")


def test_skill_counts_empty(jobs_mod):
    got = jobs_mod.skill_counts([])
    check(dict(got) == {}, f"skill_counts([]) must be empty, got {got!r}")


def test_top_skills_sorts_by_count_then_name(jobs_mod):
    jobs = [job(["react", "python", "go"]), job(["python", "go"]), job(["sql"]), job(["aws"])]
    got = jobs_mod.top_skills(jobs, 3)
    check(got == [("go", 2), ("python", 2), ("aws", 1)],
          f"expected [('go', 2), ('python', 2), ('aws', 1)] - sort by count descending, then skill name "
          f"ascending, as (skill, count) tuples; got {got}")


def test_top_skills_default_n_is_5(jobs_mod):
    jobs = [job(["a", "b", "c", "d", "e", "f", "g"]), job(["g"])]
    got = jobs_mod.top_skills(jobs)
    check(got == [("g", 2), ("a", 1), ("b", 1), ("c", 1), ("d", 1)],
          f"top_skills(jobs) should return the top 5 by default, got {got}")


def test_top_skills_n_larger_than_skill_count(jobs_mod):
    got = jobs_mod.top_skills([job(["python", "react"]), job(["react"])], 10)
    check(got == [("react", 2), ("python", 1)], f"expected [('react', 2), ('python', 1)], got {got}")


def test_top_skills_on_the_sample_jobs(jobs_mod, loaded):
    got = jobs_mod.top_skills(loaded, 2)
    check(got == [("python", 6), ("react", 5)],
          f"in data/samples/jobs.json python appears in 6 jobs and react in 5; top_skills(jobs, 2) gave {got}")
