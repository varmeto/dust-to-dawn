# Third-party components

| Component | Where | License | Notes |
|---|---|---|---|
| Anton (font, latin subset) | `web/fonts/anton-400-latin.woff2` | SIL OFL 1.1 | `web/fonts/OFL-anton.txt` |
| Rajdhani (font, latin subset) | `web/fonts/rajdhani-*-latin.woff2` | SIL OFL 1.1 | `web/fonts/OFL-rajdhani.txt` |
| JetBrains Mono (font, latin subset) | `web/fonts/jetbrains-mono-400-latin.woff2` | SIL OFL 1.1 | `web/fonts/OFL-jetbrainsmono.txt` |
| imagetracerjs 1.2.6 | `web/vendor/imagetracer_v1.2.6.js` | Unlicense (public domain) | `web/vendor/LICENSE-imagetracerjs.txt`; used for SVG export in the browser |
| mulberry32 PRNG | `web/js/shapes.js` | Public domain | Tommy Ettinger's published snippet |
| Example photo of Grace Hopper | `examples/inputs/grace-hopper.jpg` | Public domain | Official U.S. Navy portrait by James S. Davis, 1984-01-20. Source: Wikimedia Commons, File:Grace_Hopper.jpg (copy shipped in matplotlib's sample data) |

Fonts are the latin subsets of the Google Fonts releases of Anton, Rajdhani and JetBrains Mono, self-hosted as WOFF2; the OFL texts come from the google/fonts repository.

Python dependencies are installed by the user from PyPI and are not redistributed here:
rembg (MIT), Pillow (MIT-CMU), NumPy (BSD-3), SciPy (BSD-3), numba (BSD-2), onnxruntime (MIT), mcp (MIT).
rembg models (isnet-general-use, u2netp) are Apache-2.0 and downloaded by the user.

Music and sound effects in `web/audio/` were composed as code and synthesized for this project (source: `music/score.py`); they are covered by the project license (MITNC-1.1; inside generated pages, by the Output Exception).
