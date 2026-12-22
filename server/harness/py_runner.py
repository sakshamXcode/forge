"""Forge code runner (Python).

Reads a JSON payload {"code": str, "tests": [{"name": str, "code": str}]} from stdin,
executes the code, then each test in a copy of the resulting namespace, and prints
a single line: __FORGE_RESULT__{json}.
"""
import contextlib
import io
import json
import sys
import traceback


def main() -> None:
    # Read raw bytes: on Windows a piped stdin would otherwise be decoded as cp1252.
    payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    ns = {"__name__": "__forge__"}
    out = io.StringIO()
    res = {"compile_error": None, "tests": [], "stdout": ""}
    try:
        with contextlib.redirect_stdout(out):
            exec(compile(payload.get("code", ""), "<your code>", "exec"), ns)
    except BaseException as e:  # noqa: BLE001 - report anything, including SystemExit
        tb = traceback.format_exception(type(e), e, e.__traceback__)
        # keep only the frames from the user's code
        res["compile_error"] = "".join(
            line for line in tb if "py_runner.py" not in line
        ).strip()[-1500:]
    if res["compile_error"] is None:
        for t in payload.get("tests", []):
            name = t.get("name", "test")
            try:
                with contextlib.redirect_stdout(out):
                    exec(compile(t["code"], f"<test {name}>", "exec"), dict(ns))
                res["tests"].append({"name": name, "ok": True})
            except AssertionError as e:
                msg = str(e)
                res["tests"].append({"name": name, "ok": False,
                                     "error": f"AssertionError: {msg}" if msg else "AssertionError (values did not match)"})
            except BaseException as e:  # noqa: BLE001
                res["tests"].append({"name": name, "ok": False, "error": f"{type(e).__name__}: {e}"[:600]})
    res["stdout"] = out.getvalue()[-4000:]
    sys.stdout.buffer.write(("\n__FORGE_RESULT__" + json.dumps(res)).encode("utf-8"))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
