#!/usr/bin/env python3
"""Family dinner planner: standard-library only, multi-user synchronized."""
import argparse, base64, json, mimetypes, os, tempfile, threading, uuid
import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
MAX_BODY = 12 * 1024 * 1024
MAX_IMAGE = 8 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}
DEFAULT_SETTINGS = {
    "checked": [],
    "mealTimes": {"lunch": {"start": "11:00", "end": "14:00"},
                   "dinner": {"start": "17:00", "end": "21:00"}},
    "users": [{"id": "u1", "name": "我"}, {"id": "u2", "name": "另一半"}],
    "shoppingGeneratedDate": ""
}
LOCK = threading.Lock()

def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=".save-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(value, f, ensure_ascii=False, indent=2)
            f.write("\n"); f.flush(); os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name): os.unlink(name)

def normalize_settings(value):
    checked = value.get("checked", [])
    if not isinstance(checked, list): raise ValueError("勾选清单格式无效")
    meal_times = value.get("mealTimes", DEFAULT_SETTINGS["mealTimes"])
    if not isinstance(meal_times, dict): raise ValueError("餐段时间格式无效")
    normalized = json.loads(json.dumps(DEFAULT_SETTINGS))
    for meal in ("lunch", "dinner"):
        candidate = meal_times.get(meal, normalized["mealTimes"][meal])
        if not isinstance(candidate, dict) or not candidate.get("start") or not candidate.get("end"):
            raise ValueError("餐段时间格式无效")
        normalized["mealTimes"][meal] = {"start": str(candidate["start"]), "end": str(candidate["end"])}
    normalized["checked"] = checked
    users = value.get("users", DEFAULT_SETTINGS["users"])
    if not isinstance(users, list) or not users: raise ValueError("家庭用户格式无效")
    seen = set(); normalized_users = []
    for item in users:
        if not isinstance(item, dict): raise ValueError("家庭用户格式无效")
        uid, name = str(item.get("id", "")).strip(), str(item.get("name", "")).strip()
        if not uid or not name or uid in seen: raise ValueError("家庭用户格式无效")
        seen.add(uid); normalized_users.append({"id": uid, "name": name[:40]})
    normalized["users"] = normalized_users
    generated = value.get("shoppingGeneratedDate", "")
    if generated is not None and not isinstance(generated, str): raise ValueError("买菜清单日期格式无效")
    normalized["shoppingGeneratedDate"] = generated or ""
    return normalized

def normalize_state(value):
    dishes, plans, pending = value.get("dishes"), value.get("plans"), value.get("pending", [])
    if not isinstance(dishes, list) or not isinstance(plans, list) or not isinstance(pending, list):
        raise ValueError("菜品、计划和待安排菜单必须是列表")
    return dishes, plans, pending

