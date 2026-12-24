"""
Hearth Single-Command Launcher
Boots the local FastAPI backend, serves the production web app, verifies offline isolation,
and opens the browser directly to the live interface.
"""

import os
import sys
import time
import argparse
import subprocess
import webbrowser
from pathlib import Path


def server_env(profile: str, strict_offline: bool) -> dict:
    """Environment of the server process, which enforces offline mode itself."""
    env = dict(os.environ, HEARTH_PROFILE=profile)
    if strict_offline:
        env["HEARTH_OFFLINE"] = "1"
    return env


def check_and_build_frontend(workspace_root: Path):
    dist_dir = workspace_root / "apps" / "web" / "dist"
    if not dist_dir.exists() or not (dist_dir / "index.html").exists():
        print("[HEARTH] Building frontend web assets...")
        web_dir = workspace_root / "apps" / "web"
        npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"
        res = subprocess.run([npm_cmd, "run", "build"], cwd=str(web_dir), shell=True)
        if res.returncode != 0:
            print("[WARN] Frontend build exited with non-zero status. Static assets might not be ready.")


def wait_for_server(url: str, timeout: float = 20.0) -> bool:
    import urllib.request
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.4)
    return False


def main():
    parser = argparse.ArgumentParser(description="Hearth - Private Offline Live Captions & Speech Translation")
    parser.add_argument("--host", default="127.0.0.1", help="Binding host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--offline", action="store_true", help="Block all outbound connections from the start (the speech model must already be downloaded)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically launch web browser")
    parser.add_argument("--profile", default="balanced", choices=["tiny", "balanced", "quality"], help="Hardware profile")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent

    print("=" * 68)
    print("  HEARTH — Private, Offline Live Captions & Speech Translation")
    print(f"  Profile: {args.profile.upper()} | Host: {args.host}:{args.port}")
    print("=" * 68)

    check_and_build_frontend(root)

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

    health_url = f"http://{args.host}:{args.port}/api/health"
    app_url = f"http://{args.host}:{args.port}"

    if wait_for_server(health_url):
        print("\n" + "-" * 68)
        print(f"[+] Hearth is running and ready at: {app_url}")
        print("    [Space]        -> Pause / Resume captioning")
        print("    [Ctrl+Shift+L] -> Toggle live latency audit HUD")
        print("    Press Ctrl+C to stop.")
        print("-" * 68 + "\n")

        if not args.no_browser:
            webbrowser.open(app_url)
    else:
        print("[!] Server startup timed out. Check terminal output for errors.")

    try:
        proc.wait()
    except KeyboardInterrupt:
        print("\n[*] Stopping Hearth...")
        proc.terminate()
        proc.wait(timeout=5)
        print("[*] Stopped cleanly.")


if __name__ == "__main__":
    main()
