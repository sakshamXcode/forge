"""Shared setup for Forge checkpoint suites.

Forge runs:  <repo>/backend/.venv python -m pytest <Forge>/curriculum/checkpoints/day-NN
with FORGE_REPO=<path to the StackScout repo>. Tests import the learner's code from <repo>/backend.
"""
import os
import pathlib
import sys

import pytest

REPO = pathlib.Path(os.environ.get("FORGE_REPO", os.getcwd())).resolve()
BACKEND = REPO / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session")
def repo() -> pathlib.Path:
    """Root folder of the StackScout repository being checked."""
    return REPO


@pytest.fixture(scope="session")
def samples(repo: pathlib.Path) -> pathlib.Path:
    """data/samples folder inside the repo."""
    return repo / "data" / "samples"
