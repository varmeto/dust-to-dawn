# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""工作区：一个文件夹，里面一份 countdown.config.json 和一个 shapes/ 目录放剪影 PNG。"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

CONFIG = "countdown.config.json"
SHAPES = "shapes"
REPO = Path(__file__).resolve().parent.parent
WEB = REPO / "web"

BUILTINS = ["star", "heart", "tree", "gift", "cheers", "flake", "cap", "plane"]
TRANSITIONS = ["bloom", "grow", "rain", "spiral", "tiles", "sweep", "burst", "wave", "roll", "flow", "strokes", "converge"]
MOODS = ["fog", "blue", "fire", "photo"]

DEFAULT = {
    "title": "Countdown",
    "lang": "zh-CN",
    "targets": [
        {"label": "东京", "time": "2027-01-01T00:00:00", "timezone": "Asia/Tokyo"},
        {"label": "纽约", "time": "2027-01-01T00:00:00", "timezone": "America/New_York"},
    ],
    "finale": "2027",
    "afterTexts": [],
    "shapes": {},
    "sequence": [
        {"shape": "star", "transition": "bloom", "mood": "fog"},
        {"shape": "tree", "transition": "grow", "mood": "fog"},
        {"shape": "gift", "transition": "rain", "mood": "fog", "scale": 0.8},
        {"shape": "cloud", "mood": "blue", "hold": 8},
        {"shape": "plane", "transition": "spiral", "mood": "blue", "scale": 0.85},
        {"shape": "flake", "transition": "tiles", "mood": "blue", "scale": 0.85},
        {"shape": "cheers", "transition": "sweep", "mood": "fire", "scale": 0.9},
        {"shape": "heart", "transition": "burst", "mood": "fire", "scale": 0.8},
        {"shape": "cloud", "mood": "fog", "hold": 8},
    ],
    "palettes": {},
    "sound": True,
}


def workspace(path: str | os.PathLike | None = None) -> Path:
    p = Path(path or os.environ.get("DTD_WORKSPACE") or os.getcwd()).expanduser().resolve()
    return p


def load(ws: Path) -> dict:
    f = ws / CONFIG
    if not f.exists():
        raise FileNotFoundError(f"{f} 不存在，先运行 dtd init")
    return json.loads(f.read_text(encoding="utf-8"))


def save(ws: Path, cfg: dict) -> None:
    validate(cfg)
    f = ws / CONFIG
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(f)


def init(ws: Path, force: bool = False) -> Path:
    ws.mkdir(parents=True, exist_ok=True)
    (ws / SHAPES).mkdir(exist_ok=True)
    f = ws / CONFIG
    if f.exists() and not force:
        return f
    save(ws, json.loads(json.dumps(DEFAULT)))
    return f


def slug(name: str) -> str:
    s = re.sub(r"[^0-9A-Za-z_\-]+", "-", name).strip("-").lower()
    return s or "shape"


def validate(cfg: dict) -> None:
    from zoneinfo import ZoneInfo
    from datetime import datetime

    for t in cfg.get("targets", []):
        datetime.fromisoformat(t["time"])
        if t.get("timezone"):
            ZoneInfo(t["timezone"])
    names = set(BUILTINS) | set(cfg.get("shapes", {})) | {"cloud"}
    for i, s in enumerate(cfg.get("sequence", [])):
        k = s.get("shape", "cloud")
        if k not in names and not k.startswith("text:"):
            raise ValueError(f"sequence[{i}] 的图案 {k!r} 不存在")
        if s.get("transition") and s["transition"] not in TRANSITIONS:
            raise ValueError(f"sequence[{i}] 的过渡 {s['transition']!r} 不认识，可选：{', '.join(TRANSITIONS)}")
        if s.get("mood") and s["mood"] not in MOODS:
            raise ValueError(f"sequence[{i}] 的气氛 {s['mood']!r} 不认识，可选：{', '.join(MOODS)}")
    for k, v in cfg.get("palettes", {}).items():
        if k not in ("fog", "blue", "fire", "night", "finale"):
            raise ValueError(f"palettes 里的 {k!r} 不认识，可选 fog/blue/fire/night/finale")
        for c in v:
            if not re.fullmatch(r"#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", c):
                raise ValueError(f"颜色 {c!r} 要写成 #rrggbb")
