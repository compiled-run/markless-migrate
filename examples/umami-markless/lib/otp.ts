// The six boxes of a sign-in code. The boxes themselves hold the digits; these move the cursor and say what is typed.
const LENGTH = 6;

const boxes = (group: HTMLElement) => [...group.querySelectorAll('input')];
const codeOf = (group: HTMLElement) =>
	boxes(group)
		.map(({ value }) => value)
		.join('');

function fill(group: HTMLElement, text: string): void {
	const digits = text.replace(/\D/g, '').slice(0, LENGTH);
	const all = boxes(group);
	all.forEach((box, i) => (box.value = digits[i] ?? ''));
	all[Math.min(digits.length, LENGTH - 1)]!.focus();
}

/** Something was typed in one of the boxes; more than one digit fills them all. The code as it is now. */
export function typeDigit(event: InputEvent): string {
	const group = event.currentTarget as HTMLElement;
	const box = event.target as HTMLInputElement;
	const digits = box.value.replace(/\D/g, '');
	if (digits.length > 1) fill(group, digits);
	else {
		box.value = digits;
		if (digits) boxes(group)[boxes(group).indexOf(box) + 1]?.focus();
	}
	return codeOf(group);
}

export function pasteCode(event: ClipboardEvent): string {
	event.preventDefault();
	const group = event.currentTarget as HTMLElement;
	if (!(event.target as HTMLInputElement).readOnly) fill(group, event.clipboardData?.getData('text') ?? '');
	return codeOf(group);
}

export function stepDigit(event: KeyboardEvent): string {
	const group = event.currentTarget as HTMLElement;
	const all = boxes(group);
	const box = event.target as HTMLInputElement;
	const at = all.indexOf(box);
	if (event.key === 'ArrowLeft') all[at - 1]?.focus();
	else if (event.key === 'ArrowRight') all[at + 1]?.focus();
	else if (event.key === 'Backspace' && !box.readOnly) {
		event.preventDefault();
		const gone = box.value || at === 0 ? box : all[at - 1]!;
		gone.value = '';
		gone.focus();
	}
	return codeOf(group);
}

/** Every new `round` starts again at an empty first box; the first only when `now`. */
export const eachRound = (round: number, now: boolean) => (group: HTMLElement) => {
	const start = () => {
		for (const box of boxes(group)) box.value = '';
		requestAnimationFrame(() => boxes(group)[0]?.focus());
	};
	if (now || round > 0) start();
	return { update: start };
};

/** The backup codes, as the file the original gives. */
export function saveCodes(lines: readonly string[]): void {
	const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
	Object.assign(document.createElement('a'), { href: url, download: 'umami-backup-codes.txt' }).click();
	URL.revokeObjectURL(url);
}
