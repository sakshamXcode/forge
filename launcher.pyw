"""Forge launcher / supervisor (runs windowless via pythonw.exe).

    pythonw launcher.pyw            start Forge and keep it running (restart on crash / on request)
    pythonw launcher.pyw --ensure   start Forge only if it is not already healthy (used by the watchdog task)

Exit code 75 from the server means "restart me" (Admin page / mentor). Create state/STOP to stop supervising.
"""
import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATE = ROOT / "state"
LOGS = STATE / "logs"
PIDFILE = STATE / "launcher.pid"
STOPFILE = STATE / "STOP"
PORT = 8770
CREATE_NO_WINDOW = 0x08000000


def port():
    try:
        return int(json.loads((STATE / "config.json").read_text(encoding="utf-8")).get("port", PORT))
    except Exception:
        return PORT


def healthy(timeout=3):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port()}/api/health", timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8")).get("ok") is True
    except Exception:
        return False


def pid_alive(pid):
    if pid <= 0:
        return False
    try:
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True,
                             creationflags=CREATE_NO_WINDOW).stdout
        return str(pid) in out and "python" in out.lower()  # Windows gives old numbers to new programs
    except Exception:
        return False


def booted_at():
    """When this PC was started (seconds since 1970), or 0 if unknown."""
    try:
        ticks = ctypes.windll.kernel32.GetTickCount64
        ticks.restype = ctypes.c_ulonglong
        return time.time() - ticks() / 1000
    except Exception:
        return 0


def other_launcher_running():
    """After a power cut the pid file is still there; believing it would keep Forge switched off."""
    try:
        if PIDFILE.stat().st_mtime < booted_at() - 5:
            return False
        pid = int(PIDFILE.read_text().strip())
    except Exception:
        return False
    return pid != os.getpid() and pid_alive(pid)


def log(msg):
    LOGS.mkdir(parents=True, exist_ok=True)
    with open(LOGS / "launcher.log", "a", encoding="utf-8") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")


def node_exe():
    return shutil.which("node") or r"C:\Program Files\nodejs\node.exe"


def rotate(path, limit=5_000_000):
    try:
        if path.exists() and path.stat().st_size > limit:
            path.replace(path.with_suffix(path.suffix + ".1"))
    except Exception:
        pass


def supervise():
    STATE.mkdir(parents=True, exist_ok=True)
    PIDFILE.write_text(str(os.getpid()))
    try:
        STOPFILE.unlink()
    except FileNotFoundError:
        pass
    backoff = 5
    while True:
        if STOPFILE.exists():
            log("STOP file found - exiting")
            break
        out = LOGS / "server.out.log"
        LOGS.mkdir(parents=True, exist_ok=True)
        rotate(out)
        env = dict(os.environ, FORGE_SUPERVISED="1")
        started = time.time()
        log("starting node server")
        with open(out, "a", encoding="utf-8", errors="replace") as fh:
            proc = subprocess.Popen([node_exe(), str(ROOT / "server" / "index.js")], cwd=str(ROOT), env=env,
                                    stdout=fh, stderr=subprocess.STDOUT, creationflags=CREATE_NO_WINDOW)
            code = proc.wait()
        ran = time.time() - started
        log(f"server exited with code {code} after {ran:.0f}s")
        if code == 75:
            backoff = 5
            time.sleep(1)
            continue
        if code == 3:  # port busy
            if healthy():
                log("another Forge instance is serving - launcher exits")
                break
        if ran > 600:
            backoff = 5
        time.sleep(backoff)
        backoff = min(backoff * 2, 120)
    try:
        if PIDFILE.read_text().strip() == str(os.getpid()):
            PIDFILE.unlink()
    except Exception:
        pass


def main():
    if "--ensure" in sys.argv:
        if healthy() or other_launcher_running():
            return
        # start a detached supervisor and exit
        pyw = Path(sys.executable).with_name("pythonw.exe")
        subprocess.Popen([str(pyw if pyw.exists() else sys.executable), str(Path(__file__).resolve())], cwd=str(ROOT),
                         creationflags=CREATE_NO_WINDOW | 0x00000008)  # DETACHED_PROCESS
        log("watchdog: Forge was down - started a supervisor")
        return
    if other_launcher_running():
        log("launcher already running - exit")
        return
    if healthy():
        log("Forge already healthy (unsupervised instance?) - exit")
        return
    supervise()


if __name__ == "__main__":
    main()
