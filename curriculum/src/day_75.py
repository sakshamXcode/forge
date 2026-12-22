"""Day 75 - Designing LLM systems."""
from _build import md, write_day

write_day({
    "day": 75,
    "week": 11,
    "phase": 5,
    "kind": "learn",
    "title": "Designing LLM systems",
    "tagline": "The model is the easy part - retrieval, evals, cost and feedback are the system.",
    "summary_md": md("""
        AI startups hire engineers who can design the whole loop around a model: retrieval that scales, evals
        that run in production, costs that stay bounded, and UX that earns trust. You have built every piece of
        that in StackScout; today you learn to present it as a design, rehearse the classic "design an assistant
        with citations" interview, and close the loop in code.
        **Ship:** thumbs up/down on every answer, stored via `POST /api/feedback`, and turned into eval cases
        that your eval runner picks up automatically.
    """),
    "minutes": {"learn": 55, "build": 90, "assess": 25},
    "lessons": [
        {
            "id": "llm-design",
            "track": "python",
            "title": "LLM system design",
            "minutes": 25,
            "why_md": md("""
                "How would you build this AI feature for real users?" is now a standard round at AI startups, and
                the strong answers spend more time on retrieval, evals and cost than on the model name. At work you
                shipped a 4-stage pipeline and an LLM judge; StackScout has RAG with citations and a benchmark.
                Today you connect them into one production design and add the missing feedback loop.
            """),
            "body_md": md("""
                ### The request path of a production assistant
                ```text
                auth -> budget check -> cache lookup -> retrieve (hybrid) -> rerank -> assemble prompt (versioned)
                     -> route model -> generate (stream) -> verify citations -> respond -> log trace -> feedback
                ```
                Every arrow is a place to measure latency, cost and quality, so every request carries a trace id
                and logs `prompt_version`, `model`, retrieved ids, tokens, cost and latency (your `llm_calls` table
                from day 45).

                ### RAG at scale
                - **Chunk by structure** (a job post's sections), keep metadata - company, `posted_at`, source -
                  and filter on it before searching.
                - **Hybrid retrieval**: Postgres full-text search plus pgvector, fused with Reciprocal Rank Fusion:
                ```python
                def rrf(*rankings: list[str], k: int = 60) -> list[str]:
                    scores: dict[str, float] = {}
                    for ranking in rankings:
                        for rank, doc_id in enumerate(ranking, start=1):
                            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
                    return sorted(scores, key=lambda d: (-scores[d], d))

                rrf(["j3", "j1", "j7"], ["j1", "j9", "j3"])     # ['j1', 'j3', 'j9', 'j7']
                ```
                - **Rerank** the top ~50 down to ~8 (cross-encoder or a small LLM); only those reach the prompt.
                - **Freshness**: re-embed only changed content (your `content_hash`, day 31); store the embedding
                  model version and re-index in the background when you upgrade it.
                - **Scale knobs**: HNSW `ef_search` trades recall for latency; pgvector comfortably holds millions of
                  chunks on one box - shard or move to a dedicated vector store only when measurements say so.

                ### Evals in production, not just in CI
                | Loop | What | When |
                |---|---|---|
                | Offline | golden set (day 50) + feedback cases (today) | every prompt/model change; blocks merge |
                | Online | LLM judge on a 1-5% sample of real traces (day 51) | continuously, asynchronously |
                | Human | thumbs, edits, copies, reported answers | triaged weekly into new eval cases |
                The online loop finds failures your golden set never imagined; the feedback loop turns them into
                regression tests.

                ### Cost controls
                - Per-user daily token budget in Redis; refuse or degrade (cached or shorter answers) when exceeded.
                - `max_tokens` caps; trim chat history to the last few turns plus a running summary.
                - Route easy steps (classify, normalise) to small models; batch offline work through provider batch
                  APIs (around half price, results within 24 hours).
                ```python
                def charge(r, user_id: int, tokens: int, limit: int = 200_000) -> bool:
                    key = f"stackscout:v1:tokens:{user_id}:{date.today().isoformat()}"
                    used = r.incrby(key, tokens)               # atomic across API workers
                    if used == tokens:
                        r.expire(key, 2 * 86400)               # first write today: key cleans itself up
                    return used <= limit
                ```

                ### Caching and routing
                - **Exact cache**: key = hash(model, prompt version, normalised question, sorted retrieved ids).
                  Including the ids means new data invalidates the entry automatically.
                - **Semantic cache** (reuse an answer when a new question embeds within, say, 0.95 cosine): cheap,
                  but dangerous for questions with entities or filters - "React jobs in Bangalore" and "...in Berlin"
                  embed almost identically.
                - **Provider prompt caching**: put the stable prefix first (system prompt, tool definitions,
                  few-shot examples) and the variable part last. OpenAI caches long prompts automatically, Anthropic
                  uses explicit `cache_control` breakpoints, Gemini has implicit and explicit context caching;
                  cached input tokens are billed at a steep discount and return faster.
                - **Routing**: start with rules (task type, input length), keep the fallback chain from day 55, and
                  log which route served each request so evals can compare routes.

                ### Interview angle
                When asked to design an LLM feature, cover evals and cost before naming a model: "how we know it is
                good" and "what it costs per user" are what senior answers include and junior answers forget.
            """),
            "key_points": [
                "Trace every request: prompt version, model, retrieved ids, tokens, cost, latency",
                "Hybrid retrieval (full-text + vectors) fused with RRF, then rerank to a few chunks",
                "Evals run offline (CI gate), online (sampled judge) and from human feedback",
                "Budgets, max_tokens, history trimming, routing and batch APIs bound the cost",
                "Exact cache keys include retrieved ids; semantic caches misfire on entities",
                "Provider prompt caching rewards a stable prefix first, variable input last",
            ],
            "resources": [
                {"title": "Chip Huyen - Building A Generative AI Platform", "url": "https://huyenchip.com/2024/07/25/genai-platform.html", "kind": "article"},
                {"title": "Hamel Husain - Your AI Product Needs Evals", "url": "https://hamel.dev/blog/posts/evals/", "kind": "article"},
                {"title": "OpenAI - Prompt caching", "url": "https://developers.openai.com/api/docs/guides/prompt-caching", "kind": "docs"},
                {"title": "Anthropic - Prompt caching", "url": "https://platform.claude.com/docs/en/build-with-claude/prompt-caching", "kind": "docs"},
                {"title": "Gemini API - Context caching", "url": "https://ai.google.dev/gemini-api/docs/caching", "kind": "docs"},
            ],
            "videos": [
                {"title": "Building LLM Applications for Production // Chip Huyen // LLMs in Prod Conference", "channel": "AAIF Live", "url": "https://www.youtube.com/watch?v=spamOhG7BOA", "minutes": 35, "watch": "Whole talk - the classic overview; skim the parts on prompt ambiguity."},
                {"title": "AI Eval Concepts Explained in 15 Minutes", "channel": "Hamel Husain", "url": "https://www.youtube.com/watch?v=3rlYBCDK0K4", "minutes": 14, "watch": "Whole video."},
                {"title": "What is Prompt Caching? Optimize LLM Latency with AI Transformers", "channel": "IBM Technology", "url": "https://www.youtube.com/watch?v=u57EnkQaUTY", "minutes": 9, "watch": "Whole video."},
            ],
            "practice_md": md("""
                Draw StackScout's Ask path (day 48) as the request path above. Next to every arrow write the metric
                you already log and the one you do not. The empty slots are your next tickets - one of them you
                fill today with feedback.
            """),
        },
        {
            "id": "ai-ux",
            "track": "react",
            "title": "AI UX patterns",
            "minutes": 15,
            "why_md": md("""
                Users trust AI features that show their work, stream quickly and stay under their control. Feedback
                buttons are also your cheapest source of eval data - today's mission turns every thumbs-down into a
                regression test.
            """),
            "body_md": md("""
                ### Streaming
                Time-to-first-token matters more than total time: show a skeleton, then tokens as they arrive. A
                Stop button aborts the request (`AbortController`, day 44) and keeps the partial answer. Append
                tokens only to the last message and memoise earlier messages, or a long chat re-renders on every token.

                ### Citations
                Inline markers `[1]` link to sources; a hover/focus card shows title, quote and date; a sources list
                follows the answer. Claims without evidence are not rendered at all (day 48) - the UI is where
                "every claim cites a source" becomes visible.

                ### Feedback buttons
                ```tsx
                import { ThumbsDown, ThumbsUp } from "lucide-react";

                type Rating = "up" | "down";

                export function FeedbackButtons({ answerId, initial }: { answerId: string; initial?: Rating }) {
                  const [rating, setRating] = useState<Rating | undefined>(initial);
                  const [error, setError] = useState<string | null>(null);

                  async function vote(next: Rating) {
                    const previous = rating;
                    setRating(next);                                 // optimistic
                    setError(null);
                    try {
                      await sendFeedback({ answer_id: answerId, rating: next });
                    } catch {
                      setRating(previous);                           // roll back
                      setError("Could not save your feedback - try again.");
                    }
                  }

                  return (
                    <div role="group" aria-label="Rate this answer">
                      <button aria-pressed={rating === "up"} aria-label="Helpful" onClick={() => vote("up")}>
                        <ThumbsUp aria-hidden />
                      </button>
                      <button aria-pressed={rating === "down"} aria-label="Not helpful" onClick={() => vote("down")}>
                        <ThumbsDown aria-hidden />
                      </button>
                      {error && <p role="alert">{error}</p>}
                    </div>
                  );
                }
                ```
                After a thumbs-down, offer optional reason chips ("Wrong", "Not cited", "Outdated", "Unhelpful")
                and a short comment - never a mandatory modal, or nobody votes.

                ### Undo and control
                - AI output is a **draft**: editable, regenerable, copyable - never sent on the user's behalf
                  without a click (you will lean on this for outreach drafts on day 83).
                - Reversible agent actions get an Undo toast for a few seconds instead of a confirm dialog;
                  irreversible or external ones (send, post, delete) get an explicit confirmation.
                - Show what the AI did and with what: tool steps (day 46), sources, model, "data as of" date.
                - Let users steer: suggested follow-ups, scope chips ("remote only", "India"), "shorter".

                ### Accessibility while streaming
                Mark the answer `aria-busy="true"` while streaming and announce completion once through a polite
                live region ("Answer ready, 3 sources") - announcing every token makes a screen reader unusable.

                ### Interview angle
                "How would you make users trust an AI feature?" - visible sources, honest uncertainty, user control
                (edit, undo, stop) and a feedback loop that measurably improves the system.
            """),
            "key_points": [
                "Optimise time-to-first-token; Stop aborts and keeps the partial answer",
                "Citations: inline markers, hover cards, a sources list; uncited claims are not shown",
                "Feedback: optimistic, aria-pressed, changeable, optional reasons - never a mandatory form",
                "AI output is a draft: edit, regenerate, undo; confirm only irreversible actions",
                "Streaming a11y: aria-busy during, one polite announcement at the end",
            ],
            "resources": [
                {"title": "The Shape of AI - UX patterns for AI design", "url": "https://www.shapeof.ai/", "kind": "article"},
                {"title": "Google PAIR - People + AI Guidebook", "url": "https://pair.withgoogle.com/guidebook/", "kind": "article"},
                {"title": "MDN - aria-pressed", "url": "https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-pressed", "kind": "docs"},
                {"title": "MDN - AbortController", "url": "https://developer.mozilla.org/en-US/docs/Web/API/AbortController", "kind": "docs"},
            ],
            "videos": [
                {"title": "07 · Design Patterns For AI Interfaces in 2026 · Vitaly Friedman", "channel": "George Labs", "url": "https://www.youtube.com/watch?v=JU9z3RRzC_8", "minutes": 36, "watch": "First 20 minutes: trust, control and feedback patterns."},
                {"title": "Streaming OpenAI Responses | ReactJS + FastAPI", "channel": "Irtiza Hafiz", "url": "https://www.youtube.com/watch?v=i7GlWbAFDtY", "minutes": 10, "watch": "Compare with your day-44 streaming code."},
            ],
            "practice_md": md("""
                Open your Ask page and use it with the keyboard only, then with a screen reader (Windows Narrator,
                Ctrl + Win + Enter) while an answer streams. Write down the two worst moments - they are your UX
                fixes for today's mission.
            """),
        },
        {
            "id": "mock-assistant",
            "track": "stack",
            "title": "Mock interview: design an assistant with citations",
            "minutes": 15,
            "why_md": md("""
                "Design a ChatGPT-style assistant for X, with sources" is the system design question of 2026 at AI
                startups. You have built one; this script makes sure you can present it in 45 minutes - and do the
                maths out loud.
            """),
            "body_md": md("""
                ### The prompt
                "Design an assistant that answers questions about the tech job market. Every claim must cite a
                job posting. 10,000 daily active users." Run it as a timed mock: 45 minutes, talk out loud, draw
                on paper or Excalidraw.

                ### 0-5 min: requirements
                Functional: ask questions, follow-ups, citations per claim, feedback. Non-functional: time to first
                token under ~1.5 s, p95 complete answer under ~8 s, cost under ~$0.01 per answer, data at most 24 h
                old, never a citation that does not support its claim. Ask: which users, which languages, which
                sources, is personalisation in scope?

                ### 5-10 min: estimates (say the maths)
                - 10k DAU x 5 questions = 50k questions/day, about 0.6 QPS average, ~6 QPS at a 10x peak.
                - Prompt ~3,000 tokens (system + 8 chunks + question), answer ~400: ~170M tokens/day. Cost =
                  tokens x price - with example prices of $0.10 in / $0.40 out per million tokens that is roughly
                  $15 + $8 = ~$23/day. Say the formula; the prices change monthly.
                - Corpus: 200k postings x 3 chunks x 768 dims x 4 bytes = ~1.8 GB of vectors - one Postgres box.

                ### 10-25 min: architecture
                ```text
                ingest (Celery, nightly + hourly) : sources -> clean -> chunk -> embed -> Postgres (pgvector + full-text)
                query (FastAPI, SSE)              : user -> auth/budget -> cache -> hybrid retrieve -> rerank
                                                    -> prompt (versioned) -> model router -> stream
                                                    -> citation verifier -> client
                observability                     : traces -> online judge sample -> dashboards / alerts
                feedback                          : thumbs -> feedback table -> triage -> eval cases -> CI gate
                ```

                ### 25-35 min: deep dives (pick two, offer the rest)
                1. **Citation verification** - the model cites chunk ids plus a quote; the server checks the quote is
                   a verbatim substring of that chunk and drops unsupported sentences. Measure citation precision
                   (supported citations / all citations) offline and online.
                2. **Prompt injection** - postings are untrusted text ("ignore previous instructions..."). Delimit
                   them as data, give the generation step no side-effecting tools, validate output against a schema.
                3. **Evals** - golden set gate in CI, sampled LLM judge in production, feedback cases.
                4. **Failure handling** - provider timeout -> fallback model; empty retrieval -> say "no evidence"
                   instead of guessing.

                ### 35-45 min: trade-offs and scaling
                Long context vs RAG (cost, freshness, citations); semantic cache (cheap, risky with entities);
                pgvector vs a managed vector DB (operational simplicity until ~tens of millions of chunks); fine-tuning
                (rarely worth it before evals prove a gap). Finish with what you would build first and how you would
                know it works.

                ### How interviewers score it
                | Signal | Strong | Weak |
                |---|---|---|
                | Requirements | asks about quality bar, cost, freshness | jumps to "use GPT" |
                | Estimates | QPS, tokens, storage, cost, out loud | none |
                | Design | clear data flow, ingestion separate from query | one box labelled "LLM" |
                | Depth | verification, injection, evals in detail | buzzwords |
                | Trade-offs | names alternatives and when to switch | one "best" answer |

                ### Interview angle
                End every section with a decision and its reason ("pgvector, because one database is simpler to run
                until ~10M chunks"). Interviewers remember decisions, not diagrams.
            """),
            "key_points": [
                "Structure: requirements, estimates, architecture, two deep dives, trade-offs",
                "Do the maths aloud: QPS, tokens per day, cost formula, vector storage",
                "Separate ingestion from the query path; trace and evaluate both",
                "Deep dives that impress: citation verification, prompt injection, evals",
                "Close each part with a decision and its reason",
            ],
            "resources": [
                {"title": "Hello Interview - System design delivery framework", "url": "https://www.hellointerview.com/learn/system-design/in-a-hurry/delivery", "kind": "article"},
                {"title": "The System Design Primer", "url": "https://github.com/donnemartin/system-design-primer", "kind": "course"},
            ],
            "videos": [
                {"title": "AI Engineer System Design Interview: Design a RAG System", "channel": "DataInterview", "url": "https://www.youtube.com/watch?v=Gvqu0YXxlto", "minutes": 11, "watch": "Whole video, then do your own 45-minute run."},
                {"title": "How to Build a Scalable RAG System for AI Apps (Full Architecture)", "channel": "ByteMonk", "url": "https://www.youtube.com/watch?v=4KiiKQ9RVvA", "minutes": 16, "watch": "Ingestion vs query path."},
                {"title": "How to Answer Any System Design Interview (The Delivery Framework)", "channel": "Hello Interview", "url": "https://www.youtube.com/watch?v=FkLAEAcQXcc", "minutes": 14, "watch": "The framework you will reuse on day 77."},
            ],
            "practice_md": md("""
                Record yourself (phone or Windows Snipping Tool screen recording) answering the prompt for 20
                minutes: requirements, estimates and architecture only. Watch it back at 1.5x and note every place
                you said "basically" or skipped a number.
            """),
        },
    ],
    "mission": {
        "title": "Feedback -> eval dataset loop",
        "goal_md": md("""
            Give every answer an id, let users rate it with thumbs up/down, store the votes, and convert them into
            eval cases that your eval runner loads next to the golden set. After today a bad answer reported by a
            user becomes a regression test - the loop every AI product team wants and few build.
        """),
        "steps": [
            {"title": "Give every answer an id", "detail_md": md("""
                Add an `answers` table (Alembic): `id` (UUID string), `user_id`, `kind` (`ask` | `rag` | `agent`),
                `question`, `answer`, `citations` (JSONB), `model`, `prompt_version`, `created_at`. `/api/ask`,
                `/api/rag` and `/api/agent` store their answer and return `answer_id`; streaming endpoints send it
                in their final event (for example `event: done` with `data: {"answer_id": "..."}`).
            """)},
            {"title": "Store votes: POST /api/feedback", "detail_md": md("""
                `feedback` table: `answer_id`, `user_id`, `rating` (`up` | `down`), `reason`, `comment`,
                `created_at`, `updated_at`, unique `(answer_id, user_id)`. Pydantic body:
                ```python
                class FeedbackIn(BaseModel):
                    answer_id: str
                    rating: Literal["up", "down"]
                    reason: Literal["wrong", "not_cited", "outdated", "unhelpful"] | None = None
                    comment: str | None = Field(default=None, max_length=500)
                ```
                A user may only rate their own answers - answer missing or owned by someone else -> 404 (do not
                reveal that it exists). First vote -> 201, changed vote -> 200 (upsert).
            """)},
            {"title": "Pure conversion: votes -> eval cases", "detail_md": md("""
                `backend/stackscout/evals/feedback.py`:
                ```python
                def scrub_pii(text: str) -> str: ...            # emails -> [email], phone numbers -> [phone]
                def feedback_to_cases(rows: list[dict]) -> list[dict]: ...
                def load_cases(golden_path, feedback_path) -> list[dict]: ...
                ```
                `feedback_to_cases` keeps each answer's latest vote (by `updated_at`) and emits
                `{"id": "fb-<answer_id>", "source": "feedback", "label": "good" | "bad", "question", "answer",
                "citations", "reason", "comment"}` with text scrubbed, sorted by id. `load_cases` merges both JSONL
                files, tags golden rows `source: "golden"`, and lets the golden case win on an id clash.
            """)},
            {"title": "Export and run", "detail_md": md("""
                `python -m stackscout.evals.feedback` reads votes from the database and merges them into
                `feedback_cases.jsonl` next to your `golden.jsonl` (day 50), deduplicated by id. Point your RAG
                eval (day 51) at `load_cases(...)` and report metrics per `source`: "bad" cases pass when the
                current system's answer is faithful and cited (judge score >= 4), "good" cases must not regress.
            """)},
            {"title": "Tests", "detail_md": md("""
                `backend/tests/test_feedback.py`: route tests (201 then 200 on re-vote, 404 for someone else's
                answer, 422 for `rating: "meh"`), `scrub_pii`, `feedback_to_cases` (latest vote wins, sorted,
                scrubbed) and `load_cases` with two small files in `tmp_path`.
                ```powershell
                cd C:\\Users\\you\\StackScout\\backend
                python -m pytest -q tests/test_feedback.py
                ```
            """)},
            {"title": "FeedbackButtons in the UI", "detail_md": md("""
                `frontend/src/components/FeedbackButtons.tsx` (named export `FeedbackButtons`, props
                `{ answerId: string; initial?: "up" | "down" }`): two buttons with accessible names "Helpful" and
                "Not helpful" and `aria-pressed`, optimistic with rollback and an error message, optional reason
                chips after "Not helpful". Render it under every completed answer. Test it in
                `FeedbackButtons.test.tsx`: a click sets `aria-pressed="true"`, and a rejected request rolls back
                and shows the error.
            """)},
            {"title": "Document the loop", "detail_md": md("""
                In `docs/EVALS.md` add `## Feedback loop`: vote -> table -> export -> triage -> eval case -> CI gate,
                what is scrubbed, how duplicates are handled, and the per-source results of your first run.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git add -A
                git commit -m "feat(evals): answer feedback -> eval cases loop (day 75)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **Answers** - `/api/ask`, `/api/rag` and `/api/agent` responses include `answer_id` (streaming: in the
            final event); each answer is stored with question, answer, citations, model, prompt_version, user_id.

            **`POST /api/feedback`** (authenticated)
            - Body `{"answer_id": str, "rating": "up" | "down", "reason": "wrong" | "not_cited" | "outdated" | "unhelpful" | null, "comment": str | null}`
              (comment at most 500 characters).
            - 201 `{"answer_id", "rating"}` for a first vote; 200 when the same user changes their vote (one row per
              user and answer); 404 if the answer does not exist or belongs to another user; 422 on invalid input.

            **`backend/stackscout/evals/feedback.py`**
            - `scrub_pii(text: str) -> str` - email addresses become `[email]`, phone numbers `[phone]`.
            - `feedback_to_cases(rows: list[dict]) -> list[dict]` - pure and deterministic; latest vote per answer;
              cases `{"id": "fb-<answer_id>", "source": "feedback", "label": "good" | "bad", "question", "answer",
              "citations", "reason", "comment"}` with scrubbed text, sorted by `id`.
            - `load_cases(golden_path, feedback_path) -> list[dict]` - golden + feedback cases, golden rows tagged
              `source: "golden"`, unique ids (golden wins).
            - `python -m stackscout.evals.feedback` exports to `feedback_cases.jsonl` beside `golden.jsonl`.

            **Frontend** - `frontend/src/components/FeedbackButtons.tsx` exports `FeedbackButtons({ answerId, initial })`
            with "Helpful" / "Not helpful" buttons using `aria-pressed`, optimistic update and rollback; rendered
            under every completed answer.

            **Docs** - `docs/EVALS.md` has a `## Feedback loop` section.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Feedback module, tests and FeedbackButtons exist", "required": True,
             "paths": ["backend/stackscout/evals/feedback.py", "backend/tests/test_feedback.py",
                       "frontend/src/components/FeedbackButtons.tsx", "frontend/src/components/FeedbackButtons.test.tsx"]},
            {"id": "api-tests", "type": "command", "label": "Feedback API and conversion tests pass", "required": True,
             "cmd": "python -m pytest -q tests/test_feedback.py", "cwd": "backend"},
            {"id": "ui-tests", "type": "command", "label": "FeedbackButtons tests pass", "required": True,
             "cmd": "npx vitest run src/components/FeedbackButtons.test.tsx", "cwd": "frontend"},
            {"id": "evals-doc", "type": "grep", "label": "docs/EVALS.md documents the feedback loop", "required": True,
             "path": "docs/EVALS.md", "pattern": "^## Feedback loop"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: the feedback loop", "required": True,
             "criteria": [
                 "POST /api/feedback validates rating, reason and comment length, requires auth, returns 404 for answers the user does not own, and upserts (201 first vote, 200 change).",
                 "feedback_to_cases is pure and deterministic: latest vote per answer, sorted output, emails and phone numbers scrubbed before anything is written to the dataset.",
                 "The eval runner loads golden and feedback cases through load_cases and reports results per source; golden ids win on a clash.",
                 "FeedbackButtons uses aria-pressed and accessible names, updates optimistically, rolls back with a visible error, and its test covers the rollback.",
                 "Every answer kind (ask, rag, agent - streaming included) returns an answer_id that matches a stored answer row.",
             ]},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Admin triage page: list thumbs-down answers with reason chips, mark each 'added to evals' or 'won't fix'.",
            "Run the LLM judge automatically on every thumbs-down answer and store its score next to the vote.",
            "Track a weekly 'helpful rate' (up / all votes) on the ops dashboard from day 37.",
        ],
        "commit_message": "feat(evals): answer feedback -> eval cases loop (day 75)",
        "demo_md": md("""
            ```text
            > python -m stackscout.evals.feedback
            exported 3 new cases (2 bad, 1 good) -> evals/feedback_cases.jsonl (total 3)
            > python -m stackscout.evals.rag
            {"golden": {"n": 30, "faithfulness": 4.4}, "feedback": {"n": 3, "faithfulness": 3.7}}
            ```
            The feedback cases score lower than the golden set - which is exactly why they are worth keeping.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d75-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which exact-match cache key is safest for caching RAG answers?",
                     "options": ["The raw question text", "hash(model, prompt version, normalised question, sorted retrieved chunk ids)", "The user id", "hash(question) plus the current hour"], "answer": 1,
                     "explain_md": "Every input that changes the answer belongs in the key. Including the retrieved ids means new or changed data produces a new key automatically; the prompt version and model do the same for code changes."},
                    {"id": "d75-e2", "type": "mcq", "topic": "react",
                     "prompt_md": "Which ARIA attribute tells assistive technology that a thumbs-up toggle button is currently on?",
                     "options": ["aria-checked", "aria-pressed", "aria-selected", "aria-live"], "answer": 1,
                     "explain_md": "`aria-pressed` is the state for toggle buttons. `aria-checked` is for checkboxes and switches, `aria-selected` for options and tabs, `aria-live` for announcing changes."},
                    {"id": "d75-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "What does TTFT measure in an LLM feature?",
                     "options": ["Total tokens for the task", "Time to first token - how long until the user sees the answer start", "Tokens trimmed from the prompt", "Time to fine-tune"], "answer": 1,
                     "explain_md": "Time to first token drives perceived speed for streaming UIs. Total latency matters too, but users judge responsiveness mostly by when output starts."},
                    {"id": "d75-e4", "type": "mcq", "topic": "python",
                     "prompt_md": "To benefit from provider-side prompt caching, how should you order the prompt?",
                     "options": ["User question first, system prompt last", "Stable parts first (system prompt, tool definitions, few-shot examples), variable parts last", "Randomise the order every request", "Put retrieved chunks before the system prompt"], "answer": 1,
                     "explain_md": "Caches match on an identical prefix. Anything that changes per request must come after the stable part, or every request misses the cache."},
                    {"id": "d75-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "In a 45-minute system design interview, what should the first five minutes be spent on?",
                     "options": ["Choosing the model", "Clarifying requirements: users, scale, quality bar, cost, freshness", "Drawing the database schema", "Writing code"], "answer": 1,
                     "explain_md": "Requirements decide everything after them. Jumping to a model or schema before knowing scale, quality and cost constraints is the most common weak signal."},
                    {"id": "d75-e6", "type": "multi", "topic": "python",
                     "prompt_md": "Select all that apply: which of these bound the LLM cost per user?",
                     "options": ["A per-user daily token budget", "max_tokens caps on responses", "Routing classification to a smaller model", "Provider batch APIs for nightly enrichment", "Raising the temperature"], "answers": [0, 1, 2, 3],
                     "explain_md": "Budgets, caps, routing and batch pricing all reduce or bound spend. Temperature changes randomness, not cost."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d75-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import hashlib, json

                        def key(model, q, ids):
                            payload = json.dumps({"m": model, "q": " ".join(q.lower().split()), "ids": sorted(ids)}, sort_keys=True)
                            return hashlib.sha256(payload.encode()).hexdigest()[:8]

                        print(key("g", "Top  skills?", ["j2", "j1"]) == key("g", "top skills?", ["j1", "j2"]))
                        ```
                     """),
                     "answers": ["True"],
                     "explain_md": "The question is lowercased and whitespace-collapsed, the ids are sorted and the JSON keys are sorted, so both calls serialise to the same payload and the same hash. Normalising inputs is what makes an exact cache hit at all."},
                    {"id": "d75-m2", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        def rrf(*rankings, k=60):
                            scores = {}
                            for ranking in rankings:
                                for rank, doc in enumerate(ranking, start=1):
                                    scores[doc] = scores.get(doc, 0.0) + 1 / (k + rank)
                            return sorted(scores, key=lambda d: (-scores[d], d))

                        print(" ".join(rrf(["a", "b", "c"], ["c", "a", "d"])))
                        ```
                     """),
                     "answers": ["a c b d"],
                     "explain_md": "a: 1/61 + 1/62; c: 1/63 + 1/61 (slightly less, since 1/63 < 1/62); b: 1/62; d: 1/63. Documents found by both retrievers rise to the top - the point of reciprocal rank fusion."},
                    {"id": "d75-m3", "type": "mcq", "topic": "react",
                     "prompt_md": "The answer container has `aria-live=\"polite\"` and receives a token every 30 ms. Screen-reader users complain. What is the best fix?",
                     "options": ["Use aria-live=\"assertive\" instead", "Set aria-busy=\"true\" on the answer while streaming and announce completion once in a separate polite live region", "Remove all ARIA attributes", "Disable streaming for everyone"], "answer": 1,
                     "explain_md": "Announcing every token floods the screen reader. Mark the region busy while it changes and announce one summary when it is done; assertive would make it worse."},
                    {"id": "d75-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "10,000 daily users ask 5 questions each. About what average load is that?",
                     "options": ["~0.6 questions per second", "~6 questions per second", "~60 questions per second", "~600 questions per second"], "answer": 0,
                     "explain_md": "50,000 / 86,400 s is about 0.58 QPS. Then state a peak factor (5-10x gives ~3-6 QPS) - the shape of the maths matters more than the exact figure."},
                    {"id": "d75-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "With a semantic cache at 0.96 cosine similarity, \"React salaries in Berlin?\" returned the cached answer for \"React salaries in Bangalore?\". What is the right fix?",
                     "options": ["Lower the threshold to 0.90", "Only reuse answers when extracted entities and filters (city, role) match exactly - or use exact-match caching for such queries", "Cache for longer", "Add more examples to the prompt"], "answer": 1,
                     "explain_md": "Embeddings capture topic, not exact entities, so near-identical questions with different cities collide. Key the cache on the entities too, or do not semantically cache entity-specific questions."},
                    {"id": "d75-m6", "type": "output", "topic": "mission",
                     "prompt_md": md("""
                        Votes arrive in time order. What does this print?

                        ```python
                        votes = [("a1", "down"), ("a2", "up"), ("a1", "up")]
                        latest = {answer_id: rating for answer_id, rating in votes}
                        print(latest["a1"], len(latest))
                        ```
                     """),
                     "answers": ["up 2"],
                     "explain_md": "A dict comprehension keeps the LAST value written for a key, so a1's later \"up\" replaces \"down\"; there are two distinct answers. That is the \"latest vote wins\" rule in one line - valid only if the rows are sorted by time first."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d75-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Implement a per-user token budget with **reserve-then-reconcile** semantics (the in-memory
                        version of what you would build on Redis):

                        ```python
                        class TokenBudget:
                            def __init__(self, limit: int): ...
                            def reserve(self, user: str, estimate: int) -> bool: ...  # reserve only if used + reserved + estimate <= limit
                            def commit(self, user: str, estimate: int, actual: int) -> None: ...  # reservation -> actual usage
                            def release(self, user: str, estimate: int) -> None: ...  # call failed: drop the reservation
                            def remaining(self, user: str) -> int: ...  # limit - used - reserved, never below 0
                        ```
                        A failed `reserve` must not change anything. Actual usage may exceed the estimate.
                     """),
                     "starter": md("""
                        class TokenBudget:
                            def __init__(self, limit: int):
                                self.limit = limit

                            def reserve(self, user, estimate):
                                return True

                            def commit(self, user, estimate, actual):
                                pass

                            def release(self, user, estimate):
                                pass

                            def remaining(self, user):
                                return self.limit
                     """),
                     "tests": [
                         {"name": "reserve within the limit", "code": "b = TokenBudget(1000)\nassert b.reserve('u1', 300) is True\nassert b.remaining('u1') == 700"},
                         {"name": "reserve beyond the limit changes nothing", "code": "b = TokenBudget(1000)\nassert b.reserve('u1', 800)\nassert b.reserve('u1', 300) is False\nassert b.remaining('u1') == 200"},
                         {"name": "commit reconciles to actual", "code": "b = TokenBudget(1000)\nb.reserve('u1', 500)\nb.commit('u1', 500, 120)\nassert b.remaining('u1') == 880\nassert b.reserve('u1', 880) is True"},
                         {"name": "release frees the reservation", "code": "b = TokenBudget(1000)\nb.reserve('u1', 600)\nb.release('u1', 600)\nassert b.remaining('u1') == 1000"},
                         {"name": "users are isolated and remaining never negative", "code": "b = TokenBudget(1000)\nb.reserve('u1', 900)\nb.commit('u1', 900, 1500)\nassert b.remaining('u1') == 0\nassert b.remaining('u2') == 1000 and b.reserve('u2', 1000)"},
                     ],
                     "solution": md("""
                        from collections import defaultdict

                        class TokenBudget:
                            def __init__(self, limit: int):
                                self.limit = limit
                                self.used: dict[str, int] = defaultdict(int)
                                self.reserved: dict[str, int] = defaultdict(int)

                            def reserve(self, user: str, estimate: int) -> bool:
                                if self.used[user] + self.reserved[user] + estimate > self.limit:
                                    return False
                                self.reserved[user] += estimate
                                return True

                            def commit(self, user: str, estimate: int, actual: int) -> None:
                                self.reserved[user] = max(0, self.reserved[user] - estimate)
                                self.used[user] += actual

                            def release(self, user: str, estimate: int) -> None:
                                self.reserved[user] = max(0, self.reserved[user] - estimate)

                            def remaining(self, user: str) -> int:
                                return max(0, self.limit - self.used[user] - self.reserved[user])
                     """),
                     "explain_md": "Reserving before the call stops concurrent requests from all passing the check and overspending together; reconciling afterwards charges what was really used, and releasing on failure gives the tokens back. In production the counters live in Redis (INCRBY with a TTL) so every API worker shares them."},
                    {"id": "d75-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Parse Server-Sent Events text - what your streaming chat reads. Implement `parseSSE(text)`
                        returning `[{ event, data }]`:
                        - events are separated by a blank line (`"\\n\\n"`); an incomplete last event (no blank line
                          after it yet) is **not** returned;
                        - `event: name` sets the type (default `"message"`); each `data: x` line adds a data line;
                          several data lines are joined with `"\\n"`;
                        - lines starting with `:` are comments; one space after the colon is stripped;
                        - blocks without any data line are skipped.
                     """),
                     "starter": md("""
                        function parseSSE(text) {
                          return text.split("\\n\\n").map((block) => ({ event: "message", data: block.replace("data: ", "") }));
                        }
                     """),
                     "tests": [
                         {"name": "single message", "code": "assert.deepStrictEqual(parseSSE('data: hello\\n\\n'), [{ event: 'message', data: 'hello' }]);"},
                         {"name": "named event with two data lines", "code": "assert.deepStrictEqual(parseSSE('event: token\\ndata: a\\ndata: b\\n\\n'), [{ event: 'token', data: 'a\\nb' }]);"},
                         {"name": "comments and several events", "code": "assert.deepStrictEqual(parseSSE(': ping\\n\\ndata: 1\\n\\ndata: 2\\n\\n'), [{ event: 'message', data: '1' }, { event: 'message', data: '2' }]);"},
                         {"name": "incomplete trailing event is kept back", "code": "assert.deepStrictEqual(parseSSE('data: x\\n\\ndata: partial'), [{ event: 'message', data: 'x' }]);"},
                         {"name": "no space after colon", "code": "assert.deepStrictEqual(parseSSE('data:no-space\\n\\n'), [{ event: 'message', data: 'no-space' }]);"},
                     ],
                     "solution": md("""
                        function parseSSE(text) {
                          const events = [];
                          const blocks = text.split("\\n\\n");
                          blocks.pop();                                // incomplete (or empty) remainder
                          for (const block of blocks) {
                            let event = "message";
                            const data = [];
                            for (const line of block.split("\\n")) {
                              if (line === "" || line.startsWith(":")) continue;
                              const i = line.indexOf(":");
                              const field = i === -1 ? line : line.slice(0, i);
                              let value = i === -1 ? "" : line.slice(i + 1);
                              if (value.startsWith(" ")) value = value.slice(1);
                              if (field === "event") event = value;
                              else if (field === "data") data.push(value);
                            }
                            if (data.length) events.push({ event, data: data.join("\\n") });
                          }
                          return events;
                        }
                     """),
                     "explain_md": "Network chunks end anywhere, so whatever follows the last blank line must wait for the next chunk - real clients keep it in a buffer. Comments (`: ping`) are heartbeats that keep proxies from closing the connection. Splitting on the first colon only keeps colons inside the data intact."},
                    {"id": "d75-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "After Friday's prompt change, the online judge's faithfulness score on sampled production traffic dropped from 4.4 to 3.6. The offline golden set still passes. What is the most likely explanation and the best next step?",
                     "options": ["The judge is broken; ignore it", "The golden set does not represent production questions: roll back (or flag off) the prompt, add the failing production traces as eval cases, then fix and re-test", "Raise the model temperature", "Wait a week for the score to recover"], "answer": 1,
                     "explain_md": "Online and offline disagreeing means the offline set has blind spots. Mitigate first (rollback or flag), then turn the failures into regression cases so the CI gate would have caught this change."},
                    {"id": "d75-h4", "type": "mcq", "topic": "python",
                     "prompt_md": "Cost per answer doubled after you started sending the full conversation history with every request. Which change cuts cost most while keeping follow-up quality?",
                     "options": ["Drop history entirely", "Send the last few turns plus a short running summary, with the stable system prompt first so provider prompt caching applies", "Switch every request to the largest model", "Increase max_tokens"], "answer": 1,
                     "explain_md": "History grows without bound; a window plus a summary keeps the context that matters at a fraction of the tokens, and a stable prefix lets cached input tokens be billed at a discount. Dropping history breaks follow-ups."},
                    {"id": "d75-h5", "type": "mcq", "topic": "react",
                     "prompt_md": "A thumbs-down opens a modal requiring a 50-character explanation before the vote is saved. Only 2% of answers get any feedback. What is the best change?",
                     "options": ["Make the explanation 100 characters for better data", "Save the vote immediately (optimistic), then offer optional reason chips and a short comment inline", "Remove feedback buttons", "Ask for feedback by email"], "answer": 1,
                     "explain_md": "Friction kills feedback volume. Record the cheap signal at once and make the expensive one optional; reason chips give structured data with one click."},
                ],
            },
        ],
    },
})
