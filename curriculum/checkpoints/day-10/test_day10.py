"""Forge checkpoint - Day 10: HN 'Who is hiring' ingestion (backend/stackscout/ingest/hn.py).

No network: fetch_thread() gets an httpx.Client backed by httpx.MockTransport and a canned Algolia payload.
The useJobs hook and App loading state are checked by useJobs.test.tsx in this folder (vitest).
"""
import copy
import importlib
import json

import pytest

STORY_ID = 4242
COMMENT_ACME = (
    "Acme Robotics | Senior Python Engineer | Berlin, Germany | REMOTE (EU)"
    "<p>We build warehouse robots &amp; the software that runs them. Stack: Python, FastAPI, PostgreSQL."
    "<p>Apply: <a href=\"https:&#x2F;&#x2F;acme.example&#x2F;jobs\" rel=\"nofollow\">https:&#x2F;&#x2F;acme.example&#x2F;jobs</a>"
)
CLEAN_ACME = (
    "Acme Robotics | Senior Python Engineer | Berlin, Germany | REMOTE (EU)\n"
    "We build warehouse robots & the software that runs them. Stack: Python, FastAPI, PostgreSQL.\n"
    "Apply: https://acme.example/jobs"
)
COMMENT_KITE = ("Kite Health | Founding Engineer | Bangalore, India | Onsite"
                "<p>We&#x27;re hiring a founding full-stack engineer (TypeScript, React). Sorry, no remote.")
