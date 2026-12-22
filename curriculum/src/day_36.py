"""Day 36 - Exports: PDF, Word & HTML. (Phase 3: the background export service from the resume, rebuilt.)"""
from _build import md, write_day

write_day({
    "day": 36,
    "week": 6,
    "phase": 3,
    "kind": "learn",
    "title": "Exports: PDF, Word & HTML",
    "tagline": "One context, three renderers, zero blocked requests - exports belong in the worker.",
    "summary_md": md("""
        "Can I export this?" is the most requested enterprise feature, and it is on your resume twice. Today you
        generate documents from one context dict (Jinja2 HTML, python-docx DOCX, Chromium PDF), learn how browsers
        download authenticated files, and design a background job that survives retries and cleans up after itself.
        **Ship:** an "application pack" export (match report + tailored bullet suggestions) built by a Celery task as
        HTML, DOCX and PDF, with owner-only download endpoints and a download button in the UI.
    """),
    "minutes": {"learn": 70, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Generating documents",
            "minutes": 25,
            "why_md": md("""
                Startups sell outcomes, and outcomes get forwarded as PDFs and Word files. Your resume says you shipped
                exports of AI conversations to PDF, Word and HTML - interviewers will ask how. Today's mission renders an
                application pack from one context dict into three formats inside the Celery worker.
            """),
            "body_md": md("""
                ### 1. One context, many renderers
                ```text
                job + resume skills --build_context()--> dict --render_html()--> str  --render_pdf()--> bytes
                                                              \\--render_docx()--> bytes
                ```
                Keep the context plain data (dicts, lists, str, numbers - no ORM objects): it is trivial to test, to log,
                and to reuse for every format. The PDF is printed **from the HTML**, so the two always agree.

                ### 2. HTML with Jinja2 - autoescaping on
                ```python
                from jinja2 import Environment, PackageLoader, select_autoescape

                env = Environment(
                    loader=PackageLoader("stackscout.exports", "templates"),   # stackscout/exports/templates/
                    autoescape=select_autoescape(),                             # on for .html/.htm/.xml
                )
                html = env.get_template("application_pack.html").render(job=job, score=82.5, matched=["python"])
                ```
                ```html
                <h1>{{ job.title }} at {{ job.company }}</h1>
                <p class="score">Match: {{ "%.1f"|format(score) }}%</p>
                <ul>{% for s in matched %}<li>{{ s }}</li>{% else %}<li>None yet</li>{% endfor %}</ul>
                ```
                Job posts are **untrusted input** (anyone can post on HN). With autoescaping a title like
                `<script>alert(1)</script>` renders as `&lt;script&gt;...` instead of running when someone opens the export.
                Gotcha: `select_autoescape()` decides by file extension - a template named `pack.html.j2` is **not** escaped.
                Name templates `*.html`, and use `|safe` only on HTML you generated yourself.

                ### 3. Word with python-docx
                ```python
                import io
                from docx import Document

                doc = Document()
                doc.add_heading("Backend Engineer at Acme", level=1)
                doc.add_paragraph("Match score: 82.5%")
                table = doc.add_table(rows=1, cols=2)
                table.style = "Light Grid Accent 1"
                table.rows[0].cells[0].text, table.rows[0].cells[1].text = "Matched", "Missing"
                row = table.add_row().cells
                row[0].text, row[1].text = "python", "kubernetes"
                doc.add_paragraph("Open with a measurable FastAPI result.", style="List Bullet")

                buf = io.BytesIO()
                doc.save(buf)              # never touch the disk inside the renderer
                data = buf.getvalue()      # starts with b"PK": a .docx is a zip of XML files
                ```
                Test it by reopening: `Document(io.BytesIO(data)).paragraphs[0].text`. python-docx writes Word files;
                it cannot render HTML or print PDFs.

                ### 4. HTML to PDF
                | Tool | How it works | On Windows | In a Linux container |
                |---|---|---|---|
                | Playwright (Chromium) | a real browser prints the page | `pip install playwright` + `python -m playwright install chromium` | `playwright install --with-deps chromium` (large image) |
                | WeasyPrint | its own CSS engine with paged media (`@page`) | needs Pango/GTK libraries - painful | a few `apt` packages - easy |
                | xhtml2pdf / fpdf2 | pure Python | easy | easy, but limited CSS |

                ```python
                def render_pdf(html: str) -> bytes:
                    from playwright.sync_api import sync_playwright   # lazy import: the API process never needs it
                    with sync_playwright() as p:
                        browser = p.chromium.launch()
                        try:
                            page = browser.new_page()
                            page.set_content(html, wait_until="load")
                            return page.pdf(format="A4", print_background=True)   # bytes
                        finally:
                            browser.close()
                ```
                Two traps: Playwright's **sync API refuses to run inside a running asyncio loop**, so never call this from an
                `async def` endpoint - it belongs in the worker. And launching Chromium costs roughly a second; at volume,
                keep one browser per worker process.

                ### 5. Serving files from FastAPI
                ```python
                from fastapi.responses import FileResponse, StreamingResponse

                return FileResponse(path, media_type="application/pdf", filename="stackscout-hn-123.pdf")
                # Content-Disposition: attachment; filename="stackscout-hn-123.pdf"  (+ Content-Length and ETag)
                ```
                Starlette switches to `filename*=utf-8''...` for non-ASCII names, and
                `content_disposition_type="inline"` opens the file in the tab instead. For bytes built on the fly use
                `StreamingResponse(io.BytesIO(data), media_type=..., headers={"Content-Disposition": ...})` (no
                Content-Length, so the browser cannot show a percentage).

                ### Interview angle
                "Walk me through your export service": one context -> renderers -> worker -> storage -> download. Then the
                follow-ups: why not in the request (latency, timeouts, Chromium memory), how you test renderers (pure
                functions, reopen the DOCX), and how you stop XSS in exported HTML (autoescaping).
            """),
            "key_points": [
                "Build one plain-data context and feed every renderer from it",
                "Jinja2 + select_autoescape(): name templates *.html - *.html.j2 is NOT escaped",
                "python-docx: add_heading / add_paragraph(style='List Bullet') / add_table, save to BytesIO",
                "PDF from HTML: Playwright Chromium (easy on Windows) or WeasyPrint (easy in Linux containers)",
                "Playwright's sync API cannot run inside an event loop - render PDFs in the worker",
                "FileResponse(path, filename=...) sends Content-Disposition: attachment",
            ],
            "resources": [
                {"title": "Jinja2 - API (Environment, loaders, autoescaping)", "url": "https://jinja.palletsprojects.com/en/stable/api/", "kind": "docs"},
                {"title": "python-docx documentation", "url": "https://python-docx.readthedocs.io/en/latest/", "kind": "docs"},
                {"title": "Playwright for Python - page.pdf()", "url": "https://playwright.dev/python/docs/api/class-page#page-pdf", "kind": "docs"},
                {"title": "FastAPI - Custom responses (FileResponse, StreamingResponse)", "url": "https://fastapi.tiangolo.com/advanced/custom-response/", "kind": "docs"},
                {"title": "WeasyPrint - First steps (installation per OS)", "url": "https://doc.courtbouillon.org/weasyprint/stable/first_steps.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Python FastAPI Tutorial (Part 2): HTML Frontend for Your API - Jinja2 Templates", "channel": "Corey Schafer", "url": "https://www.youtube.com/watch?v=G4NIB9Rx9Qs", "watch": "The Jinja2 parts: loops, filters, template inheritance."},
                {"title": "Python-docx Full Course Part 1: Create Word Documents with Python (Beginner Tutorial)", "channel": "Mathew K Analytics", "url": "https://www.youtube.com/watch?v=sijBYlcZ400", "watch": "Headings, paragraphs, styles and tables - skim at 1.5x."},
                {"title": "PyParis 2017 - Ways to generate PDF from Python Web applications by Gael le Mignot", "channel": "Pôle Systematic Paris Region", "url": "https://www.youtube.com/watch?v=v8W-LxzZ9yo", "watch": "The trade-offs between PDF approaches (tools have moved on, the reasoning has not)."},
            ],
            "practice_md": md("""
                In the venv: render a two-line Jinja2 template with `Environment(autoescape=True).from_string(...)` and a
                value containing `<b>`; print it, then add `|safe` and compare. Then build a DOCX with one heading and one
                bullet into a `BytesIO`, reopen it and print every paragraph's `text` and `style.name`.
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Downloads & blobs",
            "minutes": 20,
            "why_md": md("""
                Downloading a file your API protects with a Bearer token is harder than it looks: a plain link cannot send
                the token. Today's export button fetches the file, turns it into a Blob, names it from the server's
                Content-Disposition header and stays accessible while the worker builds the PDF.
            """),
            "body_md": md("""
                ### 1. Why `<a href download>` returns 401
                A link click is a brand-new browser navigation: it sends cookies, but **never your `Authorization` header**,
                because that token lives in your JavaScript (AuthContext/memory). Three options:
                | Approach | When |
                |---|---|
                | `fetch` with the header -> Blob -> object URL | small/medium files (today) |
                | short-lived **signed URL** (`?exp=...&sig=...`) | big files, object storage, emails |
                | cookie session auth | apps that already use cookies (then think about CSRF) |

                ### 2. Fetch -> Blob -> object URL -> click
                ```ts
                export async function downloadBlob(url: string, token: string, fallbackName: string): Promise<void> {
                  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
                  if (!res.ok) throw new Error(`Download failed (${res.status})`);
                  const blob = await res.blob();
                  const name = filenameFromContentDisposition(res.headers.get("Content-Disposition"), fallbackName);
                  const href = URL.createObjectURL(blob);          // blob:http://localhost:5173/6f1c...
                  const a = document.createElement("a");
                  a.href = href;
                  a.download = name;                               // save instead of navigate
                  document.body.append(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(href), 1000); // free the memory once the download started
                }
                ```
                Every object URL pins its Blob in memory until revoked - forgetting `revokeObjectURL` is a slow leak.

                ### 3. Reading the filename
                ```text
                Content-Disposition: attachment; filename="pack.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20pack.pdf
                ```
                Prefer `filename*` (RFC 6266/5987, percent-encoded UTF-8) and fall back to `filename`:
                ```ts
                const star = /filename\\*\\s*=\\s*UTF-8''([^;]+)/i.exec(header);
                if (star) return decodeURIComponent(star[1].trim());
                const plain = /filename\\s*=\\s*"([^"]*)"/i.exec(header);
                return plain ? plain[1] : fallback;
                ```
                **CORS gotcha:** cross-origin JavaScript may only read "safelisted" response headers. In production, where
                the frontend and API live on different origins, `res.headers.get("Content-Disposition")` returns `null`
                unless the API sends `Access-Control-Expose-Headers: Content-Disposition`
                (`CORSMiddleware(..., expose_headers=["Content-Disposition"])`). The Vite proxy hides this bug locally.

                ### 4. Download progress
                `res.blob()` waits for everything. To show a percentage, read the stream yourself:
                ```ts
                const total = Number(res.headers.get("Content-Length")) || null;  // missing for streamed/gzipped bodies
                const reader = res.body!.getReader();
                const parts: Uint8Array<ArrayBuffer>[] = [];   // TS 5.7+ types typed arrays by their buffer
                let received = 0;
                for (;;) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  parts.push(value);
                  received += value.length;
                  setPercent(total ? Math.round((received / total) * 100) : null);  // null = indeterminate
                }
                const blob = new Blob(parts, { type: res.headers.get("Content-Type") ?? "" });
                ```

                ### 5. Accessible export buttons
                ```tsx
                <button type="button" onClick={start} disabled={pending} aria-busy={pending}>
                  {pending ? "Building pack..." : "Export application pack"}
                </button>
                <p role="status" aria-live="polite">{statusText}</p>   {/* screen readers hear "PDF ready" */}
                <button type="button" onClick={() => download("pdf")}>Download PDF (84 kB)</button>
                ```
                Real `<button>`s (never a clickable `<div>`), the format and size in the accessible name, and a polite
                live region for "queued -> building -> ready". A Blob holds the whole file in memory, so for files of
                hundreds of MB switch to signed URLs and let the browser stream to disk.

                ### Interview angle
                "How do you download a file from an authenticated API?" Explain why a link fails, fetch + Blob + object URL
                (and revoking it), Content-Disposition parsing including `filename*`, and the CORS expose-headers trap.
            """),
            "key_points": [
                "Links cannot send an Authorization header - fetch the file or use a short-lived signed URL",
                "fetch -> res.blob() -> URL.createObjectURL -> temporary <a download> -> revokeObjectURL",
                "Prefer filename* (percent-encoded UTF-8) over filename when parsing Content-Disposition",
                "Cross-origin reads need Access-Control-Expose-Headers: Content-Disposition",
                "Progress = res.body.getReader() + Content-Length (may be missing: show indeterminate)",
                "Real buttons, aria-busy while working, a polite live region for status",
            ],
            "resources": [
                {"title": "MDN - Content-Disposition", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Disposition", "kind": "docs"},
                {"title": "MDN - URL.createObjectURL()", "url": "https://developer.mozilla.org/en-US/docs/Web/API/URL/createObjectURL_static", "kind": "docs"},
                {"title": "MDN - Access-Control-Expose-Headers", "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Expose-Headers", "kind": "docs"},
                {"title": "MDN - Using readable streams", "url": "https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams", "kind": "docs"},
                {"title": "MDN - aria-busy", "url": "https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-busy", "kind": "docs"},
            ],
            "videos": [
                {"title": "How to Use Fetch API to Force File Download in JavaScript", "channel": "The Debug Zone", "url": "https://www.youtube.com/watch?v=QQYNzdkTcpU", "watch": "Whole video - the fetch -> blob -> anchor pattern."},
                {"title": "generate downloadable files in the browser using Blob and URL API", "channel": "SpinSpire", "url": "https://www.youtube.com/watch?v=_HZdLuGL8Ho", "watch": "Blobs and object URLs from first principles."},
                {"title": "Learn Fetch API In 6 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=cuEtnrL9-H0", "minutes": 6, "watch": "Refresher on headers and response bodies."},
            ],
            "practice_md": md("""
                In the browser console of any page: `const b = new Blob(["hello"], {type: "text/plain"});`, create an object
                URL, make an `<a download="hi.txt">`, click it, then revoke it. Next, in DevTools open the Network tab on your
                running API and look at the response headers of `/docs` vs a JSON endpoint - which ones would JavaScript on
                another origin be allowed to read?
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "Designing background jobs",
            "minutes": 25,
            "why_md": md("""
                An export is a small distributed system: an API, a queue, a worker, a database row, files on disk and a user
                waiting. Getting the state machine, retries, storage and cleanup right is what separates "it works on my
                machine" from a service you can defend in an interview - and today's mission needs every piece.
            """),
            "body_md": md("""
                ### 1. When work becomes a job
                Anything slower than ~1 s, flaky (third-party APIs, a headless browser) or heavy (CPU, memory) leaves the
                request: the API answers **202 Accepted** with an id, the worker does the work, the client polls (day 30) or
                listens (day 34).

                ### 2. A state machine, stored in your database
                ```text
                queued --start--> running --succeed--> succeeded --expire--> expired
                                     |  --fail (attempts left)--> queued
                                     \\--fail (no attempts left)--> failed --expire--> expired
                ```
                | State | Meaning | Set by |
                |---|---|---|
                | queued | row committed, task enqueued | API |
                | running | a worker picked it up | worker |
                | succeeded / failed | terminal; `files` or `error` filled in | worker |
                | expired | files deleted, downloads return 410 | cleanup task |

                Keep the truth in **your** `exports` table, not only in Celery's result backend: results expire, and an
                unknown task id reads as `PENDING` forever. Reject illegal transitions (a second `start` on a running job is
                a duplicate delivery, not a reason to render twice).

                ### 3. Commit first, then enqueue
                ```python
                export = Export(id=str(uuid4()), user_id=user.id, job_id=body.job_id, formats=body.formats, status="queued")
                db.add(export)
                db.commit()                                 # 1. the row exists for everyone
                result = build_export.delay(export.id)      # 2. only now can a worker look it up
                ```
                Enqueue before the commit and a fast worker reads "export not found". The opposite failure (commit
                succeeded, enqueue failed) leaves a row stuck in `queued`; the **transactional outbox** pattern (write the
                message to a table in the same transaction, relay it later) closes that gap - a periodic "requeue stuck
                exports" task is the pragmatic version.

                ### 4. At-least-once means idempotent
                With `acks_late` (day 30) a worker crash re-delivers the task, so the same export can run twice. Make a re-run
                harmless:
                - **Check state first** - if the row is already `succeeded` and the files exist, return.
                - **Deterministic output paths** - `EXPORT_DIR/<export_id>/application-pack.pdf`, so a re-run overwrites
                  instead of duplicating.
                - **Atomic writes** - readers must never see half a file:
                ```python
                import os, tempfile
                from pathlib import Path

                def write_atomic(path: Path, data: bytes) -> None:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")   # same folder = same volume
                    try:
                        with os.fdopen(fd, "wb") as f:
                            f.write(data)
                        os.replace(tmp, path)                                     # atomic rename
                    except BaseException:
                        os.unlink(tmp)
                        raise
                ```
                - **Side effects need a dedup marker** - an email or webhook sent before a crash is sent again on retry
                  unless you record `emailed_at` (or a unique delivery row) and check it first.

                ### 5. Where artifacts live
                | Option | Good for | Watch out |
                |---|---|---|
                | Local disk (`EXPORT_DIR`) | dev, one server | a second API replica cannot see the file |
                | Object storage (S3, GCS, Azure Blob) + **pre-signed URLs** | production, many replicas, large files | URL expiry, bucket lifecycle rules |
                | Database BLOB / Redis | almost never | bloats backups, memory and every query |

                Store **paths and metadata** (format, size, checksum) in the row and the bytes elsewhere.

                ### 6. Expiry and cleanup
                Every artifact gets `expires_at`. A daily beat task deletes expired files and marks rows `expired`; the
                download endpoint answers **410 Gone** for them. On S3 a lifecycle rule does the deleting. Without this, the
                disk fills quietly until the worker starts failing at 3 a.m.

                ### Interview angle
                "The worker died halfway through - what happens?" The message is re-delivered (acks_late), the re-run sees
                `running` or a missing file, renders again into the same deterministic path atomically, and no duplicate
                email goes out because the send is guarded by a stored marker.
            """),
            "key_points": [
                "202 + job id for anything slow, flaky or heavy",
                "The job's state machine lives in your DB; reject illegal transitions",
                "Commit the row before calling .delay(); an outbox closes the remaining gap",
                "At-least-once delivery: idempotent re-runs, deterministic paths, atomic os.replace writes",
                "Store paths + metadata in the row and bytes on disk/object storage, never in the DB or Redis",
                "expires_at + a cleanup task + 410 Gone keeps storage bounded",
            ],
            "resources": [
                {"title": "Celery - Tasks (idempotence, acks_late, retries)", "url": "https://docs.celeryq.dev/en/stable/userguide/tasks.html", "kind": "docs"},
                {"title": "Python docs - os.replace", "url": "https://docs.python.org/3/library/os.html#os.replace", "kind": "docs"},
                {"title": "AWS S3 - Sharing objects with presigned URLs", "url": "https://docs.aws.amazon.com/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html", "kind": "docs"},
                {"title": "microservices.io - Transactional outbox pattern", "url": "https://microservices.io/patterns/data/transactional-outbox.html", "kind": "article"},
            ],
            "videos": [
                {"title": "Handling Duplicate Messages (Idempotent Consumers)", "channel": "CodeOpinion", "url": "https://www.youtube.com/watch?v=xeBY8fCWfvU", "watch": "Whole video - why at-least-once delivery forces idempotency."},
                {"title": "Intro to Celery (Python): Development and Productionizing", "channel": "Nodematic Tutorials", "url": "https://www.youtube.com/watch?v=CytOAWprs1c", "watch": "The production sections: retries and running workers reliably."},
            ],
            "practice_md": md("""
                Draw the export state machine on paper, then list what happens in each of these cases: the worker crashes
                after writing the PDF but before updating the row; Redis loses the task message; the user requests the same
                export twice in one second. For each, name the guard (state check, requeue task, idempotency key).
            """),
        },
    ],
    "mission": {
        "title": "Application pack export",
        "goal_md": md("""
            A user clicks **Export** on a job and receives an "application pack" - their match report plus tailored bullet
            suggestions - as HTML, DOCX and PDF. A Celery task builds the files idempotently; the API exposes status and
            owner-only downloads; the UI polls and downloads with the user's token.
        """),
        "steps": [
            {"title": "Settings, model and migration", "detail_md": md("""
                Add to `Settings`: `export_dir: str = "var/exports"` (env `EXPORT_DIR`) and `export_ttl_hours: int = 72`
                (env `EXPORT_TTL_HOURS`); add `var/` to `.gitignore`. In `backend/stackscout/db/models.py` add `Export`
                (`__tablename__ = "exports"`): `id` (str, uuid4, primary key), `user_id` (FK users), `job_id` (FK jobs, same
                type as `jobs.id`), `formats` (JSON list), `status` (str, default `"queued"`), `files` (JSON dict, default
                `{}`), `error` (text, nullable), `created_at`, `finished_at`, `expires_at` (nullable datetimes).
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                .venv\\Scripts\\Activate.ps1
                alembic revision --autogenerate -m "exports table"
                alembic upgrade head
                ```
                Read the generated migration before applying it.
            """)},
            {"title": "Renderers: HTML and DOCX", "detail_md": md("""
                ```powershell
                python -m pip install jinja2 python-docx
                ```
                Create `backend/stackscout/exports/__init__.py`, `exports/templates/application_pack.html` and
                `exports/render.py`:
                ```python
                def suggest_bullets(matched: list[str], missing: list[str]) -> list[str]: ...  # rule-based, no LLM yet
                def build_context(job: dict, resume_skills: set[str]) -> dict: ...  # job, score, matched, missing, bullets, generated_at
                def render_html(ctx: dict) -> str: ...
                def render_docx(ctx: dict) -> bytes: ...
                ```
                Reuse `match_score` from day 4 inside `build_context`. One bullet per matched skill (max 5, e.g. "Open with
                a measurable result you shipped using fastapi.") and one per missing skill (max 3). The Jinja2 environment
                uses `PackageLoader("stackscout.exports", "templates")` and `select_autoescape()`. If you build a wheel or a
                Docker image from `pyproject.toml`, include the templates as package data.
            """)},
            {"title": "Renderer: PDF via Playwright", "detail_md": md("""
                ```powershell
                python -m pip install playwright
                python -m playwright install chromium
                ```
                Write `render_pdf(html: str) -> bytes` with the import **inside** the function (see the lesson). It is only
                ever called from the worker. For the compose worker image add
                `RUN python -m playwright install --with-deps chromium` (several hundred MB; day 65 slims images).
            """)},
            {"title": "The Celery task", "detail_md": md("""
                Create `backend/stackscout/tasks/exports.py`:
                ```python
                @shared_task(bind=True, name="stackscout.build_export", autoretry_for=(OSError,),
                             retry_backoff=True, retry_jitter=True, max_retries=3)
                def build_export(self, export_id: str) -> dict: ...
                ```
                Flow: load the row (missing -> log and return); if it is `succeeded` and every file exists, return early
                (idempotent); set `running` and commit; build the context from the job and the user's resume skills; render
                each requested format; write each to `Path(settings.export_dir) / export_id / f"application-pack.{ext}"`
                with an atomic temp-file + `os.replace`; store `{format: {"path": ..., "size": ...}}` in `files`; set
                `succeeded`, `finished_at` and `expires_at = now + export_ttl_hours`. Permanent errors (template or data
                bugs) set `failed` + `error` and do not retry. Add `"stackscout.tasks.exports"` to `include=[...]` in
                `worker.py`. Run the worker on Windows with
                `celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo`.
            """)},
            {"title": "The API", "detail_md": md("""
                New router `backend/stackscout/api/routers/exports.py` (authenticated):
                - `POST /api/exports` body `{"job_id": str, "formats": ["html", "docx", "pdf"]}` (1-3 unique values; unknown
                  job -> 404) -> **202** `{"id", "task_id", "status": "queued"}`. Commit the row **before** `build_export.delay(export.id)`.
                - `GET /api/exports/{id}` -> `{"id", "job_id", "status", "files": [{"format", "url", "size_bytes"}], "error",
                  "created_at", "expires_at"}` where `url` is `/api/exports/{id}/files/{format}`.
                - `GET /api/exports/{id}/files/{format}` -> `FileResponse(path, media_type=..., filename=f"stackscout-{job_id}.{ext}")`;
                  410 when expired.
                Every query filters by **both** id and the current user's id; anything else is 404 (not 403 - do not confirm
                that someone else's export exists).
            """)},
            {"title": "Backend tests", "detail_md": md("""
                `backend/tests/test_exports.py`, using your day-20 test DB fixtures and the day-30 eager Celery fixture:
                1. `render_html` escapes `<script>` in a job title and shows the score;
                2. `render_docx` bytes reopen with `Document(io.BytesIO(data))` and contain the job title;
                3. `build_export` for `["html", "docx"]` (monkeypatch `settings.export_dir` to `tmp_path`) creates both files and sets `succeeded`;
                4. running it again leaves the same files and status (idempotent);
                5. the file endpoint returns 200 with `attachment` in `Content-Disposition`; another user gets 404;
                6. a PDF test guarded by `pytest.importorskip("playwright")` that skips when Chromium cannot launch.
                ```powershell
                python -m pytest -q tests/test_exports.py
                ```
            """)},
            {"title": "Frontend download helper", "detail_md": md("""
                `frontend/src/lib/download.ts`:
                ```ts
                export function filenameFromContentDisposition(header: string | null, fallback: string): string
                export async function downloadBlob(url: string, token: string, fallbackName: string): Promise<void>
                ```
                Prefer `filename*=UTF-8''...` (decodeURIComponent), then `filename="..."`, then the fallback.
                `frontend/src/lib/download.test.ts` covers at least: both forms present (star wins), only `filename`, `null`
                header. Add `expose_headers=["Content-Disposition"]` to your CORSMiddleware for production.
            """)},
            {"title": "ExportButton", "detail_md": md("""
                `frontend/src/components/ExportButton.tsx` on the job detail page: a `useMutation` POSTs the export, then a
                `useQuery(["export", id])` polls `GET /api/exports/{id}` with
                `refetchInterval: (q) => (["succeeded", "failed", "expired"].includes(q.state.data?.status ?? "") ? false : 1000)`.
                Show `aria-busy` while building, a `role="status"` live region with the state, one button per file
                ("Download PDF (84 kB)") calling `downloadBlob`, and the error text on failure.
            """)},
            {"title": "Try it, commit and push", "detail_md": md("""
                Start Postgres/Redis (`docker compose up -d postgres redis`), the API and the worker (`--pool=solo`), export a
                pack for a real job and open all three files. Then:
                ```bash
                cd C:/Users/you/StackScout
                git add -A
                git commit -m "feat(exports): application pack as HTML, DOCX and PDF via Celery (day 36)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **Config:** `Settings.export_dir` (env `EXPORT_DIR`, default `"var/exports"`, git-ignored) and
            `Settings.export_ttl_hours` (env `EXPORT_TTL_HOURS`, default `72`).

            **Model** `Export` (table `exports`): `id` str uuid4 primary key, `user_id` FK users, `job_id` FK jobs, `formats`
            JSON list, `status` one of `queued|running|succeeded|failed|expired`, `files` JSON dict
            (`{format: {"path": str, "size": int}}`), `error` text or null, `created_at`, `finished_at`, `expires_at`.
            Created by an Alembic migration.

            **`backend/stackscout/exports/render.py`** (package `stackscout.exports` with `__init__.py`)
            - `suggest_bullets(matched: list[str], missing: list[str]) -> list[str]` - rule-based suggestions.
            - `build_context(job: dict, resume_skills: set[str]) -> dict` - keys `job`, `score`, `matched`, `missing`,
              `bullets`, `generated_at`; score/matched/missing from `match_score`.
            - `render_html(ctx) -> str` - Jinja2 `PackageLoader("stackscout.exports", "templates")` +
              `select_autoescape()`, template `exports/templates/application_pack.html`.
            - `render_docx(ctx) -> bytes` - python-docx, in memory.
            - `render_pdf(html: str) -> bytes` - Playwright Chromium, imported inside the function.

            **Task** `backend/stackscout/tasks/exports.py`: `build_export(self, export_id: str) -> dict`, registered as
            `"stackscout.build_export"`, idempotent, atomic writes to `EXPORT_DIR/<export_id>/application-pack.<ext>`;
            `worker.py` includes `"stackscout.tasks.exports"`.

            **API** (authenticated, owner-only, others get 404):
            - `POST /api/exports` `{"job_id": str, "formats": [...]}` (1-3 of `html|docx|pdf`) -> **202**
              `{"id": str, "task_id": str, "status": "queued"}`.
            - `GET /api/exports/{id}` -> `{"id", "job_id", "status", "files": [{"format", "url", "size_bytes"}], "error",
              "created_at", "expires_at"}`.
            - `GET /api/exports/{id}/files/{format}` -> the file with `Content-Disposition: attachment`; 410 when expired.

            **Frontend:** `frontend/src/lib/download.ts` exports `filenameFromContentDisposition(header, fallback)` and
            `downloadBlob(url, token, fallbackName)`; tests in `frontend/src/lib/download.test.ts`;
            `frontend/src/components/ExportButton.tsx`.

            **Tests:** `backend/tests/test_exports.py` (no running Redis/Chromium required; the PDF test may skip).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Export package, template, task, tests and frontend helpers exist", "required": True,
             "paths": ["backend/stackscout/exports/__init__.py", "backend/stackscout/exports/render.py",
                       "backend/stackscout/exports/templates/application_pack.html", "backend/stackscout/tasks/exports.py",
                       "backend/tests/test_exports.py", "frontend/src/lib/download.ts", "frontend/src/lib/download.test.ts",
                       "frontend/src/components/ExportButton.tsx"]},
            {"id": "autoescape", "type": "grep", "label": "render.py turns on Jinja2 autoescaping", "required": True,
             "path": "backend/stackscout/exports/render.py", "pattern": "select_autoescape|autoescape\\s*=\\s*True"},
            {"id": "task-name", "type": "grep", "label": "build_export is registered as stackscout.build_export", "required": True,
             "path": "backend/stackscout/tasks/exports.py", "pattern": "stackscout\\.build_export"},
            {"id": "worker-include", "type": "grep", "label": "worker.py includes the exports tasks module", "required": True,
             "path": "backend/stackscout/worker.py", "pattern": "stackscout\\.tasks\\.exports"},
            {"id": "model", "type": "grep", "label": "models.py defines the exports table", "required": True,
             "path": "backend/stackscout/db/models.py", "pattern": "__tablename__\\s*=\\s*[\"']exports[\"']"},
            {"id": "tests", "type": "command", "label": "Your export tests pass", "required": True,
             "cmd": "python -m pytest -q tests/test_exports.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "Frontend tests pass (including download.test.ts)", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "build", "type": "command", "label": "Frontend production build succeeds", "required": True,
             "cmd": "npm run build", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: export service", "required": True,
             "criteria": [
                 "build_export is idempotent: a re-delivered task for a succeeded export returns without re-rendering, files go to deterministic paths via a temp file + os.replace, and status moves queued -> running -> succeeded|failed with the error text stored on failure.",
                 "POST /api/exports commits the row before calling build_export.delay() and answers 202 with id, task_id and status.",
                 "Every export endpoint filters by id AND the current user (other users get 404), the file endpoint sends Content-Disposition: attachment with a safe filename, and expired exports are refused.",
                 "HTML is rendered with autoescaping (template named *.html, select_autoescape), the DOCX is built in memory with python-docx, and PDF rendering runs only in the worker, never inside an async endpoint.",
                 "The frontend downloads via fetch with the Authorization header -> Blob -> object URL -> temporary <a download>, revokes the URL, names the file from Content-Disposition (filename* first) with a fallback, and exposes aria-busy plus a status live region.",
             ]},
            {"id": "e2e", "type": "manual", "label": "With the worker running (Windows: --pool=solo) I exported a pack for a real job and opened the HTML, DOCX and PDF", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "A daily beat task `stackscout.cleanup_exports` that deletes expired files and marks rows `expired` (test it with a frozen clock).",
            "Idempotency-Key header on POST /api/exports: the same key within 10 minutes returns the existing export instead of a new one.",
            "Keep one Chromium per worker process (launch lazily, close on `worker_shutdown`) and measure PDF time before/after.",
            "Swap local disk for an S3-compatible store (MinIO in compose) and return pre-signed URLs from GET /api/exports/{id}.",
        ],
        "commit_message": "feat(exports): application pack as HTML, DOCX and PDF via Celery (day 36)",
        "demo_md": md("""
            ```text
            > curl -s -X POST localhost:8000/api/exports -H "Authorization: Bearer $T" -H "content-type: application/json" -d "{\\"job_id\\":\\"hn-41234567\\",\\"formats\\":[\\"html\\",\\"docx\\",\\"pdf\\"]}"
            {"id":"6f1c2b9e-...","task_id":"b7e0...","status":"queued"}
            > curl -s localhost:8000/api/exports/6f1c2b9e-... -H "Authorization: Bearer $T"
            {"id":"6f1c2b9e-...","status":"succeeded","files":[{"format":"pdf","url":"/api/exports/6f1c2b9e-.../files/pdf","size_bytes":84213}, ...]}
            > curl -s -D - -o pack.pdf localhost:8000/api/exports/6f1c2b9e-.../files/pdf -H "Authorization: Bearer $T"
            content-disposition: attachment; filename="stackscout-hn-41234567.pdf"
            ```
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d36-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "With `Environment(loader=..., autoescape=select_autoescape())`, which template name will **not** be autoescaped?",
                     "options": ["application_pack.html", "application_pack.htm", "feed.xml", "application_pack.html.j2"], "answer": 3,
                     "explain_md": "`select_autoescape()` looks at the file extension and enables escaping for `.html`, `.htm` and `.xml` by default. `pack.html.j2` ends in `.j2`, so untrusted job text would be inserted raw - an XSS hole in every exported HTML file."},
                    {"id": "d36-e2", "type": "mcq", "topic": "react",
                     "prompt_md": "Which response header tells the browser to save the response as a file and suggests its name?",
                     "options": ["Content-Type: application/octet-stream", "Content-Disposition: attachment; filename=\"pack.pdf\"", "Cache-Control: no-store", "Content-Length: 84213"], "answer": 1,
                     "explain_md": "`Content-Disposition: attachment` asks for a download and `filename` / `filename*` names it. Content-Type only describes the bytes; an octet-stream type alone does not provide the name."},
                    {"id": "d36-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "Why does the export worker write `pack.pdf.tmp` and then call `os.replace(tmp, final)`?",
                     "options": ["Renaming compresses the file", "So a reader never sees a half-written file - the rename swaps the complete file in at once", "Windows cannot write PDF files directly", "To avoid needing a database row"], "answer": 1,
                     "explain_md": "A rename within one volume is atomic: the final path holds either the old complete file or the new complete file. Writing directly to the final path lets a concurrent download (or a crash) expose a truncated file."},
                    {"id": "d36-e4", "type": "mcq", "topic": "python",
                     "prompt_md": "How do you get the bytes of a python-docx `Document` without touching the disk?",
                     "options": ["doc.to_bytes()", "buf = io.BytesIO(); doc.save(buf); buf.getvalue()", "bytes(doc)", "doc.render(format='docx')"], "answer": 1,
                     "explain_md": "`Document.save` accepts a path **or a file-like object**; saving into `io.BytesIO` gives you the zip bytes (they start with `PK`). The other methods do not exist."},
                    {"id": "d36-e5", "type": "fill", "topic": "react",
                     "prompt_md": "Fill the blank: `const href = URL.________(blob);` creates a temporary `blob:` URL you can put on an `<a download>`.",
                     "answers": ["createObjectURL"], "match": "exact",
                     "explain_md": "`URL.createObjectURL(blob)` returns a `blob:` URL that keeps the Blob alive in memory until `URL.revokeObjectURL(href)` is called - always revoke it."},
                    {"id": "d36-e6", "type": "multi", "topic": "stack",
                     "prompt_md": "Select all that belong in the `exports` table row.",
                     "options": ["status (queued/running/...)", "expires_at", "the error message of a failed run", "the full PDF bytes", "the requesting user's id"], "answers": [0, 1, 2, 4],
                     "explain_md": "The row is the job's state and metadata: status, owner, error, expiry and file paths/sizes. The bytes belong on disk or object storage - BLOBs bloat backups and every query that touches the table."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d36-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        from jinja2 import Environment

                        env = Environment(autoescape=True)
                        t = env.from_string("<p>{{ a }}|{{ b|safe }}</p>")
                        print(t.render(a="<b>x</b>", b="<i>y</i>"))
                        ```
                     """),
                     "answers": ["<p>&lt;b&gt;x&lt;/b&gt;|<i>y</i></p>"],
                     "explain_md": "With autoescaping on, `a` is escaped to `&lt;b&gt;x&lt;/b&gt;`; `|safe` marks `b` as trusted HTML and inserts it raw. The template's own markup is never escaped. Only use `|safe` on HTML you produced yourself."},
                    {"id": "d36-m2", "type": "mcq", "topic": "react",
                     "prompt_md": "The UI renders `<a href=\"/api/exports/42/files/pdf\" download>Download</a>`. The API (Bearer-token auth) answers 401. Why?",
                     "options": ["The download attribute strips cookies", "A link click is a new navigation that cannot carry the Authorization header your JS holds", "PDFs cannot be downloaded from links", "The API needs Access-Control-Allow-Origin: *"], "answer": 1,
                     "explain_md": "Navigations send cookies but never custom headers, so a token kept in memory/localStorage is not sent. Fetch the file with the header and save the Blob, or hand out a short-lived signed URL. CORS is not involved for a same-origin navigation."},
                    {"id": "d36-m3", "type": "mcq", "topic": "python",
                     "prompt_md": "A teammate calls `render_pdf(html)` (Playwright **sync** API) directly inside an `async def` FastAPI endpoint. What happens?",
                     "options": ["It works and is the fastest option", "Playwright refuses to run its sync API inside the running asyncio loop, and even if it ran it would block the event loop for every request", "FastAPI automatically moves it to the worker", "It silently produces an empty PDF"], "answer": 1,
                     "explain_md": "The sync API detects the running loop and raises; a blocking call in `async def` would freeze all concurrent requests anyway. PDF rendering belongs in the Celery worker (or the async Playwright API behind a semaphore)."},
                    {"id": "d36-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "The export task emails the user a link, then crashes before marking the row `succeeded`. With `acks_late=True` the task runs again and the user gets **two** emails. What is the right fix?",
                     "options": ["Set acks_late=False", "Record a dedup marker (e.g. emailed_at, or a unique delivery row) and check it before sending, so a re-run skips the side effect", "Add max_retries=0", "Send the email from the browser"], "answer": 1,
                     "explain_md": "At-least-once delivery is the price of not losing work; the cure is idempotent side effects. Turning off acks_late or retries just trades duplicates for lost exports. Guard each external side effect with a stored marker."},
                    {"id": "d36-m5", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        What does this print?

                        ```js
                        const h = "attachment; filename=\\"fallback.pdf\\"; filename*=UTF-8''my%20pack%202026.pdf";
                        const star = /filename\\*=UTF-8''([^;]+)/i.exec(h);
                        console.log(star ? decodeURIComponent(star[1]) : "none");
                        console.log(/filename="([^"]+)"/.exec(h)[1]);
                        ```
                     """),
                     "answers": ["my pack 2026.pdf\nfallback.pdf"],
                     "explain_md": "The `filename*` form is percent-encoded UTF-8, so `decodeURIComponent` turns `%20` into spaces. The plain `filename=\"...\"` regex finds the ASCII fallback. Prefer `filename*` when both are present."},
                    {"id": "d36-m6", "type": "mcq", "topic": "mission",
                     "prompt_md": "Right after `POST /api/exports`, the worker sometimes logs `export 6f1c... not found` and the export stays `queued`. The endpoint does `db.add(export); build_export.delay(export.id); db.commit()`. What is wrong?",
                     "options": ["Celery cannot pass string ids", "The task is enqueued before the transaction commits, so a fast worker queries before the row exists", "The worker needs --pool=solo", "UUIDs collide"], "answer": 1,
                     "explain_md": "Commit first, then `.delay()`. Until the commit the row is invisible to other connections. (`--pool=solo` matters on Windows but does not change visibility.) For the remaining gap - commit succeeded but enqueue failed - use an outbox or a periodic re-queue of stuck rows."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d36-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `content_disposition(filename: str) -> str` for the download endpoint:

                        - Build an ASCII fallback: every character outside printable ASCII (code 32-126), and every `"` or `\\`,
                          becomes `_`.
                        - If the fallback equals the original name, return `attachment; filename="<name>"`.
                        - Otherwise return `attachment; filename="<fallback>"; filename*=UTF-8''<encoded>` where `<encoded>` is
                          `urllib.parse.quote(filename, safe='')`.

                        ```python
                        content_disposition("pack.pdf")
                        # 'attachment; filename="pack.pdf"'
                        content_disposition("résumé pack.pdf")
                        # 'attachment; filename="r_sum_ pack.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20pack.pdf'
                        ```
                     """),
                     "starter": "def content_disposition(filename: str) -> str:\n    # your code here\n    pass\n",
                     "tests": [
                         {"name": "plain ascii", "code": "assert content_disposition('pack.pdf') == 'attachment; filename=\"pack.pdf\"'"},
                         {"name": "non-ascii gets filename*", "code": "assert content_disposition('r\u00e9sum\u00e9 pack.pdf') == \"attachment; filename=\\\"r_sum_ pack.pdf\\\"; filename*=UTF-8''r%C3%A9sum%C3%A9%20pack.pdf\""},
                         {"name": "quotes and backslashes are neutralised", "code": "assert content_disposition('say \"hi\"\\\\x.txt') == \"attachment; filename=\\\"say _hi__x.txt\\\"; filename*=UTF-8''say%20%22hi%22%5Cx.txt\""},
                         {"name": "no header injection via newline", "code": "v = content_disposition('a\\nSet-Cookie: x=1.pdf')\nassert '\\n' not in v and v.startswith('attachment; filename=\"a_Set-Cookie: x=1.pdf\"')"},
                     ],
                     "solution": "from urllib.parse import quote\n\n\ndef content_disposition(filename: str) -> str:\n    fallback = ''.join(\n        ch if 32 <= ord(ch) < 127 and ch not in '\"\\\\' else '_' for ch in filename\n    )\n    if fallback == filename:\n        return f'attachment; filename=\"{filename}\"'\n    return f\"attachment; filename=\\\"{fallback}\\\"; filename*=UTF-8''{quote(filename, safe='')}\"\n",
                     "explain_md": "The fallback keeps old clients working, and replacing control characters closes a header-injection hole: a newline in a user-controlled name could otherwise start a new header. `quote(..., safe='')` percent-encodes the UTF-8 bytes (`é` -> `%C3%A9`, space -> `%20`, `\"` -> `%22`), which is exactly what `filename*=UTF-8''` expects."},
                    {"id": "d36-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Implement the progress part of a download: `async function readWithProgress(reader, total, onProgress)`.

                        - `reader.read()` resolves to `{ done, value }` where `value` is a `Uint8Array` (like `res.body.getReader()`).
                        - After every chunk call `onProgress(Math.round(received / total * 100))`, or `onProgress(null)` when `total`
                          is falsy (unknown Content-Length).
                        - Return one `Uint8Array` with all chunks concatenated in order.

                        Chunks of 25, 25 and 50 bytes with `total = 100` report `25, 50, 100` and return 100 bytes.
                     """),
                     "starter": "async function readWithProgress(reader, total, onProgress) {\n  // your code here\n}\n",
                     "tests": [
                         {"name": "progress with a known total", "code": "function fakeReader(chunks) { let i = 0; return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }) }; }\nconst seen = [];\nconst out = await readWithProgress(fakeReader([new Uint8Array(25), new Uint8Array(25), new Uint8Array(50)]), 100, (p) => seen.push(p));\nassert.deepStrictEqual(seen, [25, 50, 100]);\nassert.strictEqual(out.length, 100);"},
                         {"name": "bytes are concatenated in order", "code": "function fakeReader(chunks) { let i = 0; return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }) }; }\nconst out = await readWithProgress(fakeReader([Uint8Array.from([1, 2]), Uint8Array.from([3])]), 3, () => {});\nassert.deepStrictEqual(Array.from(out), [1, 2, 3]);"},
                         {"name": "unknown total reports null", "code": "function fakeReader(chunks) { let i = 0; return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }) }; }\nconst seen = [];\nawait readWithProgress(fakeReader([new Uint8Array(3), new Uint8Array(4)]), null, (p) => seen.push(p));\nassert.deepStrictEqual(seen, [null, null]);"},
                         {"name": "empty body", "code": "const out = await readWithProgress({ read: async () => ({ done: true, value: undefined }) }, 0, () => { throw new Error('no progress expected'); });\nassert.strictEqual(out.length, 0);"},
                     ],
                     "solution": "async function readWithProgress(reader, total, onProgress) {\n  const parts = [];\n  let received = 0;\n  for (;;) {\n    const { done, value } = await reader.read();\n    if (done) break;\n    parts.push(value);\n    received += value.length;\n    onProgress(total ? Math.round((received / total) * 100) : null);\n  }\n  const out = new Uint8Array(received);\n  let offset = 0;\n  for (const p of parts) {\n    out.set(p, offset);\n    offset += p.length;\n  }\n  return out;\n}\n",
                     "explain_md": "Read until `done`, keep the chunks and a running byte count, and report a percentage only when the total is known - otherwise the UI should show an indeterminate bar. Concatenate once at the end with `out.set(chunk, offset)` instead of copying on every chunk (which would be O(n^2))."},
                    {"id": "d36-h3", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Model the export job's lifecycle. `ExportJob(max_attempts=3)` starts in `state = "queued"`, `attempts = 0`.
                        `apply(event)` returns the new state:

                        | event | allowed from | result |
                        |---|---|---|
                        | `start` | queued | running, `attempts += 1` |
                        | `succeed` | running | succeeded |
                        | `fail` | running | `failed` if `attempts >= max_attempts`, else back to `queued` |
                        | `expire` | succeeded or failed | expired |

                        Anything else raises `ValueError` and leaves `state` and `attempts` unchanged.
                     """),
                     "starter": "class ExportJob:\n    def __init__(self, max_attempts: int = 3):\n        self.state = 'queued'\n        self.attempts = 0\n        self.max_attempts = max_attempts\n\n    def apply(self, event: str) -> str:\n        # your code here\n        return self.state\n",
                     "tests": [
                         {"name": "happy path", "code": "j = ExportJob()\nassert [j.apply(e) for e in ['start', 'succeed', 'expire']] == ['running', 'succeeded', 'expired']\nassert j.attempts == 1"},
                         {"name": "failures retry until max_attempts", "code": "j = ExportJob(max_attempts=2)\nassert j.apply('start') == 'running'\nassert j.apply('fail') == 'queued'\nassert j.apply('start') == 'running'\nassert j.apply('fail') == 'failed'\nassert j.attempts == 2"},
                         {"name": "duplicate start is rejected and state unchanged", "code": "j = ExportJob()\nj.apply('start')\ntry:\n    j.apply('start')\n    raise AssertionError('expected ValueError')\nexcept ValueError:\n    pass\nassert j.state == 'running' and j.attempts == 1"},
                         {"name": "expired is terminal and queued cannot expire", "code": "j = ExportJob()\nfor bad in ['expire', 'succeed']:\n    try:\n        j.apply(bad)\n        raise AssertionError('expected ValueError')\n    except ValueError:\n        pass\nj.apply('start'); j.apply('succeed'); j.apply('expire')\ntry:\n    j.apply('start')\n    raise AssertionError('expected ValueError')\nexcept ValueError:\n    pass\nassert j.state == 'expired'"},
                     ],
                     "solution": "class ExportJob:\n    def __init__(self, max_attempts: int = 3):\n        self.state = 'queued'\n        self.attempts = 0\n        self.max_attempts = max_attempts\n\n    def apply(self, event: str) -> str:\n        s = self.state\n        if event == 'start' and s == 'queued':\n            self.attempts += 1\n            self.state = 'running'\n        elif event == 'succeed' and s == 'running':\n            self.state = 'succeeded'\n        elif event == 'fail' and s == 'running':\n            self.state = 'failed' if self.attempts >= self.max_attempts else 'queued'\n        elif event == 'expire' and s in ('succeeded', 'failed'):\n            self.state = 'expired'\n        else:\n            raise ValueError(f'illegal transition: {s} + {event}')\n        return self.state\n",
                     "explain_md": "Encoding the lifecycle as explicit transitions turns duplicate deliveries into loud errors instead of double work: a second `start` on a running job is rejected, which is exactly the guard your worker needs. Validate before mutating so a rejected event leaves the job untouched, and count attempts on `start` so the retry budget matches Celery's `max_retries` idea."},
                    {"id": "d36-h4", "type": "mcq", "topic": "mission",
                     "prompt_md": "A security review finds `GET /api/exports/{id}/files/{format}` implemented as `export = db.get(Export, id)` followed by `FileResponse(...)`. Export ids are UUIDs. What is the risk and the fix?",
                     "options": ["No risk - UUIDs cannot be guessed", "Broken object-level authorization: any logged-in user holding an id (shared link, logs, browser history) downloads someone else's pack; query by id AND user_id and return 404 otherwise", "The risk is only CSRF; add a CSRF token", "Switch to integer ids so they are easier to validate"], "answer": 1,
                     "explain_md": "Unguessable ids reduce discovery but are not authorization - ids leak through logs, screenshots and referrers. This is OWASP API1 (BOLA/IDOR). Filter every lookup by the owner and answer 404 so you do not even confirm the export exists. Day 41 adds a test that proves it."},
                ],
            },
        ],
    },
})
