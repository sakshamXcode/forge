"""Day 50 - Evals I: datasets & metrics."""
from _build import md, write_day

write_day({
    "day": 50,
    "week": 8,
    "phase": 4,
    "kind": "learn",
    "title": "Evals I: datasets & metrics",
    "tagline": "If you can't measure the extractor, you can't improve it - or defend it in an interview.",
    "summary_md": md("""
        Today "the LLM seems to work" becomes numbers. You hand-label 30 real postings as a golden set,
        score day 44's `extract_job` field by field (precision, recall, F1, accuracy) against a rules
        baseline, and show every posting in a sortable TanStack Table.
        **Ship:** `evals/golden.jsonl` + `python -m stackscout.evals.extraction` printing metrics JSON + an evals page.
    """),
    "minutes": {"learn": 70, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "evals",
            "track": "python",
            "title": "Evaluation basics",
            "minutes": 30,
            "why_md": md("""
                Startups change prompts and models every week. Without a labelled dataset each change is a vibe
                check; with one it is a number you can compare, gate in CI and quote in an interview. Today's
                mission measures your day-44 LLM extractor against 30 hand-labelled postings and a zero-cost rules
                baseline.
            """),
            "body_md": md("""
                ### 1. A golden dataset is labelled examples you trust
                One JSON object per line (JSONL), the input plus the answer a careful human would give:
                ```json
                {"id": "hn-41873", "text": "Nimbus Labs | Senior Backend Engineer | Remote (EU) | 90-120k EUR ...", "expected": {"title": "Senior Backend Engineer", "company": "Nimbus Labs", "location": "EU", "remote": true, "salary_min": 90000, "salary_max": 120000, "currency": "EUR", "seniority": "senior", "skills": ["fastapi", "postgresql", "python", "redis"]}}
                ```
                Validate the labels with the **same schema** the model output must satisfy - a typo in a label is
                a silent bug in every score you will ever compute:
                ```python
                import json, pathlib
                from stackscout.llm.schemas import ExtractedJob

                def load_golden(path: pathlib.Path) -> list[dict]:
                    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
                    ids = [r["id"] for r in rows]
                    if len(ids) != len(set(ids)):
                        raise ValueError("duplicate ids in the golden set")
                    for r in rows:
                        ExtractedJob.model_validate(r["expected"])   # same contract as the model's output
                    return rows
                ```

                ### 2. Precision, recall and F1 for set-valued fields (skills)
                | Count | Meaning for skills |
                |---|---|
                | **tp** | skill in the label *and* in the prediction |
                | **fp** | predicted but not in the label (hallucinated or too generous) |
                | **fn** | in the label but missed |

                Precision = tp / (tp + fp) ("when it says a skill, is it right?"), recall = tp / (tp + fn)
                ("did it find them all?"), F1 = their harmonic mean - high only when *both* are high.
                ```python
                def prf(tp: int, fp: int, fn: int) -> dict[str, float]:
                    precision = tp / (tp + fp) if tp + fp else 0.0
                    recall = tp / (tp + fn) if tp + fn else 0.0
                    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
                    return {"precision": precision, "recall": recall, "f1": f1}

                def set_counts(expected, predicted) -> tuple[int, int, int]:
                    e = {s.strip().lower() for s in expected if s.strip()}
                    p = {s.strip().lower() for s in predicted if s.strip()}
                    return len(e & p), len(p - e), len(e - p)

                print(set_counts(["Python", "FastAPI", "Redis"], ["python", "fastapi", "docker"]))  # (2, 1, 1)
                print(prf(8, 2, 4))  # precision 0.8, recall 0.667, f1 0.727
                ```

                ### 3. Micro vs macro averaging
                **Micro** adds up tp/fp/fn over all postings, then computes once - big postings weigh more.
                **Macro** computes F1 per posting and averages - every posting weighs the same.
                ```python
                pairs = [(["python"], ["python"]), (["a", "b", "c", "d"], ["a"])]
                # micro: tp=2, fp=0, fn=3 -> P=1.0, R=0.4, F1=0.571
                # macro: F1s are 1.0 and 0.4 -> 0.7
                ```
                Report micro F1 as the headline for skills and keep per-posting F1 in the rows for error analysis.

                ### 4. Scalar fields and booleans
                Title, company and seniority: normalised exact match (`casefold`, collapse whitespace) -> accuracy.
                Salary: both bounds must match. `remote` is a binary classifier, so report precision/recall of
                the positive class - accuracy lies on imbalanced data: if 80% of postings are remote, a model that
                always answers `True` scores 0.8 accuracy and is useless for the other 20%.

                ### 5. Pearson r with numpy and scipy (tomorrow's judge needs it)
                ```python
                import numpy as np
                from scipy import stats

                human = [1, 2, 3, 4, 5]
                judge = [2, 4, 5, 4, 5]
                print(round(np.corrcoef(human, judge)[0, 1], 4))   # 0.7746
                res = stats.pearsonr(human, judge)                 # PearsonRResult
                print(round(res.statistic, 4), round(res.pvalue, 3))  # 0.7746 0.124
                ```
                If one list is constant, r is undefined: numpy returns `nan` with a RuntimeWarning - raise a clear
                `ValueError` in your own helper instead.

                ### 6. Evals in CI
                A deterministic baseline (the rules extractor: no network, no cost) can gate every pull request with
                `--fail-under 0.5`: exit code 1 fails the build. LLM evals cost money and are noisy, so run them when
                a prompt or model changes and on a schedule - not on every push.

                ### Gotchas
                - **0/0:** decide and document it. Two empty skill sets are a perfect row (F1 1.0) but add nothing to micro counts.
                - **Crashes are wrong answers.** If extraction raises, count every field wrong - skipping failures inflates scores.
                - **Leakage:** never reuse golden examples as few-shot examples in the prompt - you would be grading the answer key.

                ### Interview angle
                "How do you know your LLM extraction works?" - "A 30-example golden set labelled with written
                guidelines, per-field precision/recall/F1 against a rules baseline, a CI gate on the baseline, and
                error analysis of the worst rows before every prompt change."
            """),
            "key_points": [
                "Golden set = JSONL of input + trusted expected output, validated with the same Pydantic schema",
                "Precision = tp/(tp+fp), recall = tp/(tp+fn), F1 = harmonic mean of the two",
                "Micro sums counts across examples; macro averages per-example scores",
                "Accuracy hides imbalance - report per-class precision/recall for booleans",
                "`np.corrcoef(x, y)[0, 1]` or `scipy.stats.pearsonr(x, y).statistic`",
                "Extraction errors count as wrong answers, never as skipped examples",
                "Gate CI on the cheap deterministic baseline; run LLM evals on change + schedule",
            ],
            "resources": [
                {"title": "scikit-learn - Precision, recall and F-measures", "url": "https://scikit-learn.org/stable/modules/model_evaluation.html#precision-recall-f-measure-metrics", "kind": "docs"},
                {"title": "Google ML Crash Course - Accuracy, precision, recall", "url": "https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall", "kind": "course"},
                {"title": "SciPy - scipy.stats.pearsonr", "url": "https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.pearsonr.html", "kind": "docs"},
                {"title": "NumPy - numpy.corrcoef", "url": "https://numpy.org/doc/stable/reference/generated/numpy.corrcoef.html", "kind": "docs"},
                {"title": "Hamel Husain - AI Evals: everything you need to know (FAQ)", "url": "https://hamel.dev/blog/posts/evals-faq/", "kind": "article"},
            ],
            "videos": [
                {"title": "Machine Learning Fundamentals: The Confusion Matrix", "channel": "StatQuest with Josh Starmer", "url": "https://www.youtube.com/watch?v=Kdsp6soqA7o", "minutes": 7, "watch": "Whole video - tp/fp/fn/tn is the vocabulary of every eval."},
                {"title": "Machine Learning Fundamentals: Sensitivity and Specificity", "channel": "StatQuest with Josh Starmer", "url": "https://www.youtube.com/watch?v=vP06aMoz4v8", "minutes": 12, "watch": "Sensitivity = recall; watch why one number is never enough."},
                {"title": "Pearson's Correlation, Clearly Explained!!!", "channel": "StatQuest with Josh Starmer", "url": "https://www.youtube.com/watch?v=xZ_z8KWkhXE", "minutes": 19, "watch": "First 10 minutes before tomorrow's LLM-as-judge."},
            ],
            "practice_md": md("""
                By hand, then in Python: gold skills per posting are `{python, react}`, `{go}`, `{}` and the model
                predicted `{python}`, `{go, rust}`, `{}`. Compute micro precision/recall/F1 and the macro F1
                (treat the empty/empty posting as F1 1.0). Which average flatters the model more here, and why?
            """),
        },
        {
            "id": "table",
            "track": "react",
            "title": "Data tables with TanStack Table",
            "minutes": 20,
            "why_md": md("""
                Every startup has admin and ops screens, and most of them are tables: sort, filter, paginate,
                render a badge in a cell. TanStack Table is the de-facto headless table engine. Today's evals page
                lists each golden posting with its scores so you can sort the worst F1 to the top and read why.
            """),
            "body_md": md("""
                ### Headless: it computes rows, you render the markup
                TanStack Table owns state (sorting, filters, page) and row models; you keep full control of the
                HTML and Tailwind classes. **v9** (August 2026) makes every feature explicit so unused features are
                tree-shaken. Most tutorials online still show v8 (`useReactTable`, `getCoreRowModel`, `flexRender`).
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm install @tanstack/react-table@^9
                ```

                ### 1. Declare features and row models (once, at module level)
                ```tsx
                import {
                  columnFilteringFeature, createColumnHelper, createFilteredRowModel, createPaginatedRowModel,
                  createSortedRowModel, filterFn_includesString, rowPaginationFeature, rowSortingFeature,
                  sortFn_alphanumeric, tableFeatures, useTable,
                } from '@tanstack/react-table'

                export type EvalRow = { id: string; skills_f1: number; remote_ok: boolean; title_ok: boolean; salary_ok: boolean; error: string | null }

                const features = tableFeatures({
                  rowSortingFeature,
                  columnFilteringFeature,
                  rowPaginationFeature,
                  sortedRowModel: createSortedRowModel(),
                  filteredRowModel: createFilteredRowModel(),
                  paginatedRowModel: createPaginatedRowModel(),
                  sortFns: { alphanumeric: sortFn_alphanumeric },
                  filterFns: { includesString: filterFn_includesString },
                })
                ```

                ### 2. Typed columns and cell renderers
                ```tsx
                const col = createColumnHelper<typeof features, EvalRow>()
                const Ok = ({ ok }: { ok: boolean }) => <span aria-label={ok ? 'correct' : 'wrong'}>{ok ? '✓' : '✗'}</span>

                const columns = col.columns([
                  col.accessor('id', { header: 'Posting', filterFn: 'includesString' }),
                  col.accessor('skills_f1', { header: 'Skills F1', cell: (info) => info.getValue().toFixed(2) }),
                  col.accessor('remote_ok', { header: 'Remote', cell: (info) => <Ok ok={info.getValue()} /> }),
                  col.accessor('error', { header: 'Error', enableSorting: false, cell: (info) => info.getValue() ?? '' }),
                ])
                ```

                ### 3. Create the table and render it
                ```tsx
                const table = useTable(
                  { features, columns, data: rows,
                    initialState: { sorting: [{ id: 'skills_f1', desc: false }], pagination: { pageIndex: 0, pageSize: 10 } } },
                  (state) => state,                       // selector: which state this component re-renders on
                )
                // headers
                <button onClick={header.column.getToggleSortingHandler()} disabled={!header.column.getCanSort()}>
                  <table.FlexRender header={header} />
                  {{ asc: ' ▲', desc: ' ▼' }[header.column.getIsSorted() as string] ?? ''}
                </button>
                // body
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>{row.getAllCells().map((cell) => <td key={cell.id}><table.FlexRender cell={cell} /></td>)}</tr>
                ))}
                // filter + pagination
                const idCol = table.getColumn('id')
                <input aria-label="Filter postings" value={(idCol?.getFilterValue() as string) ?? ''} onChange={(e) => idCol?.setFilterValue(e.target.value)} />
                <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next</button>
                <span>Page {table.state.pagination.pageIndex + 1} of {table.getPageCount()}</span>
                ```

                ### 4. Initial vs controlled state
                `initialState` sets defaults once. When the sort must live in the URL (`?sort=skills_f1`) pass
                `state: { sorting }` plus `onSortingChange: setSorting` and the table becomes controlled.

                ### Gotchas
                - **Stable inputs.** Define `columns` at module level (or `useMemo`) and keep `data` referentially
                  stable. `data={rows ?? []}` creates a new array every render; use a module-level `const EMPTY: EvalRow[] = []`.
                - **v8 vs v9.** `useReactTable` + `getCoreRowModel()` + `flexRender` is v8. In v9 use `useTable`
                  with explicit features; `useLegacyTable` (from `@tanstack/react-table/legacy`) is only a migration aid.
                - **Big data:** with thousands of rows let the API sort and paginate (`manualSorting`,
                  `manualPagination`) instead of shipping everything to the browser.

                ### Interview angle
                "What does headless UI mean?" - the library manages behaviour and state, you own markup and
                styles, so one engine serves a design system, a plain table and a virtualised grid.
            """),
            "key_points": [
                "Headless: TanStack Table computes state and rows; you render every tag",
                "v9: `tableFeatures({...})` + `useTable({ features, columns, data }, selector)`",
                "`createColumnHelper<typeof features, Row>()` gives typed accessors and cells",
                "`<table.FlexRender header={h} />` / `cell={c}` renders header and cell definitions",
                "Keep `columns` and `data` referentially stable",
                "`initialState` for defaults, `state` + `on*Change` for controlled (URL) state",
            ],
            "resources": [
                {"title": "TanStack Table - documentation", "url": "https://tanstack.com/table/latest", "kind": "docs"},
                {"title": "TanStack Table - React sorting example (v9 source)", "url": "https://github.com/TanStack/table/tree/main/examples/react/sorting", "kind": "practice"},
                {"title": "TanStack Table - React filters example (v9 source)", "url": "https://github.com/TanStack/table/tree/main/examples/react/filters", "kind": "practice"},
                {"title": "MDN - <table>: accessibility concerns", "url": "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/table", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn useMemo In 10 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=THL1OPn72vo", "minutes": 10, "watch": "Why stable references (columns, data) matter for table engines."},
                {"title": "YouTube search: TanStack Table tutorial", "channel": "YouTube search", "url": "https://www.youtube.com/results?search_query=tanstack+table+react+tutorial+sorting+filtering+pagination", "watch": "Most videos show v8 - map useReactTable/getCoreRowModel/flexRender to today's v9 names."},
            ],
            "practice_md": md("""
                Add a `Seniority` column with a cell renderer that shows a coloured pill, and a select above the
                table that filters it with `table.getColumn('seniority_ok')?.setFilterValue(...)` (add `seniority_ok`
                to `EvalRow` first). Check that changing the filter resets you to page 1.
            """),
        },
        {
            "id": "why",
            "track": "stack",
            "title": "Why evals",
            "minutes": 20,
            "why_md": md("""
                "We shipped a prompt tweak and extraction silently got worse for a week" is the most common LLM
                incident at startups. Evals are the regression tests of probabilistic code, and teams that have them
                ship model and prompt changes fearlessly. Today you build StackScout's first one.
            """),
            "body_md": md("""
                ### Evals are tests for probabilistic code
                A unit test asserts one exact output. An eval runs a **dataset** through a **task** (prompt + model),
                applies **scorers** and reports **rates**. You never expect 100%; you expect "not worse than last
                time" and "better than the cheap baseline".

                ### Offline vs online evals
                | | Offline | Online |
                |---|---|---|
                | Data | Frozen golden set | Real production traffic (sampled) |
                | When | Before shipping a prompt/model change | Continuously after shipping |
                | Ground truth | Human labels | Usually none: judges, heuristics, user feedback |
                | Catches | Regressions you can name | Drift, new input types, surprises |
                | StackScout | `python -m stackscout.evals.extraction` | Thumbs up/down + LLM judge on samples (day 75) |

                ### Regression testing for prompts
                1. Run the eval on the current prompt and save the results file (the **baseline run**).
                2. Change the prompt as a **new version** (`extract_job.v2.md` - never edit a published version).
                3. Re-run on the same dataset and compare per field *and per example*:
                ```python
                def compare(base: dict, new: dict) -> dict[str, float]:
                    out = {}
                    for field, m in new["fields"].items():
                        key = "f1" if "f1" in m else "accuracy"
                        out[field] = round(m[key] - base["fields"][field][key], 4)
                    return out          # {"skills": +0.03, "salary": -0.10, ...}
                ```
                A +0.02 on 30 examples is one posting flipping - noise until proven otherwise (day 52 adds
                confidence intervals). A -0.10 on salary is a real regression: read those rows.

                ### Dataset hygiene
                - **Version it:** store `sha256(golden.jsonl)` with every run so numbers are comparable.
                - **Cover the space:** mix sources (HN, Greenhouse, Lever), seniorities, salary formats (USD, EUR,
                  INR lakh), remote variants ("Remote (US only)", hybrid), and a couple of non-job posts.
                - **Write the labelling guide first** - canonical skill names, what counts as remote - and get a
                  friend to label 5 postings: disagreements expose ambiguous rules.
                - **No leakage:** golden examples never appear in prompts; if you tune prompts on it, hold out a test split.
                ```python
                import hashlib, pathlib
                def dataset_sha(path: pathlib.Path) -> str:
                    return hashlib.sha256(path.read_bytes()).hexdigest()
                ```

                ### Braintrust / Langfuse concepts (you are building the mini version)
                | Concept | Meaning | StackScout today |
                |---|---|---|
                | Dataset | versioned inputs + expected outputs | `evals/golden.jsonl` |
                | Task | the function under test | `extract_job_fields` or `rules_extractor` |
                | Scorer | output, expected -> score | `set_counts` + `prf`, `exact_match` |
                | Experiment / run | one execution with config + scores | `evals/results/extraction-*.json` (DB table tomorrow) |
                | Trace / span | per-call timing, tokens, cost | `llm_calls` from day 45 |

                ### Error analysis beats metric worship
                Before optimising a number, read the 10 worst rows and write a failure taxonomy ("misses
                nice-to-have skills", "INR lakh parsed as units", "company taken from the agency"). Fix the
                biggest bucket, re-run, repeat. Metrics tell you *whether*; reading tells you *why*.

                ### Interview angle
                "How would you roll out a prompt change safely?" - versioned prompt, offline eval against the
                baseline run with per-example diffs, ship behind a flag, watch online signals, keep the old
                version one click away.
            """),
            "key_points": [
                "Eval = dataset + task + scorers -> rates; expect 'no regression', not 100%",
                "Offline evals gate changes; online evals catch drift on real traffic",
                "Prompts are versioned files - compare a new version against the saved baseline run",
                "Version datasets (sha256), cover sources/edge cases, label from a written guide",
                "Never put golden examples in the prompt (leakage)",
                "Read the worst rows and build a failure taxonomy before chasing the metric",
            ],
            "resources": [
                {"title": "Hamel Husain - Your AI product needs evals", "url": "https://hamel.dev/blog/posts/evals/", "kind": "article"},
                {"title": "Braintrust docs - evaluation concepts", "url": "https://www.braintrust.dev/docs", "kind": "docs"},
                {"title": "Langfuse docs - datasets and experiments", "url": "https://langfuse.com/docs", "kind": "docs"},
                {"title": "Eugene Yan - Patterns for building LLM-based systems (evals section)", "url": "https://eugeneyan.com/writing/llm-patterns/", "kind": "article"},
            ],
            "videos": [
                {"title": "How to Construct Domain Specific LLM Evaluation Systems: Hamel Husain and Emil Sedgh", "channel": "AI Engineer", "url": "https://www.youtube.com/watch?v=eLXF0VojuSs", "watch": "Whole talk - the clearest story of going from vibes to evals at a real startup."},
                {"title": "Lessons From A Year Building With LLMs", "channel": "AI Engineer", "url": "https://www.youtube.com/watch?v=qBHfQT3YtyY", "watch": "The evaluation and monitoring parts."},
            ],
            "practice_md": md("""
                Write `evals/README.md` before labelling: 6-10 bullet rules (canonical skill names come from
                `SKILL_ALIASES`; "Remote (US only)" counts as remote; seniority from the title first, then years;
                salaries in yearly units, INR lakh x 100,000). Then list 5 failure categories you *expect* to see.
            """),
        },
    ],
    "mission": {
        "title": "Extraction eval harness",
        "goal_md": md("""
            Measure the day-44 extractor honestly: a 30-posting golden set labelled from a written guide, a CLI
            that scores any extractor field by field (with a rules baseline that runs offline in CI), a results
            file per run, and a sortable page to read the worst rows.
        """),
        "steps": [
            {"title": "Export candidate postings", "detail_md": md("""
                From `backend/` (venv active, compose stack up) dump ~40 jobs from your DB to label - mix sources
                and pick tricky ones (no salary, INR/EUR ranges, "Remote (US only)", hybrid, two roles in one post):
                ```python
                # scratch/export_candidates.py  (scratch/ is git-ignored)
                import json, pathlib
                from sqlalchemy import select
                from stackscout.db.models import Job
                from stackscout.db.session import SessionLocal   # use YOUR session factory from day 18/19

                with SessionLocal() as s:
                    jobs = s.scalars(select(Job).limit(40)).all()
                out = pathlib.Path("../evals/candidates.jsonl")
                out.parent.mkdir(exist_ok=True)
                out.write_text("".join(json.dumps({"id": j.id, "text": j.text}, ensure_ascii=False) + "\\n" for j in jobs), encoding="utf-8")
                ```
            """)},
            {"title": "Write the labelling guide", "detail_md": md("""
                Create `evals/README.md` (the practice exercise of the *Why evals* lesson): canonical skill names
                from `SKILL_ALIASES`, the remote rule, seniority rule, salary units/currency, and how to label a
                post that is not a job. Add an empty `## Results` section - you fill it at the end.
            """)},
            {"title": "Label 30 postings", "detail_md": md("""
                Create `evals/golden.jsonl` - one line per posting, `{"id", "text", "expected": {...}}` where
                `expected` has exactly the `ExtractedJob` fields (`title, company, location, remote, salary_min,
                salary_max, currency, seniority, skills`). Label **before** looking at any model output. Time-box
                it (~40 min): label 10, run the eval, fix the guide where you hesitated, continue.
            """)},
            {"title": "metrics.py", "detail_md": md("""
                `backend/stackscout/evals/__init__.py` (empty) and `backend/stackscout/evals/metrics.py` with
                `prf`, `set_counts`, `micro_prf`, `exact_match`, `pearson_r` (signatures in the contract). The lesson
                code is a starting point; `pearson_r` must raise `ValueError` for fewer than 2 points, unequal lengths
                or zero variance.
            """)},
            {"title": "extraction.py - the harness", "detail_md": md("""
                In `backend/stackscout/evals/extraction.py`:
                ```python
                REPO_ROOT = Path(__file__).resolve().parents[3]          # evals/ -> stackscout/ -> backend/ -> repo
                DEFAULT_GOLDEN = REPO_ROOT / "evals" / "golden.jsonl"
                RESULTS_DIR = REPO_ROOT / "evals" / "results"

                def load_golden(path: Path) -> list[dict]: ...
                def rules_extractor(text: str) -> ExtractedJob: ...       # day 2 extract_skills + day 9 extract_salary/is_remote
                def run_extraction_eval(examples: list[dict], extractor: Callable[[str], ExtractedJob]) -> dict: ...
                def main(argv: list[str] | None = None) -> int: ...      # argparse; if __name__ == "__main__": raise SystemExit(main())
                ```
                For `rules_extractor`, title/company can come from the HN first line (`Company | Title | ...`).
                Wrap each extractor call in `try/except Exception` - a failure becomes a row with `error` set and
                every field wrong. Print the metrics JSON **without** `rows`; write the full result (with rows) to
                `--out` or `RESULTS_DIR / f"extraction-{datetime.now(UTC):%Y%m%dT%H%M%SZ}.json"`.
            """)},
            {"title": "Tests", "detail_md": md("""
                `backend/tests/test_eval_metrics.py`: `prf` edge cases (all zeros), `set_counts` case-insensitivity,
                micro vs macro example from the lesson, `pearson_r` against `numpy.corrcoef` and its `ValueError`.
                `backend/tests/test_extraction_eval.py`: write a 2-line golden file into `tmp_path`, run
                `run_extraction_eval` with a fake extractor (one correct, one raising) and assert `n`, `errors` and
                the skills F1. No network, no DB.
            """)},
            {"title": "Run the baseline, then the LLM", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                python -m stackscout.evals.extraction --extractor rules
                $env:LLM_PROVIDER = "gemini"; python -m stackscout.evals.extraction --extractor llm
                ```
                30 calls fit the free tier; if you hit a 429, use `--limit 10` and run again later. Write both
                headline numbers (skills F1, remote F1, salary accuracy) under `## Results` in `evals/README.md`.
            """)},
            {"title": "Serve the latest run", "detail_md": md("""
                Add `GET /api/evals/extraction/latest` (new router `backend/stackscout/api/routers/evals.py`): read
                the newest `extraction-*.json` in the results folder (make the folder a Settings field so Docker can
                mount it) and return it; 404 when there is none.
            """)},
            {"title": "The results page", "detail_md": md("""
                `npm install @tanstack/react-table@^9`, then `frontend/src/components/evals/EvalResultsTable.tsx`
                (lesson code: sort, id filter, 10 rows per page, F1 bar and ✓/✗ cells) and
                `frontend/src/pages/EvalsPage.tsx` at route `/evals` showing the headline metrics above the table
                (TanStack Query). Add `EvalResultsTable.test.tsx`: 12 rows -> 10 on page 1, filtering by id, clicking
                the F1 header flips the sort.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                git add evals backend/stackscout/evals backend/tests frontend/src
                git commit -m "feat(evals): golden set + extraction eval harness + results table (day 50)"
                git push
                ```
                Commit the result files you want to keep as baselines; scratch runs can stay untracked.
            """)},
        ],
        "contracts_md": md("""
            **`evals/golden.jsonl`** (repo root) - at least 30 lines, unique `id`s, each
            `{"id": str, "text": str, "expected": {...}}` where `expected` validates as `ExtractedJob`
            (`title, company, location, remote, salary_min, salary_max, currency, seniority, skills`).
            **`evals/README.md`** - labelling guide + a `## Results` section.

            **`backend/stackscout/evals/metrics.py`**
            - `prf(tp: int, fp: int, fn: int) -> dict[str, float]` - keys `precision`, `recall`, `f1`; 0.0 when a denominator is 0.
            - `set_counts(expected: Iterable[str], predicted: Iterable[str]) -> tuple[int, int, int]` - (tp, fp, fn) on stripped, lowercased sets.
            - `micro_prf(pairs: Iterable[tuple[Iterable[str], Iterable[str]]]) -> dict[str, float]` - sum counts, then `prf`.
            - `exact_match(a, b) -> bool` - strings compared casefolded with whitespace collapsed; otherwise `==` (`None == None`).
            - `pearson_r(xs: Sequence[float], ys: Sequence[float]) -> float` - `ValueError` for < 2 points, unequal lengths or zero variance.

            **`backend/stackscout/evals/extraction.py`** - `DEFAULT_GOLDEN`, `RESULTS_DIR`, `load_golden(path)`,
            `rules_extractor(text) -> ExtractedJob`, `run_extraction_eval(examples, extractor) -> dict` returning
            `{"n", "errors", "fields": {"skills": {precision, recall, f1}, "remote": {precision, recall, f1},
            "title"|"company"|"seniority"|"salary": {"accuracy"}}, "rows": [{"id", "skills_f1", "remote_ok",
            "title_ok", "company_ok", "seniority_ok", "salary_ok", "error"}]}`.
            CLI: `python -m stackscout.evals.extraction [--golden PATH] [--extractor rules|llm] [--limit N] [--out PATH] [--fail-under F]`
            prints the result **without rows** as JSON, writes the full result file, exits 1 when skills F1 < `--fail-under`, else 0.

            **API** `GET /api/evals/extraction/latest` -> newest result JSON, 404 if none.
            **Frontend** `frontend/src/components/evals/EvalResultsTable.tsx` default export `EvalResultsTable({ rows })`
            (TanStack Table **v9**: sorting, id filter, pagination of 10) and `frontend/src/pages/EvalsPage.tsx` at `/evals`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Golden set, harness, tests and table exist", "required": True,
             "paths": ["evals/golden.jsonl", "evals/README.md", "backend/stackscout/evals/__init__.py",
                       "backend/stackscout/evals/metrics.py", "backend/stackscout/evals/extraction.py",
                       "backend/tests/test_eval_metrics.py", "backend/tests/test_extraction_eval.py",
                       "frontend/src/components/evals/EvalResultsTable.tsx", "frontend/src/pages/EvalsPage.tsx"]},
            {"id": "golden-size", "type": "command", "label": "Golden set has >= 30 unique, parseable examples", "required": True,
             "cmd": "python -c \"import json,pathlib; rows=[json.loads(l) for l in pathlib.Path('../evals/golden.jsonl').read_text(encoding='utf-8').splitlines() if l.strip()]; assert len(rows) >= 30, len(rows); assert len({r['id'] for r in rows}) == len(rows), 'duplicate ids'; assert all('expected' in r and 'text' in r for r in rows); print(len(rows), 'examples')\"",
             "cwd": "backend"},
            {"id": "baseline", "type": "command", "label": "Rules baseline eval runs offline and prints metrics", "required": True,
             "cmd": "python -m stackscout.evals.extraction --extractor rules", "cwd": "backend"},
            {"id": "tests", "type": "command", "label": "Your metric and harness tests pass", "required": True,
             "cmd": "python -m pytest -q tests/test_eval_metrics.py tests/test_extraction_eval.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "EvalResultsTable tests pass", "required": True,
             "cmd": "npx vitest run src/components/evals", "cwd": "frontend"},
            {"id": "tanstack-v9", "type": "grep", "label": "Uses TanStack Table v9", "required": True,
             "path": "frontend/package.json", "pattern": "\"@tanstack/react-table\":\\s*\"[\\^~]?9\\."},
            {"id": "fail-under", "type": "grep", "label": "CLI can gate CI with --fail-under", "required": True,
             "path": "backend/stackscout/evals/extraction.py", "pattern": "fail-under"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: eval harness", "required": True,
             "criteria": [
                 "golden.jsonl labels follow evals/README.md (canonical skill names, consistent remote/seniority/salary rules) and cover several sources and edge cases",
                 "Extractor exceptions are caught per example and counted as wrong answers (errors > 0 lowers the scores), never skipped",
                 "Skills use micro-averaged P/R/F1 from summed counts; remote reports precision/recall, not just accuracy",
                 "The CLI prints JSON without rows, writes a timestamped results file, and exits 1 below --fail-under",
                 "No golden example text is copied into any prompt file (no leakage)",
             ]},
            {"id": "llm-run", "type": "manual", "label": "Ran --extractor llm with Gemini on the full set and wrote rules vs LLM numbers in evals/README.md", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Per-skill precision/recall table: which canonical skills does the LLM miss most?",
            "Add `--compare PATH` that prints per-field and per-example differences against a saved baseline run.",
            "Seniority confusion matrix (gold vs predicted) rendered as a small grid on the evals page.",
        ],
        "commit_message": "feat(evals): golden set + extraction eval harness + results table (day 50)",
        "demo_md": md("""
            ```text
            > python -m stackscout.evals.extraction --extractor rules
            {"n": 30, "errors": 0, "fields": {"skills": {"precision": 0.91, "recall": 0.63, "f1": 0.7445},
             "remote": {"precision": 0.94, "recall": 0.8, "f1": 0.8644}, "title": {"accuracy": 0.6},
             "company": {"accuracy": 0.7667}, "seniority": {"accuracy": 0.4333}, "salary": {"accuracy": 0.5}}}
            wrote ..\\evals\\results\\extraction-20261222T183005Z.json
            ```
            (Your numbers will differ - the point is that you now *have* numbers.)
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d50-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "For extracted skills, what does **precision** measure?",
                     "options": ["Of the skills in the label, how many the model found", "Of the skills the model predicted, how many are actually in the label", "How many postings were processed without errors", "The share of postings with a perfect skill list"],
                     "answer": 1,
                     "explain_md": "Precision = tp / (tp + fp): when the model says a skill, how often it is right. 'Of the label's skills, how many were found' is **recall** = tp / (tp + fn)."},
                    {"id": "d50-e2", "type": "mcq", "topic": "stack",
                     "prompt_md": "What distinguishes an **offline** eval from an **online** eval?",
                     "options": ["Offline runs without internet; online calls the API", "Offline scores a frozen labelled dataset before shipping; online scores sampled real traffic after shipping", "Offline uses rules; online uses an LLM judge", "There is no difference, they are synonyms"],
                     "answer": 1,
                     "explain_md": "Offline = frozen golden set with labels, used to gate changes. Online = real production inputs (usually without labels) scored continuously to catch drift. The scorer type (rules or judge) can be either."},
                    {"id": "d50-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "In **TanStack Table v9**, how do you tell a table that it supports sorting?",
                     "options": ["Nothing - every feature is always on", "Pass `rowSortingFeature` and `sortedRowModel: createSortedRowModel()` to `tableFeatures({...})` and give that to `useTable`", "Call `getSortedRowModel()` inside `useReactTable`", "Wrap the table in `<SortingProvider>`"],
                     "answer": 1,
                     "explain_md": "v9 makes features explicit (and tree-shakeable): `tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })`. `useReactTable` + `getSortedRowModel()` is the **v8** API you will see in older tutorials."},
                    {"id": "d50-e4", "type": "fill", "topic": "python",
                     "prompt_md": "Fill the blank so `r` is the Pearson correlation of two lists:\n\n```python\nimport numpy as np\nr = np.________(human, judge)[0, 1]\n```",
                     "answers": ["corrcoef"], "match": "ci",
                     "explain_md": "`np.corrcoef` returns the 2x2 correlation matrix; the off-diagonal `[0, 1]` entry is r. `scipy.stats.pearsonr(x, y).statistic` gives the same number plus a p-value."},
                    {"id": "d50-e5", "type": "mcq", "topic": "mission",
                     "prompt_md": "The LLM extractor raises `StructuredOutputError` on 3 of 30 postings. How should the harness treat them?",
                     "options": ["Skip them and score the other 27", "Count them as answers with every field wrong (and report errors = 3)", "Retry until they succeed, however long it takes", "Replace them with the rules extractor's output"],
                     "answer": 1,
                     "explain_md": "Failures are part of the product's quality. Skipping them inflates every metric; counting them as wrong (and reporting the error count) gives honest numbers. Falling back to rules is a production strategy (day 55), not something an eval should hide."},
                    {"id": "d50-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "Why must golden-set postings never be used as few-shot examples in the extraction prompt?",
                     "options": ["Few-shot examples make prompts too long", "It leaks the answers: the eval would partly grade the model on examples it was shown, inflating scores", "Gemini rejects prompts that contain JSON", "Few-shot examples disable structured output"],
                     "answer": 1,
                     "explain_md": "That is data leakage - the test set contaminates the 'training' material (the prompt). Keep few-shot examples from a separate pool, or hold out a test split you never tune on."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d50-m1", "type": "output", "topic": "python",
                     "prompt_md": "What does this print?\n\n```python\ndef prf(tp, fp, fn):\n    p = tp / (tp + fp) if tp + fp else 0.0\n    r = tp / (tp + fn) if tp + fn else 0.0\n    f = 2 * p * r / (p + r) if p + r else 0.0\n    return round(p, 2), round(r, 2), round(f, 2)\n\nprint(*prf(6, 2, 4))\n```",
                     "answers": ["0.75 0.6 0.67"],
                     "explain_md": "p = 6/8 = 0.75, r = 6/10 = 0.6, F1 = 2*0.75*0.6/1.35 = 0.6667 -> 0.67. `print(*tuple)` prints the three values separated by spaces."},
                    {"id": "d50-m2", "type": "output", "topic": "python",
                     "prompt_md": "Micro vs macro. What does this print?\n\n```python\ndef f1(e, p):\n    tp = len(e & p); fp = len(p - e); fn = len(e - p)\n    return 2 * tp / (2 * tp + fp + fn) if tp + fp + fn else 1.0\n\npairs = [({'python'}, {'python'}), ({'a', 'b', 'c', 'd'}, {'a'})]\ntp = sum(len(e & p) for e, p in pairs)\nfp = sum(len(p - e) for e, p in pairs)\nfn = sum(len(e - p) for e, p in pairs)\nmicro = 2 * tp / (2 * tp + fp + fn)\nmacro = sum(f1(e, p) for e, p in pairs) / len(pairs)\nprint(round(micro, 2), round(macro, 2))\n```",
                     "answers": ["0.57 0.7"],
                     "explain_md": "Micro sums counts: tp=2, fp=0, fn=3 -> 4/7 = 0.571. Macro averages per-pair F1: 1.0 and 2/5 = 0.4 -> 0.7. (`2tp/(2tp+fp+fn)` is an equivalent F1 formula.) Macro flatters here because the easy posting counts as much as the hard one."},
                    {"id": "d50-m3", "type": "mcq", "topic": "react",
                     "prompt_md": "Your evals table jumps back to page 1 every few seconds while you are on page 3. The component does `useTable({ features, columns, data: query.data?.rows ?? [] }, (s) => s)` and TanStack Query refetches in the background. Most likely cause?",
                     "options": ["`tableFeatures` must be called inside the component", "A new `data` reference (and `[]` fallback) arrives on each render/refetch, which the table treats as new data and resets the page index", "Pagination only works with server-side data", "`FlexRender` re-mounts the table on every render"],
                     "answer": 1,
                     "explain_md": "Row models (and auto page-index reset) key off referential identity. Keep `data` stable: a module-level `EMPTY` fallback, TanStack Query's structural sharing for unchanged results, and `autoResetPageIndex: false` if refetches should never move the page."},
                    {"id": "d50-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "Prompt v2 moves skills F1 from 0.81 to 0.83 on your 30-posting golden set. What is the right conclusion?",
                     "options": ["v2 is better - ship it", "The difference may be noise (one or two postings flipping); look at per-example diffs and quantify uncertainty before claiming a win", "v2 is worse because F1 cannot rise by only 0.02", "Evals are useless at n=30"],
                     "answer": 1,
                     "explain_md": "On 30 examples a 0.02 change is within noise. Read which postings changed, check nothing regressed elsewhere (salary, remote), and on day 52 you will put confidence intervals around such differences. Small sets are still useful - for catching big regressions."},
                    {"id": "d50-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "80% of your golden postings are remote. A broken extractor answers `remote=True` for everything. Which number exposes it?",
                     "options": ["Accuracy (0.8)", "Recall of the positive class `True` (1.0)", "Recall of the negative class `False` (0.0)", "Precision of the positive class (0.8)"],
                     "answer": 2,
                     "explain_md": "Always-True gets 0.8 accuracy, 1.0 recall and 0.8 precision on the positive class - all look fine. Only per-class reporting reveals it never finds a non-remote job: recall on `False` is 0. Imbalanced data needs per-class metrics."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d50-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement `micro_prf(pairs)` for skill extraction. `pairs` is a list of `(expected, predicted)`
                        lists of strings. Compare case-insensitively after stripping, ignore empty strings, sum tp/fp/fn
                        over all pairs, and return `(precision, recall, f1)` each rounded to 4 decimals. Any undefined
                        ratio is `0.0`.

                        `micro_prf([(["Python", "React"], ["python"]), (["go"], ["go", "rust"])])` -> `(0.6667, 0.6667, 0.6667)`
                     """),
                     "starter": "def micro_prf(pairs):\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "lesson example", "code": "assert micro_prf([(['Python', 'React'], ['python']), (['go'], ['go', 'rust'])]) == (0.6667, 0.6667, 0.6667)"},
                         {"name": "case and whitespace", "code": "assert micro_prf([([' FastAPI '], ['fastapi'])]) == (1.0, 1.0, 1.0)"},
                         {"name": "all empty", "code": "assert micro_prf([([], [])]) == (0.0, 0.0, 0.0)"},
                         {"name": "nothing predicted", "code": "assert micro_prf([(['a', 'b'], [])]) == (0.0, 0.0, 0.0)"},
                         {"name": "duplicates count once", "code": "assert micro_prf([(['a', 'a', 'b'], ['a', 'c', ''])]) == (0.5, 0.5, 0.5)"},
                     ],
                     "solution": "def micro_prf(pairs):\n    tp = fp = fn = 0\n    for expected, predicted in pairs:\n        e = {s.strip().lower() for s in expected if s.strip()}\n        p = {s.strip().lower() for s in predicted if s.strip()}\n        tp += len(e & p)\n        fp += len(p - e)\n        fn += len(e - p)\n    precision = tp / (tp + fp) if tp + fp else 0.0\n    recall = tp / (tp + fn) if tp + fn else 0.0\n    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0\n    return round(precision, 4), round(recall, 4), round(f1, 4)\n",
                     "explain_md": "Normalise to sets (which also deduplicates), then accumulate counts *before* dividing - that is what makes it micro. Guard each division, and only round at the very end so rounding errors don't compound."},
                    {"id": "d50-h2", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement `pearson_r(xs, ys)` with the standard library only. Raise `ValueError` if the
                        lengths differ, there are fewer than 2 points, or either list has zero variance. Return the
                        unrounded float.

                        `pearson_r([1, 2, 3, 4, 5], [2, 4, 5, 4, 5])` -> `0.7745966...`
                     """),
                     "starter": "def pearson_r(xs, ys):\n    # your code here\n    return 0.0\n",
                     "tests": [
                         {"name": "known value", "code": "assert abs(pearson_r([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]) - 0.7745966692414834) < 1e-9"},
                         {"name": "perfect linear", "code": "assert abs(pearson_r([1, 2, 3], [3, 5, 7]) - 1.0) < 1e-9"},
                         {"name": "perfect negative", "code": "assert abs(pearson_r([1, 2, 3], [9, 6, 3]) + 1.0) < 1e-9"},
                         {"name": "zero variance raises", "code": "try:\n    pearson_r([1, 2, 3], [5, 5, 5])\n    raise AssertionError('expected ValueError')\nexcept ValueError:\n    pass"},
                         {"name": "length mismatch raises", "code": "try:\n    pearson_r([1, 2], [1, 2, 3])\n    raise AssertionError('expected ValueError')\nexcept ValueError:\n    pass"},
                     ],
                     "solution": "import math\n\ndef pearson_r(xs, ys):\n    if len(xs) != len(ys) or len(xs) < 2:\n        raise ValueError('need two equally long sequences with at least 2 points')\n    mx = sum(xs) / len(xs)\n    my = sum(ys) / len(ys)\n    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))\n    sxx = sum((x - mx) ** 2 for x in xs)\n    syy = sum((y - my) ** 2 for y in ys)\n    if sxx == 0 or syy == 0:\n        raise ValueError('zero variance: correlation is undefined')\n    return sxy / math.sqrt(sxx * syy)\n",
                     "explain_md": "r = covariance / (std_x * std_y): centre both series, sum the cross-products, divide by the square root of the two sums of squares. The zero-variance check prevents a division by zero (numpy would return `nan` with a warning)."},
                    {"id": "d50-h3", "type": "mcq", "topic": "mission",
                     "prompt_md": "Your golden set (all from Hacker News) gives the LLM extractor skills F1 = 0.92. A month later users complain that Greenhouse jobs show wrong skills. What is the best next move?",
                     "options": ["Nothing - 0.92 proves the extractor is good", "The eval missed a distribution shift: add stratified Greenhouse/Lever postings to the golden set (new dataset version), re-run, and sample production outputs for online review", "Switch to a bigger model immediately", "Lower the --fail-under threshold so CI stops complaining"],
                     "answer": 1,
                     "explain_md": "A score only describes the data it was measured on. HN posts are formatted differently from board postings, so coverage - not the model - is the first suspect. Extend the dataset by source, version it, re-measure, and add online sampling so the next shift is caught by you, not users."},
                    {"id": "d50-h4", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Table headers cycle their sort on click. Write `nextSort(current, columnId)` where `current` is
                        `null` or `{ id, desc }`:
                        - clicking a different (or no) column -> `{ id: columnId, desc: false }`
                        - same column ascending -> `{ id: columnId, desc: true }`
                        - same column descending -> `null` (sorting removed)

                        `nextSort(null, 'f1')` -> `{ id: 'f1', desc: false }`
                     """),
                     "starter": "function nextSort(current, columnId) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "from none", "code": "assert.deepStrictEqual(nextSort(null, 'f1'), { id: 'f1', desc: false })"},
                         {"name": "asc to desc", "code": "assert.deepStrictEqual(nextSort({ id: 'f1', desc: false }, 'f1'), { id: 'f1', desc: true })"},
                         {"name": "desc to none", "code": "assert.strictEqual(nextSort({ id: 'f1', desc: true }, 'f1'), null)"},
                         {"name": "other column", "code": "assert.deepStrictEqual(nextSort({ id: 'f1', desc: true }, 'id'), { id: 'id', desc: false })"},
                     ],
                     "solution": "function nextSort(current, columnId) {\n  if (!current || current.id !== columnId) return { id: columnId, desc: false }\n  if (!current.desc) return { id: columnId, desc: true }\n  return null\n}\n",
                     "explain_md": "This is the default asc -> desc -> unsorted cycle TanStack Table implements behind `getToggleSortingHandler()` (with `enableSortingRemoval`). Handle the 'different column' case first, then the two states of the same column."},
                ],
            },
        ],
    },
})
