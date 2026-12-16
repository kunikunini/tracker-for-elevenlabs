"""Local web server (127.0.0.1 only). Serves web/ and a small JSON API."""
import json
import threading
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from . import api, config, csv_import, db, metrics

STATIC_TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2",
}

_sync_lock = threading.Lock()
_sync_job = {"running": False, "stage": "", "current": 0, "total": 0, "error": None, "result": None, "finished_at": None}


def _set_job(**kw):
    with _sync_lock:
        _sync_job.update(kw)


def _run_sync():
    def progress(stage, current, total):
        _set_job(stage=stage, current=current, total=total)
    try:
        with db.connect() as conn:
            result = api.sync(conn, progress=progress)
            settings = db.get_settings(conn)
            if not settings.get("usd_jpy_rate"):
                try:
                    api.fetch_usd_jpy(conn)
                except api.ApiError:
                    pass
        _set_job(running=False, result=result, error=None, finished_at=db.now_iso())
    except Exception as e:  # report any failure to the UI instead of dying silently
        traceback.print_exc()
        _set_job(running=False, error=str(e), finished_at=db.now_iso())


def start_sync():
    with _sync_lock:
        if _sync_job["running"]:
            return False
        _sync_job.update(running=True, stage="start", current=0, total=0, error=None, result=None)
    threading.Thread(target=_run_sync, daemon=True).start()
    return True


def state(conn):
    s = db.get_settings(conn)
    return {
        "app": {"name": config.APP_NAME, "version": config.APP_VERSION},
        "settings": s,
        "api_key_set": bool(config.api_key()),
        "current": metrics.current(conn),
        "changes": {"d1": metrics.changes(conn, 1), "d7": metrics.changes(conn, 7), "d30": metrics.changes(conn, 30)},
        "monthly": metrics.monthly(conn),
        "series": metrics.series(conn),
        "earnings": db.earnings(conn),
        "use_cases": config.USE_CASES,
        "sync": dict(_sync_job),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "TrackerForElevenLabs"

    def log_message(self, fmt, *args):
        pass

    def _allowed_hosts(self):
        port = self.server.server_address[1]
        return {f"127.0.0.1:{port}", f"localhost:{port}"}

    def _check_origin(self):
        """Block DNS-rebinding and cross-site requests: the page must be ours."""
        if self.headers.get("Host", "") not in self._allowed_hosts():
            return False
        origin = self.headers.get("Origin")
        if origin and urlparse(origin).netloc not in self._allowed_hosts():
            return False
        return True

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 20_000_000:
            raise ValueError("Request too large.")
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def do_GET(self):
        if not self._check_origin():
            return self._send(403, {"error": "forbidden"})
        path = urlparse(self.path).path
        try:
            if path == "/api/state":
                with db.connect() as conn:
                    return self._send(200, state(conn))
            if path == "/api/sync":
                return self._send(200, dict(_sync_job))
            return self._static(path)
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"error": str(e)})

    def _static(self, path):
        name = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (config.WEB_DIR / name).resolve()
        if config.WEB_DIR.resolve() not in target.parents or not target.is_file() or target.suffix not in STATIC_TYPES:
            return self._send(404, {"error": "not found"})
        return self._send(200, target.read_bytes(), STATIC_TYPES[target.suffix])

    def do_POST(self):
        if not self._check_origin():
            return self._send(403, {"error": "forbidden"})
        path = urlparse(self.path).path
        try:
            body = self._body()
            with db.connect() as conn:
                if path == "/api/settings":
                    key = str(body.pop("api_key", "") or "").strip()
                    if key:
                        config.save_env_value("ELEVENLABS_API_KEY", key)
                    db.set_settings(conn, {k: v for k, v in body.items() if k in db.DEFAULT_SETTINGS})
                    return self._send(200, state(conn))
                if path == "/api/sync":
                    started = start_sync()
                    return self._send(200 if started else 409, dict(_sync_job))
                if path == "/api/csv":
                    s = db.get_settings(conn)
                    result = csv_import.import_texts(conn, body.get("texts") or [], s["voice_id"])
                    return self._send(200, {"result": result, "state": state(conn)})
                if path == "/api/earnings":
                    vals = {}
                    for k in db.EARNING_FIELDS:
                        if body.get(k) not in (None, ""):
                            vals[k] = float(body[k]) if k == "revenue_usd" else int(float(body[k]))
                    if not vals:
                        raise ValueError("Enter at least one value.")
                    db.upsert_earning(conn, body.get("date") or db.today(), vals, source="manual", note=body.get("note", ""))
                    return self._send(200, state(conn))
                if path == "/api/earnings/delete":
                    db.delete_earning(conn, str(body.get("date") or ""))
                    return self._send(200, state(conn))
                if path == "/api/fx":
                    api.fetch_usd_jpy(conn)
                    return self._send(200, state(conn))
            return self._send(404, {"error": "not found"})
        except (ValueError, api.ApiError) as e:
            return self._send(400, {"error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"error": str(e)})


def run(port=config.DEFAULT_PORT, open_browser=True):
    with db.connect():
        pass
    httpd = None
    for p in range(port, port + 20):
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", p), Handler)
            break
        except OSError:
            continue
    if httpd is None:
        raise SystemExit(f"No free port between {port} and {port + 19}.")
    url = f"http://127.0.0.1:{httpd.server_address[1]}/"
    print(f"{config.APP_NAME} is running at {url}  (Ctrl+C to stop)")
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
