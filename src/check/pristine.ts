// What a page holds that a journey can leave changed, read in the page as one short digest per part, so a page whose every
// part reads as it did right after its load can take the next journey in place of a fresh load.

/** Parts of the page's state, each as a digest: the same digests at load and after a journey mean nothing the page shows or keeps differs. */
export type Fingerprint = Readonly<Record<string, string>>;

/** Runs in the page: self-contained. */
export function pageFingerprint(): Record<string, string> {
	// FNV-1a over the text, as 8 hex digits: two parts compare by value without sending the page's markup to Node.
	const digest = (text: string) => {
		let h = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			h ^= text.charCodeAt(i);
			h = Math.imul(h, 0x01000193);
		}
		return `${(h >>> 0).toString(16).padStart(8, '0')}:${text.length}`;
	};
	const markup: string[] = [document.documentElement.outerHTML];
	const fields: string[] = [];
	const scrolled: string[] = [];
	const layers: string[] = [];
	const all = document.querySelectorAll('*');
	for (let i = 0; i < all.length; i++) {
		const el = all[i]!;
		const shadow = (el as Element & { shadowRoot: ShadowRoot | null }).shadowRoot;
		if (shadow) markup.push(`${i} ${shadow.innerHTML}`);
		if (el.scrollTop || el.scrollLeft) scrolled.push(`${i} ${el.scrollTop} ${el.scrollLeft}`);
		if (el instanceof HTMLInputElement) fields.push(`${i} ${el.value} ${el.checked} ${el.indeterminate}`);
		else if (el instanceof HTMLTextAreaElement) fields.push(`${i} ${el.value}`);
		else if (el instanceof HTMLSelectElement) fields.push(`${i} ${el.selectedIndex}`);
		else if (el instanceof HTMLMediaElement) fields.push(`${i} ${el.paused} ${el.currentTime}`);
		try {
			if (el.matches(':popover-open')) layers.push(`${i} popover`);
		} catch {}
		if (el instanceof HTMLDialogElement && el.open) layers.push(`${i} dialog ${el.matches(':modal')}`);
	}
	const active = document.activeElement;
	const sheets: string[] = [];
	for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
		try {
			let text = 0;
			for (const rule of sheet.cssRules) text += rule.cssText.length;
			sheets.push(`${sheet.cssRules.length} ${text} ${sheet.disabled}`);
		} catch {
			sheets.push('foreign');
		}
	}
	const store = (s: Storage) => {
		const keys: string[] = [];
		for (let i = 0; i < s.length; i++) keys.push(s.key(i)!);
		return keys.sort().map((k) => `${k}=${s.getItem(k)}`).join('\n');
	};
	let storage = '';
	try {
		storage = `${store(localStorage)}\n--\n${store(sessionStorage)}\n--\n${document.cookie}`;
	} catch {
		storage = 'unreadable';
	}
	const selection = getSelection();
	return {
		url: digest(`${location.href} ${history.length} ${JSON.stringify(history.state ?? null)}`),
		markup: digest(markup.join('\n')),
		fields: digest(fields.join('\n')),
		scroll: digest(`${scrollX} ${scrollY}\n${scrolled.join('\n')}`),
		layers: digest(layers.join('\n')),
		focus: digest(active ? `${active.tagName} ${[...all].indexOf(active)}` : ''),
		selection: digest(selection ? `${selection.rangeCount} ${selection.toString()}` : ''),
		styles: digest(sheets.join('\n')),
		storage: digest(storage),
		clock: String(Date.now()),
	};
}

/** The parts of `now` that differ from `then`, by name. */
export function changedParts(then: Fingerprint, now: Fingerprint): string[] {
	return Object.keys(then).filter((k) => then[k] !== now[k]);
}
