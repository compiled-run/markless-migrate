/**
 * The caret in a code field, as input-otp keeps it: a box that holds a character is selected whole, so what is typed
 * replaces it and the arrows go box by box; at the end of an unfinished code the caret is free. `moved` is told the box
 * it is at.
 */
export function watchBoxes(input: HTMLInputElement, moved: (at: number) => void) {
	let before: { start: number; end: number } | undefined;
	const change = () => {
		if (document.activeElement !== input) {
			before = undefined;
			return;
		}
		let start = input.selectionStart ?? 0;
		let end = input.selectionEnd ?? 0;
		const { maxLength, value } = input;
		const typingOn = start === value.length && value.length < maxLength;
		if (value.length && start === end && !typingOn) {
			const caret = start;
			let direction: 'forward' | 'backward' = 'forward';
			let from = -1;
			if (caret === 0) from = 0;
			else if (caret === maxLength) {
				from = caret - 1;
				direction = 'backward';
			} else if (value.length > 1) {
				from = caret;
				if (before) {
					direction = caret < before.end ? 'backward' : 'forward';
					const wasTypingOn = before.start === before.end && before.start < maxLength;
					if (direction === 'backward' && !wasTypingOn) from = caret - 1;
				}
			}
			if (from >= 0) {
				start = from;
				end = from + 1;
				input.setSelectionRange(start, end, direction);
			}
		}
		before = { start, end };
		moved(start);
	};
	document.addEventListener('selectionchange', change, { capture: true });
	return () => document.removeEventListener('selectionchange', change, { capture: true });
}
