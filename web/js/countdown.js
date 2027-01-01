// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 粒子倒计时：一个或多个零点（各自时区），按服务器时间算；粒子的编排；零点烟花。
(function () {
	"use strict";
	// 配置：build 出来的页面把配置写在 window.DTD_CONFIG；开发时从同目录的 countdown.config.json 读
	async function loadConfig() {
		if (window.DTD_CONFIG) return window.DTD_CONFIG;
		const r = await fetch("countdown.config.json", { cache: "no-store" });
		return r.json();
	}
	loadConfig().then(main, (e) => { console.error("配置读不到：", e); });

	// 某时区的墙上时间（"2027-01-01T00:00:00"）换成 UTC 毫秒
	function zoned(iso, tz) {
		const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(iso);
		if (!m) return Date.parse(iso);
		const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
		if (!tz) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
		const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
		const wall = (t) => { const p = {}; for (const x of f.formatToParts(t)) p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second); };
		let g = want; for (let k = 0; k < 3; k++) g += want - wall(g);
		return g;
	}
	const hex = (h) => { h = h.replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
	const pal = (v, dflt) => (Array.isArray(v) && v.length ? v.map((c) => (typeof c === "string" ? hex(c) : c)) : dflt);

function main(CFG) {
	const TG = (CFG.targets || []).map((x, i) => ({ ...x, at: zoned(x.time, x.timezone), i })).sort((p, q) => p.at - q.at);
	if (!TG.length) TG.push({ label: "", time: "", at: Date.now() + 3600e3, i: 0 });
	const FIRST = TG[0].at, LAST = TG[TG.length - 1].at;
	const FIN = String(CFG.finale == null ? "" : CFG.finale) || "00:00";
	const FINKEY = "text:" + FIN + (/^\d+$/.test(FIN) ? "b" : "");
	const AFTER = (CFG.afterTexts || []).filter(Boolean).slice(0, 40);
	const nextTarget = (t) => { for (const x of TG) if (t < x.at) return x.at; return null; };
	const lastIdx = (t) => { let k = -1; TG.forEach((x, i) => { if (t >= x.at) k = i; }); return k; };
	document.title = CFG.title || document.title;
	const root = document.querySelector(".cd");
	const q = new URLSearchParams(location.search);
	// 测试参数只在本机测试实例上认（127.0.0.1 / localhost），线上地址一律忽略
	const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
	const T = LOCAL ? q.get("t") : null;
	const DEMO = LOCAL && q.has("demo");
	const JUMP = LOCAL ? q.get("jump") : null;
	const CAPTURE = LOCAL && q.has("capture");
	if (CAPTURE) document.documentElement.classList.add("cd-capture"); // 录屏一帧帧推进，CSS 过渡按真实时间走会对不上，录屏时关掉
	const QUIET = matchMedia("(prefers-reduced-motion: reduce)").matches || (LOCAL && q.has("quiet"));

	// ── 对时 ──
	// 每个回应都带服务器的 Date 头（精确到秒）。连发十几次 HEAD，跨过一个整秒，
	// 用“服务器时间落在 [秒, 秒+1) 而且发生在请求发出和收到之间”求交集，误差大约是来回时间的一半。
	let offset = Date.now() - performance.now();
	let fake = 0;
	const now = () => (CAPTURE ? capBase : performance.now() + offset) + fake;
	let capBase = 0;
	window.CDClock = { now: () => now(), targets: TG };
	async function sync() {
		let lo = -Infinity, hi = Infinity, got = 0;
		for (let i = 0; i < 16; i++) {
			try {
				const t0 = performance.now();
				if (location.protocol === "file:") break;
				const r = await fetch(`${location.pathname}?sync=${Date.now()}${i}`, { method: "HEAD", cache: "no-store", credentials: "same-origin" });
				const t1 = performance.now();
				const d = Date.parse(r.headers.get("date") || "");
				if (!isNaN(d)) { lo = Math.max(lo, d - t1); hi = Math.min(hi, d + 1000 - t0); got++; }
			} catch (e) { break; }
			await new Promise((r) => setTimeout(r, 55 + Math.random() * 30));
		}
		if (got && lo <= hi) offset = (lo + hi) / 2;
		else if (got) offset = lo; // 极少见：样本互相矛盾时取下界
	}

	// ── 时钟文字 ──
	const clocksEl = root.querySelector(".cd-clocks");
	const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
	clocksEl.innerHTML = TG.map((x, i) => `<div class="cd-city" data-slot="${i}"><div class="cd-meta"><h2>${esc(x.label || "")}</h2><p class="cd-local" data-local>--:--</p></div><p class="cd-count" data-count>--:--:--</p></div>`).join("");
	clocksEl.dataset.n = TG.length;
	const LANG = CFG.lang || "zh-CN", DAY = (CFG.labels && CFG.labels.day) || (/^zh/.test(LANG) ? "天" : "d");
	const cities = {};
	TG.forEach((x, i) => {
		const c = (cities[i] = { el: clocksEl.children[i], target: x.at, tz: x.timezone });
		c.local = c.el.querySelector("[data-local]"); c.count = c.el.querySelector("[data-count]");
		c.fmt = new Intl.DateTimeFormat(LANG, { timeZone: c.tz || undefined, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
	});
	const pad = (n) => String(n).padStart(2, "0");
	function left(ms) {
		const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
		return `${d ? d + DAY + " " : ""}${pad(h)}:${pad(m)}:${pad(s % 60)}`;
	}
	function swapDigit(el, ch) {
		let sp = el.firstElementChild; if (!sp) { el.textContent = ""; sp = document.createElement("span"); el.appendChild(sp); }
		el.dataset.ch = ch;
		if (!sp.animate || QUIET) { sp.textContent = ch; return; }
		if (sp._fade) sp._fade.cancel(); if (sp._show) sp._show.cancel();
		sp._fade = sp.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: "ease-in", fill: "forwards" });
		sp._fade.onfinish = () => { sp.textContent = el.dataset.ch; sp._show = sp.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "ease-out" }); sp._fade.cancel(); };
	}
	function paintClocks(t) {
		const nt = nextTarget(t), next = nt == null ? null : String(TG.findIndex((x) => x.at === nt));
		for (const [id, c] of Object.entries(cities)) {
			const txt = t < c.target ? left(c.target - t) : FIN;
			if (c.txt !== txt) {
				// 只换变了的那一位：位数没变就逐位比较，变了的位放一个很短的淡入
				const chars = txt.replace(/ /g, "").split("");
				const old = c.txt ? c.txt.replace(/ /g, "").split("") : null;
				if (!old || old.length !== chars.length) c.count.innerHTML = chars.map((ch) => (ch === ":" ? "<i>:</i>" : ch === DAY ? `<u>${esc(DAY)}</u>` : `<b><span>${ch}</span></b>`)).join("");
				else {
					// 只有变了的那一位换：同一个格子、同一个元素，旧数字 0.1 秒淡出，换字，新数字 0.12 秒淡入；新旧两个数字绝不同时出现
					const kids = c.count.children;
					chars.forEach((ch, n) => { if (ch !== old[n]) swapDigit(kids[n], ch); });
				}
				c.txt = txt; c.count.setAttribute("aria-label", txt);
			}
			const parts = c.fmt.formatToParts(t), g = (k) => (parts.find((p) => p.type === k) || {}).value;
			const lt = /^zh/.test(LANG) ? `${g("month")}月${g("day")}日 ${g("hour")}:${g("minute")}` : `${g("day")}.${g("month")}. ${g("hour")}:${g("minute")}`;
			if (c.local.textContent !== lt) c.local.textContent = lt;
			c.el.toggleAttribute("data-far", next && id !== next);
			c.el.toggleAttribute("data-done", t >= c.target);
		}
	}

	// ── 粒子 ──
	const canvas = root.querySelector(".cd-field");
	let F = null;
	// 先用显卡版（WebGL2 + 浮点纹理）；不支持、或者降到最低档还卡，就退回 CPU 版
	const wantCpu = LOCAL && q.has("cpu");
	function makeCpu(cv) {
		try {
			const f = new window.CDField(cv, { quiet: QUIET, n: Math.min(innerWidth, innerHeight) < 620 ? 3500 : 7000 });
			// 底色现在是深色：旧版也一律发光，不然是暗点
			const sp = f.setPalette.bind(f); f.setPalette = (base, glow, rim, rate, fromShape) => sp(base, Math.max(0.7, glow || 0), rim, rate, fromShape);
			const sc = f.setColor.bind(f); f.setColor = (rgb, glow, now) => sc(rgb, Math.max(0.7, glow || 0), now);
			return f;
		} catch (e) { root.setAttribute("data-nogl", ""); return null; }
	}
	if (!wantCpu && window.CDField2) { try { F = new window.CDField2(canvas, { quiet: QUIET, size: LOCAL && q.get("size") ? +q.get("size") : undefined }); } catch (e) { console.warn("GPU 粒子不可用，退回 CPU 版：", e.message); F = null; } }
	if (!F) { let cv = canvas; if (!wantCpu && window.CDField2) { cv = canvas.cloneNode(); canvas.replaceWith(cv); } F = makeCpu(cv); }
	else F.onTooSlow = () => {
		// 换一块新画布（旧的已经绑了 WebGL2），换成 CPU 版接着跑
		F.stop(); const nc = canvas.cloneNode(); canvas.replaceWith(nc);
		const old = F; F = makeCpu(nc); if (!F) return; layout(); { const sg = SEG[seg || "fog"]; F.setPalette(sg.pal, 0.8, sg.rim, 50); } F.morph(old.lastShape || "cloud", { style: "none" }); F.start(frame);
	};
	window.__cdF = F;
	if (LOCAL && q.has("slow") && F && F.onTooSlow) setTimeout(() => { F.onTooSlow(); window.__cdF = F; }, 3000); // 本机测试：模拟低端机降到底
	function layout() {
		if (!F) return;
		const narrow = innerWidth <= 820;
		// 手机：时钟占下面三成，形状放上面；电脑：形状在中间偏上，时钟在两个下角
		F.layout = narrow ? { cy: 0.34, h: 1.0, wFrac: 0.9, hFinal: 1.15, cyFinal: 0.1, hGather: 0.8, cyGather: 0.12, wText: 0.8, cyText: 0.16 } : { cy: 0.17, h: 1.65, wFrac: 0.62, hFinal: 1.5, cyFinal: 0.13, hGather: 1.0, cyGather: 0.2, wText: 0.7, cyText: 0.2 };
	}
	// 时钟周围留出呼吸的空间：把时钟的位置换算成粒子的坐标，粒子会绕开
	function avoidZones() {
		if (!F) return;
		const W = innerWidth, H = innerHeight;
		F.avoid = [...root.querySelectorAll(".cd-city")].map((el) => {
			const r = el.getBoundingClientRect(), pad = 18;
			const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
			return { x: ((cx / W) * 2 - 1) * (W / H), y: 1 - (cy / H) * 2, rx: ((r.width / 2 + pad) / H) * 2 * 1.15, ry: ((r.height / 2 + pad) / H) * 2 * 1.3 };
		});
	}
	setInterval(avoidZones, 1500); setTimeout(avoidZones, 300);
	layout();
	addEventListener("resize", () => { layout(); if (F && F.lastShape) F.morph(F.lastShape, { style: "none" }); });

	// 雾色时：深靛蓝到墨青，边缘一点冷亮的勾边；夜里：暖金到琥珀，发光
	// 整套色板（加色发光，底色全是深色）：靛蓝 #6f8cff、青 #6fe0ff、月白 #dfe8ff、暖金 #ffcf7a、琥珀 #ff9c4a
	const P = CFG.palettes || {};
	const DUSK = pal(P.fog, null) || [[0.22, 0.34, 1], [0.24, 0.5, 1], [0.26, 0.7, 1], [0.42, 0.44, 1], [0.3, 0.6, 0.95]];
	const DUSK_RIM = [0.62, 0.84, 1];
	// 香槟金加暖白高光；最后一分钟的远处星尘带深蓝和品红点缀
	const FINAL = [[1, 0.84, 0.6], [1, 0.9, 0.72], [0.98, 0.8, 0.56], [1, 0.95, 0.86]];
	const CORE = [[0.95, 0.74, 0.42], [0.92, 0.68, 0.36], [1, 0.82, 0.55], [0.9, 0.66, 0.34]]; // 叠在一起时芯会自然亮成暖白，边上留香槟金 // 芯偏暖白，外圈由 rim 给香槟金
	const DIGIT = [[1, 0.86, 0.62], [0.98, 0.82, 0.56], [1, 0.9, 0.7], [0.97, 0.8, 0.54]]; // 最后一分钟的大数字：香槟金，比 CORE 少一点橙
	const CHAMP = pal(P.finale, null) || [[1, 0.9, 0.7], [1, 0.86, 0.62], [1, 0.94, 0.8], [1, 0.88, 0.66]]; // 结尾文字：香槟金，带一点暖白
	const CORE_ICE = [[0.86, 0.94, 1], [0.8, 0.9, 1], [0.92, 0.96, 1], [0.76, 0.88, 1]];
	const AMB = [[0.22, 0.28, 0.6], [0.36, 0.24, 0.5], [0.24, 0.36, 0.66], [0.42, 0.28, 0.46]]; // 深蓝和品红点缀，压暗一些
	const FINAL_HOT = [[1, 0.82, 0.56], [1, 0.9, 0.7], [1, 0.86, 0.62], [1, 0.97, 0.9]];
	const FINAL_ICE = [[0.45, 0.7, 1], [0.6, 0.82, 1], [0.5, 0.76, 1], [0.75, 0.88, 1]];
	const FINAL_ICE_HOT = [[0.36, 0.66, 1], [0.5, 0.78, 1], [0.42, 0.72, 1], [0.62, 0.84, 1]];
	const EMBER = [[0.55, 0.3, 0.14], [0.62, 0.38, 0.16], [0.5, 0.26, 0.18], [0.66, 0.46, 0.22]];
	const GOLD_RIM = [1, 0.86, 0.6];
	const RING = [[1, 0.88, 0.6], [1, 0.78, 0.45], [1, 0.95, 0.82], [0.95, 0.72, 0.42]]; // 光环：亮金到奶白，通透一点
	const NIGHT = pal(P.night, null) || [[1, 0.84, 0.6], [0.98, 0.78, 0.52], [1, 0.9, 0.74], [0.96, 0.8, 0.58], [1, 0.95, 0.86]];
	const WARM = [[1, 0.32, 0.22], [1, 0.72, 0.28], [1, 0.9, 0.6], [0.98, 0.5, 0.3], [1, 1, 0.92]];
	const COOL = [[0.45, 0.75, 1], [0.75, 0.6, 1], [0.9, 0.95, 1], [0.4, 1, 0.85], [1, 0.82, 0.5]];

	// 三种气氛：fog 雾里的墨色星尘，blue 蓝调星河流动，fire 深夜萤火聚散；photo 用照片原色
	const GALAXY = pal(P.blue, null) || [[0.62, 0.7, 0.98], [0.8, 0.84, 1], [0.5, 0.6, 0.92], [0.95, 0.86, 0.66], [0.7, 0.76, 0.98]];
	const FIRE = pal(P.fire, null) || [[1, 0.86, 0.45], [0.9, 0.95, 0.55], [1, 0.74, 0.36], [0.98, 0.92, 0.62]];
	const SEG = {
		fog: { pal: DUSK, glow: 0, rim: DUSK_RIM, mood: { turb: 0.05 }, sky: "fog" },
		blue: { pal: GALAXY, glow: 0.55, rim: [0.98, 0.95, 0.85], mood: { turb: 0.14, drift: 0.2 }, sky: "blue" },
		fire: { pal: FIRE, glow: 0.8, rim: [1, 0.96, 0.75], mood: { tw: 0.75, turb: 0.22 }, sky: "deep" },
	};
	// 照片图案：用抠出来的原色，整体压暗一点、颜色加浓，深底上也看得出
	const PHOTO = (r, g, b) => { const m = (r + g + b) / 3, k = 1.5; return [Math.max(0, (m + (r - m) * k) * 0.8), Math.max(0, (m + (g - m) * k) * 0.8), Math.max(0, (m + (b - m) * k) * 0.84)]; };
	SEG.photo = { pal: DUSK, glow: 0.4, rim: null, mood: { turb: 0.05 }, sky: "deep", fromShape: PHOTO, boost: 1.3, size: 1.8 };
	const USER = CFG.shapes || {};
	const DEFAULT_SEQ = [
		{ shape: "star", transition: "bloom", mood: "fog" },
		{ shape: "tree", transition: "grow", mood: "fog" },
		{ shape: "gift", transition: "rain", mood: "fog", scale: 0.8 },
		{ shape: "cloud", mood: "blue", hold: 8 },
		{ shape: "plane", transition: "spiral", mood: "blue", scale: 0.85 },
		{ shape: "flake", transition: "tiles", mood: "blue", scale: 0.85 },
		{ shape: "cheers", transition: "sweep", mood: "fire", scale: 0.9 },
		{ shape: "heart", transition: "burst", mood: "fire", scale: 0.8 },
		{ shape: "cloud", mood: "fog", hold: 8 },
	];
	const SEQ = (CFG.sequence && CFG.sequence.length ? CFG.sequence : DEFAULT_SEQ).map((x) => {
		const k = x.shape || "cloud", user = USER[k];
		const photo = user && user.fill === "photo";
		const mood = SEG[x.mood] ? x.mood : photo ? "photo" : "fog";
		return { k: /^(text:|cloud$)/.test(k) || window.CDShapes[k] || user ? k : "text:" + k, st: x.transition, seg: mood, h: x.scale, hold: x.hold, img: !!user };
	});
	let seg = null;
	function applySeg(name, t, key) {
		const sg = SEG[name];
		root.dataset.sky = sg.sky;
		if (phaseFor(t) === "night") return; // 夜里统一暖金，见 setPhase
		F.boost = sg.boost || 1; F.sizeMul = sg.size || 1;
		if (seg !== name || sg.fromShape) F.setPalette(sg.pal, sg.glow, sg.rim, 0.35, sg.fromShape || null);
		seg = name;
	}
	const FW_GOLD = [[1, 0.78, 0.36]], FW_AMBER = [[1, 0.58, 0.22]], FW_MOON = [[0.6, 0.64, 0.74]], FW_MAG = [[1, 0.36, 0.72]], FW_CYAN = [[0.36, 0.86, 1]];
	const FW_SEQ = [FW_GOLD, FW_AMBER, FW_MOON, FW_GOLD, FW_CYAN, FW_AMBER, FW_GOLD, FW_MAG];
	// 烟花的位置：避开中间 结尾文字 那一块椭圆，只放两侧、上方和下方
	function fwPos() {
		for (let i = 0; i < 12; i++) {
			const x = (Math.random() * 2 - 1) * F.A * 0.92, y = -0.35 + Math.random() * 1.25;
			const dx = x / (F.A * Math.max(0.42, F.layout.wText * 0.62)), dy = (y - F.layout.cyText) / 0.34;
			if (dx * dx + dy * dy > 1.15) return [x, y];
		}
		return [(Math.random() < 0.5 ? -1 : 1) * F.A * 0.8, 0.7];
	}
	let salvo = 0, burstLeft = 4, pulseAt = 0, pulseHeat = 0;
	let cyc = 0, nextAt = 0, mode = "", lastDigit = null, showFor = 0, nameIdx = 0, shellAt = 0;

	// 放烟花时，没升空的珠子退到远处，散成一片虚焦的夜空
	function sky() {
		const n = F.N, pts = new Float32Array(n * 2), r = window.CDShapes.mulberry(31);
		for (let i = 0; i < n; i++) { pts[i * 2] = (r() * 2 - 1) * F.A * 1.05; pts[i * 2 + 1] = r() * 2 - 1; }
		F.applyTargets(pts, 1, { style: "burst", cy: 0, zFar: true });
		F.turbBase = 0.12;
	}
	function cycleList(t) {
		const list = SEQ.slice();
		if (t >= FIRST && CFG.finale !== "") list.splice(1, 0, { k: FINKEY, st: "burst", seg: "fog" });
		return list;
	}
	function phaseFor(t) { return t >= FIRST - 60000 ? "night" : "dusk"; }

	let started = false, lastPhase = null;
	function setPhase(t, first) {
		const ph = phaseFor(t);
		if (lastPhase !== ph) {
			lastPhase = ph;
			if (first) root.style.setProperty("--dusk", "0s");
			else root.style.setProperty("--dusk", `${Math.max(1, Math.min(50, (FIRST - t) / 1000 - 10))}s`);
			root.dataset.phase = ph;
			if (F) {
				// 天黑这一下颜色跟着背景慢慢变（大约四十秒），不跳
				if (ph === "night") F.setPalette(t >= FIRST ? NIGHT : EMBER, t >= FIRST ? 0.7 : 0.45, GOLD_RIM, first ? 50 : 0.06);
				else { const sg = SEG[seg || "fog"]; F.setPalette(sg.pal, sg.glow, sg.rim, first ? 50 : 0.6); }
				if (first) setTimeout(() => (F.colorRate = 0.6), 200);
			}
		}
	}

	function frame(dt) {
		const t = now();
		paintClocks(t);
		setPhase(t, !started); started = true;
		if (!F) return fallback(t);
		const tt = F.t;
		const target = nextTarget(t);
		const toNext = target ? target - t : Infinity;
		const li = lastIdx(t), since = li >= 0 && t - TG[li].at < 180000 ? t - TG[li].at : Infinity;
		const which = li;

		if (toNext <= 75000 && toNext > 60000 && F.shapePts && !F.cache[FINKEY]) { if (F.prefetch) F.prefetch(FINKEY); else setTimeout(() => F.shapePts("text:59"), 0); }
		if (toNext <= 60000 && toNext > 450) {
			// 最后一分钟：秒数本身由粒子组成，有厚度；每跳一秒粒子从旧数字流向新数字。
			// 越接近零点，零散的星尘越往中间聚、越亮、流得越快；最后十秒数字最大，每秒一次冲击波和镜头震动
			// 和下面的钟用同一套取整（向上取整）；粒子提前 0.35 秒出发，顺着流过去，钟跳的那一刻正好流到一半、随后落稳
			const d = Math.max(1, Math.ceil((toNext - (F.digit ? 250 : 350)) / 1000)); // 数字模式：提前 0.25 秒开始散，钟跳的那一刻正好散成星尘，随后 0.35 秒凝成新数字
			const p = 1 - toNext / 60000; // 0 → 1
			if (mode !== "gather") { mode = "gather"; lastDigit = null; root.toggleAttribute("data-final", true); F.fade = F.digit ? 0.72 : 0.62; /* 数字模式拖尾很短：星点一颗颗分得清，不拉成糊的光带 */ if (F.prefetch) { F.prefetch(FINKEY); if (AFTER[0]) F.prefetch("text:" + AFTER[0]); } }
			const dk = F.S > 256 ? 2.3 : 1.6; F.sizeMul = F.digit ? (F.S > 256 ? 1.45 : 1.25) : F.S > 256 ? 1.25 : 1.1; /* 粗体数字面积大，点放大一点才堆得出实的体积 */ // 电脑上粒子更多、单颗更淡，整体提到和手机一样亮
			// 亮度连续变化：最后 15 秒到 10.5 秒之间慢慢降到封顶值，不在某一秒突然暗一截
			const bRise = 0.6 + Math.min(p, 0.75) * 0.2, bCap = 0.62, bw = Math.max(0, Math.min(1, (15000 - toNext) / 4500));
			F.gather = Math.min(1, p * 1.1); F.boost = (bRise + (bCap - bRise) * bw * bw * (3 - 2 * bw)) * dk; // 最后十秒亮度封顶，不过曝 F.esc = 0.004; // 数字内部看得到颗粒，边缘有少量粒子散逸
			if (d !== lastDigit) {
				lastDigit = d;
				const big = d <= 10, heat = big ? (10 - d) / 9 : 0;
				if (d === 10 && window.CDAudio) window.CDAudio.final(toNext);
				// 芯是暖白，外圈香槟金
				const DP = F.digit ? DIGIT : CORE; if (!F.pal || F.pal.base !== DP || F.pal.amb !== AMB) F.setPalette(DP, 1, F.digit ? null : [1, 0.7, 0.32], 2.5, null, AMB); F.rimGPU = [1, 0.7, 0.32]; // 暖白的芯 + 香槟金的边；后面几个零点也用同一套（只在进最后一分钟时设一次，每秒的换色由换形状顺带做）
				if (F.digit) { F.digit(d, F.layout); breathe(big ? F.layout.cyFinal : F.layout.cyGather); }
				else F.morph("text:" + d, { style: "flow", h: big ? F.layout.hFinal : F.layout.hGather, cy: big ? F.layout.cyFinal : F.layout.cyGather });
				// 下一个数字的点位趁这一秒中间（数字静止时）先算好，换秒那一下就不卡
				if (F.digit) { /* 数字模式不用每秒算形状 */ }
				else if (F.shapePts && d > 1) setTimeout(() => { try { F.shapePts("text:" + (d - 1)); } catch (e) {} }, 450);
				if (big && d < 10) { pulseAt = performance.now() + 350; pulseHeat = heat; }
				else if (d === 10) { pulseAt = performance.now() + 350; pulseHeat = 0.15; }
			}
			return;
		}
		if (pulseAt && performance.now() >= pulseAt) { pulse(pulseHeat); pulseAt = 0; } // 冲击波和镜头震动：落在钟跳的那一刻
		if (toNext <= 450 && toNext > 0) {
			// 零点前 0.6 秒：全部收成中心一个亮点，停半拍
			if (mode !== "dot") { mode = "dot"; F.boost = 0.45; F.setPalette(CORE, 1, [1, 0.82, 0.52], 6, null, [[0.12, 0.1, 0.08]]); // 星尘先留在中心附近，不要一下子弹回去（会拖出一道彩色竖条）
 if (F.dot) F.dot(F.layout.cyFinal); else F.morph("cloud"); }
			return;
		}
		if (since < 180000) {
			// 零点：全屏一次光爆，粒子整团炸开；三秒后聚成结尾文字停住，四周继续放烟花；再让 afterTexts 一个个浮出来
			if (mode !== "show-" + which) {
				mode = "show-" + which; showFor = tt - since / 1000; lastDigit = null; nameIdx = 0;
				root.toggleAttribute("data-final", false); root.toggleAttribute("data-gather", false);
				F.boost = 0.6; F.sizeMul = 1.1;
				F.gather = 0.6;
				// 炸开：粒子从中心那个亮点向四面八方射出去，拖着光，然后退到远处变暗，结尾文字 再从里面拼出来
				// 一道干净的细圆环快速扩散淡出（CSS 画），粒子向四周散成柔和的微尘，再顺滑地流成 结尾文字
				sky(); F.transitTurb = 0.15;
				if (since < 2000) { boom(); F.kick(1.6); }
				F.setPalette(which <= 0 ? CORE : CORE_ICE, 1, null, 3, null, [[0.5, 0.42, 0.3], [0.4, 0.36, 0.3]]);
				F.fade = 0.4;
				// 零点闪光后立刻同时炸开 4 朵大烟花，避开中间（结尾文字 要从那里出来）
				if (!QUIET) for (let k = 0; k < 4; k++) { const [fx, fy] = fwPos(); F.shell(fx, fy, FW_SEQ[k], { big: 1, now: true }); }
				F.rain = 0; burstLeft = 4; salvo = 4;
				// 结尾文字 出场前 1 秒就把中间那块的火星压暗，等它出来时中间是干净的
				F.textBox = { x: 0, y: F.layout.cyText, w: F.A * F.layout.wText * 0.62, h: 0.3, at: F.t + 0.6 };
				shellAt = tt + 0.5;
				nextAt = showFor + 1.6;
			}
			const s = tt - showFor;
			F.rain = s < 3 ? 0 : s < 4 ? s - 3 : s > 40 ? Math.max(0, 1 - (s - 40) / 8) : 1;
			if (!QUIET && s < 48 && tt >= shellAt) {
				const pal = FW_SEQ[salvo++ % FW_SEQ.length];
				// 结尾文字 成形后，烟花只在两边和上方放，不挡字
				// 烟花在字的后面和四周：两侧，或者字的上方
				// 整片天空都放，在字的后面（更远），大一些
				// 不正对着 结尾文字：字的那一条（y 在 0 到 0.45）只放两侧
				const [fx, fy] = fwPos();
				F.shell(fx, fy, pal, { big: 1 });
				if (window.CDAudio) setTimeout(() => window.CDAudio.pop(fx / F.A), 950);
				// 一阵一阵：每阵 3 到 5 发，阵与阵之间停两秒多
				burstLeft--;
				if (s < 8) shellAt = tt + 0.9 + Math.random() * 0.3; // 同一时间最多三四朵
				else if (burstLeft <= 0) { burstLeft = s < 26 ? 4 + Math.floor(Math.random() * 3) : 2; shellAt = tt + (s < 26 ? 1.4 : 3.2) + Math.random() * 1.2; }
				else shellAt = tt + 0.2 + Math.random() * 0.25;
			}
			if (tt >= nextAt) {
				if (nextAt === showFor + 1.6) { F.gather = 0; F.fade = 0.45; F.boost = F.S > 256 ? 3.2 : 0.85; F.esc = 0.003; F.setPalette(CHAMP, 1, null, 1.2, null, AMB); /* 结尾文字 整体一个颜色，边上不另加深一圈 */ F.morph(FINKEY, { style: "strokes", reserve: 0.4, h: F.layout.h * 0.95, wFrac: F.layout.wText, cy: F.layout.cyText }); nextAt = showFor + 16; }
				else if (nameIdx < AFTER.length) { F.setPalette(CHAMP, 1, null, 1.2, null, AMB); F.morph("text:" + AFTER[nameIdx++], { style: "strokes", h: F.layout.h * 0.5, reserve: 0.4, cy: F.layout.cyText, wFrac: F.layout.wText }); nextAt = tt + 5; if (F.prefetch && nameIdx < AFTER.length) F.prefetch("text:" + AFTER[nameIdx]); }
				else { F.morph(FINKEY, { style: "strokes", reserve: 0.4, h: F.layout.h * 0.95, wFrac: F.layout.wText, cy: F.layout.cyText }); nextAt = Infinity; }
			}
			return;
		}
		if (mode !== "cycle") { mode = "cycle"; F.rain = 0; F.boost = 1; F.gather = 0; F.fade = 0.5; F.esc = 0.0003; root.toggleAttribute("data-gather", false); root.toggleAttribute("data-final", false); lastDigit = null; nextAt = tt; if (phaseFor(t) === "night") F.setPalette(t >= FIRST ? NIGHT : EMBER, t >= FIRST ? 0.7 : 0.45, GOLD_RIM, 0.4); }
		if (tt >= nextAt) {
			const list = cycleList(t);
			let it = list[cyc % list.length];
			if (it.img && !window.CDShapes.imgSpecs[it.k]) { cyc++; it = list[cyc % list.length]; } // 图片还没加载好就先跳过
			applySeg(it.seg, t, it.k);
			if (it.k !== "cloud" && window.CDAudio) setTimeout(() => window.CDAudio.chime(), 2600);
			F.morph(it.k, { style: it.st || "burst", dir: cyc % 2 ? Math.PI : 0, h: it.h ? F.layout.h * it.h : undefined, mood: SEG[it.seg].mood });
			if (F.prefetch) F.prefetch(list[(cyc + 1) % list.length].k); // 下一个形状趁这一段在后台分批算好，换的那一下不卡
			nextAt = tt + (it.hold || (DEMO ? 9.5 : 12.5)); // 过渡最长约四秒，成形稳住后至少停八秒
			cyc++;
		}
	}

	// 闪光和震动（最后十秒每秒一下、零点一次大的）
	const flashEl = root.querySelector(".cd-flash");
	// 最后一分钟数字背后一圈很淡的暖光，跟着秒轻轻呼吸（放在粒子画布下面）
	const haloEl = document.createElement("div"); haloEl.className = "cd-halo"; haloEl.setAttribute("aria-hidden", "true");
	{ const cv = root.querySelector(".cd-field"); if (cv) cv.parentNode.insertBefore(haloEl, cv); }
	function breathe(cy) { if (QUIET) return; haloEl.style.top = ((1 - cy) / 2 * 100) + "%"; haloEl.classList.remove("on"); void haloEl.offsetWidth; haloEl.classList.add("on"); }
	const bigEl = root.querySelector(".cd-big");
	function pulse(heat) {
		if (window.CDAudio) window.CDAudio.tick(heat);
		if (QUIET || !flashEl) return;
		flashEl.style.setProperty("--fa", (0.06 + heat * 0.16).toFixed(2));
		flashEl.classList.remove("on", "big"); void flashEl.offsetWidth;
		flashEl.classList.add("on"); // 不再整屏震动：每秒一震看起来就是抽搐
		const ring = root.querySelector(".cd-ring"); if (ring) { ring.classList.remove("go", "mini"); void ring.offsetWidth; ring.style.top = ((1 - F.layout.cyFinal) / 2 * 100) + "%"; ring.classList.add("mini"); }
	}
	function boom() {
		if (window.CDAudio) window.CDAudio.zero();
		if (QUIET || !flashEl) return;
		flashEl.classList.remove("on", "big"); void flashEl.offsetWidth;
		flashEl.style.setProperty("--fy", ((1 - F.layout.cyFinal) / 2 * 100) + "%"); flashEl.classList.add("big");
		const ring = root.querySelector(".cd-ring"); if (ring) { ring.classList.remove("go"); void ring.offsetWidth; ring.style.top = ((1 - F.layout.cyFinal) / 2 * 100) + "%"; ring.classList.add("go"); }
	}
	// 没有 WebGL：只留时钟，最后十秒用文字
	const finalEl = root.querySelector("[data-final]");
	function fallback(t) {
		const target = nextTarget(t);
		const toNext = target ? target - t : Infinity;
		const on = toNext <= 10000 && toNext > 0;
		finalEl.toggleAttribute("data-on", on);
		if (on) finalEl.textContent = String(Math.ceil(toNext / 1000));
	}

	async function boot() {
		try { await Promise.all([document.fonts.load('400 100px "Anton"'), document.fonts.load('700 100px "Rajdhani"')]); } catch (e) {}
		try { await window.CDShapes.loadImages(USER); } catch (e) {}
		if (CAPTURE) capBase = performance.now() + offset;
		if (T) fake = Date.parse(T) - (performance.now() + offset);
		if (!LOCAL || q.has("sync")) await sync();
		if (T) fake = Date.parse(T) - (CAPTURE ? capBase : performance.now() + offset);
				// 预览用：?jump=final 跳到第一个零点前 60 秒，?jump=final-2 跳到第二个（只在本机认）
		if (JUMP && /^final(-\d+)?$/.test(JUMP)) { const x = TG[Math.min(TG.length - 1, (+(JUMP.split("-")[1] || 1)) - 1)]; fake = x.at - 60000 - (CAPTURE ? capBase : performance.now() + offset); }
		setInterval(async () => { const keep = now(); await sync(); if (T) fake += keep - now(); }, 15 * 60 * 1000);
		document.addEventListener("visibilitychange", () => { if (!document.hidden && !T) sync(); });
		if (CAPTURE && F) {
			// 录屏用：不走 requestAnimationFrame，由外部一帧帧推进
			window.__cd = { step(dt, draw = true) { fake += dt * 1000; frame(dt); F.step(dt); if (draw) F.render(); if (window.CDSnow) window.CDSnow.step(dt); }, field: F };
			return;
		}
		if (F) F.start(frame);
		else setInterval(() => frame(0), 250);
	}
	// 全屏：装成应用后窗口按钮去不掉，全屏能把它们和地址栏都藏起来；不支持的浏览器（iPhone）不显示按钮
	const fsBtn = root.querySelector(".cd-fs");
	const de = document.documentElement;
	const fsOn = () => document.fullscreenElement || document.webkitFullscreenElement;
	if (fsBtn && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
		fsBtn.hidden = false;
		fsBtn.addEventListener("click", () => {
			if (fsOn()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
			else (de.requestFullscreen || de.webkitRequestFullscreen).call(de, { navigationUI: "hide" });
		});
		const sync = () => { const on = !!fsOn(); fsBtn.setAttribute("aria-pressed", on); fsBtn.setAttribute("aria-label", on ? "退出全屏" : "全屏"); };
		document.addEventListener("fullscreenchange", sync); document.addEventListener("webkitfullscreenchange", sync);
	}
	paintClocks(now());
	boot();
}
})();
