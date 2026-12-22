// Runs in every page before the page's own scripts, the same for every version. `steps` is the journey: what must be on the screen
// after each press, and the link pressed next. The current step lives in sessionStorage, so a press that loads a whole new document
// is measured like one that does not.
({ steps, mark }) => {
	if (window.top !== window) return;
	const at = () => performance.timeOrigin + performance.now();
	const key = 'bench';
	const read = () => JSON.parse(sessionStorage.getItem(key) ?? '{"step":0}');
	const write = (value) => sessionStorage.setItem(key, JSON.stringify(value));
	let current = read();
	if (current.pressAt === undefined) current.pressAt = performance.timeOrigin; // the first page: from the start of its navigation
	let domAt, looking = false, reported = -1;
	const bench = (window.__bench = { shifts: [], rendered: [], dots: [] });

	const target = (step) => {
		for (const node of document.querySelectorAll(step.selector)) {
			const text = node.tagName === 'INPUT' ? node.value : node.textContent;
			const says = step.starts ? text.trim().toLowerCase().startsWith(step.starts) : text.replace(/\s+/g, ' ').trim() === step.text;
			if (says && (!step.path || location.pathname === step.path)) return node;
		}
	};
	const visible = (node) => {
		const box = node.getBoundingClientRect();
		if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight) return false;
		if (node.checkVisibility && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
		const top = document.elementFromPoint(box.left + Math.min(box.width / 2, 40), box.top + box.height / 2);
		return !!top && (node === top || node.contains(top) || top.contains(node));
	};
	const rect = (href) => {
		for (const link of document.querySelectorAll(`a[href="${href}"]:not([aria-haspopup])`)) {
			const box = link.getBoundingClientRect();
			const spot = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
			if (box.width && link.contains(document.elementFromPoint(spot.x, spot.y))) return spot;
		}
	};
	const button = (name) => {
		for (const node of document.querySelectorAll('main button')) if (node.textContent.trim() === name) { const box = node.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; }
	};
	bench.spot = (step) => (step.button ? button(step.button) : rect(step.href));

	const look = () => {
		if (reported === current.step) return void (looking = false);
		const step = steps[current.step];
		const node = target(step);
		if (!node) return void (looking = false);
		domAt ??= at();
		looking = true;
		requestAnimationFrame(() => {
			const wanted = current.step;
			const shown = target(steps[wanted]);
			if (!shown || !visible(shown)) return look();
			// Chromium: a tiny mark drawn in this same frame, for which the browser itself reports when it reached the screen.
			if (mark && wanted > 0 || mark && steps.length === 1) {
				const dot = document.createElement('b');
				dot.setAttribute('elementtiming', `step${wanted}`);
				dot.textContent = '.';
				dot.style.cssText = 'position:fixed;left:0;top:0;font-size:9px;pointer-events:none';
				document.documentElement.append(dot);
				bench.dots.push(dot);
			}
			// A message posted from a frame's callback is handled once that frame has been painted.
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = () => {
				if (current.step !== wanted || reported === wanted) return look();
				reported = wanted;
				looking = false;
				window.__benchPainted({ step: wanted, pressAt: current.pressAt, domAt, paintedAt: at(), documentStart: performance.timeOrigin, next: steps[wanted + 1] && !steps[wanted + 1].type && bench.spot(steps[wanted + 1]) });
			};
			port2.postMessage(0);
		});
	};
	new MutationObserver(() => { if (!looking) look(); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['value', 'hidden', 'style', 'class'] });

	const press = (pressAt) => {
		current = { step: current.step + 1, pressAt };
		domAt = undefined;
		write(current);
		if (!looking) look();
	};
	addEventListener('pointerdown', (event) => { if (event.isTrusted && steps[current.step + 1] && !steps[current.step + 1].type) press(performance.timeOrigin + event.timeStamp); }, { capture: true });
	addEventListener('keydown', (event) => { if (event.isTrusted && steps[current.step + 1]?.type) press(performance.timeOrigin + event.timeStamp); }, { capture: true });
	bench.history = (delta) => { press(at()); history.go(delta); };
	addEventListener('popstate', () => { if (!looking) look(); });

	for (const [type, take] of [['layout-shift', (e) => bench.shifts.push([performance.timeOrigin + e.startTime, e.value])], ['element', (e) => { bench.rendered.push([e.identifier, performance.timeOrigin + e.renderTime]); bench.dots.shift()?.remove(); }]])
		if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver((list) => list.getEntries().forEach(take)).observe({ type, buffered: true });
	look();
}
