/**
 * A keeper of one copy of each text: given a text equal to one it was given before, it returns that earlier text, so
 * texts many pages build alike (a palette every page writes) are held once, however many pages hold them.
 */
export function oneCopyOf(): (text: string) => string {
	const kept = new Map<string, string>();
	return (text) => {
		const had = kept.get(text);
		if (had !== undefined) return had;
		kept.set(text, text);
		return text;
	};
}
