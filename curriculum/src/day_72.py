"""Day 72 - Architecture & advanced TypeScript."""
from _build import md, write_day

write_day({
    "day": 72,
    "week": 11,
    "phase": 5,
    "kind": "learn",
    "title": "Architecture & advanced TypeScript",
    "tagline": "Good architecture makes the next change cheap - good types make the next bug impossible to write.",
    "summary_md": md("""
        StackScout has four entry points - the REST API, Celery tasks, the MCP server and the CLI - and they all
        need the same business rules. Today you pull those rules out of the routers into services behind
        repository interfaces, share one set of TypeScript types between the frontends, and learn the
        event-driven patterns (outbox, sagas) that system design rounds ask about.
        **Ship:** `backend/stackscout/services/` + `repositories/`, database-free service tests, and a
        `packages/types` package the Vite app imports.
    """),
    "minutes": {"learn": 60, "build": 90, "assess": 25},
    "lessons": [
        {
            "id": "clean-arch",
            "track": "python",
            "title": "Clean architecture in FastAPI",
            "minutes": 25,
            "why_md": md("""
                Fat routers - SQL, business rules and HTTP in one function - are the most common reason a startup
                codebase slows down: nothing can be reused by the worker or the MCP server, and every test needs a
                database. Interviewers ask "how do you structure a FastAPI app?" to see whether you know where logic
                belongs. Today's mission moves the jobs and saved-jobs logic into a service you can test in
                milliseconds.
            """),
            "body_md": md("""
                ### The layers (and the one rule)
                | Layer | Knows about | StackScout example |
                |---|---|---|
                | Router (API) | HTTP: paths, status codes, auth, DTOs | `api/routers/jobs.py` |
                | Service | use cases and business rules | `services/jobs.py` - "you cannot save a job that does not exist" |
                | Repository | persistence behind an interface | `repositories/jobs.py` - SQL lives only here |
                | Domain / DTOs | plain data | `JobRecord` dataclass, Pydantic `JobOut` |

                **Dependency rule:** inner layers never import outer ones. A service does not import FastAPI or a
                SQLAlchemy `Session`; it receives a repository. That is *dependency inversion*: both sides depend
                on an abstraction (a `Protocol`), and FastAPI's `Depends` performs the *injection*.

                ### Repository behind a Protocol
                ```python
                # backend/stackscout/repositories/jobs.py
                from dataclasses import dataclass
                from typing import Protocol

                @dataclass(frozen=True, slots=True)
                class JobRecord:                    # domain read model - NOT an ORM instance
                    id: str
                    title: str
                    company: str
                    skills: tuple[str, ...]

                class JobRepository(Protocol):
                    def get(self, job_id: str) -> JobRecord | None: ...
                    def list(self, *, skill: str | None, cursor: str | None,
                             limit: int) -> tuple[list[JobRecord], str | None]: ...

                class SqlJobRepository:             # satisfies the Protocol structurally - no inheritance
                    def __init__(self, session) -> None:
                        self.session = session
                    def get(self, job_id: str) -> JobRecord | None:
                        row = self.session.get(JobRow, job_id)       # your ORM model from day 18
                        return to_record(row) if row else None       # map INSIDE the session

                class InMemoryJobRepository:        # the test double - same behaviour, no database
                    def __init__(self, jobs: list[JobRecord]) -> None:
                        self._jobs = {j.id: j for j in jobs}
                    def get(self, job_id: str) -> JobRecord | None:
                        return self._jobs.get(job_id)
                ```

                ### Service + wiring
                ```python
                # backend/stackscout/services/jobs.py
                from stackscout.errors import JobNotFound

                class JobService:
                    def __init__(self, jobs: JobRepository, saved: SavedRepository) -> None:
                        self.jobs, self.saved = jobs, saved

                    def save(self, user_id: int, job_id: str) -> bool:
                        if self.jobs.get(job_id) is None:
                            raise JobNotFound(job_id)          # a business rule, not an HTTP detail
                        return self.saved.add(user_id, job_id) # True if newly saved

                # next to get_db (e.g. backend/stackscout/api/deps.py)
                def get_job_service(db: Annotated[Session, Depends(get_db)]) -> JobService:
                    return JobService(SqlJobRepository(db), SqlSavedRepository(db))

                # one place maps domain errors to HTTP
                @app.exception_handler(JobNotFound)
                async def job_not_found(request: Request, exc: JobNotFound) -> JSONResponse:
                    return JSONResponse(status_code=404, content={"detail": f"job {exc} not found"})
                ```
                The router shrinks to parsing input, calling `service.save(user.id, job_id)` and choosing a status
                code. The Celery task, the MCP tool and the CLI can now call the same service.

                ### Domain models vs DTOs
                ORM models describe tables (lazy relationships, sessions). DTOs (`JobOut`, Pydantic) describe the
                API contract. Domain records describe what the business logic needs. Small apps can merge the last
                two - do not add layers you cannot name a reason for.

                ### Testing seams
                - **Service tests** with in-memory repositories: no Docker, milliseconds, cover the rules.
                - **Repository tests** against real Postgres (your day-64 integration tests).
                - **Router tests** with `app.dependency_overrides[get_job_service] = lambda: JobService(...)`.
                `TestClient(app)` without `with` does not run the lifespan, so no DB connection is opened.

                ### Gotchas
                1. Returning ORM objects out of the session: touching a lazy relationship later raises
                   `DetachedInstanceError`. Map to records inside the repository.
                2. Who commits? Repositories `add`/`flush`; ONE unit of work per request commits (the `get_db`
                   dependency, or a `uow` object). Repositories that commit on their own persist half a use case.
                3. Anemic services that only forward calls - if there is no rule, the router may call the
                   repository directly.

                ### Interview angle
                "How do you structure a FastAPI service?" - routers for HTTP, services for rules, repositories for
                I/O, injected with `Depends`; then name the payoff: the same logic serves API, worker and MCP, and
                the rules are tested without a database.
            """),
            "key_points": [
                "Router = HTTP, service = business rules, repository = persistence",
                "Inner layers never import outer ones; depend on a Protocol, inject with Depends",
                "Map ORM rows to plain records inside the repository (no DetachedInstanceError)",
                "One unit of work commits per request; repositories never commit on their own",
                "Service tests use in-memory repositories; repository tests use real Postgres",
                "Domain errors (JobNotFound) are mapped to status codes in one exception handler",
            ],
            "resources": [
                {"title": "FastAPI - Bigger Applications - Multiple Files", "url": "https://fastapi.tiangolo.com/tutorial/bigger-applications/", "kind": "docs"},
                {"title": "FastAPI - Testing Dependencies with Overrides", "url": "https://fastapi.tiangolo.com/advanced/testing-dependencies/", "kind": "docs"},
                {"title": "Architecture Patterns with Python - Repository Pattern (free online)", "url": "https://www.cosmicpython.com/book/chapter_02_repository.html", "kind": "book"},
                {"title": "typing.Protocol - structural subtyping", "url": "https://docs.python.org/3/library/typing.html#typing.Protocol", "kind": "docs"},
            ],
            "videos": [
                {"title": "Refactor a Messy FastAPI App Into Clean Architecture", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=FXwBWS4qDAA", "minutes": 25, "watch": "Whole video - the same refactor you do today."},
                {"title": "Deep Dive Into the Repository Design Pattern in Python", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=9ymRLDfnDKg", "minutes": 12, "watch": "Whole video."},
                {"title": "Dependency INVERSION vs Dependency INJECTION in Python", "channel": "ArjanCodes", "url": "https://www.youtube.com/watch?v=2ejbLVkCndI", "minutes": 18, "watch": "Optional: if the two terms still blur together."},
            ],
            "practice_md": md("""
                Open `backend/stackscout/api/routers/jobs.py` and mark each line with H (HTTP), B (business rule)
                or P (persistence). Count them. Every B and P line is something the Celery worker or the MCP server
                cannot reuse today - that list is your refactor plan.
            """),
        },
        {
            "id": "advanced-ts",
            "track": "react",
            "title": "Advanced TypeScript",
            "minutes": 20,
            "why_md": md("""
                Startups pick TypeScript so a refactor breaks the build instead of production. That only works if
                types are precise: generics instead of `any`, unions instead of loose strings, and runtime
                validation where data enters. Today StackScout's frontends start sharing one set of types.
            """),
            "body_md": md("""
                ### Generics and constraints
                ```ts
                export function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
                  return new Map(items.map((item) => [item.id, item]));
                }
                const byId = indexById(jobs);                 // Map<string, Job> - T is inferred

                function pluck<T, K extends keyof T>(items: T[], key: K): T[K][] {
                  return items.map((item) => item[key]);
                }
                const companies = pluck(jobs, "company");     // string[]
                // pluck(jobs, "salary")                      // compile error: not a key of Job
                ```
                `extends` constrains what callers may pass; `keyof` and indexed access `T[K]` keep the result
                precise. If a function only works for one type, it does not need a generic.

                ### Utility types you will actually use
                ```ts
                type JobPatch = Partial<Pick<Job, "title" | "company">>;          // PATCH bodies
                type JobCardProps = Omit<Job, "text"> & { onSave?: (id: string) => void };
                type SkillCounts = Record<string, number>;
                type JobsResult = Awaited<ReturnType<typeof fetchJobs>>;          // resolved type of an async fn
                type Defined = NonNullable<string | null | undefined>;            // string
                ```
                `satisfies` checks a value against a type without widening it:
                ```ts
                const STATUS_LABEL = { queued: "Queued", running: "Running", done: "Done" } satisfies Record<TaskStatus, string>;
                ```

                ### Discriminated unions + exhaustiveness
                Your agent endpoint (day 46) streams three event shapes. Model them as one union with a literal
                `type` field and let the compiler check every branch:
                ```ts
                export type AgentEvent =
                  | { type: "tool_call"; name: string; args: Record<string, unknown> }
                  | { type: "tool_result"; name: string; result: unknown }
                  | { type: "text"; delta: string };

                export function assertNever(x: never): never {
                  throw new Error(`Unhandled variant: ${JSON.stringify(x)}`);
                }

                function describe(e: AgentEvent): string {
                  switch (e.type) {
                    case "tool_call": return `calling ${e.name}`;   // e is narrowed: args exists here
                    case "tool_result": return `${e.name} returned`;
                    case "text": return e.delta;
                    default: return assertNever(e);                // add a 4th variant -> compile error
                  }
                }
                ```

                ### zod inference and end-to-end types
                Types vanish at runtime: `const job = data as Job` compiles even when the API changed. Validate at
                the boundary and derive the type from the schema:
                ```ts
                import { z } from "zod";

                export const JobSchema = z.object({
                  id: z.string(),
                  title: z.string(),
                  company: z.string(),
                  skills: z.array(z.string()),
                });
                export type Job = z.infer<typeof JobSchema>;   // one source of truth

                const parsed = JobSchema.safeParse(await res.json());
                if (!parsed.success) throw new Error(`API contract broken: ${parsed.error.message}`);
                ```
                End to end: the backend's OpenAPI schema generates `schema.d.ts` (day 27); a type-level assertion
                breaks the build when the zod type and the generated type drift apart:
                ```ts
                type ApiJob = components["schemas"]["JobOut"];
                type AssertAssignable<T extends U, U> = true;
                export type JobMatchesApi = AssertAssignable<Job, ApiJob>;   // compile error on drift
                ```

                ### Sharing types across apps
                Put shared, dependency-free types in an **internal package** (`packages/types`) whose
                `package.json` exports the TypeScript source directly (`"exports": {".": "./src/index.ts"}`); the
                bundler compiles it like your own code. Both frontends install it with a `file:` dependency.

                ### Gotchas
                - `as` casts and `any` silence the compiler; prefer `unknown` plus narrowing or a zod parse.
                - With `verbatimModuleSyntax` (Vite's default), type-only imports need `import type { Job }`.
                - Prefer string-literal unions to `enum`; newer Vite templates enable `erasableSyntaxOnly`,
                  which rejects enums.

                ### Interview angle
                "How do you keep frontend and backend types in sync?" - generate from OpenAPI, validate at the
                boundary with zod, share a types package, and add a compile-time assertion that fails on drift.
            """),
            "key_points": [
                "Generics with `extends` constraints; `keyof` + `T[K]` keep results precise",
                "Partial, Pick, Omit, Record, ReturnType, Awaited cover most real needs",
                "Discriminated union + `assertNever` = the compiler checks every case",
                "Types disappear at runtime: parse API data with zod, `z.infer` the type",
                "Shared types live in a dependency-free internal package exporting TS source",
                "`satisfies` checks without widening; `import type` under verbatimModuleSyntax",
            ],
            "resources": [
                {"title": "TypeScript Handbook - Generics", "url": "https://www.typescriptlang.org/docs/handbook/2/generics.html", "kind": "docs"},
                {"title": "TypeScript Handbook - Utility Types", "url": "https://www.typescriptlang.org/docs/handbook/utility-types.html", "kind": "docs"},
                {"title": "TypeScript Handbook - Narrowing (discriminated unions)", "url": "https://www.typescriptlang.org/docs/handbook/2/narrowing.html", "kind": "docs"},
                {"title": "Zod documentation", "url": "https://zod.dev/", "kind": "docs"},
                {"title": "Turborepo - Internal packages", "url": "https://turborepo.dev/docs/core-concepts/internal-packages", "kind": "docs"},
            ],
            "videos": [
                {"title": "Generics: The most intimidating TypeScript feature", "channel": "Matt Pocock", "url": "https://www.youtube.com/watch?v=dLPgQRbVquo", "minutes": 18, "watch": "Whole video."},
                {"title": "This Is One Of My Favorite TypeScript Features", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=xsfdypZCLQ8", "minutes": 5, "watch": "Discriminated unions in five minutes."},
                {"title": "Zod Makes TypeScript Even Better", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=9UVPk0Ulm6U", "minutes": 7, "watch": "Whole video - runtime validation plus inferred types."},
            ],
            "practice_md": md("""
                Search the frontend for `as ` casts and `any` (`git grep -n " as \\| any" -- frontend/src`). Pick
                two: replace one cast with a zod `safeParse` and one `any` with `unknown` plus narrowing, and run
                `npx tsc -b` until it is clean.
            """),
        },
        {
            "id": "event-driven",
            "track": "stack",
            "title": "Event-driven architecture",
            "minutes": 15,
            "why_md": md("""
                StackScout is already event-driven in disguise: ingestion triggers enrichment, alerts, digests and
                the search index. System design interviews probe exactly the failure modes here - lost events,
                duplicates, ordering - and the outbox pattern is the expected answer to the most common one.
            """),
            "body_md": md("""
                ### Commands vs events
                - **Command** - "do this" (`SendAlert`, `ExportPack`): one handler, may be rejected, named imperatively.
                - **Event** - "this happened" (`JobIngested`, `JobMatched`): any number of subscribers, past tense,
                  cannot be rejected - it already happened.
                Events decouple producers from consumers (ingestion does not know alerts exist) and absorb load
                spikes, at the price of harder debugging and eventual consistency.

                ### The dual-write problem
                ```python
                session.commit()                              # 1. row saved
                enrich_job.delay(job.id)                      # 2. crash here -> event lost forever
                ```
                Swap the order and the consumer may read a row that was never committed. Two systems (Postgres and
                the broker) cannot be updated atomically.

                ### The transactional outbox
                Write the event into an `outbox` table **in the same transaction** as the business data, then let a
                relay publish it:
                ```python
                with SessionLocal.begin() as s:               # one transaction: both rows or neither
                    s.add(job)
                    s.add(OutboxEvent(topic="job.ingested", payload={"job_id": job.id}))

                @shared_task
                def relay_outbox(batch: int = 100) -> int:    # Celery beat, every few seconds
                    with SessionLocal.begin() as s:
                        rows = s.scalars(
                            select(OutboxEvent)
                            .where(OutboxEvent.published_at.is_(None))
                            .order_by(OutboxEvent.id)
                            .limit(batch)
                            .with_for_update(skip_locked=True)    # two relays never take the same rows
                        ).all()
                        for ev in rows:
                            publish(ev.topic, ev.payload, event_id=ev.id)
                            ev.published_at = datetime.now(UTC)
                        return len(rows)
                ```
                If the relay crashes after publishing but before its commit, the event is published again: the
                outbox gives **at-least-once** delivery. Change-data-capture tools (Debezium reading the Postgres
                WAL) are the heavyweight version of the same idea.

                ### Idempotent consumers
                Exactly-once delivery does not exist across networks; *effectively once* = at-least-once +
                idempotent handling:
                ```python
                def handle_job_ingested(event_id: int, payload: dict) -> None:
                    if not r.set(f"stackscout:v1:seen:{event_id}", 1, nx=True, ex=7 * 86400):
                        return                                # duplicate delivery - already handled
                    ...
                ```
                Or make the effect itself idempotent: an `UPSERT`, a unique constraint on
                `(rule_id, job_id)` for alerts, the content hash you added on day 31.

                ### Eventual consistency
                After ingestion the job exists, but its enrichment, alerts and embedding arrive seconds later. Design
                for it: show "processing" states (your SSE progress from day 34), read your own writes from the
                primary store, and order events per key (per `job_id`) rather than globally.

                ### Sagas (overview)
                A business transaction spanning several services or steps cannot use one DB transaction. A
                **saga** runs local steps and, on failure, runs **compensating** actions:
                `reserve export quota -> render files -> upload -> email link`; if upload fails, delete the files
                and release the quota. **Orchestration** = one coordinator (a Celery chain or workflow engine)
                calls each step; **choreography** = each service reacts to the previous step's event. Orchestration
                is easier to observe; choreography couples less.

                ### Interview angle
                "How do you make sure an alert is sent exactly once?" - you cannot guarantee exactly-once delivery;
                use an outbox for at-least-once publishing and an idempotency key (unique `(rule_id, job_id)`) so
                duplicates have no effect.
            """),
            "key_points": [
                "Command = do this (one handler); event = this happened (many subscribers)",
                "Dual write (DB + broker) can lose or invent events",
                "Outbox: write the event in the same transaction, relay it later - at-least-once",
                "`FOR UPDATE SKIP LOCKED` lets several relays share the outbox safely",
                "Effectively-once = at-least-once delivery + idempotent consumers",
                "Sagas replace distributed transactions with steps plus compensations",
            ],
            "resources": [
                {"title": "microservices.io - Pattern: Transactional outbox", "url": "https://microservices.io/patterns/data/transactional-outbox.html", "kind": "article"},
                {"title": "microservices.io - Pattern: Saga", "url": "https://microservices.io/patterns/data/saga.html", "kind": "article"},
                {"title": "Martin Fowler - What do you mean by \"Event-Driven\"?", "url": "https://martinfowler.com/articles/201701-event-driven.html", "kind": "article"},
                {"title": "Architecture Patterns with Python - Events and the Message Bus", "url": "https://www.cosmicpython.com/book/chapter_08_events_and_message_bus.html", "kind": "book"},
            ],
            "videos": [
                {"title": "Event-Driven Architecture: Explained in 7 Minutes!", "channel": "Alex Hyett", "url": "https://www.youtube.com/watch?v=gOuAqRaDdHA", "minutes": 7, "watch": "Whole video."},
                {"title": "What is the Transactional Outbox Pattern? | Designing Event-Driven Microservices", "channel": "Confluent, an IBM Company", "url": "https://www.youtube.com/watch?v=5YLpjPmsPCA", "minutes": 6, "watch": "Whole video."},
                {"title": "Saga Pattern | Distributed Transactions | Microservices", "channel": "ByteMonk", "url": "https://www.youtube.com/watch?v=d2z78guUR4g", "minutes": 17, "watch": "Orchestration vs choreography section."},
            ],
            "practice_md": md("""
                Find every place where StackScout commits to Postgres and then enqueues a Celery task or publishes
                to Redis (ingestion, alerts, exports). For each, write one line: what happens if the process dies
                between the two calls? Mark the one you would move to an outbox first and why.
            """),
        },
    ],
    "mission": {
        "title": "Service layer refactor",
        "goal_md": md("""
            Move the jobs and saved-jobs business logic out of the routers into a `JobService` that depends on
            repository Protocols, with SQL and in-memory implementations. Prove it with service tests that need
            no database. Then create `packages/types`, a dependency-free shared types package, and make the Vite
            frontend import it. Behaviour and API contracts stay exactly the same.
        """),
        "steps": [
            {"title": "Map the current flow", "detail_md": md("""
                Read `api/routers/jobs.py` and your saved-jobs routes (day 20). List every query and every rule
                (filtering, cursor pagination from day 27, "job must exist before saving"). Also note where the
                worker, the MCP server (day 53) or the CLI duplicate any of it - those call sites switch to the
                service later.
            """)},
            {"title": "Domain errors", "detail_md": md("""
                In `backend/stackscout/errors.py` (day 5) add:
                ```python
                class NotFound(StackScoutError): ...
                class JobNotFound(NotFound): ...
                ```
                Register one exception handler in `api/main.py` that maps `NotFound` to a 404 with the same
                `{"detail": ...}` shape your API already returns.
            """)},
            {"title": "Repositories: Protocols + SQL implementations", "detail_md": md("""
                Create `backend/stackscout/repositories/__init__.py` and `repositories/jobs.py` with
                `JobRecord`, `JobRepository`, `SavedRepository`, `SqlJobRepository` and `SqlSavedRepository`.
                Move the queries out of the routers **unchanged** - especially the cursor logic, whose stable sort
                key the infinite list depends on. Map rows to `JobRecord` inside the repository.
            """)},
            {"title": "In-memory implementations", "detail_md": md("""
                Add `InMemoryJobRepository(jobs)` and `InMemorySavedRepository()` with the same semantics: same
                sort order, same cursor meaning, case-insensitive skill filter. The tricky line is the cursor:
                ```python
                ordered = sorted(self._jobs.values(), key=sort_key)      # SAME key as the SQL ORDER BY
                start = next((i + 1 for i, j in enumerate(ordered) if cursor_of(j) == cursor), 0) if cursor else 0
                page = ordered[start:start + limit]
                ```
            """)},
            {"title": "JobService and the dependency", "detail_md": md("""
                `backend/stackscout/services/__init__.py` and `services/jobs.py`:
                ```python
                class JobService:
                    def __init__(self, jobs: JobRepository, saved: SavedRepository) -> None: ...
                    def list_jobs(self, *, skill: str | None = None, cursor: str | None = None,
                                  limit: int = 20) -> tuple[list[JobRecord], str | None]: ...
                    def get_job(self, job_id: str) -> JobRecord: ...           # raises JobNotFound
                    def save(self, user_id: int, job_id: str) -> bool: ...     # raises JobNotFound; True if new
                    def unsave(self, user_id: int, job_id: str) -> bool: ...   # True if something was removed
                    def saved_jobs(self, user_id: int) -> list[JobRecord]: ...
                ```
                Add `get_job_service` next to `get_db` and slim the routers down to: parse, call, return. Keep the
                status codes exactly as they are (day 20: POST 201, DELETE 204).
            """)},
            {"title": "Tests at the new seams", "detail_md": md("""
                `backend/tests/test_services.py` - at least five tests with in-memory repositories: skill filter,
                second page via cursor, `get_job` on a missing id raises `JobNotFound`, saving a missing job raises,
                saving twice is idempotent. Plus one router test with
                `app.dependency_overrides[get_job_service]` asserting a 404 - no database involved.
                Make sure your day-64 integration tests carry the `integration` marker (`pytestmark =
                pytest.mark.integration` at the top of those modules, marker registered in `pyproject.toml`), then:
                ```powershell
                python -m pytest -q tests/test_services.py
                python -m pytest -q -m "not integration"
                ```
            """)},
            {"title": "Create packages/types", "detail_md": md("""
                `packages/types/package.json`:
                ```json
                {
                  "name": "@stackscout/types",
                  "version": "1.0.0",
                  "private": true,
                  "type": "module",
                  "exports": { ".": "./src/index.ts" },
                  "types": "./src/index.ts"
                }
                ```
                `packages/types/src/index.ts` exports `Job`, `Page<T>` (`{ items: T[]; next_cursor: string | null }`),
                `MatchResult`, the `AgentEvent` union and `assertNever` - and imports nothing.
            """)},
            {"title": "Use it from the frontend", "detail_md": md("""
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npm install ../packages/types        # adds "@stackscout/types": "file:../packages/types"
                ```
                Replace the frontend's duplicated type declarations with `import type { Job, Page } from
                "@stackscout/types"` and use `assertNever` in the agent-event renderer (day 46). Then
                `npm run build`. If your compose file builds the frontend image with `context: ./frontend`, switch
                it to `context: .` with `dockerfile: frontend/Dockerfile` and copy the package before `npm ci`:
                ```dockerfile
                WORKDIR /app
                COPY packages/types ./packages/types
                COPY frontend/package.json frontend/package-lock.json ./frontend/
                WORKDIR /app/frontend
                RUN npm ci
                ```
                (BuildKit reads `frontend/Dockerfile.dockerignore` when the context is the repo root.)
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git add -A
                git commit -m "refactor(api): service + repository layers, shared TS types (day 72)"
                git push
                ```
                Check that CI is still green on GitHub.
            """)},
        ],
        "contracts_md": md("""
            **Backend**
            - `backend/stackscout/repositories/jobs.py`: `JobRecord` (frozen dataclass), `JobRepository` and
              `SavedRepository` (`typing.Protocol`), SQL implementations taking a session, and
              `InMemoryJobRepository(jobs: list[JobRecord])` / `InMemorySavedRepository()` with identical semantics.
            - `backend/stackscout/services/jobs.py`: `JobService(jobs, saved)` with `list_jobs(*, skill, cursor,
              limit) -> tuple[list[JobRecord], str | None]`, `get_job(job_id) -> JobRecord` (raises `JobNotFound`),
              `save(user_id, job_id) -> bool` (raises `JobNotFound`; `False` if it was already saved),
              `unsave(user_id, job_id) -> bool`, `saved_jobs(user_id) -> list[JobRecord]`.
            - `stackscout.errors`: `NotFound(StackScoutError)`, `JobNotFound(NotFound)`; one exception handler maps
              `NotFound` to 404.
            - Services import neither FastAPI nor SQLAlchemy. The jobs and saved routers contain no queries.
            - All existing endpoint shapes and status codes are unchanged.
            - `backend/tests/test_services.py` runs without a database; `python -m pytest -q -m "not integration"`
              passes in `backend/`.

            **Shared types**
            - `packages/types/package.json` named `@stackscout/types`, exporting `./src/index.ts`; no dependencies.
            - `packages/types/src/index.ts` exports `Job`, `Page<T>`, `MatchResult`, `AgentEvent` (union on `type`:
              `tool_call` | `tool_result` | `text`) and `assertNever(x: never): never`.
            - `frontend/package.json` depends on `@stackscout/types` (`file:../packages/types`); `npm run build`
              passes in `frontend/`.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "Services, repositories, tests and the types package exist", "required": True,
             "paths": ["backend/stackscout/services/__init__.py", "backend/stackscout/services/jobs.py",
                       "backend/stackscout/repositories/jobs.py", "backend/tests/test_services.py",
                       "packages/types/package.json", "packages/types/src/index.ts"]},
            {"id": "service-tests", "type": "command", "label": "Service tests pass without a database", "required": True,
             "cmd": "python -m pytest -q tests/test_services.py", "cwd": "backend"},
            {"id": "unit-suite", "type": "command", "label": "Unit test suite still green (integration excluded)", "required": True,
             "cmd": "python -m pytest -q -m \"not integration\"", "cwd": "backend"},
            {"id": "types-dep", "type": "grep", "label": "Frontend depends on @stackscout/types", "required": True,
             "path": "frontend/package.json", "pattern": "\"@stackscout/types\""},
            {"id": "never", "type": "grep", "label": "The types package exports assertNever", "required": True,
             "path": "packages/types/src/index.ts", "pattern": "export function assertNever"},
            {"id": "build", "type": "command", "label": "Frontend type-checks and builds with the shared types", "required": True,
             "cmd": "npm run build", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: layering and shared types", "required": True,
             "criteria": [
                 "The jobs and saved routers contain no SQLAlchemy queries; they call JobService and rely on one exception handler mapping NotFound to 404.",
                 "Services import neither FastAPI nor SQLAlchemy; they depend on repository Protocols that both the SQL and in-memory implementations satisfy, with identical cursor semantics.",
                 "test_services.py covers filtering, cursor paging, not-found, saving a missing job and idempotent saves - with no database or Docker.",
                 "packages/types has no dependencies; the frontend imports its types from it (no duplicated Job/Page declarations) and uses assertNever in an exhaustive switch over AgentEvent.",
                 "Endpoint shapes and status codes are unchanged, and the frontend still builds in CI and Docker (build context covers packages/types).",
             ]},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Make web/ import @stackscout/types too (Next.js may need transpilePackages: ['@stackscout/types'] and, with Turbopack, turbopack.root pointing at the repo root).",
            "Move the Celery ingestion task and the MCP search_jobs tool onto JobService so all entry points share one code path.",
            "Add an outbox table and a relay task for job.ingested events, with a test that a crash between commit and publish loses nothing.",
        ],
        "commit_message": "refactor(api): service + repository layers, shared TS types (day 72)",
        "demo_md": md("""
            ```text
            > python -m pytest -q tests/test_services.py
            ......                                                               [100%]
            6 passed in 0.12s          <- no Postgres, no Docker
            > npm run build
            vite v7.x building for production... done
            ```
            `git grep -n "select(" backend/stackscout/api/routers/jobs.py` returns nothing.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d72-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "In a layered FastAPI app, where should `JobNotFound` be turned into an HTTP 404?",
                     "options": ["Inside the repository", "Inside the service", "In the API layer (a router or an exception handler)", "In the ORM model"], "answer": 2,
                     "explain_md": "Status codes are an HTTP concern. The service raises a domain error so that the worker, MCP server and CLI can reuse it; the API layer maps it to 404, ideally in one exception handler."},
                    {"id": "d72-e2", "type": "mcq", "topic": "python",
                     "prompt_md": "How does a class satisfy a `typing.Protocol` such as `JobRepository`?",
                     "options": ["It must inherit from the Protocol", "It must be registered with the Protocol", "It just needs methods with matching signatures (structural typing)", "It must be a dataclass"], "answer": 2,
                     "explain_md": "Protocols are structural: any class with the right methods matches, without inheriting. That is why an in-memory fake can stand in for the SQL repository."},
                    {"id": "d72-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "Which utility type gives you `Job` **without** its `text` property?",
                     "options": ["Partial<Job>", "Pick<Job, \"text\">", "Omit<Job, \"text\">", "Exclude<Job, \"text\">"], "answer": 2,
                     "explain_md": "`Omit<T, K>` removes keys from an object type. `Pick` keeps only the listed keys; `Exclude` works on union members, not object properties; `Partial` makes everything optional."},
                    {"id": "d72-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "What does `z.infer<typeof JobSchema>` give you?",
                     "options": ["A runtime validator", "The TypeScript type of data that passed JobSchema", "A JSON Schema document", "An OpenAPI component"], "answer": 1,
                     "explain_md": "`z.infer` derives the static type from the runtime schema, so the validator and the type can never disagree. Validation itself happens with `parse`/`safeParse`."},
                    {"id": "d72-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "Which of these is an **event** (not a command)?",
                     "options": ["SendAlert", "ExportPack", "JobIngested", "RecomputeEmbeddings"], "answer": 2,
                     "explain_md": "Events state a fact in the past tense and can have many subscribers. Commands are imperative requests to one handler, which may reject them."},
                    {"id": "d72-e6", "type": "mcq", "topic": "stack",
                     "prompt_md": "Your code commits a job to Postgres and then calls `enrich_job.delay(job.id)`. Which pattern prevents losing the task if the process dies between the two lines?",
                     "options": ["Two-phase commit across Postgres and Redis", "The transactional outbox", "Retrying the commit", "Increasing the Celery visibility timeout"], "answer": 1,
                     "explain_md": "The outbox writes the event in the same DB transaction as the job, and a relay publishes it afterwards. Both rows commit or neither does, so nothing is lost; duplicates are handled by idempotent consumers."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d72-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        from typing import Protocol, runtime_checkable

                        @runtime_checkable
                        class Repo(Protocol):
                            def get(self, job_id: str): ...

                        class Mem:
                            def get(self, job_id): return None

                        class Broken:
                            def fetch(self, job_id): return None

                        print(isinstance(Mem(), Repo), isinstance(Broken(), Repo))
                        ```
                     """),
                     "answers": ["True False"],
                     "explain_md": "`@runtime_checkable` lets `isinstance` check that the methods exist (it does not check signatures). `Mem` has `get`, `Broken` does not."},
                    {"id": "d72-m2", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What does the TypeScript compiler say?

                        ```ts
                        type Job = { id: string; title: string; text: string; skills: string[] };
                        type Card = Omit<Job, "text"> & { saved: boolean };
                        const c: Card = { id: "1", title: "Dev", skills: [], saved: false, text: "x" };
                        ```
                     """),
                     "options": ["Nothing - it compiles", "Error: 'text' does not exist in type 'Card' (excess property check)", "Error: Omit cannot be combined with &", "It compiles, but text is removed at runtime"], "answer": 1,
                     "explain_md": "Object literals assigned to a typed variable get an excess-property check, and `Card` has no `text`. (Assigning an existing `Job` variable would compile - extra properties are only flagged on fresh literals.)"},
                    {"id": "d72-m3", "type": "mcq", "topic": "python",
                     "prompt_md": "After the refactor, `GET /api/saved` sometimes fails with `DetachedInstanceError` when the router reads `job.skills`. What is the cause?",
                     "options": ["The service returned ORM objects, and a lazy relationship was loaded after the session closed", "Pydantic cannot serialise lists", "The cursor is not stable", "FastAPI runs the dependency twice"], "answer": 0,
                     "explain_md": "An ORM instance outlives its session; touching an unloaded relationship then needs a session that no longer exists. Map rows to plain records inside the repository (or eager-load what you return)."},
                    {"id": "d72-m4", "type": "mcq", "topic": "stack",
                     "prompt_md": "The alert consumer receives the same `job.matched` event twice after a relay restart. Which fix makes the duplicate harmless?",
                     "options": ["Switch the broker to exactly-once delivery", "A unique constraint on (rule_id, job_id) for sent alerts (or a seen-event key), so the second handling is a no-op", "Lower the relay frequency", "Delete events from the outbox before publishing them"], "answer": 1,
                     "explain_md": "At-least-once delivery is the realistic guarantee; you get effectively-once behaviour by making the effect idempotent. Deleting before publishing risks losing events, which is worse."},
                    {"id": "d72-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "Which test needs **neither** Docker nor a database after today's refactor?",
                     "options": ["SqlJobRepository cursor test", "Alembic migration test", "JobService.save raising JobNotFound, using InMemoryJobRepository", "Playwright login -> save journey"], "answer": 2,
                     "explain_md": "Services depend on Protocols, so in-memory repositories can stand in. Repository and migration tests need a real database; e2e tests need the whole stack."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d72-h1", "type": "code", "lang": "python", "topic": "mission",
                     "prompt_md": md("""
                        Implement the in-memory repository's paging:

                        ```python
                        def page(jobs: list[dict], *, skill: str | None, cursor: str | None, limit: int) -> tuple[list[str], str | None]
                        ```
                        - `jobs` are dicts with `id` and `skills` (list of str);
                        - keep jobs having `skill` (case-insensitive) when `skill` is given;
                        - order by `id` ascending; `cursor` is the last id the client saw - return items **after** it;
                        - return `(ids_of_this_page, next_cursor)` where `next_cursor` is the last returned id if more
                          items remain, else `None`.

                        `page([{"id": "a", "skills": ["Go"]}, {"id": "b", "skills": []}], skill="go", cursor=None, limit=5)` -> `(["a"], None)`
                     """),
                     "starter": md("""
                        def page(jobs, *, skill, cursor, limit):
                            ids = sorted(j["id"] for j in jobs)
                            return ids[:limit], None
                     """),
                     "tests": [
                         {"name": "first page and cursor", "code": "jobs = [{'id': x, 'skills': ['py']} for x in 'cabde']\nassert page(jobs, skill=None, cursor=None, limit=2) == (['a', 'b'], 'b')"},
                         {"name": "second and last page", "code": "jobs = [{'id': x, 'skills': ['py']} for x in 'cabde']\nassert page(jobs, skill=None, cursor='b', limit=2) == (['c', 'd'], 'd')\nassert page(jobs, skill=None, cursor='d', limit=2) == (['e'], None)"},
                         {"name": "skill filter is case-insensitive", "code": "jobs = [{'id': 'a', 'skills': ['Go']}, {'id': 'b', 'skills': ['python']}, {'id': 'c', 'skills': ['go', 'sql']}]\nassert page(jobs, skill='GO', cursor=None, limit=5) == (['a', 'c'], None)"},
                         {"name": "exact fit has no next page", "code": "jobs = [{'id': x, 'skills': []} for x in 'ab']\nassert page(jobs, skill=None, cursor=None, limit=2) == (['a', 'b'], None)"},
                     ],
                     "solution": md("""
                        def page(jobs, *, skill, cursor, limit):
                            wanted = skill.lower() if skill else None
                            rows = [j for j in jobs
                                    if wanted is None or wanted in (s.lower() for s in j["skills"])]
                            rows.sort(key=lambda j: j["id"])
                            if cursor is not None:
                                rows = [j for j in rows if j["id"] > cursor]
                            chunk = rows[:limit]
                            more = len(rows) > limit
                            return [j["id"] for j in chunk], (chunk[-1]["id"] if more and chunk else None)
                     """),
                     "explain_md": "Filter, sort by the cursor key, take what comes after the cursor, and only emit a next cursor when items remain. Using `id > cursor` (a keyset condition) keeps pages stable even if earlier rows are deleted - the same reason the SQL version uses `WHERE id > :cursor`."},
                    {"id": "d72-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Validate untrusted JSON at the boundary - the job zod does for you, by hand. Write
                        `parseEvent(raw)` returning a valid `AgentEvent` object or `null`:
                        - `{ type: "tool_call", name: string, args: plain object }`
                        - `{ type: "tool_result", name: string, result: any value except undefined }`
                        - `{ type: "text", delta: string }`

                        Anything else (wrong `type`, missing or mistyped fields, arrays, `null`) returns `null`.
                        Return a NEW object with only the listed fields.
                     """),
                     "starter": md("""
                        function parseEvent(raw) {
                          return raw; // trusts whatever the server sent
                        }
                     """),
                     "tests": [
                         {"name": "valid tool_call keeps only known fields", "code": "assert.deepStrictEqual(parseEvent({ type: 'tool_call', name: 'search_jobs', args: { q: 'go' }, extra: 1 }), { type: 'tool_call', name: 'search_jobs', args: { q: 'go' } });"},
                         {"name": "valid text and tool_result", "code": "assert.deepStrictEqual(parseEvent({ type: 'text', delta: 'Hi' }), { type: 'text', delta: 'Hi' });\nassert.deepStrictEqual(parseEvent({ type: 'tool_result', name: 'get_job', result: null }), { type: 'tool_result', name: 'get_job', result: null });"},
                         {"name": "wrong field types are rejected", "code": "assert.strictEqual(parseEvent({ type: 'text', delta: 42 }), null);\nassert.strictEqual(parseEvent({ type: 'tool_call', name: 'x', args: [1, 2] }), null);\nassert.strictEqual(parseEvent({ type: 'tool_result', name: 'x' }), null);"},
                         {"name": "garbage is rejected", "code": "assert.strictEqual(parseEvent(null), null);\nassert.strictEqual(parseEvent([]), null);\nassert.strictEqual(parseEvent({ type: 'shell', cmd: 'rm' }), null);"},
                     ],
                     "solution": md("""
                        function isPlainObject(v) {
                          return typeof v === "object" && v !== null && !Array.isArray(v);
                        }

                        function parseEvent(raw) {
                          if (!isPlainObject(raw)) return null;
                          switch (raw.type) {
                            case "tool_call":
                              return typeof raw.name === "string" && isPlainObject(raw.args)
                                ? { type: "tool_call", name: raw.name, args: raw.args }
                                : null;
                            case "tool_result":
                              return typeof raw.name === "string" && raw.result !== undefined
                                ? { type: "tool_result", name: raw.name, result: raw.result }
                                : null;
                            case "text":
                              return typeof raw.delta === "string" ? { type: "text", delta: raw.delta } : null;
                            default:
                              return null;
                          }
                        }
                     """),
                     "explain_md": "Switch on the discriminant, check each field's runtime type, and rebuild the object so unknown fields never leak into your state. `typeof [] === 'object'` and `typeof null === 'object'` are the two traps. A zod `discriminatedUnion` does exactly this and gives you the type for free."},
                    {"id": "d72-h3", "type": "mcq", "topic": "python",
                     "prompt_md": "`JobService.apply_alert_rule()` calls `rules.add(rule)` and then `alerts.add(alert)`. Each SQL repository calls `session.commit()` itself. `alerts.add` raises a unique-constraint error. What is the state, and what is the fix?",
                     "options": ["Nothing is stored; SQLAlchemy rolls back both automatically", "The rule is stored without its alert (half a use case); commit once per unit of work instead of inside repositories", "Both are stored because the constraint is checked later", "The rule is stored, which is correct because repositories are independent"], "answer": 1,
                     "explain_md": "The first repository already committed, so the database holds a partial result. Repositories should add/flush; one unit of work (per request or per use case) commits at the end or rolls everything back."},
                    {"id": "d72-h4", "type": "mcq", "topic": "stack",
                     "prompt_md": "An outbox relay publishes event 812, then crashes before committing `published_at`. What happens next, and what must be true for that to be safe?",
                     "options": ["Event 812 is lost; add a second relay", "Event 812 is published again on the next run; consumers must be idempotent", "The broker deduplicates it automatically", "The transaction rollback also un-publishes the message"], "answer": 1,
                     "explain_md": "The row still has `published_at IS NULL`, so the next relay run publishes it again. The outbox guarantees at-least-once delivery; idempotent consumers (a seen-event key or a unique constraint on the effect) make duplicates harmless."},
                    {"id": "d72-h5", "type": "mcq", "topic": "stack",
                     "prompt_md": "An application-pack export runs: reserve export quota -> render files -> upload to storage -> email the link. The upload fails permanently. In a saga, what should happen?",
                     "options": ["Roll back one database transaction spanning all four steps", "Run compensations for completed steps: delete the rendered files and release the reserved quota, then mark the export failed", "Retry forever", "Send the email without a link"], "answer": 1,
                     "explain_md": "Steps across systems cannot share one transaction, so a saga undoes completed steps with compensating actions and records the failure. Retries belong before deciding a failure is permanent, not instead of compensation."},
                ],
            },
        ],
    },
})
