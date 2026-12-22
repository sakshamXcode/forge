"""Open Forge like an app (used by the desktop / Start-menu shortcut).

Starts the server through the launcher if it is not answering yet, waits until it is healthy,
then opens http://127.0.0.1:<port>/ in its own Edge/Chrome app window (no tabs or address bar).
Falls back to the default browser. Runs windowless via pythonw.exe.
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / "state"
CREATE_NO_WINDOW = 0x08000000
DETACHED = 0x00000008


def port():
    try:
        return int(json.loads((STATE / "config.json").read_text(encoding="utf-8")).get("port", 8770))
    except Exception:
        return 8770


def healthy():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port()}/api/health", timeout=2) as r:
            return json.loads(r.read().decode("utf-8")).get("ok") is True
    except Exception:
        return False


def start_server():
    py = Path(sys.executable)
    pyw = py.with_name("pythonw.exe") if py.with_name("pythonw.exe").exists() else py
    flags = (CREATE_NO_WINDOW | DETACHED) if os.name == "nt" else 0
    subprocess.Popen([str(pyw), str(ROOT / "launcher.pyw"), "--ensure"], cwd=str(ROOT), creationflags=flags,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)


def app_browser():
    candidates = []
    if os.name == "nt":
        for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"), os.environ.get("LOCALAPPDATA")):
            if base:
                candidates += [Path(base) / "Microsoft/Edge/Application/msedge.exe", Path(base) / "Google/Chrome/Application/chrome.exe"]
    elif sys.platform == "darwin":
        candidates += [Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")]
    for name in ("microsoft-edge", "google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            candidates.append(Path(found))
    return next((c for c in candidates if c.exists()), None)


def main():
    if not healthy():
        start_server()
        for _ in range(60):  # up to ~30 s
            time.sleep(0.5)
            if healthy():
                break
    url = f"http://127.0.0.1:{port()}/"
    exe = app_browser()
    if exe:
        subprocess.Popen([str(exe), f"--app={url}", "--window-size=1440,960"], close_fds=True)
    else:
        webbrowser.open(url)


if __name__ == "__main__":
    main()