class Handler(SimpleHTTPRequestHandler):
    server_version = "FamilyMenu/1.1"
    def __init__(self, *args, data_dir, access_code, **kwargs):
        self.data_dir = data_dir
        self.access_code = access_code
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, fmt, *args): print("[%s] %s" % (self.log_date_time_string(), fmt % args))
    def send_json(self, status, value):
        data = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data))); self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Access-Code")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers(); self.wfile.write(data)
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Access-Code")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()
    def authorized(self):
        return not self.access_code or self.headers.get("X-Access-Code") == self.access_code
    def rev(self):
        path = self.data_dir / "rev.json"
        if not path.exists(): return 0
        try: return int(json.loads(path.read_text(encoding="utf-8")).get("rev", 0))
        except (OSError, ValueError, json.JSONDecodeError): return 0
    def bump_rev(self):
        nxt = self.rev() + 1
        atomic_json(self.data_dir / "rev.json", {"rev": nxt})
        return nxt
    def check_rev(self, value):
        client = value.get("rev")
        if client is None: return
        try: client = int(client)
        except (TypeError, ValueError): raise ValueError("版本号格式无效")
        if client < self.rev():
            err = ValueError("数据已更新")
            err.status = 409
            err.rev = self.rev()
            raise err
    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length < 1 or length > MAX_BODY: raise ValueError("请求内容为空或超过大小限制")
        value = json.loads(self.rfile.read(length))
        if not isinstance(value, dict): raise ValueError("请求格式应为 JSON 对象")
        return value
    def load(self, name, default):
        path = self.data_dir / name
        if not path.exists(): return default
        try: return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError): raise ValueError("本地数据文件损坏：" + name)
    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            if not self.authorized(): self.send_json(401, {"error": "需要访问口令"}); return
            with LOCK:
                if path == "/api/state":
                    try: self.send_json(200, {"dishes": self.load("dishes.json", []), "plans": self.load("plans.json", []), "pending": self.load("pending.json", []), "rev": self.rev()})
                    except ValueError as e: self.send_json(500, {"error": str(e)})
                    return
                if path == "/api/settings":
                    try:
                        settings = self.load("settings.json", DEFAULT_SETTINGS)
                        if not isinstance(settings, dict): raise ValueError("设置格式无效")
                        merged = json.loads(json.dumps(DEFAULT_SETTINGS))
                        merged.update(settings)
                        if isinstance(settings.get("mealTimes"), dict):
                            merged["mealTimes"].update(settings["mealTimes"])
                        if isinstance(settings.get("users"), list) and settings["users"]:
                            merged["users"] = settings["users"]
                        merged["rev"] = self.rev()
                        self.send_json(200, merged)
                    except ValueError as e: self.send_json(500, {"error": str(e)})
                    return
                if path == "/api/rev":
                    self.send_json(200, {"rev": self.rev()}); return
            self.send_json(404, {"error": "接口不存在"}); return
        if path.startswith("/data/"):
            target = (self.data_dir / path.removeprefix("/data/")).resolve()
            if self.data_dir.resolve() not in target.parents or not target.is_file(): self.send_error(404); return
            data = target.read_bytes(); self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers(); self.wfile.write(data); return
        super().do_GET()
    def do_POST(self):
        path = urlparse(self.path).path
        try:
            value = self.read_json()
            if path.startswith("/api/") and not self.authorized():
                self.send_json(401, {"error": "需要访问口令"}); return
            with LOCK:
                if path in ("/api/state", "/api/settings", "/api/save"):
                    self.check_rev(value)
                if path == "/api/state":
                    dishes, plans, pending = normalize_state(value)
                    atomic_json(self.data_dir / "dishes.json", dishes); atomic_json(self.data_dir / "plans.json", plans)
                    atomic_json(self.data_dir / "pending.json", pending)
                    self.send_json(200, {"ok": True, "rev": self.bump_rev()}); return
                if path == "/api/settings":
                    normalized = normalize_settings(value)
                    atomic_json(self.data_dir / "settings.json", normalized)
                    self.send_json(200, {"ok": True, "rev": self.bump_rev()}); return
                if path == "/api/save":
                    dishes, plans, pending = normalize_state(value)
                    normalized = normalize_settings(value)
                    atomic_json(self.data_dir / "dishes.json", dishes); atomic_json(self.data_dir / "plans.json", plans)
                    atomic_json(self.data_dir / "pending.json", pending)
                    atomic_json(self.data_dir / "settings.json", normalized)
                    self.send_json(200, {"ok": True, "rev": self.bump_rev()}); return
                if path == "/api/image":
                    suffix = IMAGE_TYPES.get(value.get("type", ""))
                    if not suffix: raise ValueError("图片格式仅支持 JPG、PNG、WebP 或 GIF")
                    raw = base64.b64decode(value.get("data", ""), validate=True)
                    if not raw or len(raw) > MAX_IMAGE: raise ValueError("图片为空或超过 8 MB")
                    folder = self.data_dir / "images"; folder.mkdir(parents=True, exist_ok=True)
                    filename = uuid.uuid4().hex + suffix; (folder / filename).write_bytes(raw)
                    self.send_json(201, {"url": "/data/images/" + filename}); return
            self.send_json(404, {"error": "接口不存在"})
        except ValueError as e:
            payload = {"error": str(e) or "请求无效"}
            if hasattr(e, "rev"): payload["rev"] = e.rev
            self.send_json(getattr(e, "status", 400), payload)
        except (json.JSONDecodeError, base64.binascii.Error) as e: self.send_json(400, {"error": str(e) or "请求无效"})
        except OSError as e: self.send_json(500, {"error": "本地保存失败：" + str(e)})

def main():
    p = argparse.ArgumentParser(description="家庭菜单（多人同步 / 可公网部署）")
    p.add_argument("--host", default="auto", help="监听地址；默认绑定本机局域网 Wi-Fi 地址，公网部署用 0.0.0.0")
    p.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    p.add_argument("--data-dir", type=Path, default=Path(os.environ.get("DATA_DIR", str(ROOT / "data"))))
    p.add_argument("--code", default=os.environ.get("ACCESS_CODE", ""), help="访问口令；公网共享时建议设置")
    a = p.parse_args(); data_dir = a.data_dir.resolve(); data_dir.mkdir(parents=True, exist_ok=True)
    host = a.host
    if host == "auto":
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            probe.connect(("192.0.2.1", 80)); host = probe.getsockname()[0]
        except OSError: host = "127.0.0.1"
        finally: probe.close()
    handler = lambda *args, **kw: Handler(*args, data_dir=data_dir, access_code=a.code, **kw)
    server = ThreadingHTTPServer((host, a.port), handler)
    print(f"家庭菜单运行中：http://127.0.0.1:{a.port}")
    print(f"同一 Wi-Fi 手机地址：http://{host}:{a.port}（若显示 127.0.0.1，则用系统设置 > Wi-Fi > 详情 > TCP/IP 查看本机 IPv4，并以 --host 指定）")
    print(f"数据目录：{data_dir}；访问口令：{'已启用' if a.code else '未设置'}；版本同步：已启用")
    print("停止服务：按 Control-C")
    try: server.serve_forever()
    except KeyboardInterrupt: print("服务已停止")
    finally: server.server_close()

if __name__ == "__main__": main()
