"""
Hearth Single-Command Launcher
Boots the local FastAPI backend, serves the production web app, verifies offline isolation,
and opens the browser directly to the live interface.
"""

import os
import sys
import time
import argparse
import shutil
import subprocess
import webbrowser
from pathlib import Path


def server_env(profile: str, strict_offline: bool) -> dict:
    """Environment of the server process, which enforces offline mode itself."""
    env = dict(os.environ, HEARTH_PROFILE=profile)
    if strict_offline:
        env["HEARTH_OFFLINE"] = "1"
    return env


def build_frontend_if_needed(root: Path):
    web = root / "apps" / "web"
    if (web / "dist" / "index.html").exists():
        return
    npm = shutil.which("npm")  # finds npm.cmd on Windows
    if not npm:
        sys.exit("[!] Node.js is needed once, to build the web page. Install it, then run this again.")
    print("[HEARTH] Building the web page (first run only)...")
    for step in (["ci"], ["run", "build"]):
        if subprocess.run([npm, *step], cwd=web).returncode != 0:
            sys.exit(f"[!] 'npm {' '.join(step)}' failed in {web}; see the messages above.")


def browser_host(bind_host: str) -> str:
    return "127.0.0.1" if bind_host in ("0.0.0.0", "::") else bind_host


def wait_for_server(url: str, proc: subprocess.Popen) -> bool:
    """Wait for as long as the server process lives: a first run may be downloading the model."""
    import urllib.request
    started, told = time.time(), False
    while proc.poll() is None:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except OSError:
            time.sleep(0.4)
        if not told and time.time() - started > 20:
            told = True
            print("[*] Still starting. The first run downloads the speech model, which can take a few minutes.")
    return False


def main():
    parser = argparse.ArgumentParser(description="Hearth - private live captions, on this computer")
    parser.add_argument("--host", default="127.0.0.1", help="Binding host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--offline", action="store_true", help="Block all outbound connections from the start (the speech model must already be downloaded)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically launch web browser")
    parser.add_argument("--profile", default="balanced", choices=["tiny", "balanced", "quality"], help="Hardware profile")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent

    print("=" * 68)
    print("  HEARTH — Private live captions, on this computer")
    print(f"  Profile: {args.profile.upper()} | Host: {args.host}:{args.port}")
    print("=" * 68)

    build_frontend_if_needed(root)

    server_cmd = [
        sys.executable,
        "-m", "uvicorn",
        "services.core.api.main:app",
        "--host", args.host,
        "--port", str(args.port),
        "--log-level", "warning",
    ]

    print(f"[*] Starting local backend server on http://{args.host}:{args.port} ...")
    proc = subprocess.Popen(server_cmd, cwd=str(root), env=server_env(args.profile, args.offline))

    app_url = f"http://{browser_host(args.host)}:{args.port}"

    if wait_for_server(f"{app_url}/api/health", proc):
        print("\n" + "-" * 68)
        print(f"[+] Hearth is running and ready at: {app_url}")
        print("    [Space]        -> Pause / Resume captioning")
        print("    [Ctrl+Shift+L] -> Show measured latency")
        print("    Press Ctrl+C to stop.")
        print("-" * 68 + "\n")

        if not args.no_browser:
            webbrowser.open(app_url)
    else:
        sys.exit("[!] The server stopped before it was ready; see the messages above.")

    try:
        proc.wait()
    except KeyboardInterrupt:
        print("\n[*] Stopping Hearth...")
        proc.terminate()
        proc.wait(timeout=5)
        print("[*] Stopped cleanly.")


if __name__ == "__main__":
    main()
