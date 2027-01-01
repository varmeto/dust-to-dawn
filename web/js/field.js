// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 倒计时页的粒子：几千颗带景深的墨珠，在 CPU 上做弹簧 + 有方向的流场，WebGL 画成有体积的圆球。
// 形状之间的过渡有三种编排：wave（一道波推过去）、roll（翻卷回滚）、burst（散开再聚拢）。
// 零点的烟花也是这些粒子：抽一部分升空、炸开、带着拖尾落下，再回到形状里。
(function () {
	"use strict";
	const S = window.CDShapes;

	const VS = `
attribute vec3 aPos; attribute vec2 aSize; attribute vec4 aCol;
uniform vec2 uScale; uniform float uPx; uniform float uFocus;
varying vec4 vCol; varying float vBlur; varying float vA;
void main(){
  float f = 4.0 / (4.0 - aPos.z);
  gl_Position = vec4(aPos.xy * uScale * f, 0.0, 1.0);
  float blur = clamp(abs(aPos.z - uFocus) * 1.15, 0.0, 1.0);
  vBlur = blur;
  vCol = aCol; vA = aSize.y;
  gl_PointSize = max(1.0, aSize.x * uPx * f * (1.0 + blur * 2.6));
}`;
	const FS = `
precision mediump float;
varying vec4 vCol; varying float vBlur; varying float vA;
uniform vec3 uLight;
void main(){
  // 柔边的点：没有高光、没有球体明暗；虚焦的点更大更淡
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float k = mix(3.2, 1.6, vBlur);
  float a = exp(-r2 * k) * (1.0 - r2);
  float g = vCol.a;
  float aa = a * vA / (1.0 + vBlur * 2.4);
  vec3 col = vCol.rgb * mix(1.0, 1.25, g);
  gl_FragColor = vec4(col * aa, aa * (1.0 - g * 0.9));
}`;
	const FADE_VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
	const FADE_FS = `precision mediump float; uniform float uA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uA); }`;

	function compile(gl, vs, fs) {
		const p = gl.createProgram();
		for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
			const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
			gl.attachShader(p, s);
		}
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
		return p;
	}
	const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
	const lerp = (a, b, t) => a + (b - a) * t;

	class Field {
		constructor(canvas, opt = {}) {
			this.cv = canvas;
			this.quiet = !!opt.quiet;
			const small = Math.min(innerWidth, innerHeight) < 620;
			this.N = opt.n || (small ? 18000 : 42000);
			this.drawN = this.N;
			this.dprCap = small ? 1.5 : 2;
			// 手机屏小、粒子挤得密，发光叠起来容易糊成一片白，整体淡一点
			this.alphaMul = small ? 0.9 : 1.6;
			const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
			if (!gl) throw new Error("no webgl");
			this.gl = gl;
			this.prog = compile(gl, VS, FS);
			this.fadeProg = compile(gl, FADE_VS, FADE_FS);
			this.fadeBuf = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, this.fadeBuf);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
			const N = this.N;
			this.P = new Float32Array(N * 3); this.V = new Float32Array(N * 3); this.T = new Float32Array(N * 3);
			this.D = new Float32Array(N); this.SZ = new Float32Array(N); this.R = new Float32Array(N);
			this.C = new Float32Array(N * 3); this.TC = new Float32Array(N * 3); this.G = new Float32Array(N); this.TG = new Float32Array(N);
			this.FW = new Float32Array(N); // 烟花：>0 时是剩余寿命（秒），-1 是正在升空
			this.FWC = new Float32Array(N * 3);
			this.loose = new Uint8Array(N);
			this.out = new Float32Array(N * 3); this.outS = new Float32Array(N * 2); this.outC = new Float32Array(N * 4);
			this.bufP = gl.createBuffer(); this.bufS = gl.createBuffer(); this.bufC = gl.createBuffer();
			const rnd = S.mulberry(2027);
			this.rnd = rnd;
			for (let i = 0; i < N; i++) {
				const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.9;
				this.P[i * 3] = Math.cos(a) * r * 1.4; this.P[i * 3 + 1] = Math.sin(a) * r; this.P[i * 3 + 2] = (rnd() - 0.5) * 1.2;
				const s = rnd();
				this.SZ[i] = 0.55 + s * 0.6 + (s > 0.985 ? 1.6 : 0);
				this.R[i] = rnd();
				this.loose[i] = rnd() < 0.04 ? 1 : 0;
				if (this.loose[i]) this.SZ[i] = rnd() < 0.12 ? 3.5 + rnd() * 3 : 0.8 + rnd() * 0.8;
			}
			this.ink = [0.04, 0.045, 0.07];
			this.setColor(this.ink, 0, true);
			this.t = 0; this.boost = 1; this.sizeMul = 1; this.colorRate = 0.6; this.EDGE = new Float32Array(this.N); this.SC = new Float32Array(this.N * 3); this.RES = new Uint8Array(this.N); this.ramp = 0.9; this.kMax = 26; this.kDamp = 6.4; this.shape = null; this.style = "wave"; this.roll = 0; this.swirl = 0; this.rollUntil = 0;
			this.turbBase = 0.05; this.fade = 0.62; this.formed = 0;
			this.mood = { tw: 0, kMul: 1, turb: 0.05, drift: 0 };
			this.center = [0, 0];
			this.layout = { cy: 0.12, h: 1.3 };
			this.cache = {};
			this.resize();
			addEventListener("resize", () => this.resize());
			const mv = (e) => { const r = this.cv.getBoundingClientRect(); this.ptr = { x: ((e.clientX - r.left) / r.width * 2 - 1) * this.A, y: 1 - (e.clientY - r.top) / r.height * 2, at: performance.now() }; };
			addEventListener("pointermove", mv, { passive: true }); addEventListener("pointerdown", mv, { passive: true });
			this.cloud(0);
		}

		resize() {
			const dpr = Math.min(devicePixelRatio || 1, this.dprCap) * (this.lowRes ? 0.66 : 1);
			const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight;
			this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.dpr = dpr;
			this.A = w / h; this.pxPerUnit = (h * dpr) / 2;
			this.gl.viewport(0, 0, this.cv.width, this.cv.height);
			if (this.lastShape) this.morph(this.lastShape, { style: "none" });
		}

		setColor(rgb, glow, now, spread = 0) {
			this.pal = null;
			for (let i = 0; i < this.N; i++) {
				const j = i * 3, k = spread ? (this.R[i] - 0.5) * spread : 0;
				this.TC[j] = Math.min(1, Math.max(0, rgb[0] + k)); this.TC[j + 1] = Math.min(1, Math.max(0, rgb[1] + k * 0.6)); this.TC[j + 2] = Math.min(1, Math.max(0, rgb[2] + k * 0.3));
				this.TG[i] = glow;
				if (now) { this.C[j] = this.TC[j]; this.C[j + 1] = this.TC[j + 1]; this.C[j + 2] = this.TC[j + 2]; this.G[i] = glow; }
			}
		}
		// 调色板：每颗粒子按自己的随机数在 base 里取一个颜色，再按在剪影里的高低轻微变明暗；
		// 落在剪影边缘的粒子换成 rim（亮一点的勾边）。换形状时边缘的粒子变了，会自动重算。
		setPalette(base, glow, rim, rate, fromShape) {
			this.pal = { base, glow, rim: rim || null, fromShape: fromShape || null };
			if (rate) this.colorRate = rate;
			this.recolor();
		}
		recolor() {
			const p = this.pal; if (!p) return;
			for (let i = 0; i < this.N; i++) {
				const j = i * 3, u = this.R[i] * (p.base.length - 1), a = Math.floor(u), f = u - a;
				const c0 = p.base[a], c1 = p.base[Math.min(p.base.length - 1, a + 1)];
				const h = 0.85 + 0.3 * Math.max(0, Math.min(1, (this.T[j + 1] + 1) / 2));
				let r = (c0[0] + (c1[0] - c0[0]) * f) * h, g = (c0[1] + (c1[1] - c0[1]) * f) * h, b = (c0[2] + (c1[2] - c0[2]) * f) * h;
				if (p.fromShape && this.shapeCols) { const c = p.fromShape(this.SC[j], this.SC[j + 1], this.SC[j + 2], this.R[i]); r = c[0]; g = c[1]; b = c[2]; }
				else if (p.rim && this.EDGE[i]) { const m = 0.75; r += (p.rim[0] - r) * m; g += (p.rim[1] - g) * m; b += (p.rim[2] - b) * m; }
				this.TC[j] = Math.min(1, r); this.TC[j + 1] = Math.min(1, g); this.TC[j + 2] = Math.min(1, b);
				this.TG[i] = p.glow;
			}
		}

		shapePts(key) {
			if (this.cache[key]) return this.cache[key];
			let spec = S.imgSpecs[key] || S[key];
			if (!spec) spec = S.text(key.replace(/^text:/, ""));
			const s = S.sample(spec.draw, spec.W, spec.H, this.N, key.length * 131 + 7, spec.weighted);
			return (this.cache[key] = s);
		}

		// 自由飘的一团：没有形状时的样子
		cloud(delay = 0) {
			this.lastShape = "cloud"; this.idle = true;
			const rnd = S.mulberry(99);
			const pts = new Float32Array(this.N * 2);
			for (let i = 0; i < this.N; i++) {
				// 空闲时散成一条横贯画面的星河带，不像任何东西
				const u = rnd() * 2 - 1, g = (rnd() + rnd() + rnd() - 1.5) / 1.5;
				pts[i * 2] = u * this.A * 1.05; pts[i * 2 + 1] = 0.12 + Math.sin(u * 2.4 + 0.6) * 0.22 + g * (0.12 + 0.1 * Math.abs(u));
			}
			this.applyTargets(pts, 1, { style: "wave", delay, h: 1, cy: 0 });
			this.turbBase = 0.35;
		}

		// 最后一分钟的光环：一圈粗细不匀的环
		ring(opts) {
			this.lastShape = "ring";
			const rnd = S.mulberry(7), pts = new Float32Array(this.N * 2);
			for (let i = 0; i < this.N; i++) { const a = rnd() * Math.PI * 2, r = Math.min(0.42, this.A * 0.8) + (rnd() + rnd() - 1) * (0.012 + 0.01 * Math.sin(a * 3)); pts[i * 2] = Math.cos(a) * r; pts[i * 2 + 1] = Math.sin(a) * r; }
			this.applyTargets(pts, 1, { ...opts, cy: this.layout.cyRing != null ? this.layout.cyRing : this.layout.cy - 0.05 });
		}
		// 一震：所有粒子从中心往外推一下，弹簧再拉回去
		kick(f) {
			const [cx, cy] = this.center;
			for (let i = 0; i < this.N; i++) { const j = i * 3; if (this.FW[i]) continue; const dx = this.P[j] - cx, dy = this.P[j + 1] - cy, l = Math.hypot(dx, dy) + 0.08; const k = f * (0.6 + this.R[i] * 0.8); this.V[j] += (dx / l) * k; this.V[j + 1] += (dy / l) * k; this.V[j + 2] += (this.R[i] - 0.5) * k * 1.5; this.D[i] = Math.max(this.D[i], this.t + 0.05); }
		}
		// 变成某个形状。opts.style: wave / roll / burst / none
		morph(key, opts = {}) {
			this.lastShape = key;
			if (opts.mood) this.mood = { tw: 0, kMul: 1, turb: 0.05, drift: 0, ...opts.mood };
			if (key === "cloud") return this.cloud();
			if (key === "ring") return this.ring(opts);
			const s = this.shapePts(key);
			const L = this.layout;
			// 高度按版面定，太宽的形状按宽度收
			let h = opts.h || L.h;
			const maxW = this.A * 2 * (L.wFrac || 0.86);
			if (h * s.aspect > maxW) h = maxW / s.aspect;
			this.idle = false;
			this.applyTargets(s.pts, h, { ...opts, edge: s.edge, cols: s.cols });
			this.turbBase = this.mood.turb;
		}

		applyTargets(pts, h, opts) {
			const N = this.N, t = this.t, L = this.layout, rnd = this.rnd;
			const style = opts.style || "wave";
			const dir = opts.dir == null ? 0 : opts.dir; // 波的方向（弧度），0 = 从左往右
			const cx = 0, cy = opts.cy == null ? L.cy : opts.cy;
			const cos = Math.cos(dir), sin = Math.sin(dir);
			// 墨滴晕开：先在剪影里挑几个落点，离落点近的先到
			const drops = [];
			if (style === "bloom") for (let q = 0; q < 5; q++) { const k = Math.floor(rnd() * N); drops.push([pts[k * 2], pts[k * 2 + 1]]); }
			// 按同一个方向给“现在的位置”和“新的点”排序再一一对应，过渡就是成片推过去，不是乱换
			const idx = Array.from({ length: N }, (_, i) => i);
			const key = (x, y) => x * cos + y * sin;
			idx.sort((a, b) => key(this.P[a * 3], this.P[a * 3 + 1]) - key(this.P[b * 3], this.P[b * 3 + 1]));
			const tid = Array.from({ length: N }, (_, i) => i);
			tid.sort((a, b) => key(pts[a * 2], pts[a * 2 + 1]) - key(pts[b * 2], pts[b * 2 + 1]));
			for (let n = 0; n < N; n++) {
				const i = idx[n], k = tid[n], j = i * 3;
				this.RES[i] = opts.reserve && !this.loose[i] && this.R[i] < opts.reserve ? 1 : 0;
				if (this.loose[i] || this.RES[i]) {
					this.T[j] = (rnd() - 0.5) * this.A * 2.1; this.T[j + 1] = (rnd() - 0.5) * 2.1; this.T[j + 2] = rnd() < 0.5 ? -1.2 - rnd() * 0.8 : 0.9 + rnd() * 0.9;
				} else {
					this.EDGE[i] = opts.edge ? opts.edge[k] : 0;
					if (opts.cols) { this.SC[j] = opts.cols[k * 3]; this.SC[j + 1] = opts.cols[k * 3 + 1]; this.SC[j + 2] = opts.cols[k * 3 + 2]; }
					this.T[j] = cx + pts[k * 2] * h; this.T[j + 1] = cy + pts[k * 2 + 1] * h; this.T[j + 2] = opts.zFar ? -0.7 - this.R[i] * 1.4 : (this.R[i] - 0.5) * 0.28 * (opts.flat ? 0.3 : 1);
				}
				const along = n / N;
				let d = 0;
				if (style === "wave") d = along * 1.5;
				else if (style === "roll") d = 0.15 + along * 0.6 + this.R[i] * 0.35;
				else if (style === "burst") d = 0.35 + this.R[i] * 0.5;
				else if (style === "snap") d = this.R[i] * 0.12;
				else if (style === "spiral") d = 0.1 + Math.min(1, Math.hypot(pts[k * 2], pts[k * 2 + 1]) * 1.9) * 1.3 + this.R[i] * 0.2;
				else if (style === "grow") d = (pts[k * 2 + 1] + 0.5) * 2.1 + this.R[i] * 0.25;
				else if (style === "rain") d = (0.5 - pts[k * 2 + 1]) * 2.4 + this.R[i] * 0.5; // 从上往下飘落成形
				else if (style === "sweep") d = (pts[k * 2] * cos + 0.8) * 1.4 + this.R[i] * 0.08; // 一道光带扫过
				else if (style === "tiles") { const cx2 = Math.floor((pts[k * 2] + 1) * 7), cy2 = Math.floor((pts[k * 2 + 1] + 1) * 7); const hsh = Math.sin(cx2 * 12.99 + cy2 * 78.23) * 43758.5; d = (hsh - Math.floor(hsh)) * 2.2; } // 像素拼图一块块翻上来
				else if (style === "bloom") { let m = 9; for (const c of drops) m = Math.min(m, Math.hypot(pts[k * 2] - c[0], pts[k * 2 + 1] - c[1])); d = m * 4.2 + this.R[i] * 0.15; }
				else if (style === "none") d = -10;
				this.D[i] = t + (opts.delay || 0) + d;
				if (style === "rain" && !this.loose[i]) { this.V[j + 1] += 0.4 + this.R[i] * 0.3; this.V[j] += (this.R[i] - 0.5) * 0.6; }
				if (style === "tiles" && !this.loose[i]) { this.V[j + 2] += (this.R[i] < 0.5 ? -1 : 1) * 1.6; }
				if (style === "grow" && !this.loose[i]) { // 从下面升上来：先沉到底，再往上长
					this.V[j + 1] -= 0.25 + this.R[i] * 0.3;
				}
				if (style === "burst") { // 先向外推一把
					const dx = this.P[j] - cx, dy = this.P[j + 1] - cy, len = Math.hypot(dx, dy) + 0.05;
					const f = 0.9 + this.R[i] * 0.9;
					this.V[j] += (dx / len) * f; this.V[j + 1] += (dy / len) * f; this.V[j + 2] += (this.R[i] - 0.5) * 2;
				}
				if (style === "none" && this.quiet) { this.P[j] = this.T[j]; this.P[j + 1] = this.T[j + 1]; this.P[j + 2] = this.T[j + 2]; }
			}
			this.center = [cx, cy];
			this.style = style;
			this.anyRes = !!opts.reserve;
			this.shapeCols = !!opts.cols;
			this.recolor();
			this.ramp = style === "snap" ? 0.2 : 0.9; this.kMax = style === "snap" ? 90 : 26; this.kDamp = style === "snap" ? 15 : 6.4;
			this.depth = opts.flat ? 0.3 : 1;
			this.roll = style === "roll" ? 2.6 : 0;
			this.swirl = style === "roll" ? 0.9 : style === "spiral" ? 3.2 : style === "wave" ? 0.25 : 0;
			this.rollFrom = t; this.rollLen = style === "roll" ? 2.6 : style === "spiral" ? 3.2 : 1.8;
		}

		// 烟花：count 颗，从 x 处升空，在 (x, y) 炸开
		shell(x, y, colors, opts = {}) {
			const n = opts.n || Math.round(this.drawN / 34);
			const picks = [];
			for (let tries = 0; picks.length < n && tries < n * 6; tries++) {
				const i = Math.floor(this.rnd() * this.drawN);
				if (this.FW[i] === 0 && !this.loose[i] && (!this.anyRes || this.RES[i])) picks.push(i);
			}
			const sx = x + (this.rnd() - 0.5) * 0.2, sy = -1.15;
			const rise = 1.05 + this.rnd() * 0.25;
			const shellObj = { picks, x, y, sx, sy, at: this.t + rise, burst: false, colors, kind: opts.kind || (this.rnd() < 0.3 ? "willow" : this.rnd() < 0.5 ? "ring" : "peony") };
			for (const i of picks) {
				const j = i * 3;
				this.FW[i] = -1;
				this.P[j] = sx + (this.rnd() - 0.5) * 0.02; this.P[j + 1] = sy - this.rnd() * 0.25; this.P[j + 2] = (this.rnd() - 0.5) * 0.1;
				this.V[j] = (x - sx) / rise; this.V[j + 1] = (y - sy) / rise + 0.32 * rise; this.V[j + 2] = 0;
				const c = colors[Math.floor(this.rnd() * colors.length)];
				this.FWC[j] = c[0]; this.FWC[j + 1] = c[1]; this.FWC[j + 2] = c[2];
				this.C[j] = 1; this.C[j + 1] = 0.85; this.C[j + 2] = 0.6; this.G[i] = 1;
			}
			(this.shells || (this.shells = [])).push(shellObj);
		}

		step(dt) {
			dt = Math.min(dt, 1 / 30);
			this.t += dt;
			const t = this.t, N = this.N, P = this.P, V = this.V, T = this.T;
			const quiet = this.quiet;
			const rollEnv = this.roll ? Math.max(0, 1 - (t - this.rollFrom) / this.rollLen) : 0;
			const swEnv = this.swirl ? Math.max(0, 1 - (t - this.rollFrom) / this.rollLen) : 0;
			const [cx, cy] = this.center;
			const pr = this.ptr && performance.now() - this.ptr.at < 120 ? this.ptr : null;
			// 烟花炸开
			if (this.shells) for (const s of this.shells) if (!s.burst && t >= s.at) {
				s.burst = true;
				const n = s.picks.length;
				s.picks.forEach((i, m) => {
					const j = i * 3;
					let dx, dy, dz;
					if (s.kind === "ring") { const a = (m / n) * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a) * 0.55; dz = Math.sin(a) * 0.8; }
					else { const u = this.rnd() * 2 - 1, a = this.rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u); dx = r * Math.cos(a); dy = r * Math.sin(a); dz = u; }
					const sp = (s.kind === "willow" ? 0.55 : 0.85) * (0.75 + this.rnd() * 0.25);
					P[j] = s.x; P[j + 1] = s.y;
					V[j] = dx * sp; V[j + 1] = dy * sp; V[j + 2] = dz * sp;
					this.FW[i] = s.kind === "willow" ? 3.2 + this.rnd() : 2.0 + this.rnd() * 0.8;
					this.C[j] = 1; this.C[j + 1] = 1; this.C[j + 2] = 1;
				});
			}
			if (this.shells) this.shells = this.shells.filter((s) => !s.burst || t < s.at + 0.1);

			for (let i = 0; i < N; i++) {
				const j = i * 3;
				let x = P[j], y = P[j + 1], z = P[j + 2];
				let ax = 0, ay = 0, az = 0;
				const fw = this.FW[i];
				if (fw !== 0) {
					// 烟花粒子：重力 + 空气阻力，颜色从白热褪到本色再熄
					if (fw > 0) {
						const drag = 1.25;
						ax -= V[j] * drag; ay -= V[j + 1] * drag + 0.32; az -= V[j + 2] * drag;
						this.FW[i] = Math.max(0, fw - dt);
						const life = this.FW[i];
						const k = Math.min(1, dt * 3);
						this.C[j] += (this.FWC[j] - this.C[j]) * k; this.C[j + 1] += (this.FWC[j + 1] - this.C[j + 1]) * k; this.C[j + 2] += (this.FWC[j + 2] - this.C[j + 2]) * k;
						this.G[i] = 1;
						if (life === 0) { this.D[i] = t + 0.3 + this.R[i] * 0.8; }
					} else {
						ay -= 0.32;
					}
				} else {
					const sinceD = t - this.D[i];
					const kRamp = quiet ? 1 : smooth(sinceD / this.ramp);
					const loose = this.loose[i];
					const K = loose ? 0.35 : this.kMax * kRamp;
					// 成形后稳住：过渡结束一秒左右以后，阻尼加大、去掉流场，粒子收敛到目标点停住，只剩亮度闪烁
					const settle = loose || this.idle ? 0 : smooth((sinceD - 1.0) / 1.0);
					const damp = loose ? 0.9 : 1.6 + this.kDamp * kRamp + 9 * settle;
					// 流场：几道旋转正弦叠成的流函数，取旋度，所以只会成股地流，不会原地乱抖
					if (loose && this.mood.drift) { ax += this.mood.drift; if (P[j] > this.A * 1.15) P[j] = -this.A * 1.15; }
					const turb = quiet ? 0 : (loose ? 0.22 + this.mood.drift : (this.idle ? this.turbBase : 0) + 0.9 * (1 - kRamp) * (1 - settle));
					if (turb > 0) {
						const s1 = Math.cos(1.7 * x + 1.1 * y + t * 0.31 + 1.0), s2 = Math.cos(-1.2 * x + 2.3 * y - t * 0.27 + 2.0), s3 = Math.cos(2.9 * x - 0.7 * y + t * 0.43 + this.R[i] * 0.6), s4 = Math.cos(0.6 * x + 3.1 * z - t * 0.21);
						ax += turb * (1.1 * s1 + 2.3 * s2 * 0.8 - 0.7 * s3 * 0.6);
						ay += turb * (-1.7 * s1 + 1.2 * s2 * 0.8 - 2.9 * s3 * 0.6 + 0.6 * s4 * 0.5);
						az += turb * (-3.1 * s4 * 0.5 + 0.8 * s1);
					}
					if (rollEnv > 0 && sinceD < 0.6) { // 翻卷：绕横轴转，前后翻过去
						ay += -this.roll * rollEnv * z * 2.2; az += this.roll * rollEnv * (y - cy) * 2.2;
					}
					if (swEnv > 0 && sinceD < (this.swirl > 2 ? 0.9 : 0.6)) { ax += -this.swirl * swEnv * (y - cy) * 2; ay += this.swirl * swEnv * (x - cx) * 2; }
					if (sinceD >= 0 || loose) { ax += K * (T[j] - x); ay += K * (T[j + 1] - y); az += K * (T[j + 2] - z); }
					ax -= V[j] * damp; ay -= V[j + 1] * damp; az -= V[j + 2] * damp;
					// 颜色慢慢跟上
					const kc = Math.min(1, dt * this.colorRate);
					this.C[j] += (this.TC[j] - this.C[j]) * kc; this.C[j + 1] += (this.TC[j + 1] - this.C[j + 1]) * kc; this.C[j + 2] += (this.TC[j + 2] - this.C[j + 2]) * kc;
					this.G[i] += (this.TG[i] - this.G[i]) * kc;
				}
				if (quiet && fw === 0) {
					const k = Math.min(1, dt * 2.2) * (t >= this.D[i] - 1.2 ? 1 : 0);
					P[j] += (T[j] - x) * k; P[j + 1] += (T[j + 1] - y) * k; P[j + 2] += (T[j + 2] - z) * k; V[j] = V[j + 1] = V[j + 2] = 0;
				} else {
					V[j] += ax * dt; V[j + 1] += ay * dt; V[j + 2] += az * dt;
					P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
				}
				if (P[j + 2] > 2.6) P[j + 2] = 2.6;
				if (pr && fw === 0) { // 鼠标或手指划过：推开一点，弹簧拉回原位
					const dx = P[j] - pr.x, dy = P[j + 1] - pr.y, d2 = dx * dx + dy * dy;
					if (d2 < 0.0144) { const k = (1 - d2 / 0.0144) * 9 * dt / (Math.sqrt(d2) + 0.02); V[j] += dx * k; V[j + 1] += dy * k; }
				}
				if (fw === 0 && this.avoid) for (const z of this.avoid) {
					const dx = (P[j] - z.x) / z.rx, dy = (P[j + 1] - z.y) / z.ry, d2 = dx * dx + dy * dy;
					if (d2 < 1) { const k = (1 - d2) * 3.2 * dt; V[j] += dx * k * 2; V[j + 1] += dy * k * 2; }
				}
			}
		}

		render() {
			const gl = this.gl, N = this.drawN, t = this.t;
			const out = this.out, outS = this.outS, outC = this.outC;
			const P = this.P;
			// 成形后的“波动”：一道慢波横着走过形状，前后起伏
			for (let i = 0; i < N; i++) {
				const j = i * 3, x = P[j], y = P[j + 1];
				out[j] = x; out[j + 1] = y; out[j + 2] = P[j + 2];
				outS[i * 2] = this.SZ[i] * (this.FW[i] !== 0 ? 0.75 : 1);
				let tw = 1;
				if (this.style === "sweep" && this.FW[i] === 0 && !this.loose[i]) { const q = t - this.D[i]; if (q > -0.25 && q < 0.6) tw = 1 + 1.6 * (1 - Math.abs(q - 0.15) / 0.45); }
				if (this.mood.tw && this.FW[i] === 0) { const ph = Math.sin(t * (1.1 + this.R[i] * 2.6) + this.R[i] * 47); tw = 1 - this.mood.tw * (ph > 0.55 ? 0 : 0.85 * (1 - Math.max(0, ph) / 0.55)); }
				outS[i * 2 + 1] = this.alphaMul * this.boost * tw * (this.FW[i] < 0 ? (i % 9 === 0 ? 0.9 : 0) : this.loose[i] ? 0.3 : (this.EDGE[i] ? 0.95 : 0.72));
				outC[i * 4] = this.C[j]; outC[i * 4 + 1] = this.C[j + 1]; outC[i * 4 + 2] = this.C[j + 2];
				let g = this.G[i];
				if (this.FW[i] > 0) g = Math.min(1, this.FW[i] / 0.6);
				outC[i * 4 + 3] = Math.min(1, Math.max(0, g));
			}
			// 拖尾：上一帧不清干净，按比例淡掉
			gl.useProgram(this.fadeProg);
			gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.fadeBuf);
			const lp = gl.getAttribLocation(this.fadeProg, "p");
			gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
			gl.uniform1f(gl.getUniformLocation(this.fadeProg, "uA"), this.quiet ? 1 : this.fade);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.disableVertexAttribArray(lp);

			gl.useProgram(this.prog);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const bind = (buf, data, name, size) => {
				const loc = gl.getAttribLocation(this.prog, name);
				gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
				gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
			};
			bind(this.bufP, out, "aPos", 3); bind(this.bufS, outS, "aSize", 2); bind(this.bufC, outC, "aCol", 4);
			gl.uniform2f(gl.getUniformLocation(this.prog, "uScale"), 1 / this.A, 1);
			gl.uniform1f(gl.getUniformLocation(this.prog, "uPx"), (this.pxPerUnit / this.dpr) * 0.0062 * this.dpr * this.sizeMul);
			gl.uniform1f(gl.getUniformLocation(this.prog, "uFocus"), 0);
			gl.uniform3f(gl.getUniformLocation(this.prog, "uLight"), -0.45, 0.6, 0.7);
			gl.drawArrays(gl.POINTS, 0, N);
		}

		// 自动降级：连续掉帧就少画点、降分辨率
		watch(dt) {
			this.fpsAcc = (this.fpsAcc || 0) + dt; this.fpsN = (this.fpsN || 0) + 1;
			if (this.fpsAcc > 2) {
				const avg = this.fpsAcc / this.fpsN;
				if (avg > 0.024 && this.drawN > 1500) { this.drawN = Math.max(1500, Math.floor(this.drawN * 0.72)); }
				if (avg > 0.03 && !this.lowRes) { this.lowRes = true; this.resize(); }
				this.fpsAcc = 0; this.fpsN = 0;
			}
		}

		start(onFrame) {
			let last = performance.now();
			const loop = (now) => {
				const dt = (now - last) / 1000; last = now;
				if (!document.hidden) {
					if (onFrame) onFrame(dt);
					this.step(dt); this.render(); this.watch(dt);
				}
				this.raf = requestAnimationFrame(loop);
			};
			this.raf = requestAnimationFrame(loop);
		}
	}
	window.CDField = Field;
})();
