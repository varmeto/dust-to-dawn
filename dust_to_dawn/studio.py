# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""本机工作台：只绑 127.0.0.1。上传图片 → 取轮廓 → 粒子预览 → 加进配置 → 打包。"""
from __future__ import annotations

import base64
import json
import mimetypes
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import ops
from . import workspace as W
from .build import build, runtime_config

MAX_UPLOAD = 25 * 1024 * 1024
_lock = threading.Lock()


def _inside(root: Path, rel: str) -> Path | None:
    p = (root / rel.lstrip("/")).resolve()
    return p if p.is_file() and (p == root or root in p.parents) else None


def make_handler(ws: Path):
    web = W.WEB.resolve()

    class H(BaseHTTPRequestHandler):
        server_version = "dtd-studio"

        def log_message(self, fmt, *args):
            pass

        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, obj, code=200):
            self._send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def _file(self, p: Path | None):
            if not p:
                return self._json({"error": "not found"}, 404)
            ctype = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            if p.suffix == ".js":
                ctype = "text/javascript; charset=utf-8"
            self._send(200, p.read_bytes(), ctype)

        def _body(self) -> bytes:
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_UPLOAD:
                raise ValueError("文件太大（上限 25 MB）")
            return self.rfile.read(n)

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            u = urlparse(self.path)
            path = u.path
            if path in ("/", "/studio", "/studio.html"):
                return self._file(web / "studio.html")
            if path in ("/preview", "/preview/"):
                return self._file(web / "index.html")
            if path in ("/countdown.config.json", "/preview/countdown.config.json"):
                return self._json(runtime_config(ws, W.load(ws), inline=False))
            if path == "/api/config":
                return self._json(W.load(ws))
            if path.startswith("/preview/"):
                path = path[len("/preview"):]
            if path.startswith("/shapes/"):
                return self._file(_inside(ws, path))
            if path == "/dist/countdown.html":
                return self._file(_inside(ws, path))
            return self._file(_inside(web, path))

        def do_POST(self):
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            try:
                if u.path == "/api/trace":
                    from .trace import trace

                    with _lock:  # 同一时间只跑一个抠图，CPU 不被占满
                        r = trace(self._body(), mode=q.get("mode", "auto"), fill=q.get("fill", "silhouette"),
                                  threshold=int(q.get("threshold", 48)), invert=q.get("invert") == "1",
                                  fill_holes=q.get("fill_holes") == "1", thicken=int(q.get("thicken", 0)))
                    return self._json({"png": "data:image/png;base64," + base64.b64encode(r.png()).decode(),
                                       "mode": r.mode, "coverage": r.coverage, "notes": r.notes,
                                       "w": r.image.width, "h": r.image.height})
                if u.path == "/api/shape":
                    body = self._body()
                    if not body.startswith(b"\x89PNG"):
                        raise ValueError("要先取轮廓再加")
                    with _lock:
                        r = ops.add_shape(ws, None, name=q.get("name") or "shape", fill=q.get("fill", "silhouette"),
                                          transition=q.get("transition", "bloom"), mood=q.get("mood") or None, png=body)
                    return self._json(r)
                if u.path == "/api/config":
                    d = json.loads(self._body() or b"{}")
                    with _lock:
                        if "targets" in d:
                            ops.set_targets(ws, d.pop("targets"))
                        keep = {k: d[k] for k in ("title", "finale", "sequence", "afterTexts", "palettes", "lang", "sound") if k in d}
                        cfg = ops.set_fields(ws, **keep)
                    return self._json(cfg)
                if u.path == "/api/build":
                    with _lock:
                        out = build(ws)
                    return self._json({"path": str(out), "url": "/dist/countdown.html", "size": out.stat().st_size})
                return self._json({"error": "not found"}, 404)
            except Exception as e:  # 工作台里把错误原样给页面看
                return self._json({"error": str(e)}, 400)

        def do_DELETE(self):
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            if u.path == "/api/shape":
                with _lock:
                    return self._json({"removed": ops.remove_shape(ws, q.get("name", ""))})
            return self._json({"error": "not found"}, 404)

    return H


def serve(ws: Path, port: int = 8931, host: str = "127.0.0.1") -> None:
    W.init(ws)
    httpd = ThreadingHTTPServer((host, port), make_handler(ws))
    print(f"工作台：http://{host}:{port}/   倒计时预览：http://{host}:{port}/preview/   工作区：{ws}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
