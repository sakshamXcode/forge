"""Day 34 - Live updates with SSE."""
from _build import md, write_day

write_day({
    "day": 34,
    "week": 5,
    "phase": 3,
    "kind": "learn",
    "title": "Live updates with SSE",
    "tagline": "Stop asking 'are we there yet?' - let the server tell you.",
    "summary_md": md("""
        Polling every second works, but it wastes requests and still lags. Today the Celery worker publishes every
        progress tick to Redis pub/sub, a FastAPI endpoint streams it as Server-Sent Events, and React renders it live.
        You learn the SSE wire format, FastAPI's streaming options, disconnect handling, EventSource in React and when
        SSE beats WebSockets.
        **Ship:** `stackscout/events.py`, `GET /api/ingest/{task_id}/events` (`text/event-stream`), a
        `useIngestEvents` hook and a progress panel that updates without polling.
    """),
    "minutes": {"learn": 65, "build": 90, "assess": 20},
    "lessons": [
        {
            "id": "py",
            "track": "python",
            "title": "Server-Sent Events in FastAPI",
            "minutes": 25,
            "why_md": md("""
                Every AI product streams: ChatGPT-style token output, job progress, live dashboards. SSE is the simplest
                way to push from server to browser - plain HTTP, one long response, automatic reconnects. Today's
                endpoint turns Redis pub/sub messages from the worker into an SSE stream the progress panel consumes.
            """),
            "body_md": md("""
                ### 1. The wire format
                An SSE response is `Content-Type: text/event-stream`, UTF-8 text that never "finishes" until the
                server closes it. Each event is a block of `field: value` lines **terminated by a blank line**:
                ```text
                : this is a comment (ignored by clients) - used as a heartbeat

                event: progress
                id: 7
                data: {"state":"PROGRESS","done":3,"total":10}

                retry: 5000
                data: first line
                data: second line

                ```
                | Field | Meaning |
                |---|---|
                | `data:` | payload; several `data:` lines are joined with `\\n` |
                | `event:` | event name; default is `message` |
                | `id:` | the browser remembers it and sends `Last-Event-ID` when it reconnects |
                | `retry:` | reconnect delay in milliseconds |
                | `: text` | comment - keeps idle connections alive |

                ### 2. Streaming by hand with StreamingResponse
                An async generator plus `StreamingResponse` works on every FastAPI version and shows exactly what goes
                over the wire:
                ```python
                import asyncio, json
                from fastapi import FastAPI
                from fastapi.responses import StreamingResponse

                app = FastAPI()

                def format_sse(data: dict, event: str | None = None) -> str:
                    head = f"event: {event}\\n" if event is not None else ""
                    return head + "data: " + json.dumps(data, separators=(",", ":")) + "\\n\\n"

                @app.get("/api/clock")
                async def clock() -> StreamingResponse:
                    async def gen():
                        for i in range(5):
                            yield format_sse({"tick": i}, event="tick")
                            await asyncio.sleep(1)
                        yield format_sse({"state": "SUCCESS"}, event="done")
                    return StreamingResponse(
                        gen(),
                        media_type="text/event-stream",
                        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
                    )
                ```
                `curl -N http://localhost:8000/api/clock` prints the blocks one per second (`-N` disables curl's own
                buffering).

                ### 3. FastAPI's native SSE (FastAPI >= 0.135)
                Check `pip show fastapi`. Recent versions ship `fastapi.sse`: the path operation itself yields and
                FastAPI does the encoding, sets `Cache-Control: no-cache` and `X-Accel-Buffering: no`, and sends a
                `: ping` comment every 15 s when your generator is idle:
                ```python
                from collections.abc import AsyncIterable
                from typing import Annotated
                from fastapi import Header
                from fastapi.sse import EventSourceResponse, ServerSentEvent

                @app.get("/api/demo/events", response_class=EventSourceResponse)
                async def demo_events(
                    last_event_id: Annotated[int | None, Header()] = None,
                ) -> AsyncIterable[ServerSentEvent]:
                    start = 1 if last_event_id is None else last_event_id + 1   # resume after a reconnect
                    for i in range(start, 4):
                        yield ServerSentEvent(data={"step": i}, event="progress", id=str(i))
                    yield ServerSentEvent(data={"state": "SUCCESS"}, event="done")
                ```
                `data` is always JSON-encoded (even a plain string arrives quoted); use `raw_data=` for raw text.

                ### 4. Heartbeats and disconnects
                - Proxies and load balancers kill idle connections (nginx's default `proxy_read_timeout` is 60 s). Send a
                  comment line (`: ping\\n\\n`) every ~15 s.
                - With uvicorn, Starlette listens for the client's disconnect and **cancels** your generator:
                  `CancelledError` is raised at its current `await`. Put cleanup in `try/finally` - but any `await` inside
                  that `finally` is cancelled too, so shield it:
                ```python
                import anyio

                try:
                    ...                                   # subscribe, yield events
                finally:
                    with anyio.CancelScope(shield=True):  # let cleanup finish despite the cancellation
                        await pubsub.unsubscribe(channel)
                        await pubsub.aclose()
                ```
                - Loops that rarely `await` can check `await request.is_disconnected()` (inject `request: Request`).

                ### 5. Testing streams
                `TestClient` can stream: `with client.stream("GET", url) as r: body = "".join(r.iter_text())`. Make the
                generator **finite** in tests (a terminal event ends it), and unit-test async generators with
                `asyncio.run(...)` - no extra plugin needed.

                ### Gotchas
                - Forgetting the blank line: the browser buffers the event forever and nothing appears.
                - Using `if id:` instead of `if id is not None:` silently drops `id: 0`.
                - A response that is compressed or buffered by a proxy arrives all at once at the end. Starlette's
                  `GZipMiddleware` already skips `text/event-stream`; nginx and some CDNs need `X-Accel-Buffering: no` or
                  explicit config.

                ### Interview angle
                "How do you stream LLM tokens or job progress?" - SSE over HTTP, event format, heartbeats, reconnect
                with `Last-Event-ID`, cleaning up subscriptions on disconnect, and why it scales across replicas
                (pub/sub fan-out - see the stack lesson).
            """),
            "key_points": [
                "SSE = text/event-stream; each event is field lines ending with a blank line",
                "data (JSON), event (name), id (resume point), retry (ms), ': comment' (heartbeat)",
                "StreamingResponse + async generator works everywhere; fastapi.sse.EventSourceResponse in FastAPI >= 0.135",
                "Heartbeat every ~15 s so proxies keep the connection open",
                "On disconnect the generator is cancelled - shield async cleanup in finally",
                "Headers: Cache-Control: no-cache and X-Accel-Buffering: no",
            ],
            "resources": [
                {"title": "FastAPI - Server-Sent Events (SSE)", "url": "https://fastapi.tiangolo.com/tutorial/server-sent-events/", "kind": "docs"},
                {"title": "HTML Living Standard - Server-sent events", "url": "https://html.spec.whatwg.org/multipage/server-sent-events.html", "kind": "docs"},
                {"title": "Starlette - Responses (StreamingResponse)", "url": "https://www.starlette.dev/responses/", "kind": "docs"},
                {"title": "redis-py - asyncio examples (pub/sub)", "url": "https://redis.readthedocs.io/en/stable/examples/asyncio_examples.html", "kind": "docs"},
                {"title": "AnyIO - Cancellation and timeouts (shielding)", "url": "https://anyio.readthedocs.io/en/stable/cancellation.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "Server-Sent Events Crash Course", "channel": "Hussein Nasser", "url": "https://www.youtube.com/watch?v=4HlNv1qpZFY", "watch": "Whole video - the protocol, reconnects and the trade-offs, independent of language."},
                {"title": "Crash Course: Server-Sent Events (SSE) with Express.js & EventSource", "channel": "Coding With Adam", "url": "https://www.youtube.com/watch?v=ieUsuDsQY0o", "watch": "Watch the server part: same wire format as your FastAPI generator, just in Express."},
            ],
            "practice_md": md("""
                Paste the `/api/clock` example into a scratch FastAPI app, run it with uvicorn and watch it with
                `curl -N`. Then remove the trailing `\\n\\n` from `format_sse` and watch again - why does curl still show
                text while a browser `EventSource` would show nothing?
            """),
        },
        {
            "id": "react",
            "track": "react",
            "title": "Consuming streams in React",
            "minutes": 20,
            "why_md": md("""
                The browser already has an SSE client: `EventSource`. Wrapping it in a hook is a classic "effect that
                synchronises with an external system" - open on mount, close on unmount, append events to state without
                losing any. Today's `useIngestEvents` hook replaces day 30's polling in the ingest panel.
            """),
            "body_md": md("""
                ### 1. EventSource in five lines
                ```ts
                const es = new EventSource("/api/ingest/123/events");     // GET only, no custom headers
                es.onmessage = (e) => console.log("unnamed event", e.data);
                es.addEventListener("progress", (e) => console.log(JSON.parse(e.data)));
                es.addEventListener("done", () => es.close());
                // es.readyState: 0 CONNECTING, 1 OPEN, 2 CLOSED
                ```
                **Named events never reach `onmessage`.** If the server writes `event: progress`, only
                `addEventListener("progress", ...)` sees it.

                ### 2. Reconnects are automatic - which is a trap
                When the connection drops - or when the server *finishes* the response - the browser reconnects after a
                few seconds (or the `retry:` value) and sends `Last-Event-ID`. For a job that is finished that means
                replaying the stream forever. So:
                - the **client** calls `es.close()` when it receives the terminal event, and/or
                - the **server** answers `204 No Content`, which tells `EventSource` to stop reconnecting.

                `onerror` fires on every failed attempt; `readyState === EventSource.CLOSED` means the browser gave up.
                Careful: if your server also names an event `error`, it arrives at the same `error` listener as
                connection errors - a server event is a `MessageEvent` with `data`, a connection error is a plain `Event`.

                ### 3. A hook with cleanup
                ```ts
                import { useEffect, useState } from "react";

                export function useEventLog(url: string | null, eventName = "message") {
                  const [items, setItems] = useState<unknown[]>([]);
                  useEffect(() => {
                    if (!url) return;
                    const es = new EventSource(url);
                    const onEvent = (e: MessageEvent) =>
                      setItems((prev) => [...prev, JSON.parse(e.data)].slice(-200)); // functional update, capped
                    es.addEventListener(eventName, onEvent);
                    return () => es.close();          // unmount or url change: close the old stream
                  }, [url, eventName]);
                  return items;
                }
                ```
                Why the **functional update**: events arrive outside React's render cycle; `setItems([...items, x])`
                would capture the `items` from the render that created the listener and keep overwriting it.

                ### 4. StrictMode and duplicate connections
                In development React mounts, unmounts and re-mounts every component once. With a cleanup you see two
                requests in the Network tab and the first is cancelled immediately - correct. Without a cleanup you leak
                a connection per mount (and per navigation in production).

                ### 5. Auth: EventSource cannot send headers
                No `Authorization: Bearer ...`. Options, from best to worst:
                | Option | Notes |
                |---|---|
                | httpOnly session cookie | sent automatically (`new EventSource(url, { withCredentials: true })` cross-origin) |
                | short-lived signed token in the query string | expires in ~60 s; query strings end up in access logs |
                | `fetch()` + `ReadableStream` and parse SSE yourself | any method, any headers - what AI chat UIs do for POST streams |
                | unguessable id as a capability | acceptable for non-sensitive data such as progress counts |

                ### 6. Testing with a fake EventSource
                jsdom has no network, so stub the global:
                ```ts
                class FakeEventSource {
                  static CLOSED = 2;
                  static instances: FakeEventSource[] = [];
                  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
                  readyState = 1;
                  close = vi.fn(() => { this.readyState = 2; });
                  constructor(public url: string) { FakeEventSource.instances.push(this); }
                  addEventListener(type: string, cb: (e: MessageEvent) => void) { (this.listeners[type] ??= []).push(cb); }
                  emit(type: string, data: unknown) {
                    const e = new MessageEvent(type, { data: JSON.stringify(data) });
                    this.listeners[type]?.forEach((cb) => cb(e));
                  }
                }
                vi.stubGlobal("EventSource", FakeEventSource);   // undo with vi.unstubAllGlobals()
                ```
                Drive it with `renderHook`, wrap `emit` calls in `act(...)`, assert on `result.current`, and check that
                `unmount()` called `close`.

                ### Interview angle
                "Your SSE progress bar shows duplicates / never stops / leaks connections" - name the cause each time:
                missing functional update, no `close()` on the terminal event, no effect cleanup.
            """),
            "key_points": [
                "Named events need addEventListener(name); onmessage only gets unnamed events",
                "The browser auto-reconnects - close() on the terminal event (or server sends 204)",
                "Always return () => es.close() from the effect",
                "Append with functional updates and cap the list",
                "EventSource cannot send headers: cookie, short-lived token or fetch streaming",
                "Test with a FakeEventSource via vi.stubGlobal + renderHook + act",
            ],
            "resources": [
                {"title": "MDN - Using server-sent events", "url": "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events", "kind": "docs"},
                {"title": "MDN - EventSource", "url": "https://developer.mozilla.org/en-US/docs/Web/API/EventSource", "kind": "docs"},
                {"title": "react.dev - Synchronizing with Effects", "url": "https://react.dev/learn/synchronizing-with-effects", "kind": "docs"},
                {"title": "Vitest - vi.stubGlobal", "url": "https://vitest.dev/api/vi.html#vi-stubglobal", "kind": "docs"},
            ],
            "videos": [
                {"title": "Learn useEffect In 13 Minutes", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=0ZJgIjIuY7U", "watch": "Refresh the cleanup-function part - it is the whole trick of today's hook."},
                {"title": "React and NodeJS App | SSE and EventSource", "channel": "Coding with Kevin", "url": "https://www.youtube.com/watch?v=OGlLOeWVO-8", "watch": "The React side: EventSource inside useEffect and rendering incoming events."},
            ],
            "practice_md": md("""
                In the browser console on your running app: `const es = new EventSource("/api/clock")` (from the Python
                practice, proxied by Vite), add listeners for `tick` and `done`, and watch `es.readyState`. Do not call
                `close()` - what happens a few seconds after `done`?
            """),
        },
        {
            "id": "stack",
            "track": "stack",
            "title": "SSE vs WebSockets vs polling + Redis pub/sub",
            "minutes": 20,
            "why_md": md("""
                "Polling, SSE or WebSockets?" is one of the most common system-design follow-ups, and fan-out across
                several API servers is where junior designs break. StackScout's worker runs in a different process
                (and later on a different machine) from the API serving the browser - Redis pub/sub is the bridge.
            """),
            "body_md": md("""
                ### The options
                | | Short polling | Long polling | SSE | WebSockets |
                |---|---|---|---|---|
                | Direction | client asks | client asks, server holds | server -> client | both ways |
                | Transport | plain HTTP | plain HTTP | one long HTTP response | upgraded TCP connection |
                | Reconnect | n/a | manual | **automatic** + `Last-Event-ID` | manual |
                | Data | anything | anything | UTF-8 text | text + binary |
                | Proxies / auth | trivial | easy | easy (it is HTTP) | needs upgrade support; auth on handshake |
                | Good for | rare changes | legacy | progress, notifications, **LLM tokens** | chat, collaboration, games |

                Rules of thumb: server-to-client only -> SSE. Both directions at high frequency -> WebSockets. Updates every
                few minutes, or you need it working in an hour -> polling (day 30). LLM APIs stream tokens as SSE; because
                `EventSource` is GET-only, chat UIs `POST` with `fetch()` and read `response.body` as a stream.

                ### Things that bite in production
                - **Buffering**: a proxy that buffers responses delivers your "live" events in one burst at the end. nginx:
                  `proxy_buffering off;` or the response header `X-Accel-Buffering: no`.
                - **Idle timeouts**: load balancers close quiet connections (often 60 s) -> heartbeats.
                - **Connection limits**: over HTTP/1.1 a browser allows about 6 connections per origin - six open tabs with
                  SSE can starve every other request. HTTP/2 multiplexes streams over one connection.
                - **Each open stream holds server resources** - an async generator is cheap, a thread per client is not.
                  That is why SSE endpoints are `async def`.

                ### Fan-out with Redis pub/sub
                ```text
                Celery worker --PUBLISH ingest:<task_id>--> Redis --> every API replica subscribed to that channel
                                                                    --> the SSE generator of each connected browser
                ```
                An in-process `asyncio.Queue` would only reach browsers connected to the same API process; with three
                replicas behind a load balancer, two thirds of the clients would see nothing. Pub/sub delivers to every
                subscriber on every replica.

                ### Pub/sub is fire-and-forget: snapshot + subscribe first
                Redis does not store pub/sub messages. A browser that connects after the task finished would wait
                forever. The fix used in today's mission:
                1. the worker writes the latest event to a key **and** publishes it (one pipeline):
                ```python
                payload = json.dumps(event)
                pipe = r.pipeline(transaction=True)
                pipe.set(f"ingest:{task_id}:last", payload, ex=3600)
                pipe.publish(f"ingest:{task_id}", payload)
                pipe.execute()
                ```
                2. the SSE endpoint **subscribes first**, then reads the snapshot key, then forwards live messages:
                ```python
                pubsub = r.pubsub()
                await pubsub.subscribe(f"ingest:{task_id}")       # 1. subscribe
                last = await r.get(f"ingest:{task_id}:last")      # 2. snapshot (may already be terminal)
                # 3. loop: msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=15.0)
                ```
                Reverse the order and an event published between the `GET` and the `SUBSCRIBE` is lost - the classic
                "stuck at 90%" bug. With subscribe-first the worst case is a duplicate, which the UI can ignore.

                ### More pub/sub facts
                - Channels ignore the logical DB number (`/0`, `/1`): pub/sub is global to the instance.
                - Slow subscribers are disconnected when their output buffer overflows (default
                  `client-output-buffer-limit pubsub 32mb 8mb 60`).
                - Need replay (`Last-Event-ID` after a 30-second network blip)? Use a **Redis Stream** (`XADD`, then
                  `XREAD` from the last id) - pub/sub cannot replay.

                ### Interview angle
                Draw the diagram above, say "subscribe before reading state", explain heartbeats and proxy buffering, and
                name the upgrade path (Streams for replay, a dedicated pub/sub tier or a managed service at scale).
            """),
            "key_points": [
                "SSE for server->client push; WebSockets for two-way; polling for rare updates",
                "Proxies buffer and time out - X-Accel-Buffering: no + heartbeats",
                "HTTP/1.1 allows ~6 connections per origin; HTTP/2 multiplexes",
                "Redis pub/sub fans out to every API replica; in-process queues do not",
                "Pub/sub stores nothing: write a snapshot key, subscribe first, then read it",
                "Need replay? Redis Streams, not pub/sub",
            ],
            "resources": [
                {"title": "Redis docs - Pub/Sub", "url": "https://redis.io/docs/latest/develop/pubsub/", "kind": "docs"},
                {"title": "MDN - The WebSocket API", "url": "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API", "kind": "docs"},
                {"title": "nginx - proxy_buffering", "url": "https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_buffering", "kind": "docs"},
                {"title": "MDN - Using readable streams (fetch streaming)", "url": "https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams", "kind": "docs"},
            ],
            "videos": [
                {"title": "WebSockets vs Polling vs Server Sent Events", "channel": "Piyush Garg", "url": "https://www.youtube.com/watch?v=WS352jTTkPU", "watch": "Whole video - the comparison table, explained."},
                {"title": "Server-Sent Events vs WebSockets | System Design", "channel": "System Design School", "url": "https://www.youtube.com/watch?v=X_DdIXrmWOo", "watch": "The scaling and fan-out part - how you would say it in an interview."},
                {"title": "WebSockets in 100 Seconds & Beyond with Socket.io", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=1BfCnjr_Vjg", "watch": "First 2 minutes for the WebSocket handshake, so you can contrast it with SSE."},
            ],
            "practice_md": md("""
                Two terminals with `docker compose exec redis redis-cli`. In the first: `PUBLISH ingest:demo hello`
                (returns 0 - nobody listening). In the second: `SUBSCRIBE ingest:demo`. Publish again (returns 1). Now
                `SET ingest:demo:last done EX 60` and explain how a late subscriber would still learn the final state.
            """),
        },
    ],
    "mission": {
        "title": "Live ingestion progress",
        "goal_md": md("""
            Replace polling with push: the Celery `ingest_source` task publishes every progress tick and its final
            result to Redis, `GET /api/ingest/{task_id}/events` streams them as SSE (subscribe first, snapshot, heartbeats,
            clean disconnects), and the ingest panel renders them live through a `useIngestEvents` hook.
        """),
        "steps": [
            {"title": "An async Redis client", "detail_md": md("""
                `redis.asyncio` ships with redis-py - nothing new to install. Next to `get_redis()` in
                `backend/stackscout/cache.py` add:
                ```python
                import redis.asyncio as aioredis

                @lru_cache
                def get_async_redis() -> aioredis.Redis:
                    return aioredis.from_url(settings.redis_url, decode_responses=True)
                ```
                Async connections belong to the event loop that created them: fine under uvicorn (one loop); in tests
                always override this dependency with `fakeredis.FakeAsyncRedis(decode_responses=True)`.
            """)},
            {"title": "Pure helpers in backend/stackscout/events.py", "detail_md": md("""
                ```python
                TERMINAL = {"SUCCESS", "FAILURE", "REVOKED"}

                def channel_for(task_id: str) -> str: ...            # "ingest:<task_id>"
                def publish_progress(r: redis.Redis, task_id: str, event: dict, ttl: int = 3600) -> None: ...
                def format_sse(data: dict, event: str | None = None, id: str | None = None,
                               retry: int | None = None) -> str: ...
                def is_terminal(event: dict) -> bool: ...
                ```
                `publish_progress` = one `pipeline(transaction=True)` with `SET <channel>:last <json> EX ttl` and
                `PUBLISH <channel> <json>`. `format_sse` writes `event:`, `id:`, `retry:` (only when not `None`, in that
                order), then `data: ` + compact JSON (`separators=(",", ":")`), then a blank line.
            """)},
            {"title": "The stream: progress_stream()", "detail_md": md("""
                ```python
                async def progress_stream(r: aioredis.Redis, task_id: str,
                                          heartbeat: float = 15.0) -> AsyncIterator[str]:
                ```
                Pseudo-code: `pubsub = r.pubsub()`; `await pubsub.subscribe(channel)` **first**; then
                `raw = await r.get(snapshot_key)` and yield it (stop if terminal); then loop on
                `await pubsub.get_message(ignore_subscribe_messages=True, timeout=heartbeat)` - `None` means "quiet":
                yield `": ping\\n\\n"` once `heartbeat` seconds have passed since the last write. Map states to event
                names: SUCCESS -> `done`, FAILURE/REVOKED -> `error`, anything else -> `progress`. Return after a
                terminal event. Cleanup (`unsubscribe` + `aclose`) in `finally` inside `anyio.CancelScope(shield=True)`.
            """)},
            {"title": "Publish from the Celery task", "detail_md": md("""
                In `stackscout/tasks/ingest.py`, the `report(done, total)` callback from day 30 now does both:
                `self.update_state(state="PROGRESS", meta=...)` **and**
                `publish_progress(get_redis(), self.request.id, {"state": "PROGRESS", "done": done, "total": total})`.
                For the terminal event give the task a base class:
                ```python
                class ProgressTask(Task):
                    def on_success(self, retval, task_id, args, kwargs): ...   # publish {"state": "SUCCESS", "result": retval}
                    def on_failure(self, exc, task_id, args, kwargs, einfo): ... # publish {"state": "FAILURE", "error": str(exc)}

                @shared_task(bind=True, base=ProgressTask, name="stackscout.ingest_source", ...)
                ```
                Celery calls `on_retry` (not `on_failure`) while autoretries remain, so a retried network error does not
                end the stream. Restart your worker - on Windows:
                `celery -A stackscout.worker:celery_app worker --loglevel=INFO --pool=solo`.
            """)},
            {"title": "The endpoint", "detail_md": md("""
                In the router that owns `POST /api/ingest`:
                ```python
                @router.get("/ingest/{task_id}/events")
                async def ingest_events(task_id: uuid.UUID,
                                        r: Annotated[aioredis.Redis, Depends(get_async_redis)]) -> StreamingResponse:
                    ...  # StreamingResponse(progress_stream(r, str(task_id)), media_type="text/event-stream",
                         #                   headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
                ```
                Typing the path parameter as `uuid.UUID` rejects garbage ids with 422. `EventSource` cannot send your
                Bearer token, so this endpoint is unauthenticated: the task id is a random UUID and the payload is only
                counts. Write that decision in `docs/ARCHITECTURE.md` - day 41 revisits it. (Using FastAPI's
                `EventSourceResponse` instead is fine if the wire format stays the same.)
            """)},
            {"title": "Backend tests", "detail_md": md("""
                `backend/tests/test_events.py`, at least five tests:
                1. `format_sse({"done": 1, "total": 3}, event="progress", id="7")` equals the exact string from the contract;
                2. `publish_progress` sets the snapshot with a TTL and a subscribed fakeredis pubsub receives the message;
                3. `is_terminal` for SUCCESS/FAILURE vs PROGRESS;
                4. `progress_stream` over `fakeredis.FakeAsyncRedis` with a **terminal snapshot pre-set** yields exactly one
                   `event: done` block and stops (wrap the consumption in `asyncio.run(...)`);
                5. the endpoint via `client.stream("GET", ...)` with `dependency_overrides[get_async_redis]` returns
                   `text/event-stream` and contains `event: error` for a FAILURE snapshot.
                Note: fakeredis' async `get_message` ignores the timeout and returns `None` immediately, so do not write
                tests that wait for a heartbeat; pre-set snapshots (or publish while a task is awaiting) keep them fast.
            """)},
            {"title": "The React hook", "detail_md": md("""
                `frontend/src/hooks/useIngestEvents.ts`:
                ```ts
                export type IngestEvent = { state: string; done?: number; total?: number;
                                            result?: Record<string, unknown>; error?: string };
                export function useIngestEvents(taskId: string | null): {
                  events: IngestEvent[]; status: "idle" | "open" | "done" | "error"; last: IngestEvent | null;
                }
                ```
                One `useEffect` keyed on `taskId`: open `new EventSource(`/api/ingest/${taskId}/events`)`, listen to
                `progress`, `done` and `error` with `addEventListener`, append with functional updates, `close()` on
                `done`/`error` and in the cleanup. In the `error` listener, a server event has `data` - a bare connection
                error does not.
            """)},
            {"title": "Hook tests + switch the panel", "detail_md": md("""
                `frontend/src/hooks/useIngestEvents.test.ts` with the `FakeEventSource` from the React lesson: progress
                events append, `done` sets status and calls `close`, `unmount()` calls `close`, and a `null` task id opens
                nothing. Then make `IngestPanel` use `useIngestEvents` (progress bar from `last.done / last.total`) instead
                of `useTaskStatus`. Run `npx vitest run`.
            """)},
            {"title": "Watch it live, commit and push", "detail_md": md("""
                Start the API, the worker (`--pool=solo` on Windows) and the frontend; click **Run ingestion** and watch
                the panel move. In another terminal: `curl -N http://localhost:8000/api/ingest/<task_id>/events`.
                DevTools -> Network should show one `eventsource` request and no `/api/tasks/...` polling.
                ```bash
                git add -A
                git commit -m "feat(live): SSE ingestion progress via redis pub/sub (day 34)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`backend/stackscout/cache.py`** adds `get_async_redis() -> redis.asyncio.Redis` (one client per process from
            `settings.redis_url`, `decode_responses=True`; a FastAPI dependency that tests override).

            **`backend/stackscout/events.py`**
            - `channel_for(task_id: str) -> str` returns `"ingest:" + task_id`; the snapshot key is `channel_for(task_id) + ":last"`.
            - `publish_progress(r: redis.Redis, task_id: str, event: dict, ttl: int = 3600) -> None` - JSON-encodes `event`
              and, in one pipeline, `SET <snapshot key> <json> EX ttl` and `PUBLISH <channel> <json>`.
            - `format_sse(data: dict, event: str | None = None, id: str | None = None, retry: int | None = None) -> str` -
              lines `event: ...`, `id: ...`, `retry: ...` (each only when not `None`, in this order), then
              `data: ` + `json.dumps(data, separators=(",", ":"))`, then a blank line.
              `format_sse({"done": 1, "total": 3}, event="progress", id="7") == 'event: progress\\nid: 7\\ndata: {"done":1,"total":3}\\n\\n'`.
            - `is_terminal(event: dict) -> bool` - `event["state"]` in `{"SUCCESS", "FAILURE", "REVOKED"}`.
            - `async progress_stream(r: redis.asyncio.Redis, task_id: str, heartbeat: float = 15.0) -> AsyncIterator[str]` -
              subscribes to the channel **before** reading the snapshot, yields the snapshot (if any) and then every
              published event as `format_sse` blocks named `progress` (non-terminal), `done` (SUCCESS) or `error`
              (FAILURE/REVOKED); yields `": ping\\n\\n"` after `heartbeat` quiet seconds; returns after a terminal event;
              always unsubscribes and closes the pubsub.

            **Event payloads:** `{"state": "PROGRESS", "done": int, "total": int}`, `{"state": "SUCCESS", "result": {...}}`,
            `{"state": "FAILURE", "error": str}`. Celery's `ingest_source` publishes a PROGRESS event on every progress
            report and exactly one terminal event when it finishes; retries do not publish FAILURE.

            **API:** `GET /api/ingest/{task_id}/events` -> `200`, `Content-Type: text/event-stream`, headers
            `Cache-Control: no-cache` and `X-Accel-Buffering: no`; the stream ends after the terminal event.

            **Frontend:** `frontend/src/hooks/useIngestEvents.ts` exports `useIngestEvents(taskId: string | null)` returning
            `{ events, status: "idle" | "open" | "done" | "error", last }`; it opens `/api/ingest/<taskId>/events` with
            `EventSource`, listens to `progress`, `done` and `error`, and closes the stream on a terminal event and on
            unmount. `IngestPanel` uses it instead of polling.

            **Tests:** `backend/tests/test_events.py` (fakeredis, no running Redis) and
            `frontend/src/hooks/useIngestEvents.test.ts` (fake EventSource).
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "events.py, the hook and both test files exist", "required": True,
             "paths": ["backend/stackscout/events.py", "backend/tests/test_events.py",
                       "frontend/src/hooks/useIngestEvents.ts", "frontend/src/hooks/useIngestEvents.test.ts"]},
            {"id": "stream-fn", "type": "grep", "label": "events.py defines async progress_stream()", "required": True,
             "path": "backend/stackscout/events.py", "pattern": "async def progress_stream\\("},
            {"id": "publish", "type": "grep", "label": "events.py publishes to Redis pub/sub", "required": True,
             "path": "backend/stackscout/events.py", "pattern": "\\.publish\\("},
            {"id": "hook-listeners", "type": "grep", "label": "The hook listens to named events", "required": True,
             "path": "frontend/src/hooks/useIngestEvents.ts", "pattern": "addEventListener\\(\\s*[\"']done[\"']"},
            {"id": "hook-close", "type": "grep", "label": "The hook closes the EventSource", "required": True,
             "path": "frontend/src/hooks/useIngestEvents.ts", "pattern": "\\.close\\(\\)"},
            {"id": "tests", "type": "command", "label": "Your SSE/pub-sub tests pass (fakeredis)", "required": True,
             "cmd": "python -m pytest -q tests/test_events.py", "cwd": "backend"},
            {"id": "vitest", "type": "command", "label": "Frontend tests pass", "required": True,
             "cmd": "npx vitest run", "cwd": "frontend"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: live progress over SSE", "required": True,
             "criteria": [
                 "progress_stream subscribes to the channel before reading the snapshot key, stops after a terminal event, sends heartbeats when idle, and unsubscribes/closes the pubsub in a finally block that survives cancellation (shielded or equivalent).",
                 "publish_progress writes the snapshot (with a TTL) and publishes in one pipeline; the Celery task publishes PROGRESS on every report and exactly one terminal event (SUCCESS with result or FAILURE with error), and retries do not end the stream.",
                 "GET /api/ingest/{task_id}/events is an async endpoint returning text/event-stream with Cache-Control: no-cache and X-Accel-Buffering: no; the unauthenticated-endpoint decision is written down in docs/ARCHITECTURE.md.",
                 "useIngestEvents uses addEventListener for progress/done/error, appends with functional updates, closes the EventSource on terminal events and in the effect cleanup, and distinguishes a server error event (has data) from a connection error.",
                 "IngestPanel no longer polls /api/tasks while the stream works; tests cover format_sse exactness, publish+snapshot, a terminal snapshot ending the stream, the endpoint content type, and the hook's append/close/unmount behaviour.",
             ]},
            {"id": "live", "type": "manual", "label": "With the worker running (Windows: --pool=solo) a real ingestion updates the panel live; DevTools shows one eventsource request and no /api/tasks polling", "required": True},
            {"id": "curl", "type": "manual", "label": "curl -N on /api/ingest/<task_id>/events printed event:/data: blocks and ended after the done event", "required": True},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Fallback: if the stream errors before a terminal event, switch the panel back to day 30's polling hook.",
            "Give every event an increasing `id` and replay missed events after a reconnect from a Redis Stream (`XADD` in the worker, `XRANGE` from `Last-Event-ID` in the endpoint).",
            "Rewrite the endpoint with `fastapi.sse.EventSourceResponse` + `ServerSentEvent` and compare the wire output with your `format_sse`.",
            "Answer 204 No Content for unknown/expired task ids so EventSource stops reconnecting.",
        ],
        "commit_message": "feat(live): SSE ingestion progress via redis pub/sub (day 34)",
        "demo_md": md("""
            ```text
            > curl -N http://localhost:8000/api/ingest/2f1c9a7e-5b0d-4c1e-9a43-6f2d8e1b7c55/events
            event: progress
            data: {"state":"PROGRESS","done":50,"total":180}

            event: progress
            data: {"state":"PROGRESS","done":100,"total":180}

            : ping

            event: done
            data: {"state":"SUCCESS","result":{"sources":2,"fetched":180,"stored":163}}

            >
            ```
            The ingest panel's bar moves on every event, and the stream closes itself after `done`.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d34-e1", "type": "mcq", "topic": "python",
                     "prompt_md": "Which `Content-Type` must a Server-Sent Events response use?",
                     "options": ["application/json", "text/event-stream", "application/x-ndjson", "text/plain"], "answer": 1,
                     "explain_md": "`EventSource` only accepts `text/event-stream`; with any other type the browser fails the connection and does not reconnect. NDJSON is a different streaming format with no browser client built in."},
                    {"id": "d34-e2", "type": "mcq", "topic": "react",
                     "prompt_md": "The server sends `event: progress` followed by a `data:` line and a blank line. Which client code receives it?",
                     "options": ["es.onmessage = handler", "es.addEventListener('progress', handler)", "es.onopen = handler", "Both onmessage and addEventListener('progress')"], "answer": 1,
                     "explain_md": "Named events are dispatched only to listeners registered for that name. `onmessage` receives events without an `event:` field (name `message`) - a frequent reason for 'my stream works in curl but React shows nothing'."},
                    {"id": "d34-e3", "type": "mcq", "topic": "stack",
                     "prompt_md": "What happens to a message published on a Redis pub/sub channel that has no subscribers at that moment?",
                     "options": ["It is queued until someone subscribes", "It is dropped - PUBLISH returns 0", "It is written to the AOF and replayed", "Redis returns an error"], "answer": 1,
                     "explain_md": "Pub/sub is fire-and-forget: only currently connected subscribers get the message and `PUBLISH` returns how many received it. That is why the mission also stores a snapshot key. Durable delivery needs Streams or a queue."},
                    {"id": "d34-e4", "type": "fill", "topic": "python",
                     "prompt_md": "In the SSE wire format, what marks the end of one event so the browser dispatches it?",
                     "answers": ["blank line", "a blank line", "empty line", "an empty line", "\\n\\n", "two newlines"], "match": "ci",
                     "explain_md": "An event is a group of `field: value` lines ended by an empty line (`\\n\\n` after the last field). Until the blank line arrives, the browser keeps buffering."},
                    {"id": "d34-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "You need the browser to send chat messages *and* receive other users' messages instantly over one connection. Which fits best?",
                     "options": ["Short polling", "Server-Sent Events", "WebSockets", "A Redis Stream exposed directly to the browser"], "answer": 2,
                     "explain_md": "WebSockets are bidirectional on one upgraded connection. SSE is server-to-client only - you would need extra POST requests for sending, which is fine for progress bars but awkward for high-frequency two-way chat."},
                    {"id": "d34-e6", "type": "mcq", "topic": "python",
                     "prompt_md": "Which response header asks nginx not to buffer a streaming response?",
                     "options": ["Cache-Control: no-store", "Connection: keep-alive", "X-Accel-Buffering: no", "Transfer-Encoding: chunked"], "answer": 2,
                     "explain_md": "`X-Accel-Buffering: no` disables nginx's proxy buffering for that response (FastAPI's native SSE sets it for you). `Cache-Control` controls caching, not buffering; chunked encoding alone does not stop a proxy from collecting chunks."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d34-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        import json

                        def format_sse(data, event=None, id=None):
                            lines = []
                            if event:
                                lines.append(f"event: {event}")
                            if id:
                                lines.append(f"id: {id}")
                            lines.append("data: " + json.dumps(data, separators=(",", ":")))
                            return "\\n".join(lines) + "\\n\\n"

                        print(repr(format_sse({"done": 2}, event="progress", id=0)))
                        ```
                     """),
                     "answers": ["'event: progress\\ndata: {\"done\":2}\\n\\n'"],
                     "explain_md": "`id=0` is falsy, so `if id:` skips the id line - the browser never learns event 0's id and a reconnect resumes from the wrong place. Test optional parameters with `is not None`. `repr` shows the newlines as `\\n`."},
                    {"id": "d34-m2", "type": "mcq", "topic": "react",
                     "prompt_md": "In development the Network tab shows two `/events` requests when the panel mounts, and the first one is cancelled immediately. Your effect returns `() => es.close()`. What is going on?",
                     "options": ["A bug: the effect's dependency array is wrong", "StrictMode mounts, unmounts and remounts in development; the cleanup closed the first stream - expected", "The server rejected the first request", "EventSource always opens two connections"], "answer": 1,
                     "explain_md": "React's StrictMode double-invokes effects in development to surface missing cleanups. Seeing the first stream closed proves your cleanup works; without it you would have two live streams and duplicate events. Production mounts once."},
                    {"id": "d34-m3", "type": "mcq", "topic": "mission",
                     "prompt_md": "An early version of the SSE endpoint did `GET ingest:<id>:last` and *then* `SUBSCRIBE ingest:<id>`. Under load some progress panels hang at 90% forever. Why?",
                     "options": ["The snapshot TTL is too short", "The terminal event was published between the GET and the SUBSCRIBE, and pub/sub does not keep it", "SSE cannot send more than 90 events", "fakeredis behaves differently from Redis"], "answer": 1,
                     "explain_md": "Anything published in the gap between reading state and subscribing is lost forever. Subscribing first closes the gap: a message published meanwhile waits in the subscription, and the worst case becomes a harmless duplicate."},
                    {"id": "d34-m4", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        This mimics a `setState` called from event listeners. What does it print?

                        ```js
                        let events = [];
                        const setEvents = (u) => { events = typeof u === "function" ? u(events) : u; };

                        const snapshot = events;                 // captured when the listener was created
                        for (const e of [1, 2, 3]) setEvents([...snapshot, e]);
                        console.log(JSON.stringify(events));

                        for (const e of [4, 5]) setEvents((prev) => [...prev, e]);
                        console.log(JSON.stringify(events));
                        ```
                     """),
                     "answers": ["[3]\n[3,4,5]"],
                     "explain_md": "The first loop always spreads the same stale `snapshot` (an empty array), so each update overwrites the last and only `3` survives. Functional updates receive the latest value, so 4 and 5 are appended. Listeners created in an effect see the state from that render - use `setX(prev => ...)`."},
                    {"id": "d34-m5", "type": "mcq", "topic": "python",
                     "prompt_md": "Your stream's `finally:` block does `await pubsub.unsubscribe(ch)` then `await pubsub.aclose()`. Logging shows the unsubscribe line runs but `aclose()` never does when a browser tab closes. Why?",
                     "options": ["aclose() does not exist in redis-py", "The disconnect cancels the generator, and each await in finally is cancelled again unless the cleanup is shielded (anyio.CancelScope(shield=True))", "Starlette never runs finally blocks", "Redis refuses to unsubscribe a closed client"], "answer": 1,
                     "explain_md": "With uvicorn, Starlette cancels the streaming task when it sees `http.disconnect`. Inside a cancelled AnyIO scope every await is a cancellation point, so async cleanup is interrupted and connections leak. Shield the cleanup so it can finish."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d34-h1", "type": "code", "lang": "python", "topic": "python",
                     "prompt_md": md("""
                        Write `parse_sse(stream: str) -> list[dict]` - a mini SSE client for tests:
                        - lines are separated by `\\n` (also accept `\\r\\n`); a **blank line** dispatches the current event;
                        - lines starting with `:` are comments; for other lines split at the first `:` into field and value,
                          and remove **one** leading space from the value;
                        - `event` sets the name (default `"message"`), `data` lines are joined with `\\n`, `id` sets the id
                          (default `None`); other fields are ignored;
                        - an event with no `data` lines is not dispatched; an event without a final blank line is not dispatched.

                        Each event is `{"event": str, "data": str, "id": str | None}`.
                        `parse_sse('event: done\\ndata: {"ok":true}\\nid: 2\\n\\n')` ->
                        `[{"event": "done", "data": '{"ok":true}', "id": "2"}]`
                     """),
                     "starter": "def parse_sse(stream: str) -> list[dict]:\n    # your code here\n    return []\n",
                     "tests": [
                         {"name": "two events", "code": "assert parse_sse('event: progress\\ndata: {\"done\":1}\\n\\nevent: done\\ndata: {\"ok\":true}\\nid: 2\\n\\n') == [{'event': 'progress', 'data': '{\"done\":1}', 'id': None}, {'event': 'done', 'data': '{\"ok\":true}', 'id': '2'}]"},
                         {"name": "multi-line data, default name", "code": "assert parse_sse('data: line one\\ndata: line two\\n\\n') == [{'event': 'message', 'data': 'line one\\nline two', 'id': None}]"},
                         {"name": "comments and no space after colon", "code": "assert parse_sse(': ping\\n\\ndata:x\\n\\n') == [{'event': 'message', 'data': 'x', 'id': None}]"},
                         {"name": "unfinished event is not dispatched", "code": "assert parse_sse('data: a\\n\\ndata: b') == [{'event': 'message', 'data': 'a', 'id': None}]"},
                         {"name": "CRLF line endings", "code": "assert parse_sse('event: progress\\r\\ndata: 1\\r\\n\\r\\n') == [{'event': 'progress', 'data': '1', 'id': None}]"},
                     ],
                     "solution": "def parse_sse(stream: str) -> list[dict]:\n    events = []\n    name, data, event_id = None, [], None\n    for line in stream.replace('\\r\\n', '\\n').split('\\n'):\n        if line == '':\n            if data:\n                events.append({'event': name or 'message', 'data': '\\n'.join(data), 'id': event_id})\n            name, data, event_id = None, [], None\n            continue\n        if line.startswith(':'):\n            continue\n        field, _, value = line.partition(':')\n        if value.startswith(' '):\n            value = value[1:]\n        if field == 'event':\n            name = value\n        elif field == 'data':\n            data.append(value)\n        elif field == 'id':\n            event_id = value\n"
                                 "    return events\n",
                     "explain_md": "Accumulate fields until a blank line, then dispatch only if there was data. `partition(':')` splits at the first colon only (JSON payloads contain colons), and exactly one leading space is removed. Splitting on `\\n` leaves an unfinished trailing event in the buffer, which is never dispatched - exactly what a browser does with a half-received event."},
                    {"id": "d34-h2", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Write a pure reducer `nextState(state, msg)` for the progress panel.

                        `state = { status: "idle" | "running" | "done" | "error", done, total, error, lastId }`,
                        `msg = { type: "progress" | "done" | "error", data, id }` (`id` may be missing).

                        Rules, in order:
                        1. If `state.status` is `"done"` or `"error"`, return `state` unchanged (same object).
                        2. If `msg.id` is given and equals `state.lastId`, it is a replay - return `state` unchanged.
                        3. `progress`: if `data.done < state.done` it is stale - return `state` unchanged; otherwise return
                           status `"running"` with `done`/`total` from `data`.
                        4. `done`: status `"done"` and `done = state.total`. 5. `error`: status `"error"`, `error = data.error`.
                        6. Whenever a new state is returned and `msg.id` is given, set `lastId = msg.id`. Never mutate `state`.
                     """),
                     "starter": "function nextState(state, msg) {\n  // your code here\n  return state;\n}\n",
                     "tests": [
                         {"name": "happy path", "code": "let s = { status: 'idle', done: 0, total: 0, error: null, lastId: null };\ns = nextState(s, { type: 'progress', data: { done: 1, total: 3 }, id: '1' });\ns = nextState(s, { type: 'progress', data: { done: 2, total: 3 }, id: '2' });\ns = nextState(s, { type: 'done', data: { state: 'SUCCESS' }, id: '3' });\nassert.deepStrictEqual(s, { status: 'done', done: 3, total: 3, error: null, lastId: '3' });"},
                         {"name": "stale progress and replays are ignored", "code": "const s = { status: 'running', done: 2, total: 3, error: null, lastId: '2' };\nassert.strictEqual(nextState(s, { type: 'progress', data: { done: 1, total: 3 }, id: '9' }), s);\nassert.strictEqual(nextState(s, { type: 'progress', data: { done: 3, total: 3 }, id: '2' }), s);"},
                         {"name": "terminal states are sticky", "code": "const s = { status: 'error', done: 1, total: 3, error: 'boom', lastId: '4' };\nassert.strictEqual(nextState(s, { type: 'progress', data: { done: 2, total: 3 }, id: '5' }), s);"},
                         {"name": "error event and no mutation", "code": "const s = { status: 'running', done: 1, total: 3, error: null, lastId: '1' };\nconst before = JSON.stringify(s);\nconst out = nextState(s, { type: 'error', data: { error: 'feed down' } });\nassert.strictEqual(JSON.stringify(s), before);\nassert.deepStrictEqual(out, { status: 'error', done: 1, total: 3, error: 'feed down', lastId: '1' });"},
                     ],
                     "solution": "function nextState(state, msg) {\n  if (state.status === 'done' || state.status === 'error') return state;\n  const hasId = msg.id !== undefined && msg.id !== null;\n  if (hasId && msg.id === state.lastId) return state;\n  const lastId = hasId ? msg.id : state.lastId;\n  if (msg.type === 'progress') {\n    if (msg.data.done < state.done) return state;\n    return { ...state, status: 'running', done: msg.data.done, total: msg.data.total, lastId };\n  }\n  if (msg.type === 'done') return { ...state, status: 'done', done: state.total, lastId };\n  if (msg.type === 'error') return { ...state, status: 'error', error: msg.data.error, lastId };\n  return state;\n}\n",
                     "explain_md": "Order matters: terminal-state and replay checks come first so a reconnect that replays old events cannot move the bar backwards or resurrect a finished task. Returning the same object for ignored messages lets React skip re-rendering, and spreading `{ ...state }` keeps the reducer pure."},
                    {"id": "d34-h3", "type": "mcq", "topic": "stack",
                     "prompt_md": "In production behind nginx, the progress panel stays at 0% and then jumps straight to 100% when the task ends. Locally (no proxy) it is smooth. What is the most likely cause and fix?",
                     "options": ["Redis pub/sub is slower in production - switch to polling", "nginx buffers the proxied response; send X-Accel-Buffering: no (or proxy_buffering off for that location)", "The browser limits SSE to one event per second", "uvicorn needs more workers"], "answer": 1,
                     "explain_md": "A buffering proxy collects the response and flushes it when the buffer fills or the response ends - with small events that is the end. Disabling buffering for the SSE route restores streaming. More workers or polling do not address the proxy."},
                    {"id": "d34-h4", "type": "mcq", "topic": "stack",
                     "prompt_md": "To 'remove Redis', a teammate makes the worker POST progress to the API, which pushes it into an in-memory `asyncio.Queue` per task that the SSE endpoint reads. Production runs 3 API replicas behind a load balancer. What happens?",
                     "options": ["Works - the load balancer routes the POST to the right replica", "Roughly two thirds of panels get no events: the POST lands on one replica while browsers are connected to others", "Every client receives every event three times", "SSE requires sticky sessions, so it fails everywhere"], "answer": 1,
                     "explain_md": "In-process state is not shared between replicas. The update reaches whichever replica received the POST; browsers streaming from the other two see nothing. Pub/sub (or another shared broker) fans the event out to every replica - exactly why it is in the design."},
                ],
            },
        ],
    },
})
