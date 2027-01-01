# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""命令行、本机工作台、MCP 共用的操作：都改同一份 countdown.config.json。"""
from __future__ import annotations

from pathlib import Path

from . import workspace as W


def add_shape(ws: Path, image, name: str | None = None, mode: str = "auto", fill: str = "silhouette",
              threshold: int = 48, invert: bool = False, fill_holes: bool = False, thicken: int = 0,
              model: str | None = None, transition: str = "bloom", mood: str | None = None,
              scale: float | None = None, in_sequence: bool = True, png: bytes | None = None) -> dict:
    """image：图片路径或字节。png 给了就直接用（工作台里已经预览过的结果），不再处理。"""
    from .trace import trace

    cfg = W.load(ws)
    if name is None:
        name = Path(str(image)).stem if isinstance(image, (str, Path)) else "shape"
    key = W.slug(name)
    if key in W.BUILTINS or key == "cloud":
        key = key + "-1"
    notes, used, cov = [], mode, None
    if png is None:
        r = trace(image, mode=mode, fill=fill, threshold=threshold, invert=invert, fill_holes=fill_holes,
                  thicken=thicken, model=model)
        png, used, cov, notes = r.png(), r.mode, r.coverage, r.notes
    (ws / W.SHAPES).mkdir(exist_ok=True)
    rel = f"{W.SHAPES}/{key}.png"
    (ws / rel).write_bytes(png)
    cfg.setdefault("shapes", {})[key] = {"file": rel, "fill": fill}
    if in_sequence and not any(s.get("shape") == key for s in cfg.get("sequence", [])):
        item = {"shape": key, "transition": transition, "mood": mood or ("photo" if fill == "photo" else "blue")}
        if scale:
            item["scale"] = scale
        seq = cfg.setdefault("sequence", [])
        # 插在最后一个“云”之前，保持一轮结尾散开
        at = len(seq) - 1 if seq and seq[-1].get("shape") == "cloud" else len(seq)
        seq.insert(at, item)
    W.save(ws, cfg)
    return {"name": key, "file": rel, "fill": fill, "mode": used, "coverage": cov, "notes": notes}


def remove_shape(ws: Path, name: str) -> bool:
    cfg = W.load(ws)
    sp = cfg.get("shapes", {}).pop(name, None)
    if not sp:
        return False
    cfg["sequence"] = [s for s in cfg.get("sequence", []) if s.get("shape") != name]
    W.save(ws, cfg)
    f = ws / sp["file"]
    if f.exists() and f.parent == ws / W.SHAPES:
        f.unlink()
    return True


def list_shapes(ws: Path) -> dict:
    cfg = W.load(ws)
    return {"builtin": W.BUILTINS, "user": cfg.get("shapes", {}), "sequence": cfg.get("sequence", [])}


def set_targets(ws: Path, targets: list[dict]) -> list[dict]:
    cfg = W.load(ws)
    clean = []
    for t in targets:
        clean.append({"label": t.get("label", ""), "time": t["time"], "timezone": t.get("timezone") or t.get("tz") or ""})
    cfg["targets"] = clean
    W.save(ws, cfg)
    return clean


def set_fields(ws: Path, **kw) -> dict:
    cfg = W.load(ws)
    for k, v in kw.items():
        if v is not None:
            cfg[k] = v
    W.save(ws, cfg)
    return cfg
