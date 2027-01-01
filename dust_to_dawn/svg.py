# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""剪影 PNG → SVG：沿像素边界描出所有轮廓（含内部的洞），化简成多边形，用 evenodd 填充。
不依赖 GPL 的 potrace；浏览器端用的是 imagetracerjs（Unlicense），两边输出会略有不同。"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

# 方向：右、下、左、上（y 朝下）
_DIRS = [(1, 0), (0, 1), (-1, 0), (0, -1)]


def _edges(m: np.ndarray) -> dict:
    """形状内部始终在前进方向的右手边。返回 起点 → [终点…]。"""
    p = np.pad(m.astype(bool), 1)
    out: dict = {}

    def add(a, b):
        out.setdefault(a, []).append(b)

    up, down = p[:-1, :], p[1:, :]  # 横向边界：上下两格不同
    for y, x in zip(*np.nonzero(up != down)):
        yy = y + 1
        if down[y, x]:
            add((x, yy), (x + 1, yy))
        else:
            add((x + 1, yy), (x, yy))
    left, right = p[:, :-1], p[:, 1:]  # 纵向边界：左右两格不同
    for y, x in zip(*np.nonzero(left != right)):
        xx = x + 1
        if left[y, x]:
            add((xx, y), (xx, y + 1))
        else:
            add((xx, y + 1), (xx, y))
    return out


def _loops(edges: dict) -> list:
    loops = []
    while edges:
        start = next(iter(edges))
        cur, prev_dir, pts = start, None, [start]
        while True:
            outs = edges.get(cur)
            if not outs:
                break
            if len(outs) > 1 and prev_dir is not None:
                # 对角相接的地方有两条出路：优先右转，再直行，再左转（规则一致就能闭合）
                order = [(prev_dir + 1) % 4, prev_dir, (prev_dir + 3) % 4]

                def rank(b, cur=cur, order=order):
                    d = _DIRS.index((b[0] - cur[0], b[1] - cur[1]))
                    return order.index(d) if d in order else 9

                outs.sort(key=rank)
            nxt = outs.pop(0)
            if not outs:
                del edges[cur]
            prev_dir = _DIRS.index((nxt[0] - cur[0], nxt[1] - cur[1]))
            cur = nxt
            if cur == start:
                break
            pts.append(cur)
        if len(pts) >= 3:
            loops.append(pts)
    return loops


def _rdp(pts: np.ndarray, eps: float) -> np.ndarray:
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    ab = b - a
    n = np.hypot(*ab)
    r = pts - a
    d = np.abs(ab[0] * r[:, 1] - ab[1] * r[:, 0]) / n if n else np.hypot(r[:, 0], r[:, 1])
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([_rdp(pts[: i + 1], eps)[:-1], _rdp(pts[i:], eps)])
    return np.vstack([a, b])


def _simplify(loop: list, eps: float) -> np.ndarray:
    pts = np.array(loop, dtype=np.float64)
    # 闭合多边形：从离起点最远的点切成两段分别化简
    far = int(np.argmax(np.hypot(*(pts - pts[0]).T)))
    a = _rdp(pts[: far + 1], eps)
    b = _rdp(np.vstack([pts[far:], pts[:1]]), eps)
    return np.vstack([a[:-1], b[:-1]])


def mask_to_svg(mask: np.ndarray, eps: float = 0.9, min_area: float = 6.0, color: str = "#000") -> str:
    h, w = mask.shape
    parts = []
    for loop in _loops(_edges(mask)):
        poly = _simplify(loop, eps) - 1  # 去掉 pad 的偏移
        if len(poly) < 3:
            continue
        x, y = poly[:, 0], poly[:, 1]
        if abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2 < min_area:
            continue
        parts.append("M" + " ".join(f"{px:g},{py:g}" for px, py in poly) + "Z")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
            f'<path fill="{color}" fill-rule="evenodd" d="{"".join(parts)}"/></svg>\n')


def png_to_svg(png: str | Path, out: str | Path | None = None, **kw) -> Path:
    png = Path(png)
    a = np.asarray(Image.open(png).convert("RGBA"))[:, :, 3] > 128
    out = Path(out) if out else png.with_suffix(".svg")
    out.write_text(mask_to_svg(a, **kw), encoding="utf-8")
    return out
