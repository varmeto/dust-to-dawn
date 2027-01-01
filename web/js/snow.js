// SPDX-License-Identifier: LicenseRef-MITNC-1.1
// Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
// 下雪：单独一层 2D 画布，压在粒子图案上面、时钟下面，和组成图案的粒子互不相干。
// 远小近大，近处的有一点虚焦；慢慢落、左右轻摆；少量六角雪花剪影；鼠标或手指划过会轻轻拨开。
(function () {
	"use strict";
	const cv = document.querySelector(".cd-snow");
	if (!cv) return;
	const ctx = cv.getContext("2d");
	const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const small = Math.min(innerWidth, innerHeight) < 620;
	let target = reduce ? 0 : small ? 70 : 150;
	let W = 0, H = 0, dpr = 1;
	const flakes = [];
	const rnd = Math.random;

	// 预先画好的雪片：圆的有三档虚化，另外两种六角雪花
	function sprite(size, draw) { const c = document.createElement("canvas"); c.width = c.height = size; draw(c.getContext("2d"), size); return c; }
	const dot = (blur) => sprite(64, (g, s) => {
		const r = s / 2, grd = g.createRadialGradient(r, r, 0, r, r, r);
		const core = blur === 0 ? 0.42 : blur === 1 ? 0.22 : 0.05;
		grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(core, "rgba(255,255,255,.95)"); grd.addColorStop(Math.min(.98, core + .35), "rgba(236,240,250,.35)"); grd.addColorStop(1, "rgba(220,228,245,0)");
		g.fillStyle = grd; g.fillRect(0, 0, s, s);
		// 浅色底上也看得见：外面一圈很淡的灰蓝
		g.globalCompositeOperation = "destination-over"; g.fillStyle = "rgba(70,82,112,.16)"; g.beginPath(); g.arc(r, r, r * (core + .42), 0, Math.PI * 2); g.fill();
	});
	const hex = (kind) => sprite(96, (g, s) => {
		const r = s / 2; g.translate(r, r); g.lineCap = "round";
		for (const [col, w] of [["rgba(70,82,112,.22)", 5.5], ["rgba(255,255,255,.96)", 2.6]]) {
			g.strokeStyle = col; g.lineWidth = w;
			for (let k = 0; k < 6; k++) {
				g.save(); g.rotate((k * Math.PI) / 3);
				g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 0.86); g.stroke();
				const br = kind ? [0.36, 0.62] : [0.5];
				for (const b of br) { g.beginPath(); g.moveTo(0, -r * b); g.lineTo(-r * 0.2, -r * (b + 0.18)); g.moveTo(0, -r * b); g.lineTo(r * 0.2, -r * (b + 0.18)); g.stroke(); }
				g.restore();
			}
		}
	});
	const DOTS = [dot(0), dot(1), dot(2)], HEX = [hex(0), hex(1)];

	function make(top) {
		const z = Math.pow(rnd(), 1.6); // 远处的多
		const isHex = z > 0.45 && rnd() < 0.14;
		return {
			x: rnd() * W, y: top ? -20 - rnd() * 60 : rnd() * H, z,
			r: isHex ? 7 + z * 9 : 1.1 + z * 4.4,
			vy: 14 + z * 42 + rnd() * 6, sway: 6 + z * 22, ph: rnd() * 6.28, om: 0.4 + rnd() * 0.7,
			vx: 0, rot: rnd() * 6.28, vr: (rnd() - 0.5) * 0.6,
			img: isHex ? HEX[rnd() < 0.5 ? 0 : 1] : DOTS[z > 0.75 ? 2 : z > 0.5 ? 1 : 0],
			a: isHex ? 0.85 : 0.5 + z * 0.45, hex: isHex,
		};
	}
	function resize() {
		dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
		W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
		cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
	}
	resize(); addEventListener("resize", resize);
	for (let i = 0; i < target; i++) flakes.push(make(false));

	let ptr = null;
	const mv = (e) => { const r = cv.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; ptr = { x, y, dx: ptr ? x - ptr.x : 0, dy: ptr ? y - ptr.y : 0, at: performance.now() }; };
	addEventListener("pointermove", mv, { passive: true });

	let t = 0, acc = 0, n = 0;
	function step(dt) {
		dt = Math.min(dt, 1 / 20); t += dt;
		const p = ptr && performance.now() - ptr.at < 120 ? ptr : null;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, W, H);
		for (let i = flakes.length - 1; i >= 0; i--) {
			const f = flakes[i];
			if (p) { // 划过时拨开：离指尖越近推得越多，顺着划的方向带一点
				const dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy);
				if (d < 90) { const k = (1 - d / 90) * 260 * dt; f.vx += (dx / (d + 1)) * k + p.dx * 0.6 * (1 - d / 90); f.y += (dy / (d + 1)) * k * 0.3; }
			}
			f.vx *= Math.pow(0.12, dt);
			f.x += (Math.sin(t * f.om + f.ph) * f.sway * f.om * 0.6 + f.vx) * dt;
			f.y += f.vy * dt; f.rot += f.vr * dt;
			if (f.y > H + 30 || f.x < -40 || f.x > W + 40) { if (flakes.length > target) { flakes.splice(i, 1); continue; } Object.assign(f, make(true)); }
			const s = f.r * 2;
			ctx.globalAlpha = f.a;
			if (f.hex) { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.drawImage(f.img, -s / 2, -s / 2, s, s); ctx.restore(); }
			else ctx.drawImage(f.img, f.x - s, f.y - s, s * 2, s * 2);
		}
		while (flakes.length < target) flakes.push(make(true));
		// 慢的机器自动减量
		acc += dt; n++;
		if (acc > 2) { if (acc / n > 0.03 && target > 30) target = Math.floor(target * 0.7); acc = 0; n = 0; }
	}
	window.CDSnow = { step, set count(v) { target = v; } };
	if (/[?&]capture/.test(location.search) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return; // 录屏时由 countdown.js 一帧帧推进
	if (!target) return;
	let last = performance.now();
	(function loop(now) { const dt = (now - last) / 1000; last = now; if (!document.hidden) step(dt); requestAnimationFrame(loop); })(last);
})();
