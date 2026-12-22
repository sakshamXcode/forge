"""Day 73 - Polyglot: Java, C++ & RSC."""
from _build import md, write_day

write_day({
    "day": 73,
    "week": 11,
    "phase": 5,
    "kind": "learn",
    "title": "Polyglot: Java, C++ & RSC",
    "tagline": "Every language on your resume is a question waiting to be asked - answer it with code that passes the same tests.",
    "summary_md": md("""
        Your resume lists Java and C++, so expect "write this in Java" or "map vs unordered_map?". Today you
        refresh both by porting StackScout's matcher, learn React Server Components well enough to explain the
        server/client boundary and secure server actions, and drill pattern selection under time pressure.
        **Ship:** `frontend/src/lib/match.ts` (instant client-side scoring with Python-identical results) and a
        Java or C++ port in `polyglot/` that passes the same six cases.
    """),
    "minutes": {"learn": 60, "build": 75, "assess": 25},
    "lessons": [
        {
            "id": "java-cpp",
            "track": "career",
            "title": "Java & C++ refresher (resume defence)",
            "minutes": 25,
            "why_md": md("""
                Anything on your resume is fair game. Startups rarely need you to write Java or C++ on the job, but
                an interviewer who sees them listed may ask you to solve a problem in one, or ask how they differ
                from Python. Fluent, honest answers turn a risk into a strength; today's port is your proof.
            """),
            "body_md": md("""
                ### Java in ten minutes
                ```java
                import java.util.*;
                import java.util.stream.*;

                public class SkillStats {
                    record Posting(String company, List<String> skills) {}     // Java 16+: immutable data class

                    public static void main(String[] args) {
                        List<Posting> posts = List.of(
                            new Posting("Acme", List.of("python", "react")),
                            new Posting("Nimbus", List.of("python", "go")));
                        Map<String, Integer> counts = new HashMap<>();
                        for (Posting p : posts) {
                            for (String s : new HashSet<>(p.skills())) {     // count once per posting
                                counts.merge(s, 1, Integer::sum);
                            }
                        }
                        List<String> top = counts.entrySet().stream()
                            .sorted(Map.Entry.<String, Integer>comparingByValue().reversed()
                                    .thenComparing(Map.Entry.comparingByKey()))
                            .map(e -> e.getKey() + "=" + e.getValue())
                            .collect(Collectors.toList());
                        System.out.println(top);                            // [python=2, go=1, react=1]
                    }
                }
                ```
                Run a single file without `javac`: `java SkillStats.java` (JDK 11+). Your machine has a JDK
                (`java -version`); an LTS such as 21 or 25 is the safe default (`winget search Temurin`).
                Collections to know: `ArrayList`, `HashMap` / `TreeMap` (sorted), `HashSet`, `ArrayDeque` (stack
                and queue), `PriorityQueue` (min-heap). `List.of(...)` is immutable - `add` throws
                `UnsupportedOperationException`.

                Classic traps: `==` compares references, `.equals()` compares values (`"a" == new String("a")` is
                false); `Integer` caches -128..127, so `Integer a = 128, b = 128; a == b` is false; override
                `equals` and `hashCode` together (a `record` generates both); checked exceptions must be declared
                or caught.

                ### C++ in ten minutes
                ```cpp
                #include <algorithm>
                #include <iostream>
                #include <map>
                #include <string>
                #include <unordered_map>
                #include <unordered_set>
                #include <vector>

                struct Posting { std::string company; std::vector<std::string> skills; };

                std::unordered_map<std::string, int> countSkills(const std::vector<Posting>& posts) {
                    std::unordered_map<std::string, int> counts;            // const& above: no copy
                    for (const auto& p : posts) {
                        std::unordered_set<std::string> seen(p.skills.begin(), p.skills.end());
                        for (const auto& s : seen) counts[s]++;             // operator[] inserts 0 first
                    }
                    return counts;
                }

                int main() {
                    std::vector<Posting> posts = {{"Acme", {"python", "react"}}, {"Nimbus", {"python", "go"}}};
                    auto counts = countSkills(posts);
                    std::map<std::string, int> ordered(counts.begin(), counts.end());   // sorted by key
                    for (const auto& kv : ordered) std::cout << kv.first << '=' << kv.second << '\\n';
                }
                ```
                Compile: `g++ -std=c++14 -O2 -Wall skills.cpp -o skills.exe`. If `g++ --version` shows an old
                MinGW (6.x), stay on C++14 or install a current GCC (MSYS2 / WinLibs) for C++17/20.
                Know: `std::map`/`std::set` are balanced trees (sorted, O(log n), `lower_bound`);
                `std::unordered_map` is a hash table (O(1) average, no order). There is no garbage collector:
                RAII frees resources in destructors; use `std::unique_ptr`/`std::make_unique`, never raw
                `new`/`delete`. Pass big objects by `const&`.

                ### OOP across your three languages
                | | Python | Java | C++ |
                |---|---|---|---|
                | Memory | refcount + GC | tracing GC | RAII, smart pointers |
                | Interfaces | `Protocol`, ABCs, duck typing | `interface` | abstract class with pure `virtual` |
                | Generics | type hints only | erased at runtime | templates, compiled per type |
                | Polymorphism | every method | every non-final method | only `virtual` methods |
                | Errors | exceptions | checked + unchecked | exceptions (or error codes) |

                ### The rounding trap you will hit today
                Python's `round()` rounds exact ties to the even neighbour: `round(6.25, 1) == 6.2`. JavaScript's
                `(6.25).toFixed(1)` is `"6.3"`, `Math.round(2.5)` is 3; Java's `Math.round` rounds half up, but
                `new BigDecimal(x).setScale(1, RoundingMode.HALF_EVEN)` reproduces Python exactly; in C++,
                `std::nearbyint` rounds ties to even while `std::round` rounds away from zero. Ports break on
                exactly these lines - which is why today's six test cases include a tie.

                ### What to say if asked
                Be precise, never inflated: "My production work is Python and TypeScript. I used Java and C++ for
                data structures and algorithms - over 300 problems - and coursework, so I write them comfortably
                for problem solving and can read a Java or C++ service. Recently I ported our matcher to Java to
                keep the skill sharp." Then be ready to write a class, a `HashMap` loop or an STL sort on the spot.
            """),
            "key_points": [
                "Java: `==` compares references, `.equals()` values; Integer caches only -128..127",
                "Override equals and hashCode together (records do it for you)",
                "`java File.java` runs a single source file without javac (JDK 11+)",
                "C++: map/set = sorted tree O(log n); unordered_* = hash O(1) avg; pass by const&",
                "No GC in C++: RAII and unique_ptr, no raw new/delete",
                "Python rounds ties to even; JS/Java Math.round do not - BigDecimal HALF_EVEN and nearbyint do",
                "Describe your Java/C++ depth honestly, then prove it with code",
            ],
            "resources": [
                {"title": "dev.java - The Collections Framework", "url": "https://dev.java/learn/api/collections-framework/", "kind": "docs"},
                {"title": "JEP 330 - Launch Single-File Source-Code Programs", "url": "https://openjdk.org/jeps/330", "kind": "docs"},
                {"title": "cppreference - Containers library", "url": "https://en.cppreference.com/w/cpp/container", "kind": "docs"},
                {"title": "Microsoft Learn - C++ Standard Library overview", "url": "https://learn.microsoft.com/en-us/cpp/standard-library/cpp-standard-library-overview", "kind": "docs"},
                {"title": "Python built-in functions - round()", "url": "https://docs.python.org/3/library/functions.html#round", "kind": "docs"},
            ],
            "videos": [
                {"title": "Java in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=l9AzO1FMgM8", "minutes": 3, "watch": "Warm-up."},
                {"title": "C++ in 100 Seconds", "channel": "Fireship", "url": "https://www.youtube.com/watch?v=MNeX4EGtR5Y", "minutes": 3, "watch": "Warm-up."},
                {"title": "Maps in C++ (std::map and std::unordered_map)", "channel": "The Cherno", "url": "https://www.youtube.com/watch?v=KiB0vRi2wlc", "minutes": 30, "watch": "The most-asked C++ container question, answered properly."},
            ],
            "practice_md": md("""
                Without looking: write `SkillStats.java` above from memory and run it with `java SkillStats.java`.
                Then answer out loud in under 60 seconds each: (1) `==` vs `equals` in Java, (2) `map` vs
                `unordered_map` in C++, (3) how memory is freed in Python, Java and C++.
            """),
        },
        {
            "id": "rsc",
            "track": "react",
            "title": "React Server Components deep dive",
            "minutes": 20,
            "why_md": md("""
                StackScout's public board (`web/`, days 57-61) already runs on Server Components and server actions.
                Startups on Next.js ask where the server/client line is, what can cross it, and how server actions
                are secured - December 2025's critical RSC vulnerability made that last question very real.
            """),
            "body_md": md("""
                ### The mental model
                Server Components run only on the server (at build or request time), can be `async`, can read
                secrets and databases, and ship **no JavaScript** for themselves. Their output - the RSC payload -
                streams to the browser. Client Components (`"use client"`) also pre-render on the server, then
                hydrate and handle state and events in the browser.
                ```tsx
                // web/app/jobs/page.tsx - a Server Component (the default inside app/)
                import { SaveButton } from "./save-button";

                export default async function JobsPage() {
                  const res = await fetch(`${process.env.API_URL}/api/jobs?limit=20`, { next: { revalidate: 60 } });
                  const { items } = await res.json();       // API_URL never reaches the browser
                  return (
                    <ul>
                      {items.map((job: { id: string; title: string }) => (
                        <li key={job.id}>
                          {job.title} <SaveButton jobId={job.id} />
                        </li>
                      ))}
                    </ul>
                  );
                }
                ```

                ### The boundary
                `"use client"` at the top of a module makes it - and everything it imports - client code.
                Server Components may render Client Components; Client Components cannot import Server
                Components but can receive them as `children` (the "donut": a client shell around server
                content). Put `import "server-only"` in modules holding secrets so a client import fails the build.

                ### Serialisation rules
                Props crossing from server to client travel in the RSC payload, so they must be serialisable:
                | Allowed | Not allowed |
                |---|---|
                | strings, numbers, booleans, `null`, `undefined`, bigint | ordinary functions (`onClick={() => ...}` from a server file) |
                | arrays, plain objects, `Map`, `Set`, typed arrays | class instances (an ORM row, `new Job()`) |
                | `Date`, Promises, JSX elements | symbols not created with `Symbol.for` |
                | Server Functions (`"use server"`) | objects with a null prototype |
                Map ORM rows to plain objects before passing them down.

                ### `use()` and Suspense
                Start a fetch on the server without awaiting it, pass the promise down, and let the client read it:
                ```tsx
                export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
                  const { id } = await params;              // Next 15+: params is a Promise
                  const matchPromise = getMatch(id);        // started, NOT awaited
                  return (
                    <Suspense fallback={<p>Scoring...</p>}>
                      <MatchPanel matchPromise={matchPromise} />
                    </Suspense>
                  );
                }

                "use client";                               // match-panel.tsx
                export function MatchPanel({ matchPromise }: { matchPromise: Promise<Match> }) {
                  const match = use(matchPromise);          // suspends until resolved, then streams in
                  return <p>{match.score}%</p>;
                }
                ```
                `use` may be called conditionally, unlike hooks. Do not create the promise during a Client
                Component's render (`use(fetch(...))`): every render makes a new promise and suspends again.

                ### Server actions are public endpoints
                ```ts
                "use server";
                import { z } from "zod";

                export async function saveJob(rawJobId: unknown) {
                  const session = await getSession();             // authenticate INSIDE the action
                  if (!session) throw new Error("Unauthorized");
                  const jobId = z.string().min(1).max(64).parse(rawJobId);   // arguments are untrusted input
                  await fetch(`${process.env.API_URL}/api/saved/${encodeURIComponent(jobId)}`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${session.token}` },   // the API checks ownership too
                  });
                }
                ```
                Rules: authenticate and authorise in every action (a page check does not protect the action);
                validate arguments; scope writes to the current user (IDOR); return minimal data. Next.js only
                invokes actions via POST and compares `Origin` with `Host` against CSRF - configure
                `serverActions.allowedOrigins` behind proxies. Closed-over values are encrypted, but keep secrets
                out of closures anyway.

                **Patch hygiene:** on 3 December 2025 React disclosed CVE-2025-55182 (CVSS 10.0), an
                unauthenticated remote-code-execution flaw in how Server Function requests are decoded, affecting
                React 19.0-19.2.0 server packages and the frameworks bundling them (Next.js, React Router, Waku...).
                Fixes shipped in 19.0.1/19.1.2/19.2.1, followed by denial-of-service and source-exposure fixes. If
                your app renders Server Components, staying on the latest patch is part of security.

                ### Interview angle
                "What is the difference between SSR and RSC?" - SSR renders HTML for the first paint and still
                ships every component's JS; RSC keeps server-only components off the client bundle entirely and
                streams a serialised tree. They compose: Next.js does both.
            """),
            "key_points": [
                "Server Components: server-only, async, can use secrets, ship no JS of their own",
                "'use client' marks a module and its imports as client code; pass server UI as children",
                "Props crossing the boundary must be serialisable: no plain functions or class instances",
                "Pass promises from server to client and read them with use() inside Suspense",
                "Server actions are public POST endpoints: authenticate, authorise, validate in each one",
                "CVE-2025-55182 (Dec 2025): keep react, react-dom and next on the latest patch",
            ],
            "resources": [
                {"title": "react.dev - Server Components", "url": "https://react.dev/reference/rsc/server-components", "kind": "docs"},
                {"title": "react.dev - 'use client' (serialisable props)", "url": "https://react.dev/reference/rsc/use-client", "kind": "docs"},
                {"title": "react.dev - 'use server' (security considerations)", "url": "https://react.dev/reference/rsc/use-server", "kind": "docs"},
                {"title": "Next.js - How to think about data security", "url": "https://nextjs.org/docs/app/guides/data-security", "kind": "docs"},
                {"title": "React blog - Critical Security Vulnerability in React Server Components", "url": "https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components", "kind": "article"},
            ],
            "videos": [
                {"title": "And Now You Understand React Server Components | Kent C. Dodds", "channel": "React Conf", "url": "https://www.youtube.com/watch?v=pOo7x8OiAec", "minutes": 22, "watch": "Whole talk - builds the mental model from scratch."},
                {"title": "Protect Server Actions In Next.js The Right Way", "channel": "ByteGrad", "url": "https://www.youtube.com/watch?v=8YCL_jzxkXQ", "minutes": 13, "watch": "Whole video."},
                {"title": "React Server Components Change Everything", "channel": "Web Dev Simplified", "url": "https://www.youtube.com/watch?v=rGPpQdbDbwo", "minutes": 16, "watch": "Optional second explanation."},
            ],
            "practice_md": md("""
                In `web/`, list every file with `"use client"` (`git grep -l "use client" -- web`). For each, write
                why it must be a client component (state, effects, browser APIs, event handlers). Then run
                `npm ls next react-server-dom-webpack` in `web/` and confirm you are on a patched release.
            """),
        },
        {
            "id": "dsa-mixed",
            "track": "stack",
            "title": "DSA mixed practice",
            "minutes": 15,
            "why_md": md("""
                You have solved 300+ problems; interviews now test whether you pick the right pattern in two minutes
                and write clean code while talking. Startups often run one or two 45-minute coding rounds - pattern
                speed is what buys you time for edge cases.
            """),
            "body_md": md("""
                ### Thirty-second pattern triage
                | Signal in the prompt | First pattern to try | Typical cost |
                |---|---|---|
                | "pair / triplet in a sorted array" | two pointers | O(n) |
                | "longest / shortest substring or subarray such that..." | sliding window | O(n) |
                | "seen before? count? duplicates?" | hash map / set | O(n) |
                | "top k / kth largest / stream" | heap (`heapq`) or bucket sort | O(n log k) |
                | "sorted, or monotone yes/no over an answer range" | binary search | O(log n) |
                | "next greater / span / histogram" | monotonic stack | O(n) |
                | "prerequisites / build order / dependencies" | topological sort (Kahn) | O(V + E) |
                | "connected / islands / shortest steps on a grid" | BFS / DFS / union-find | O(V + E) |
                | "all combinations / permutations" | backtracking | exponential |
                | "max / min / count ways with overlapping choices" | dynamic programming | states x transitions |
                | "overlapping intervals" | sort by start, then sweep | O(n log n) |

                ### The interview loop
                1. **Clarify** - input sizes, empty input, duplicates, return format. Write two examples.
                2. **Brute force** - say it and its complexity in one sentence.
                3. **Optimise** - name the pattern and why the signal fits.
                4. **Code** - clean names, small helpers, guard clauses first.
                5. **Test by hand** - trace one normal and one edge case aloud.
                6. **Complexity** - time and space, and what you would trade.

                ### Clean code while talking
                ```python
                from collections import defaultdict

                def longest_k_distinct(s: str, k: int) -> int:
                    counts: dict[str, int] = defaultdict(int)
                    best = left = 0
                    for right, ch in enumerate(s):
                        counts[ch] += 1
                        while len(counts) > k:            # shrink until the window is valid again
                            counts[s[left]] -= 1
                            if counts[s[left]] == 0:
                                del counts[s[left]]
                            left += 1
                        best = max(best, right - left + 1)
                    return best

                assert longest_k_distinct("eceba", 2) == 3    # "ece"
                ```
                ```python
                import heapq
                from collections import Counter

                def top_k(words: list[str], k: int) -> list[str]:
                    counts = Counter(words)
                    return heapq.nsmallest(k, counts, key=lambda w: (-counts[w], w))   # ties alphabetical
                ```
                Names like `left`/`right`/`best` narrate themselves; the comment marks the one non-obvious line.
                Avoid clever one-liners you cannot explain, and say so before you mutate the input.

                ### Today's timed drill (20 minutes each, timer visible)
                1. Valid Anagram - hash map (easy, warm-up).
                2. Top K Frequent Elements - heap or bucket sort.
                3. Merge Intervals - sort and sweep (it reappears in the assessment).
                After each: write the pattern name and one sentence on what tipped you off. That sentence is what
                you will say in the next real interview.

                ### Gotchas
                - Python's `heapq` is a min-heap; push `(-count, item)` for a max-heap.
                - Sorting is O(n log n): fine for 10^5 items, not inside a loop.
                - Recursion depth is ~1000 by default in Python - prefer iterative BFS/DFS on big grids.

                ### Interview angle
                When stuck, say the pattern table out loud ("is this a window? a heap?"). Interviewers score your
                reasoning, and a correct brute force beats a broken optimum.
            """),
            "key_points": [
                "Map prompt signals to patterns before coding (window, heap, topo sort, intervals...)",
                "Loop: clarify, brute force, optimise, code, trace, complexity",
                "heapq is a min-heap: use negated keys for max-heaps",
                "Clean names and guard clauses beat clever one-liners",
                "A correct brute force first is better than a broken optimum",
            ],
            "resources": [
                {"title": "Tech Interview Handbook - Coding interview techniques", "url": "https://www.techinterviewhandbook.org/coding-interview-techniques/", "kind": "article"},
                {"title": "NeetCode - Roadmap", "url": "https://neetcode.io/roadmap", "kind": "practice"},
                {"title": "heapq - Heap queue algorithm", "url": "https://docs.python.org/3/library/heapq.html", "kind": "docs"},
            ],
            "videos": [
                {"title": "LeetCode was HARD until I Learned these 15 Patterns", "channel": "Ashish Pratap Singh", "url": "https://www.youtube.com/watch?v=DjYZk8nrXVY", "minutes": 13, "watch": "Whole video - compare with the table above."},
                {"title": "Top K Frequent Elements - Bucket Sort - Leetcode 347 - Python", "channel": "NeetCode", "url": "https://www.youtube.com/watch?v=YPTqKIgVk-k", "minutes": 13, "watch": "After you have tried drill problem 2."},
                {"title": "How to Instantly Recognize Leetcode Patterns (500 problems later)", "channel": "Bitflip", "url": "https://www.youtube.com/watch?v=LAnEeffb5zI", "minutes": 7, "watch": "Optional."},
            ],
            "practice_md": md("""
                Do the three timed problems above on LeetCode or NeetCode with a visible 20-minute timer. Log each in
                one line: problem, pattern, minutes, bug you hit. Bring the log to the mock interviews on day 77.
            """),
        },
    ],
    "mission": {
        "title": "Port the matcher",
        "goal_md": md("""
            Port `match_score` to TypeScript so the job list shows an instant score with zero network calls, and
            port it again to Java or C++ to keep your resume honest. All implementations must pass the same six
            canonical cases - including the rounding tie that silently breaks naive ports.
        """),
        "steps": [
            {"title": "Re-read the contract and write down the six cases", "detail_md": md("""
                Open `backend/stackscout/match.py` (day 4): score = 100 x matched weight / total weight, rounded
                with Python's `round(x, 1)`; `matched`/`missing` sorted; empty job -> `0.0` with empty lists;
                inputs never mutated. The six canonical cases are in the contract below - case 4 is the trap
                (`round(6.25, 1) == 6.2`).
            """)},
            {"title": "Write frontend/src/lib/match.ts", "detail_md": md("""
                ```ts
                export interface MatchResult { score: number; matched: string[]; missing: string[] }

                export function roundHalfEven(x: number, digits = 1): number {
                  const f = 10 ** digits;
                  const n = x * f;
                  const floor = Math.floor(n);
                  if (n - floor === 0.5) return (floor % 2 === 0 ? floor : floor + 1) / f;  // exact tie -> even
                  return Number(x.toFixed(digits));          // toFixed uses the exact binary value, like Python
                }

                export function matchScore(resumeSkills: Iterable<string>, jobSkills: Iterable<string>,
                                           weights?: Record<string, number>): MatchResult { /* ... */ }
                ```
                Convert inputs to `Set`s (Python takes sets, so duplicates collapse). Sort with plain `.sort()`
                (code-point order like Python's `sorted`), not `localeCompare`. Also export
                `rankJobs(resumeSkills, jobs, top = 3)`: score descending, then id ascending.
            """)},
            {"title": "Test it with the six cases", "detail_md": md("""
                `frontend/src/lib/match.test.ts`: one `it.each` table with the six cases, plus a test that the
                input arrays and sets are unchanged afterwards, plus a `rankJobs` ordering test with a score tie.
                ```powershell
                cd C:\\Users\\you\\StackScout\\frontend
                npx vitest run src/lib/match.test.ts
                ```
            """)},
            {"title": "Instant score in the UI", "detail_md": md("""
                In the job list, compute `matchScore(profileSkills, job.skills)` with `useMemo` from the profile
                skills you already hold on the client (the resume profile from day 16/59, via TanStack Query or your
                Redux store) and show it as `~66.7% (instant)`. When the server's `/api/match/{id}` (day 54) result
                arrives for a job, show that one instead - the server stays the source of truth.
            """)},
            {"title": "Check your toolchain", "detail_md": md("""
                ```powershell
                java -version      # any JDK 11+ runs single-file programs
                g++ --version      # 6.x = old MinGW: compile with -std=c++14
                ```
                Pick ONE language. Java is the faster path on this machine.
            """)},
            {"title": "Port to Java (or C++)", "detail_md": md("""
                `polyglot/java/Match.java`, runnable with `java polyglot/java/Match.java`:
                ```java
                import java.math.BigDecimal;
                import java.math.RoundingMode;
                import java.util.*;

                public class Match {
                    record Result(double score, List<String> matched, List<String> missing) {}

                    static double roundHalfEven(double x) {     // identical to Python's round(x, 1)
                        return new BigDecimal(x).setScale(1, RoundingMode.HALF_EVEN).doubleValue();
                    }

                    static Result score(Set<String> resume, Set<String> job, Map<String, Double> weights) {
                        // iterate a TreeSet copy of job so matched/missing come out sorted
                    }

                    public static void main(String[] args) {
                        // run the six cases; print each failure; System.exit(1) if any failed
                        System.out.println("ALL PASSED");
                    }
                }
                ```
                C++ instead: `polyglot/cpp/match.cpp`, `std::set` for sorted output, `std::nearbyint(x * 10) / 10`
                for ties-to-even, `return 1;` from `main` on failure.
            """)},
            {"title": "Document how to run it", "detail_md": md("""
                `polyglot/README.md`: the toolchain and version you used, the exact command, and the real output
                pasted from your terminal (it ends with `ALL PASSED`). Add one paragraph on the rounding difference
                you had to handle - that paragraph is an interview story.
            """)},
            {"title": "Commit and push", "detail_md": md("""
                ```bash
                cd C:/Users/you/StackScout
                git add frontend/src/lib polyglot frontend/src
                git commit -m "feat(match): TS + Java ports with shared cases (day 73)"
                git push
                ```
            """)},
        ],
        "contracts_md": md("""
            **`frontend/src/lib/match.ts`**
            - `export interface MatchResult { score: number; matched: string[]; missing: string[] }`
            - `export function roundHalfEven(x: number, digits = 1): number` - Python-compatible rounding.
            - `export function matchScore(resumeSkills: Iterable<string>, jobSkills: Iterable<string>, weights?: Record<string, number>): MatchResult`
              - identical to Python `match_score`: weights default to 1, score rounded like `round(x, 1)`, lists
              sorted in code-point order, empty job -> `{ score: 0, matched: [], missing: [] }`, inputs not mutated.
            - `export function rankJobs(resumeSkills: Iterable<string>, jobs: { id: string; skills: string[] }[], top = 3): (MatchResult & { id: string })[]`
              - score descending, then id ascending.

            **Canonical cases** (TS tests and the Java/C++ program both contain all six):
            | # | resume | job | weights | score | matched | missing |
            |---|---|---|---|---|---|---|
            | 1 | python, react | python, react, docker | - | 66.7 | python, react | docker |
            | 2 | python | (none) | - | 0.0 | - | - |
            | 3 | python | python, react | python: 3 | 75.0 | python | react |
            | 4 | a | the 16 letters a..p | - | 6.2 | a | b..p |
            | 5 | go, python, react | go | - | 100.0 | go | - |
            | 6 | java | python, sql | - | 0.0 | - | python, sql |

            **`frontend/src/lib/match.test.ts`** - the six cases, a no-mutation test and a `rankJobs` tie test;
            `npx vitest run src/lib/match.test.ts` passes in `frontend/`.

            **`polyglot/`** - `java/Match.java` (run: `java polyglot/java/Match.java`) or `cpp/match.cpp`; prints
            `ALL PASSED` and exits 0 when all six cases pass, non-zero otherwise. `polyglot/README.md` documents
            the toolchain, the command and the real output.

            **UI** - the job list shows the instant client-side score until the server match arrives.
        """),
        "checks": [
            {"id": "files", "type": "files", "label": "TS port, its tests and the polyglot README exist", "required": True,
             "paths": ["frontend/src/lib/match.ts", "frontend/src/lib/match.test.ts", "polyglot/README.md"]},
            {"id": "ts-tests", "type": "command", "label": "TypeScript matcher tests pass", "required": True,
             "cmd": "npx vitest run src/lib/match.test.ts", "cwd": "frontend"},
            {"id": "polyglot", "type": "command", "label": "polyglot/ contains a Java or C++ port", "required": True,
             "cmd": "where /r . *.java *.cpp", "cwd": "polyglot"},
            {"id": "all-passed", "type": "grep", "label": "polyglot/README.md shows a real ALL PASSED run", "required": True,
             "path": "polyglot/README.md", "pattern": "ALL PASSED"},
            {"id": "tie-case", "type": "grep", "label": "The TS tests include the rounding tie (6.2)", "required": True,
             "path": "frontend/src/lib/match.test.ts", "pattern": "6\\.2\\b"},
            {"id": "mentor", "type": "mentor", "label": "Mentor review: parity across languages", "required": True,
             "criteria": [
                 "match.ts reproduces Python's match_score exactly: half-even rounding (case 4 gives 6.2), code-point sorting, weights default to 1, inputs not mutated.",
                 "All six canonical cases appear both in match.test.ts and in the Java/C++ program, and the program exits non-zero when any case fails.",
                 "The job list shows the instant client-side score and switches to the server's /api/match result when it arrives.",
                 "The Java/C++ code is idiomatic for its language (Java: records and collections; C++: const references, STL containers, no raw new/delete).",
                 "polyglot/README.md names the exact toolchain version and command, pastes real output, and explains the rounding difference.",
             ]},
            {"id": "commit", "type": "git", "rule": "commit_today", "label": "Committed today", "required": True},
            {"id": "push", "type": "git", "rule": "pushed", "label": "Pushed to GitHub", "required": True},
        ],
        "stretch": [
            "Do the other language too, so polyglot/ has both Java and C++.",
            "Move the six cases into a JSON fixture read by the Python test, the TS test and the Java program, so they can never drift.",
            "Add a property test (fast-check in TS, hypothesis in Python) comparing TS and Python results on random inputs exported from Python.",
        ],
        "commit_message": "feat(match): TS + Java ports with shared cases (day 73)",
        "demo_md": md("""
            ```text
            > npx vitest run src/lib/match.test.ts
             ✓ src/lib/match.test.ts (8 tests) 6ms
            > java polyglot/java/Match.java
            ALL PASSED
            ```
            The job list shows "~66.7% (instant)" the moment the page loads, then the server score replaces it.
        """),
    },
    "assessment": {
        "rounds": [
            {
                "level": "easy", "ask": 4, "pass": 0.75,
                "questions": [
                    {"id": "d73-e1", "type": "mcq", "topic": "career",
                     "prompt_md": "In Java, which expression correctly checks whether two `String`s have the same characters?",
                     "options": ["a == b", "a.equals(b)", "a.hashCode() == b.hashCode()", "a.compareTo(b) == 1"], "answer": 1,
                     "explain_md": "`==` compares references (are these the same object?), so `\"a\" == new String(\"a\")` is false. `.equals()` compares contents. Equal hash codes do not imply equality."},
                    {"id": "d73-e2", "type": "mcq", "topic": "career",
                     "prompt_md": "Which C++ standard container keeps its keys in sorted order?",
                     "options": ["std::unordered_map", "std::map", "std::vector", "std::unordered_set"], "answer": 1,
                     "explain_md": "`std::map` (and `std::set`) are balanced binary search trees: sorted iteration and O(log n) operations. The `unordered_` containers are hash tables with no ordering."},
                    {"id": "d73-e3", "type": "mcq", "topic": "react",
                     "prompt_md": "What marks a module (and everything it imports) as Client Component code?",
                     "options": ["\"use server\" at the top of the file", "\"use client\" at the top of the file", "export const runtime = \"edge\"", "Naming the file *.client.tsx"], "answer": 1,
                     "explain_md": "`\"use client\"` declares the boundary. `\"use server\"` marks Server Functions (actions); `runtime` picks edge or node; file naming has no effect in the App Router."},
                    {"id": "d73-e4", "type": "mcq", "topic": "react",
                     "prompt_md": "A Server Component renders `<SaveButton x={...} />`, a Client Component. Which value for `x` is NOT allowed?",
                     "options": ["\"Acme\"", "new Date()", "a Promise returned by fetch(...).then(r => r.json())", "() => alert(\"saved\")"], "answer": 3,
                     "explain_md": "Props crossing the boundary must be serialisable. Strings, Dates and Promises are; an ordinary function is not (only Server Functions marked \"use server\" can be passed)."},
                    {"id": "d73-e5", "type": "mcq", "topic": "stack",
                     "prompt_md": "\"Find the length of the longest substring with at most k distinct characters.\" Which pattern should you try first?",
                     "options": ["Binary search", "Sliding window", "Topological sort", "Backtracking"], "answer": 1,
                     "explain_md": "\"Longest contiguous substring such that...\" is the sliding-window signal: grow the right edge, shrink the left edge while the window is invalid, O(n)."},
                    {"id": "d73-e6", "type": "fill", "topic": "python",
                     "prompt_md": "Python's built-in `round()` resolves exact ties such as `2.5` towards the nearest ____ number.",
                     "answers": ["even"], "match": "ci",
                     "explain_md": "Round-half-to-even (banker's rounding): `round(2.5) == 2`, `round(3.5) == 4`. It avoids a systematic upward bias when summing many rounded values."},
                ],
            },
            {
                "level": "medium", "ask": 3, "pass": 0.67,
                "questions": [
                    {"id": "d73-m1", "type": "output", "topic": "python",
                     "prompt_md": md("""
                        What does this print?

                        ```python
                        print(round(0.5), round(1.5), round(2.5), round(-1.5))
                        ```
                     """),
                     "answers": ["0 2 2 -2"],
                     "explain_md": "Every value is an exact tie, so each goes to the even neighbour: 0.5 -> 0, 1.5 -> 2, 2.5 -> 2, -1.5 -> -2."},
                    {"id": "d73-m2", "type": "output", "topic": "react",
                     "prompt_md": md("""
                        What does this print in Node?

                        ```js
                        console.log((6.25).toFixed(1), Math.round(-2.5), [10, 9, 1].sort().join(","));
                        ```
                     """),
                     "answers": ["6.3 -2 1,10,9"],
                     "explain_md": "`toFixed` rounds an exact tie up (6.3, where Python gives 6.2); `Math.round` rounds ties towards +infinity (-2.5 -> -2); the default `sort` compares strings, so 10 sorts before 9. All three bite ports from Python."},
                    {"id": "d73-m3", "type": "mcq", "topic": "career",
                     "prompt_md": md("""
                        What does this Java snippet print?

                        ```java
                        Integer a = 128, b = 128;
                        Integer c = 100, d = 100;
                        System.out.println((a == b) + " " + (c == d));
                        ```
                     """),
                     "options": ["true true", "false true", "false false", "true false"], "answer": 1,
                     "explain_md": "Autoboxing reuses cached `Integer` objects for -128..127, so `c == d` compares the same object (true). 128 is outside the cache, so `a` and `b` are different objects (false). Compare boxed values with `.equals()`."},
                    {"id": "d73-m4", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What is wrong with this Client Component?

                        ```tsx
                        "use client";
                        export function JobCount() {
                          const data = use(fetch("/api/jobs").then((r) => r.json()));
                          return <p>{data.total}</p>;
                        }
                        ```
                     """),
                     "options": ["Nothing - use() is designed for this", "Every render creates a new promise, so it suspends again on each render; create the promise on the server (or cache it) and pass it down", "use() cannot be called in Client Components", "fetch is unavailable in the browser"], "answer": 1,
                     "explain_md": "`use()` needs a stable promise. Creating one during render produces a fresh, pending promise every time, so the component never settles (React warns about uncached promises). Start the fetch in a Server Component or use a cache such as TanStack Query."},
                    {"id": "d73-m5", "type": "mcq", "topic": "stack",
                     "prompt_md": "\"Given skill prerequisites as pairs (a, b) meaning learn a before b, return a valid learning order or report that none exists.\" Which pattern fits?",
                     "options": ["Sliding window", "Topological sort (Kahn's algorithm) with cycle detection", "Two pointers", "Union-find only"], "answer": 1,
                     "explain_md": "Dependencies plus ordering = a DAG and a topological sort. Kahn's algorithm processes nodes with in-degree 0; if some nodes are never processed, there is a cycle and no valid order."},
                ],
            },
            {
                "level": "hard", "ask": 2, "pass": 0.6,
                "questions": [
                    {"id": "d73-h1", "type": "code", "lang": "javascript", "topic": "react",
                     "prompt_md": md("""
                        Port Python's `Counter(items).most_common(n)` to JavaScript **with identical ordering**:
                        `mostCommon(items, n)` returns `[item, count]` pairs sorted by count descending, ties in order of
                        **first occurrence**; `n` undefined means all.

                        `mostCommon(["go", "py", "go", "js", "py", "go"], 2)` -> `[["go", 3], ["py", 2]]`
                     """),
                     "starter": md("""
                        function mostCommon(items, n) {
                          const counts = {};
                          for (const item of items) counts[item] = (counts[item] || 0) + 1;
                          return Object.entries(counts).sort().slice(0, n);
                        }
                     """),
                     "tests": [
                         {"name": "basic", "code": "assert.deepStrictEqual(mostCommon(['go', 'py', 'go', 'js', 'py', 'go'], 2), [['go', 3], ['py', 2]]);"},
                         {"name": "ties keep first occurrence", "code": "assert.deepStrictEqual(mostCommon(['b', 'a', 'b', 'a', 'c']), [['b', 2], ['a', 2], ['c', 1]]);"},
                         {"name": "integer-like strings keep insertion order", "code": "assert.deepStrictEqual(mostCommon(['b', '10', 'b', '2']), [['b', 2], ['10', 1], ['2', 1]]);"},
                         {"name": "empty and oversized n", "code": "assert.deepStrictEqual(mostCommon([], 3), []);\nassert.deepStrictEqual(mostCommon(['x'], 5), [['x', 1]]);"},
                     ],
                     "solution": md("""
                        function mostCommon(items, n) {
                          const counts = new Map();                 // Map keeps insertion order for ALL keys
                          for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
                          const entries = [...counts.entries()];
                          entries.sort((a, b) => b[1] - a[1]);      // stable sort (ES2019+): ties stay in order
                          return n === undefined ? entries : entries.slice(0, n);
                        }
                     """),
                     "explain_md": "Two traps: plain objects list integer-like keys ('2', '10') first in numeric order, so insertion order is lost - a `Map` keeps it; and the default `sort()` compares strings. A stable numeric sort on the count then reproduces Python's tie order."},
                    {"id": "d73-h2", "type": "code", "lang": "python", "topic": "stack",
                     "prompt_md": md("""
                        Merge salary ranges (in thousands) from different postings of one company:

                        ```python
                        def merge_ranges(ranges: list[tuple[int, int]]) -> list[tuple[int, int]]
                        ```
                        Each range is `(lo, hi)` with `lo <= hi`. Merge ranges that overlap **or touch** (`(1, 2)` and
                        `(2, 3)` -> `(1, 3)`), return them sorted by `lo`, and do not mutate the input.

                        `merge_ranges([(120, 150), (140, 160), (200, 220)])` -> `[(120, 160), (200, 220)]`
                     """),
                     "starter": md("""
                        def merge_ranges(ranges):
                            return sorted(ranges)
                     """),
                     "tests": [
                         {"name": "overlap", "code": "assert merge_ranges([(120, 150), (140, 160), (200, 220)]) == [(120, 160), (200, 220)]"},
                         {"name": "unsorted and nested", "code": "assert merge_ranges([(10, 50), (0, 5), (20, 30)]) == [(0, 5), (10, 50)]"},
                         {"name": "touching ranges merge", "code": "assert merge_ranges([(2, 3), (1, 2)]) == [(1, 3)]"},
                         {"name": "empty and no mutation", "code": "assert merge_ranges([]) == []\nr = [(3, 4), (1, 2)]\nmerge_ranges(r)\nassert r == [(3, 4), (1, 2)]"},
                     ],
                     "solution": md("""
                        def merge_ranges(ranges):
                            merged: list[tuple[int, int]] = []
                            for lo, hi in sorted(ranges):              # sorted() copies: input untouched
                                if merged and lo <= merged[-1][1]:     # overlaps or touches the last range
                                    merged[-1] = (merged[-1][0], max(merged[-1][1], hi))
                                else:
                                    merged.append((lo, hi))
                            return merged
                     """),
                     "explain_md": "Sort by start, then sweep: each range either extends the last merged one (when it starts at or before that one's end) or starts a new one. `max` handles nested ranges. O(n log n) for the sort, O(n) for the sweep. `list.sort()` would have mutated the caller's list."},
                    {"id": "d73-h3", "type": "mcq", "topic": "react",
                     "prompt_md": md("""
                        What is the most serious problem with this server action?

                        ```ts
                        "use server";
                        export async function deleteSaved(savedId: string) {
                          const session = await getSession();
                          if (!session) throw new Error("Unauthorized");
                          await db.saved.delete({ where: { id: savedId } });
                        }
                        ```
                     """),
                     "options": ["It should use GET instead of POST", "Any logged-in user can delete anyone's saved item (IDOR): scope the delete to session.userId and validate savedId", "Server actions cannot throw errors", "getSession must be called in the page instead"], "answer": 1,
                     "explain_md": "Authentication is not authorisation. A server action is a public endpoint that accepts any argument, so the delete must be scoped to the owner (`where: { id, userId: session.userId }`) and the input validated."},
                    {"id": "d73-h4", "type": "mcq", "topic": "career",
                     "prompt_md": "A Java class `Skill` overrides `equals()` (comparing `name`) but not `hashCode()`. What is `set.size()` most likely to be after `set.add(new Skill(\"go\")); set.add(new Skill(\"go\"));` on a `HashSet<Skill>`?",
                     "options": ["1", "2", "It does not compile", "It throws IllegalStateException"], "answer": 1,
                     "explain_md": "HashSet looks in the bucket chosen by `hashCode()` first. Without an override, each object gets an identity hash, so the two equal Skills land in different buckets and both are stored. Equal objects must have equal hash codes - or use a `record`."},
                    {"id": "d73-h5", "type": "mcq", "topic": "career",
                     "prompt_md": "Interviewer: \"You list C++. When would you choose `std::map` over `std::unordered_map`?\" Which answer is strongest?",
                     "options": ["Always - map is newer", "When I need keys in order or range queries (lower_bound/upper_bound): map is a balanced tree with O(log n) operations, unordered_map is a hash table with O(1) average but no order", "When keys are strings, because hashing strings is impossible", "Never - unordered_map is strictly better"], "answer": 1,
                     "explain_md": "The strong answer names the data structures, the complexity and the deciding requirement (ordering and range queries). unordered_map is usually faster for pure lookups, with a worst case of O(n) when hashes collide."},
                ],
            },
        ],
    },
})
