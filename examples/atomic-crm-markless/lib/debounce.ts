// A timer per name, outside component state (handlers may not keep a module `let`: Markless keeps it here).
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function debounce(name: string, ms: number, run: () => void): void {
	clearTimeout(timers.get(name));
	timers.set(name, setTimeout(run, ms));
}
