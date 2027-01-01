# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
"""MCP 服务（stdio）：让 AI 加图案、设零点、改配置、打包导出。所有工具都改同一个工作区。"""
from __future__ import annotations

from pathlib import Path

from mcp.server.mcpserver import Image, MCPServer

from . import ops
from . import workspace as W

WS: Path = W.workspace()

app = MCPServer(
    name="dust-to-dawn",
    instructions=(
        "Particle countdown page builder. Typical flow: get_config → preview_shape (check the silhouette "
        "is recognisable) → add_shape → set_targets → build. Paths are local file paths on the machine "
        "running this server. mode=photo runs rembg background removal on CPU and takes 5–30 s."
    ),
)


@app.tool()
def get_config() -> dict:
    """Return the whole countdown.config.json of the workspace (targets, finale, shapes, sequence, palettes)."""
    return W.load(WS)


@app.tool()
def list_shapes() -> dict:
    """List built-in shapes, user shapes and the play sequence."""
    return ops.list_shapes(WS)


@app.tool()
def preview_shape(image_path: str, mode: str = "auto", fill: str = "silhouette", threshold: int = 48,
                  invert: bool = False, fill_holes: bool = False, thicken: int = 0) -> list:
    """Turn an image into a particle silhouette WITHOUT saving it, and return the result as a PNG plus notes.
    mode: auto | clean (icons, line art, flat backgrounds) | photo (rembg cut-out first).
    fill: silhouette (solid single colour) | photo (keep the photo's colours)."""
    from .trace import trace

    r = trace(image_path, mode=mode, fill=fill, threshold=threshold, invert=invert, fill_holes=fill_holes, thicken=thicken)
    info = f"mode used: {r.mode}; coverage: {r.coverage:.0%}; size: {r.image.width}x{r.image.height}"
    if r.notes:
        info += "; notes: " + " / ".join(r.notes)
    return [Image(data=r.png(), format="png"), info]


@app.tool()
def add_shape(image_path: str, name: str | None = None, mode: str = "auto", fill: str = "silhouette",
              threshold: int = 48, invert: bool = False, fill_holes: bool = False, thicken: int = 0,
              transition: str = "bloom", mood: str | None = None, scale: float | None = None,
              in_sequence: bool = True) -> dict:
    """Make a shape from an image, save it into the workspace and (by default) insert it into the play sequence.
    transition: bloom|grow|rain|spiral|tiles|sweep|burst|wave|roll|flow|strokes|converge.
    mood: fog|blue|fire|photo."""
    return ops.add_shape(WS, image_path, name=name, mode=mode, fill=fill, threshold=threshold, invert=invert,
                         fill_holes=fill_holes, thicken=thicken, transition=transition, mood=mood, scale=scale,
                         in_sequence=in_sequence)


@app.tool()
def remove_shape(name: str) -> bool:
    """Delete a user shape and drop it from the sequence."""
    return ops.remove_shape(WS, name)


@app.tool()
def set_targets(targets: list[dict]) -> list[dict]:
    """Replace the countdown targets. Each item: {"label": "Tokyo", "time": "2027-01-01T00:00:00", "timezone": "Asia/Tokyo"}.
    time is local wall-clock time in that IANA timezone."""
    return ops.set_targets(WS, targets)


@app.tool()
def set_sequence(sequence: list[dict]) -> list[dict]:
    """Replace the play sequence. Each item: {"shape": name|"cloud"|"text:Hello", "transition": ..., "mood": ..., "scale": 0.8, "hold": 12}."""
    cfg = ops.set_fields(WS, sequence=sequence)
    return cfg["sequence"]


@app.tool()
def set_options(title: str | None = None, finale: str | None = None, after_texts: list[str] | None = None,
                lang: str | None = None, sound: bool | None = None, palettes: dict | None = None) -> dict:
    """Change page options. finale: text the particles form at zero (e.g. "2027").
    palettes: {"fog"|"blue"|"fire"|"night"|"finale": ["#rrggbb", ...]}."""
    return ops.set_fields(WS, title=title, finale=finale, afterTexts=after_texts, lang=lang, sound=sound, palettes=palettes)


@app.tool()
def export_svg(name: str, output_path: str | None = None) -> str:
    """Export a user shape (by name) as an SVG silhouette file. Returns the SVG path."""
    from .svg import png_to_svg

    sp = W.load(WS).get("shapes", {}).get(name)
    if not sp:
        raise ValueError(f"no user shape named {name!r}")
    return str(png_to_svg(WS / sp["file"], Path(output_path) if output_path else None))


@app.tool()
def build(output_path: str | None = None, sound: bool | None = None) -> str:
    """Export a single self-contained HTML file (opens by double-click, or upload to any static host). Returns its path."""
    from .build import build as _build

    return str(_build(WS, Path(output_path) if output_path else None, sound=sound))


def run(ws: Path) -> None:
    global WS
    WS = ws
    W.init(ws)
    app.run("stdio")
