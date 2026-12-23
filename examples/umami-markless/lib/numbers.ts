// The original's short numbers and times (src/lib/format.ts), for numbers that count up in the browser.
export function longNumber(value: number): string {
	const n = Number(value);
	if (n >= 999950000) return `${(n / 1e9).toFixed(1)}b`;
	if (n >= 999500) return `${(n / 1e6).toFixed(1)}m`;
	if (n >= 99950) return `${(n / 1000).toFixed(0)}k`;
	if (n >= 9995) return `${(n / 1000).toFixed(1)}k`;
	if (n >= 999.5) return `${(n / 1000).toFixed(2)}k`;
	return n.toFixed(0);
}

export function shortTime(value: number): string {
	const all = Math.trunc(Math.abs(value));
	const minutes = Math.trunc(all / 60) % 60;
	const seconds = all % 60;
	return `${value < 0 ? '-' : ''}${minutes ? `${minutes}m ` : ''}${seconds ? `${seconds}s ` : ''}`.trim() || '0s';
}

/** The original writes money the American way in every language. */
function money(n: number, currency: string): string {
	const [size, letter] = n >= 1e9 ? [1e9, 'b'] : n >= 1e6 ? [1e6, 'm'] : n >= 1000 ? [1000, 'k'] : [1, ''];
	return `${new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n / size)}${letter}`;
}

/** `unit`: the currency of money. */
export const WRITE: Readonly<Record<string, (n: number, unit: string) => string>> = {
	money,
	ms: (n) => (n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`),
	seconds: (n) => `${(n / 1000).toFixed(2)} s`,
	score: (n) => n.toFixed(3),
	number: longNumber,
	percent: (n) => `${Math.round(n)}%`,
	whole: (n) => `${Math.abs(Math.trunc(n))}%`,
	time: shortTime,
};
