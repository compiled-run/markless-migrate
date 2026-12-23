// The original's toast: one line at the bottom right for a few seconds. Said from anywhere, shown by <Toasts>.
export function toast(text: string, variant: 'info' | 'error' = 'info'): void {
	document.dispatchEvent(new CustomEvent('umami:toast', { detail: { text, variant } }));
}
