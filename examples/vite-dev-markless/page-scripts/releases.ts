// SupportedVersions.vue on /releases: whether the version typed in gets fixes. The page lists the ranges that do, this
// release's first, so they are read from there.
import { onPage } from './site.ts';

function parse(version: string): readonly [major: number, minor: number] | undefined {
	const [major, minor] = version.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
	return major ? [major, minor ?? 0] : undefined;
}

onPage(() => {
	const input = document.querySelector<HTMLInputElement>('.checked-input');
	const answer = input?.parentElement!.querySelector<HTMLElement>('strong');
	if (!input || !answer) return;
	const supported = [...input.closest('div')!.querySelectorAll('li code')].map((code) => parse(code.textContent!.replace('vite@', ''))!);
	const latest = Math.max(...supported.map(([major]) => major));
	input.addEventListener('input', () => {
		const typed = parse(input.value);
		// Vite 0.x is not mentioned and 1.x was never released; a major still to come counts as supported.
		const ok = !!typed && typed[0] > 1 && (typed[0] >= latest || supported.some(([major, minor]) => typed[0] === major && typed[1] >= minor));
		answer.textContent = ok ? 'supported' : 'not supported';
		answer.style.color = ok ? 'var(--vp-c-brand-1)' : 'var(--vp-c-danger-1)';
	});
});
