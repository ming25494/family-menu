#!/usr/bin/env python3
"""Zero-login public backend: keep cloudflared tunnel URL published in backend.json."""
import base64, json, os, re, subprocess, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = os.environ.get("PORT", "18770")
DATA_DIR = os.environ.get("DATA_DIR", str(ROOT / "demo-data"))
REPO = os.environ.get("BACKEND_REPO", "ming25494/family-menu")
URL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")

def gh(method, path, payload=None):
    cmd = ["gh", "api", "-X", method, f"repos/{REPO}/{path}"]
    if payload is not None: cmd += ["--input", "-"]
    r = subprocess.run(cmd, input=json.dumps(payload) if payload is not None else None,
                       text=True, capture_output=True)
    if r.returncode: raise RuntimeError(r.stderr.strip())
    return json.loads(r.stdout) if r.stdout.strip() else {}

def publish(url):
    try:
        cur = gh("GET", "contents/backend.json")
        sha = cur.get("sha")
        import base64 as _b64
        if json.loads(_b64.b64decode(cur["content"]).decode()).get("url") == url:
            print("后端地址未变化：" + url, flush=True)
            return
    except RuntimeError: sha = None
    body = {"message": "同步公网后端地址 " + url,
            "content": base64.b64encode((json.dumps({"url": url}) + "\n").encode()).decode()}
    if sha: body["sha"] = sha
    gh("PUT", "contents/backend.json", body)
    print("公网后端已发布：" + url, flush=True)

def ensure_server():
    if os.system(f"curl -fsS http://127.0.0.1:{PORT}/ >/dev/null 2>&1") == 0: return
    subprocess.Popen(["python3", str(ROOT / "server.py"), "--host", "0.0.0.0",
                      "--port", PORT, "--data-dir", DATA_DIR],
                     stdout=open("/tmp/family-menu-backend.log", "a"), stderr=subprocess.STDOUT)
    time.sleep(1)

def main():
    while True:
        ensure_server()
        proc = subprocess.Popen(["cloudflared", "tunnel", "--url", f"http://127.0.0.1:{PORT}",
                                 "--no-autoupdate"], text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT)
        url = None
        for line in proc.stdout:
            m = URL_RE.search(line)
            if m and not url:
                url = m.group(0)
                try: publish(url)
                except Exception as e: print("发布失败：" + str(e), flush=True)
        proc.wait()
        print("隧道断开，3 秒后重连", flush=True)
        time.sleep(3)

if __name__ == "__main__": main()
