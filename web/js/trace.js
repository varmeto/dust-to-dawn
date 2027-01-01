// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 浏览器里取轮廓：和 dust_to_dawn/trace.py 同一套规则（透明底 / 纯色底按色差 / 填洞 / 加粗 / 去斑点 / 边缘淡出 / 裁边），
// 不用起 Python 服务。照片抠图要 rembg，只能交给本机服务。
(function () {
	"use strict";
	const MAX_IN = 1600, MAX_OUT = 900;

	function loadImage(file) {
		return new Promise((ok, bad) => {
			const url = URL.createObjectURL(file), im = new Image();
			im.onload = () => { URL.revokeObjectURL(url); ok(im); };
			im.onerror = () => { URL.revokeObjectURL(url); bad(new Error("图片读不了")); };
			im.src = url;
		});
	}
	function pixels(im) {
		const s = Math.min(1, MAX_IN / Math.max(im.naturalWidth, im.naturalHeight));
		const w = Math.max(1, Math.round(im.naturalWidth * s)), h = Math.max(1, Math.round(im.naturalHeight * s));
		const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
		const ctx = cv.getContext("2d", { willReadFrequently: true }); ctx.drawImage(im, 0, 0, w, h);
		return { w, h, d: ctx.getImageData(0, 0, w, h).data };
	}
	function border({ w, h, d }) {
		const k = Math.max(2, Math.floor(Math.min(w, h) / 40)), out = [];
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			if (y >= k && y < h - k && x >= k && x < w - k) { x = w - k - 1; continue; }
			const o = (y * w + x) * 4; out.push([d[o], d[o + 1], d[o + 2]]);
		}
		return out;
	}
	const median = (a) => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
	function bgColor(px) { const b = border(px); return [0, 1, 2].map((c) => median(b.map((p) => p[c]))); }
	function detect(px) {
		const { d } = px; let semi = 0;
		for (let i = 3; i < d.length; i += 4) if (d[i] < 250) semi++;
		if (semi / (d.length / 4) > 0.02) return "alpha";
		const b = border(px), bg = [0, 1, 2].map((c) => median(b.map((p) => p[c])));
		const sp = b.map((p) => Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2])).sort((p, q) => p - q);
		return sp[Math.floor(sp.length * 0.9)] < 28 ? "clean" : "photo";
	}
	// 3×3 膨胀 n 次
	function dilate(m, w, h, n) {
		let a = m;
		for (let k = 0; k < n; k++) {
			const b = new Uint8Array(w * h);
			for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
				const i = y * w + x; if (a[i]) { b[i] = 1; continue; }
				if ((x > 0 && a[i - 1]) || (x < w - 1 && a[i + 1]) || (y > 0 && a[i - w]) || (y < h - 1 && a[i + w])) b[i] = 1;
			}
			a = b;
		}
		return a;
	}
	// 从四边往里灌，灌不到的空白就是洞
	function fillHoles(m, w, h) {
		const seen = new Uint8Array(w * h), st = [];
		const push = (i) => { if (!m[i] && !seen[i]) { seen[i] = 1; st.push(i); } };
		for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
		for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
		while (st.length) { const i = st.pop(), x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
		const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) out[i] = m[i] || !seen[i] ? 1 : 0;
		return out;
	}
	// 去掉比最大那块的 0.5% 还小的连通块
	function despeckle(m, w, h) {
		const lab = new Int32Array(w * h), sizes = [0], st = [];
		for (let s = 0; s < w * h; s++) {
			if (!m[s] || lab[s]) continue;
			const id = sizes.length; let n = 0; lab[s] = id; st.push(s);
			while (st.length) {
				const i = st.pop(), x = i % w; n++;
				for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && m[j] && !lab[j]) { lab[j] = id; st.push(j); }
			}
			sizes.push(n);
		}
		const keep = Math.max(Math.max(...sizes) * 0.005, 12); let dropped = 0;
		for (let k = 1; k < sizes.length; k++) if (sizes[k] < keep) dropped++;
		const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) out[i] = lab[i] && sizes[lab[i]] >= keep ? 1 : 0;
		return { m: out, dropped };
	}
	// 主体碰到图片边缘的那一侧做一段淡出
	function edgeFade(m, w, h) {
		const fade = new Float32Array(w * h).fill(1), cut = [];
		let x0 = w, x1 = -1, y0 = h, y1 = -1;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		if (x1 < 0) return { fade, cut };
		const sm = (t) => t * t * (3 - 2 * t), cov = (get, n) => { let c = 0; for (let i = 0; i < n; i++) c += get(i); return c / n; };
		const sides = [
			["上边", cov((x) => m[x], w), y1 - y0 + 1, (x, y) => y],
			["下边", cov((x) => m[(h - 1) * w + x], w), y1 - y0 + 1, (x, y) => h - 1 - y],
			["左边", cov((y) => m[y * w], h), x1 - x0 + 1, (x) => x],
			["右边", cov((y) => m[y * w + w - 1], h), x1 - x0 + 1, (x) => w - 1 - x],
		];
		for (const [name, c, ext, dist] of sides) {
			if (c < 0.03) continue;
			cut.push(name); const b = Math.max(4, ext * 0.18);
			for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fade[y * w + x] *= sm(Math.min(1, dist(x, y) / b));
		}
		return { fade, cut };
	}

	// opts: { mode: auto|clean|photo, fill: silhouette|photo, threshold, invert, fillHoles, thicken }
	async function trace(file, opts = {}) {
		const im = await loadImage(file), px = pixels(im), { w, h, d } = px, notes = [];
		const kind = !opts.mode || opts.mode === "auto" ? detect(px) : opts.mode;
		if (kind === "photo") { const e = new Error("照片要先抠图，这一步要本机服务（dtd studio）"); e.needServer = true; throw e; }
		let m = new Uint8Array(w * h), cnt = 0;
		if (kind === "alpha") for (let i = 0; i < w * h; i++) { m[i] = d[i * 4 + 3] > 128 ? 1 : 0; cnt += m[i]; }
		else {
			const bg = bgColor(px), th = opts.threshold == null ? 48 : +opts.threshold;
			for (let i = 0; i < w * h; i++) { const o = i * 4, v = Math.hypot(d[o] - bg[0], d[o + 1] - bg[1], d[o + 2] - bg[2]) > th; m[i] = (opts.invert ? !v : v) ? 1 : 0; cnt += m[i]; }
			if (cnt / (w * h) > 0.85 && !opts.invert) { for (let i = 0; i < w * h; i++) m[i] ^= 1; cnt = w * h - cnt; notes.push("前景占了大半张，按反色处理"); }
		}
		let thicken = +opts.thicken || 0;
		if (kind !== "alpha" && cnt / (w * h) < 0.04 && !thicken) { thicken = Math.max(1, Math.round(Math.max(w, h) / 400)); notes.push(`线条很细，自动加粗 ${thicken} 像素`); }
		if (thicken) m = dilate(m, w, h, thicken);
		if (opts.fillHoles) m = fillHoles(m, w, h);
		const ds = despeckle(m, w, h); m = ds.m; if (ds.dropped) notes.push(`去掉了 ${ds.dropped} 个小斑点`);
		const { fade, cut } = edgeFade(m, w, h);
		if (cut.length) notes.push(`主体被图片边缘切断（${cut.join("、")}），那一侧的粒子淡出`);

		// 出图：剪影 = 灰度放淡出系数、透明度放形状；原色 = 保留颜色、透明度乘淡出
		const outCv = document.createElement("canvas"); outCv.width = w; outCv.height = h;
		const octx = outCv.getContext("2d"), od = octx.createImageData(w, h), o = od.data;
		for (let i = 0; i < w * h; i++) {
			const j = i * 4;
			if (opts.fill === "photo") { o[j] = d[j]; o[j + 1] = d[j + 1]; o[j + 2] = d[j + 2]; o[j + 3] = m[i] ? Math.max(d[j + 3] / 255, 0.55) * fade[i] * 255 : 0; }
			else { const f = fade[i] * 255; o[j] = o[j + 1] = o[j + 2] = f; o[j + 3] = m[i] ? 255 : 0; }
		}
		octx.putImageData(od, 0, 0);
		// 裁边（留 4%）并缩到最长边 900
		let x0 = w, x1 = -1, y0 = h, y1 = -1;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		if (x1 < 0) throw new Error("没取到任何形状：换一张主体更清楚的图，或调一下阈值");
		const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
		x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + 1 + pad); y1 = Math.min(h, y1 + 1 + pad);
		const s = Math.min(1, MAX_OUT / Math.max(x1 - x0, y1 - y0));
		const fw = Math.max(1, Math.round((x1 - x0) * s)), fh = Math.max(1, Math.round((y1 - y0) * s));
		const fin = document.createElement("canvas"); fin.width = fw; fin.height = fh;
		const fctx = fin.getContext("2d"); fctx.imageSmoothingQuality = "high"; fctx.drawImage(outCv, x0, y0, x1 - x0, y1 - y0, 0, 0, fw, fh);
		let inside = 0; const fd = fctx.getImageData(0, 0, fw, fh).data; for (let i = 3; i < fd.length; i += 4) if (fd[i] > 128) inside++;
		const coverage = inside / (fw * fh);
		if (coverage < 0.06) notes.push("形状很细碎，拼出来可能不容易认出来");
		return { png: fin.toDataURL("image/png"), mode: kind, coverage, notes, w: fw, h: fh, canvas: fin };
	}

	// 剪影 → SVG：imagetracerjs（Unlicense）按黑白两色描，只留白色那层，改成黑色填充
	function toSVG(canvas) {
		const IT = window.ImageTracer; if (!IT) throw new Error("缺少 imagetracerjs");
		const w = canvas.width, h = canvas.height, src = canvas.getContext("2d").getImageData(0, 0, w, h).data;
		const bw = new ImageData(w, h);
		for (let i = 0; i < w * h; i++) { const v = src[i * 4 + 3] > 128 ? 255 : 0; bw.data[i * 4] = bw.data[i * 4 + 1] = bw.data[i * 4 + 2] = v; bw.data[i * 4 + 3] = 255; }
		const svg = IT.imagedataToSVG(bw, { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], colorsampling: 0, colorquantcycles: 1, ltres: 1, qtres: 1, pathomit: 8, roundcoords: 1, viewbox: true });
		const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
		doc.querySelectorAll("path").forEach((p) => { if (/rgb\(0,0,0\)/.test(p.getAttribute("fill") || "")) p.remove(); else { p.setAttribute("fill", "#000"); p.removeAttribute("stroke"); p.removeAttribute("stroke-width"); p.removeAttribute("opacity"); } });
		return new XMLSerializer().serializeToString(doc);
	}

	window.DTDTrace = { trace, toSVG };
})();
