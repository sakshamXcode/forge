"""Helper for curriculum source scripts: write a day dict to curriculum/days/day-NN.json.

Usage inside curriculum/src/day_NN.py:
    from _build import write_day
    write_day({...})
Run:  python curriculum/src/day_NN.py
"""
import json
import pathlib
import textwrap

DAYS = pathlib.Path(__file__).resolve().parent.parent / "days"


def md(s: str) -> str:
    """Dedent a triple-quoted markdown block and strip the outer blank lines."""
    return textwrap.dedent(s).strip("\n")


def write_day(day: dict) -> pathlib.Path:
    DAYS.mkdir(parents=True, exist_ok=True)
    path = DAYS / f"day-{day['day']:02d}.json"
    path.write_text(json.dumps(day, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {path}")
    return path
