// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 倒计时页的声音：代码写谱合成的原创配乐和几个轻音效。
// 浏览器不许网页自己出声：默认静音，角上的小喇叭点一下才开始放；点全屏也顺便打开。记住选择，下次打开照旧（仍要先点一下页面）。
(function () {
	"use strict";
	const KEY = "dtd.sound";
	const btn = document.querySelector(".cd-snd");
	const A = window.AudioContext || window.webkitAudioContext;
	if (!A || !btn) return;
	const ext = new Audio().canPlayType('audio/ogg; codecs="opus"') ? "ogg" : "m4a";
	const NAMES = ["loop", "final", "zero", "chime0", "chime1", "chime2", "tick", "pop"];
	let ctx = null, master = null, musicBus = null, sfxBus = null, buf = {}, loopSrc = null, on = false, want = localStorage.getItem(KEY) === "on", loading = null;
	let duckUntil = 0;

	function paint() { btn.setAttribute("aria-pressed", on); btn.setAttribute("aria-label", on ? "关掉声音" : "打开声音"); btn.title = on ? "关掉声音" : "打开声音"; }
	function load() {
		if (loading) return loading;
		loading = Promise.all(NAMES.map(async (n) => {
			try { const A0 = window.DTD_ASSETS && window.DTD_ASSETS.audio, url = (A0 && A0[`${n}.${ext}`]) || `audio/${n}.${ext}`; const r = await fetch(url); buf[n] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) {}
		}));
		return loading;
	}
	function startLoop() {
		if (!buf.loop || loopSrc) return;
		loopSrc = ctx.createBufferSource(); loopSrc.buffer = buf.loop; loopSrc.loop = true;
		loopSrc.connect(musicBus); loopSrc.start();
	}
	async function enable() {
		if (!ctx) {
			ctx = new A(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
			musicBus = ctx.createGain(); musicBus.connect(master); sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
		}
		if (ctx.state === "suspended") await ctx.resume();
		on = true; paint(); localStorage.setItem(KEY, "on");
		await load(); startLoop();
		master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
	}
	function disable() {
		on = false; paint(); localStorage.setItem(KEY, "off");
		if (ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0, ctx.currentTime, 0.25); }
	}
	btn.hidden = false; paint();
	btn.addEventListener("click", (e) => { e.stopPropagation(); on ? disable() : enable(); });
	// 上次开着：第一次点页面任何地方时接着放
	if (want) { const go = () => { removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); if (!on) enable(); }; addEventListener("pointerdown", go, true); addEventListener("keydown", go, true); }
	const fs = document.querySelector(".cd-fs"); if (fs) fs.addEventListener("click", () => { if (!on) enable(); });

	function play(name, { gain = 1, offset = 0, rate = 1, pan = 0 } = {}) {
		if (!on || !ctx || !buf[name]) return;
		const s = ctx.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
		const g = ctx.createGain(); g.gain.value = gain;
		let node = s;
		if (ctx.createStereoPanner && pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(p); node = p; }
		node.connect(g); g.connect(sfxBus);
		s.start(ctx.currentTime, Math.max(0, Math.min(offset, buf[name].duration - 0.05)));
	}
	// 配乐让位：最后十秒和零点那一段，循环的配乐压低
	function duck(level, sec) {
		if (!ctx) return;
		const t = ctx.currentTime;
		musicBus.gain.cancelScheduledValues(t); musicBus.gain.setTargetAtTime(level, t, 0.5);
		duckUntil = performance.now() + sec * 1000;
		setTimeout(() => { if (performance.now() >= duckUntil - 50 && ctx) musicBus.gain.setTargetAtTime(1, ctx.currentTime, 2.5); }, sec * 1000);
	}
	let lastChime = 0, chimeN = 0, pops = [];
	window.CDAudio = {
		get on() { return on; },
		// 最后十秒的高潮段：按还剩多少秒对齐着放
		final(toNextMs) { if (!on) return; duck(0.18, 34); play("final", { gain: 0.9, offset: Math.max(0, 10 - toNextMs / 1000) }); },
		tick(heat) { play("tick", { gain: 0.55 + heat * 0.35, rate: 1 + heat * 0.12 }); },
		zero() { if (!on) return; duck(0.12, 24); play("zero", { gain: 1 }); },
		// 图案成形时一声细碎的铃音，最多 6 秒一声
		chime() { const now = performance.now(); if (now - lastChime < 6000) return; lastChime = now; play("chime" + (chimeN++ % 3), { gain: 0.6, pan: (Math.random() - 0.5) * 0.6 }); },
		// 每朵烟花一声远处的“嘭”：音高、音量、到达时间都随机一点（远的更闷、更晚、更小）；同一时刻最多三朵在响
		pop(x) {
			if (!on || Math.random() > 0.6) return;
			const now = performance.now(); pops = pops.filter((t) => now - t < 2500); if (pops.length >= 3) return; pops.push(now);
			const far = Math.random();
			setTimeout(() => play("pop", { gain: 0.5 - far * 0.25, rate: 1.06 - far * 0.16 + (Math.random() - 0.5) * 0.06, pan: Math.max(-0.8, Math.min(0.8, x || 0)) }), far * 260);
		},
	};
})();
