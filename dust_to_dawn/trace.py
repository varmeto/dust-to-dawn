# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""把一张图片变成粒子能用的剪影 PNG。

干净的图（透明底 PNG、纯色底的图标、白底线稿）直接按透明度或和底色的差别取形；
照片先用 rembg 抠出主体再取形。输出是 RGBA PNG：
  fill="silhouette"：白色实心，透明度就是形状（粒子均匀铺满）
  fill="photo"：保留抠出来的原色，粒子按透明度当密度取点、带原色
"""
from __future__ import annotations

import io
import os
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage

MAX_SIDE = 900
MODELS_DIR = Path(os.environ.get("U2NET_HOME") or Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "dust-to-dawn" / "rembg")
DEFAULT_MODEL = os.environ.get("DTD_REMBG_MODEL", "isnet-general-use")
_sessions: dict = {}


@dataclass
class Result:
    image: Image.Image
    mode: str  # 实际用的取形方式：alpha / clean / photo
    coverage: float  # 形状占画面的比例
    notes: list = field(default_factory=list)

    def png(self) -> bytes:
        b = io.BytesIO()
        self.image.save(b, "PNG", optimize=True)
        return b.getvalue()


def _session(model: str):
    if model not in _sessions:
        os.environ.setdefault("U2NET_HOME", str(MODELS_DIR))
        # 只用 CPU：显卡留给别的任务
        os.environ.setdefault("OMP_NUM_THREADS", "4")
        from rembg import new_session

        _sessions[model] = new_session(model, providers=["CPUExecutionProvider"])
    return _sessions[model]


def _border(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    k = max(2, min(h, w) // 40)
    return np.concatenate([rgb[:k].reshape(-1, 3), rgb[-k:].reshape(-1, 3), rgb[:, :k].reshape(-1, 3), rgb[:, -k:].reshape(-1, 3)])


def detect(img: Image.Image) -> str:
    """猜这张图是哪一类：alpha（自带透明底）、clean（纯色底）、photo（照片）。"""
    if img.mode in ("RGBA", "LA") or "transparency" in img.info:
        a = np.asarray(img.convert("RGBA"))[:, :, 3]
        if (a < 250).mean() > 0.02:
            return "alpha"
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    b = _border(rgb)
    spread = np.linalg.norm(b - np.median(b, axis=0), axis=1)
    return "clean" if np.percentile(spread, 90) < 28 else "photo"


def _clean_mask(img: Image.Image, threshold: int, invert: bool) -> np.ndarray:
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    bg = np.median(_border(rgb), axis=0)
    dist = np.linalg.norm(rgb - bg, axis=2)
    m = dist > threshold
    return ~m if invert else m


def _tidy(mask: np.ndarray, fill_holes: bool, thicken: int, notes: list) -> np.ndarray:
    m = mask.astype(bool)
    if thicken > 0:
        m = ndimage.binary_dilation(m, iterations=thicken)
    if fill_holes:
        m = ndimage.binary_fill_holes(m)
    # 去掉零星的小斑点：比最大那块的 0.5% 还小的连通块不要
    lab, n = ndimage.label(m)
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = sizes >= max(sizes.max() * 0.005, 12)
        dropped = int((~keep).sum())
        m = keep[lab - 1] & (lab > 0)
        if dropped:
            notes.append(f"去掉了 {dropped} 个小斑点")
    return m


SIDES = {"top": "上边", "bottom": "下边", "left": "左边", "right": "右边"}


def _edge_fade(m: np.ndarray, band: float = 0.18):
    """主体碰到图片边缘的那一侧（照片里人像的胸口、建筑的地面），按离边缘的距离做一段淡出。
    返回 (淡出系数 0–1, 被切断的边)。"""
    h, w = m.shape
    fade = np.ones((h, w), np.float32)
    ys, xs = np.nonzero(m)
    if not len(xs):
        return fade, []
    ext_y, ext_x = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
    cut = []
    sm = lambda t: t * t * (3 - 2 * t)
    for side, line, ext in (("top", m[0], ext_y), ("bottom", m[-1], ext_y), ("left", m[:, 0], ext_x), ("right", m[:, -1], ext_x)):
        if line.mean() < 0.03:
            continue
        cut.append(SIDES[side])
        b = max(4.0, ext * band)
        if side in ("top", "bottom"):
            d = np.arange(h, dtype=np.float32) if side == "top" else np.arange(h, dtype=np.float32)[::-1]
            fade *= sm(np.clip(d / b, 0, 1))[:, None]
        else:
            d = np.arange(w, dtype=np.float32) if side == "left" else np.arange(w, dtype=np.float32)[::-1]
            fade *= sm(np.clip(d / b, 0, 1))[None, :]
    return fade, cut


def _crop(rgba: Image.Image, alpha: np.ndarray, pad: float = 0.04) -> Image.Image:
    ys, xs = np.nonzero(alpha > 8)
    if not len(xs):
        raise ValueError("没取到任何形状：换一张主体更清楚的图，或调一下阈值")
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    p = int(max(x1 - x0, y1 - y0) * pad)
    box = (max(0, x0 - p), max(0, y0 - p), min(rgba.width, x1 + p), min(rgba.height, y1 + p))
    out = rgba.crop(box)
    s = MAX_SIDE / max(out.size)
    if s < 1:
        out = out.resize((max(1, round(out.width * s)), max(1, round(out.height * s))), Image.LANCZOS)
    return out


def trace(
    data: bytes | str | Path | Image.Image,
    mode: str = "auto",
    fill: str = "silhouette",
    threshold: int = 48,
    invert: bool = False,
    fill_holes: bool = False,
    thicken: int = 0,
    model: str | None = None,
) -> Result:
    """mode: auto / clean / photo；fill: silhouette / photo。"""
    if isinstance(data, Image.Image):
        img = data
    elif isinstance(data, (bytes, bytearray)):
        img = Image.open(io.BytesIO(data))
    else:
        img = Image.open(Path(data).expanduser())
    img = ImageOps.exif_transpose(img)
    img.load()
    # 先缩到最长边 1600：抠图和取形都够用，CPU 上跑得快
    if max(img.size) > 1600:
        s = 1600 / max(img.size)
        img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    notes: list = []
    kind = detect(img) if mode == "auto" else mode
    if kind == "alpha":
        rgba = img.convert("RGBA")
        alpha = np.asarray(rgba)[:, :, 3] > 128
    elif kind == "clean":
        rgba = img.convert("RGBA")
        alpha = _clean_mask(img, threshold, invert)
        if alpha.mean() > 0.85 and not invert:
            alpha = ~alpha
            notes.append("前景占了大半张，按反色处理")
    elif kind == "photo":
        from rembg import remove

        rgba = remove(img.convert("RGB"), session=_session(model or DEFAULT_MODEL), post_process_mask=True)
        alpha = np.asarray(rgba)[:, :, 3] > 128
        notes.append(f"rembg 抠图（{model or DEFAULT_MODEL}，CPU）")
    else:
        raise ValueError(f"mode 只能是 auto / clean / photo，收到 {mode!r}")

    if kind != "alpha" and alpha.mean() < 0.04 and thicken == 0:
        thicken = max(1, round(max(img.size) / 400))
        notes.append(f"线条很细，自动加粗 {thicken} 像素")
    m = _tidy(alpha, fill_holes, thicken, notes)

    h, w = m.shape
    fade, cut_sides = _edge_fade(m)
    if cut_sides:
        notes.append("主体被图片边缘切断（" + "、".join(cut_sides) + "），那一侧的粒子淡出")
    if fill == "photo":
        arr = np.asarray(rgba.convert("RGBA")).copy()
        src_a = arr[:, :, 3].astype(np.float32) / 255 if kind in ("alpha", "photo") else np.ones((h, w), np.float32)
        arr[:, :, 3] = (np.where(m, np.maximum(src_a, 0.55) * fade, 0) * 255).astype(np.uint8)
        out = Image.fromarray(arr, "RGBA")
    else:
        # 边缘抗锯齿一点：用模糊后的形状当透明度
        a = ndimage.gaussian_filter(m.astype(np.float32), 0.7)
        arr = np.zeros((h, w, 4), np.uint8)
        # 红绿蓝三个通道放“淡出系数”：255 是实心，越暗粒子越稀、也不描亮边（取点时读红色通道）
        arr[:, :, :3] = (fade * 255).astype(np.uint8)[:, :, None]
        arr[:, :, 3] = (np.clip(a, 0, 1) * 255).astype(np.uint8)
        out = Image.fromarray(arr, "RGBA")
    out = _crop(out, np.asarray(out)[:, :, 3])
    cov = float((np.asarray(out)[:, :, 3] > 128).mean())
    if cov < 0.06:
        notes.append("形状很细碎，拼出来可能不容易认出来")
    return Result(out, kind, cov, notes)
