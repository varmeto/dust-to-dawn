// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 工作台：上传图片 → 后端取轮廓（干净图直接取，照片先 rembg 抠图）→ 粒子预览 → 加进配置。
(function () {
	"use strict";
	const $ = (id) => document.getElementById(id);
	const S = window.CDShapes;
	const TRANSITIONS = ["bloom", "grow", "rain", "spiral", "tiles", "sweep", "burst", "wave", "roll", "flow", "converge"];
	const COLD = [[0.36, 0.5, 1], [0.4, 0.66, 1], [0.5, 0.8, 1], [0.62, 0.56, 1], [0.8, 0.9, 1]];
	const RIM = [0.8, 0.92, 1];
	const PHOTO = (r, g, b) => { const m = (r + g + b) / 3, k = 1.5; return [Math.max(0, (m + (r - m) * k) * 0.8), Math.max(0, (m + (g - m) * k) * 0.8), Math.max(0, (m + (b - m) * k) * 0.84)]; };

	let F = null, cfg = null, file = null, traced = null, seq = 0, tick = 0, online = false;
	const opt = { mode: "auto", fill: "silhouette" };

	// ── 粒子预览 ──
	function makeField() {
		const cv = $("cv");
		try { F = new window.CDField2(cv, { quiet: false }); }
		catch (e) { note("这个浏览器没有 WebGL2，预览不了粒子：" + e.message, true); return; }
		F.layout = { cy: 0.04, h: 1.55, wFrac: 0.84, hFinal: 1.5, cyFinal: 0.1, hGather: 1.0, cyGather: 0.1, wText: 0.7, cyText: 0.1 };
		F.setPalette(COLD, 0.6, RIM, 50);
		F.start(() => {});
		show("star");
	}
	function show(key, photo) {
		if (!F) return;
		F.boost = photo ? 1.3 : 1; F.sizeMul = photo ? 1.8 : 1;
		F.setPalette(COLD, photo ? 0.4 : 0.6, photo ? null : RIM, 0.8, photo ? PHOTO : null);
		F.morph(key, { style: TRANSITIONS[tick++ % TRANSITIONS.length], mood: { turb: 0.06, drift: 0.1 } });
		document.querySelectorAll(".shapes li").forEach((li) => li.classList.toggle("on", li.dataset.k === key));
	}
	async function showImage(src, fill, key) {
		key = key || "preview-" + ++seq;
		await S.register(key, { src, fill });
		show(key, fill === "photo");
	}

	// ── 提示 ──
	function note(msg, err) { const n = $("note"); n.textContent = msg || ""; n.classList.toggle("err", !!err); }
	async function api(path, opts) {
		const r = await fetch(path, opts);
		const j = await r.json().catch(() => ({ error: "服务没有回应" }));
		if (!r.ok || j.error) throw new Error(j.error || r.statusText);
		return j;
	}

	// ── 上传和取轮廓 ──
	const drop = $("drop");
	$("file").addEventListener("change", (e) => e.target.files[0] && pick(e.target.files[0]));
	drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
	drop.addEventListener("dragleave", () => drop.classList.remove("over"));
	drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) pick(f); });
	function pick(f) {
		if (!/^image\//.test(f.type)) return note("不是图片文件", true);
		file = f;
		if (!$("name").value) $("name").value = f.name.replace(/\.[^.]+$/, "").replace(/[^0-9A-Za-z_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
		run();
	}
	let pending = 0;
	async function run() {
		if (!file) return;
		const my = ++pending;
		$("add").disabled = true;
		const o = { mode: opt.mode, fill: opt.fill, threshold: $("threshold").value, thicken: $("thicken").value, fillHoles: $("holes").checked, invert: $("invert").checked };
		try {
			let r;
			try { r = await window.DTDTrace.trace(file, o); }
			catch (e) {
				if (!e.needServer) throw e;
				if (!online) throw new Error("照片要先抠图：在本机运行 dtd studio 打开这个页面才能用");
				note("照片抠图中…（在 CPU 上跑，几秒到半分钟）");
				const q = new URLSearchParams({ mode: "photo", fill: opt.fill, threshold: o.threshold, thicken: o.thicken, fill_holes: o.fillHoles ? 1 : 0, invert: o.invert ? 1 : 0 });
				r = await api("/api/trace?" + q, { method: "POST", body: file });
			}
			if (my !== pending) return;
			traced = r;
			$("thumb").src = r.png; drop.classList.add("has");
			const kind = { alpha: "透明底", clean: "干净图", photo: "照片抠图" }[r.mode] || r.mode;
			note([`${kind} · 占画面 ${Math.round(r.coverage * 100)}%`, ...r.notes].join("\n"));
			$("add").disabled = !online; $("dlPng").disabled = false; $("dlSvg").disabled = false;
			showImage(r.png, opt.fill);
		} catch (e) { if (my === pending) note(e.message, true); }
	}
	function download(name, href) { const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
	const baseName = () => $("name").value || "shape";
	$("dlPng").addEventListener("click", () => traced && download(baseName() + ".png", traced.png));
	$("dlSvg").addEventListener("click", async () => {
		if (!traced) return;
		const im = new Image(); im.src = traced.png; await im.decode();
		const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; cv.getContext("2d").drawImage(im, 0, 0);
		const url = URL.createObjectURL(new Blob([window.DTDTrace.toSVG(cv)], { type: "image/svg+xml" }));
		download(baseName() + ".svg", url); setTimeout(() => URL.revokeObjectURL(url), 2000);
	});
	function segment(id, key) {
		$(id).addEventListener("click", (e) => {
			const b = e.target.closest("button"); if (!b) return;
			$(id).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
			opt[key] = b.dataset.v; syncVis(); run();
		});
	}
	segment("mode", "mode"); segment("fill", "fill");
	function syncVis() { document.querySelectorAll('[data-for="clean"]').forEach((el) => el.toggleAttribute("data-hidden", opt.mode === "photo")); }
	let deb = 0;
	for (const id of ["threshold", "thicken"]) $(id).addEventListener("input", () => { $(id + "V").textContent = $(id).value; clearTimeout(deb); deb = setTimeout(run, 350); });
	for (const id of ["holes", "invert"]) $(id).addEventListener("change", run);

	// ── 加进配置 ──
	$("transition").innerHTML = TRANSITIONS.map((t) => `<option>${t}</option>`).join("");
	$("add").addEventListener("click", async () => {
		if (!traced) return;
		const blob = await (await fetch(traced.png)).blob();
		const q = new URLSearchParams({ name: $("name").value || "shape", fill: opt.fill, transition: $("transition").value });
		try {
			const r = await api("/api/shape?" + q, { method: "POST", body: blob });
			note(`已加进去：${r.name}`);
			await loadCfg();
		} catch (e) { note(e.message, true); }
	});

	// ── 图案列表 ──
	const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
	function renderShapes() {
		const user = cfg.shapes || {};
		const items = [...S.builtins.map((k) => ({ k, builtin: true })), ...Object.entries(user).map(([k, v]) => ({ k, src: v.file, fill: v.fill }))];
		$("shapes").innerHTML = items.map((it) => `<li data-k="${esc(it.k)}" title="${esc(it.k)}">${it.src ? `<img src="${esc(it.src)}?v=${Date.now()}" alt="">` : ""}<span>${esc(it.k)}</span>${it.builtin ? "" : `<button class="x" data-del="${esc(it.k)}" aria-label="删除">×</button>`}</li>`).join("");
		// 自带图案的缩略图：用同一套画图代码画一张小的
		$("shapes").querySelectorAll("li").forEach((li) => {
			const sp = S[li.dataset.k]; if (!sp || !sp.draw) return;
			const big = document.createElement("canvas"); big.width = sp.W; big.height = sp.H; sp.draw(big.getContext("2d"), sp.W, sp.H);
			const img = document.createElement("img"); img.alt = ""; img.src = big.toDataURL(); li.prepend(img);
		});
	}
	$("shapes").addEventListener("click", async (e) => {
		const del = e.target.closest("[data-del]");
		if (del) {
			e.stopPropagation();
			if (!confirm(`删掉图案 ${del.dataset.del}？`)) return;
			await api("/api/shape?name=" + encodeURIComponent(del.dataset.del), { method: "DELETE" });
			return loadCfg();
		}
		const li = e.target.closest("li"); if (!li) return;
		const sp = (cfg.shapes || {})[li.dataset.k];
		if (sp) showImage(sp.file + "?v=" + Date.now(), sp.fill, li.dataset.k + "@" + ++seq);
		else show(li.dataset.k);
	});

	// ── 零点 ──
	const ZONES = (Intl.supportedValuesOf && Intl.supportedValuesOf("timeZone")) || [];
	if (ZONES.length) { const dl = document.createElement("datalist"); dl.id = "zones"; dl.innerHTML = ZONES.map((z) => `<option value="${z}">`).join(""); document.body.appendChild(dl); }
	function targetRow(t) {
		const d = document.createElement("div"); d.className = "t";
		d.innerHTML = `<input type="text" class="lb" placeholder="标签" value="${esc(t.label || "")}"><input type="text" class="tz" list="zones" placeholder="Asia/Tokyo" value="${esc(t.timezone || "")}"><input type="datetime-local" class="tm" step="1" value="${esc((t.time || "").slice(0, 19))}"><button class="del">删除</button>`;
		d.querySelector(".del").addEventListener("click", () => d.remove());
		return d;
	}
	function renderTargets() { const box = $("targets"); box.innerHTML = ""; (cfg.targets || []).forEach((t) => box.appendChild(targetRow(t))); $("finale").value = cfg.finale || ""; }
	$("addTarget").addEventListener("click", () => $("targets").appendChild(targetRow({ time: "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })));
	$("saveCfg").addEventListener("click", async () => {
		const targets = [...document.querySelectorAll("#targets .t")].map((d) => ({ label: d.querySelector(".lb").value, timezone: d.querySelector(".tz").value, time: d.querySelector(".tm").value })).filter((t) => t.time);
		try { await api("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targets, finale: $("finale").value }) }); await loadCfg(); $("buildNote").textContent = "已保存"; }
		catch (e) { $("buildNote").textContent = e.message; }
	});

	// ── 打包 ──
	$("build").addEventListener("click", async () => {
		$("buildNote").textContent = "打包中…";
		try { const r = await api("/api/build", { method: "POST" }); $("buildNote").innerHTML = `${esc(r.path)}（${(r.size / 1e6).toFixed(1)} MB） <a href="${r.url}" target="_blank" rel="noopener">打开</a>`; }
		catch (e) { $("buildNote").textContent = e.message; }
	});

	async function loadCfg() { cfg = await api("/api/config"); renderShapes(); renderTargets(); }
	// 没有本机服务（直接打开或放在静态网站上）：只能取轮廓、预览、下载，不能存进配置
	function offline() { online = false; cfg = { shapes: {}, targets: [] }; renderShapes(); document.querySelectorAll("[data-online]").forEach((el) => el.setAttribute("data-hidden", "")); }

	syncVis();
	Promise.all([document.fonts.load('700 100px "Rajdhani"'), document.fonts.load('400 100px "Anton"')]).catch(() => {}).then(() => { makeField(); if (location.protocol === "file:") offline(); else loadCfg().then(() => { online = true; }, offline); });
})();