THREAD = {
    "id": STORY_ID, "type": "story", "author": "whoishiring", "created_at": "2026-12-01T16:00:00.000Z",
    "title": "Ask HN: Who is hiring? (December 2026)", "text": None, "parent_id": None,
    "children": [
        {"id": 1001, "type": "comment", "author": "acme_hr", "created_at": "2026-12-01T16:01:00.000Z",
         "parent_id": STORY_ID, "text": COMMENT_ACME,
         "children": [{"id": 1002, "type": "comment", "author": "curious", "created_at": "2026-12-01T17:00:00.000Z",
                       "parent_id": 1001, "text": "Replies | are not | jobs | remote?", "children": []}]},
        {"id": 1003, "type": "comment", "author": None, "created_at": "2026-12-01T16:02:00.000Z",
         "parent_id": STORY_ID, "text": None, "children": []},
        {"id": 1004, "type": "comment", "author": "kite", "created_at": "2026-12-01T16:03:00.000Z",
         "parent_id": STORY_ID, "text": COMMENT_KITE, "children": []},
        {"id": 1005, "type": "comment", "author": "empty", "created_at": "2026-12-01T16:04:00.000Z",
         "parent_id": STORY_ID, "text": "", "children": []},
    ],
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
def httpx():
    try:
        return importlib.import_module("httpx")
    except ModuleNotFoundError:
        pass
    pytest.fail("httpx is not installed in backend/.venv - run: python -m pip install httpx", pytrace=False)


@pytest.fixture(scope="module")
def hn(httpx):
    load_module("stackscout.ingest", "backend/stackscout/ingest/__init__.py")
    return load_module("stackscout.ingest.hn", "backend/stackscout/ingest/hn.py")


def item(item_id, text):
    return {"id": item_id, "text": text, "author": "someone", "created_at": "2026-12-01T16:00:00.000Z"}


def mock_client(httpx, handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


# ---------- clean_html ----------

@pytest.mark.parametrize("raw, expected", [
    ("Acme | Engineer<p>We build things", "Acme | Engineer\nWe build things"),
    ("one<p>two<p>three", "one\ntwo\nthree"),
    ('See <a href="https://x.dev" rel="nofollow">https://x.dev</a> now', "See https://x.dev now"),
    ("<i>Fast</i> &amp; <b>fun</b>", "Fast & fun"),
    ("We&#x27;re hiring &#x2F; &quot;now&quot;", "We're hiring / \"now\""),
    ("Use &lt;b&gt; for bold", "Use <b> for bold"),
    ("too    many     spaces", "too many spaces"),
    ("  <p>padded  ", "padded"),
    ("", ""),
])
def test_clean_html(hn, raw, expected):
    got = hn.clean_html(raw)
    check(got == expected, f"clean_html({raw!r}) returned {got!r}, expected {expected!r} "
                           "(order: <p> -> newline, strip other tags, html.unescape, collapse spaces, strip)")


# ---------- parse_hn_comment ----------

def test_parse_hn_comment_full_record(hn):
    got = hn.parse_hn_comment(item(1001, COMMENT_ACME))
    check(isinstance(got, dict), f"parse_hn_comment must return a dict for a real comment, got {got!r}")
    want = {"id": "hn-1001", "company": "Acme Robotics", "title": "Senior Python Engineer",
            "location": "Berlin, Germany", "remote": True, "text": CLEAN_ACME, "source": "hn"}
    wrong = {k: got.get(k) for k in want if got.get(k) != want[k]}
    check(not wrong, f"these keys are wrong: {wrong}; expected {({k: want[k] for k in wrong})}")


@pytest.mark.parametrize("text", [None, ""])
def test_parse_hn_comment_returns_none_without_text(hn, text):
    got = hn.parse_hn_comment(item(1003, text))
    check(got is None, f"deleted/empty comments (text={text!r}) must return None, got {got!r}")


def test_parse_hn_comment_with_fewer_parts(hn):
    only = hn.parse_hn_comment(item(7, "Solo Startup is hiring!<p>Ping me."))
    check((only["company"], only["title"], only["location"]) == ("Solo Startup is hiring!", "", ""),
          f"a first line without '|' is the company; title and location default to '' - got {only}")
    two = hn.parse_hn_comment(item(8, " Kite Health |  Founding Engineer <p>Details"))
    check((two["company"], two["title"], two["location"]) == ("Kite Health", "Founding Engineer", ""),
          f"parts must be trimmed; a missing location is '' - got {two}")


def test_remote_comes_from_the_first_line_parts(hn):
    friendly = hn.parse_hn_comment(item(9, "Acme | Dev | Remote-friendly<p>Details"))
    check(friendly["remote"] is True, "any first-line part containing 'remote' (any case) -> remote True")
    kite = hn.parse_hn_comment(item(1004, COMMENT_KITE))
    check(kite["remote"] is False,
          "only the parts of the FIRST line decide 'remote' (this post says 'no remote' in the body) - got True")


def test_parse_hn_comment_text_is_the_cleaned_html(hn):
    got = hn.parse_hn_comment(item(1004, COMMENT_KITE))
    check(got["text"] == hn.clean_html(COMMENT_KITE), "'text' must be the full cleaned text (clean_html of the comment)")
    check(got["id"] == "hn-1004" and got["source"] == "hn", f"id must be 'hn-<id>' and source 'hn', got {got['id']!r}, {got['source']!r}")


# ---------- fetch_thread ----------

def test_fetch_thread_requests_the_algolia_item(hn, httpx):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json=THREAD)

    with mock_client(httpx, handler) as client:
        hn.fetch_thread(STORY_ID, client)
    check(len(seen) == 1, f"fetch_thread must make exactly one request with the client it is given, made {len(seen)}")
    url = seen[0].url
    check(seen[0].method == "GET" and url.scheme == "https" and url.host == "hn.algolia.com"
          and url.path == f"/api/v1/items/{STORY_ID}",
          f"expected GET https://hn.algolia.com/api/v1/items/{STORY_ID}, got {seen[0].method} {url}")


def test_fetch_thread_parses_top_level_comments(hn, httpx):
    payload = copy.deepcopy(THREAD)
    with mock_client(httpx, lambda request: httpx.Response(200, json=payload)) as client:
        jobs = hn.fetch_thread(STORY_ID, client)
    check(isinstance(jobs, list), f"fetch_thread must return a list, got {type(jobs).__name__}")
    ids = [j.get("id") for j in jobs]
    check(ids == ["hn-1001", "hn-1004"],
          f"expected ['hn-1001', 'hn-1004'] (top-level children only; skip None results), got {ids}")
    check(jobs[0] == hn.parse_hn_comment(payload["children"][0]), "each job must be parse_hn_comment(child)")


def test_fetch_thread_raises_for_http_errors(hn, httpx):
    with mock_client(httpx, lambda request: httpx.Response(503, text="busy")) as client:
        try:
            hn.fetch_thread(STORY_ID, client)
        except httpx.HTTPStatusError:
            return
    pytest.fail("a 503 response must raise httpx.HTTPStatusError - call response.raise_for_status()", pytrace=False)


def test_fetch_thread_with_no_children(hn, httpx):
    payload = dict(THREAD, children=[])
    with mock_client(httpx, lambda request: httpx.Response(200, json=payload)) as client:
        got = hn.fetch_thread(STORY_ID, client)
    check(got == [], f"a thread without comments gives [], got {got!r}")


# ---------- save_jsonl ----------

RECORDS = [
    {"id": "hn-1", "company": "Zürich Labs", "text": "€90k–€110k", "remote": True},
    {"id": "hn-2", "company": "Acme", "text": "line one\nline two", "remote": False},
]


def test_save_jsonl_writes_one_object_per_line(hn, tmp_path):
    path = tmp_path / "jobs.jsonl"
    count = hn.save_jsonl(RECORDS, path)
    check(count == 2, f"save_jsonl must return the number of records written (2), got {count!r}")
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    check(len(lines) == 2, f"expected 2 lines (one JSON object per line), found {len(lines)}")
    check([json.loads(line) for line in lines] == RECORDS, "each line must be json.dumps(record)")


def test_save_jsonl_keeps_non_ascii_readable(hn, tmp_path):
    path = tmp_path / "jobs.jsonl"
    hn.save_jsonl(RECORDS, str(path))
    raw = path.read_text(encoding="utf-8")
    check("Zürich Labs" in raw and "€90k" in raw,
          "write utf-8 with json.dumps(..., ensure_ascii=False) so 'Zürich' is not stored as '\\u00fc'")


def test_save_jsonl_creates_parent_folders(hn, tmp_path):
    path = tmp_path / "data" / "raw" / "hn.jsonl"
    hn.save_jsonl(RECORDS[:1], path)
    check(path.is_file(), "save_jsonl must create missing parent folders (path.parent.mkdir(parents=True, exist_ok=True))")


def test_fetch_save_and_stream_round_trip(hn, httpx, tmp_path):
    stream = load_module("stackscout.stream", "backend/stackscout/stream.py")
    with mock_client(httpx, lambda request: httpx.Response(200, json=THREAD)) as client:
        jobs = hn.fetch_thread(STORY_ID, client)
    path = tmp_path / "out" / "hn.jsonl"
    check(hn.save_jsonl(jobs, path) == len(jobs), "save_jsonl must return how many records it wrote")
    check(list(stream.iter_jobs(path)) == jobs, "iter_jobs(save_jsonl output) must give back the same records")
