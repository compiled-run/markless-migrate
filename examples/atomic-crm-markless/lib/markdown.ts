// acrm/misc/Markdown.tsx: a note's text as Markdown, by the same `marked` and `dompurify`. The server sends the text as
// paragraphs, which is all it is for most notes, or as the blocks lib/note-blocks.ts knows; where it has more in it, a behaviour on the layouts' root draws it in
// the browser (Markless writes no raw HTML), and only then loads the two libraries.
// Markup: <div data-markdown={richText(text)}><div>paragraphs</div><div></div></div>

/** The paragraphs of a text: a line of only spaces ends one. */
export function paragraphs(text: string | null | undefined): { key: number; text: string }[] {
	return (text ?? '').split(/\n[ \t\r]*\n|\n[ \t]+\r?/).map((p) => p.replace(/\r/g, '').trim()).filter(Boolean).map((p, key) => ({ key, text: p }));
}

const MARKS = /[*_`#[\]<>|~\\&]|https?:\/\/|www\.|\S@\S|^\s*(?:[-+]|\d+[.)])\s|^\s*[-=]{2,}\s*$/m;
/** The text, if Markdown makes more of it than paragraphs; else nothing. */
export const richText = (text: string | null | undefined): string => (paragraphs(text).some((p) => p.text.includes('\n') || MARKS.test(p.text)) ? text! : '');

/** `marked` as the original sets it up. */
export function setUp(Marked: typeof import('marked').Marked) {
	const marked = new Marked({ breaks: true });
	// A bare address is a link, but not one inside a Markdown link.
	marked.use({
		extensions: [
			{
				name: 'autolink',
				level: 'inline',
				start(src: string) {
					const found = src.match(/https?:\/\//);
					return !found || src.slice(0, found.index).endsWith('(') ? undefined : found.index;
				},
				tokenizer(src: string) {
					const url = src.match(/^https?:\/\/[^\s<>)[\]]+/)?.[0];
					return url ? { type: 'link', raw: url, href: url, text: url, tokens: [{ type: 'text', raw: url, text: url }] } : undefined;
				},
			},
		],
	});
	return marked;
}

let libraries: Promise<(text: string) => string> | undefined;
const load = () =>
	(libraries ??= Promise.all([import('marked'), import('dompurify')]).then(([{ Marked }, { default: purify }]) => {
		const marked = setUp(Marked);
		return (text) => purify.sanitize(marked.parse(text) as string);
	}));

/** On the layouts' root: draws every text that is more than paragraphs, as it comes and as it changes. */
export const markdown = (_el: HTMLElement) => {
	const drawn = new WeakMap<Element, string>();
	const draw = () => {
		for (const box of document.querySelectorAll<HTMLElement>('[data-markdown]')) {
			const text = box.dataset.markdown ?? '';
			if ((drawn.get(box) ?? '') === text) continue;
			drawn.set(box, text);
			const [plain, rich] = box.children as unknown as [HTMLElement, HTMLElement];
			if (!text) {
				rich.replaceChildren();
				plain.hidden = false;
			} else
				void load().then((html) => {
					if (drawn.get(box) !== text) return;
					rich.innerHTML = html(text);
					plain.hidden = true;
				});
		}
	};
	draw();
	const observer = new MutationObserver(draw);
	observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-markdown'] });
	return () => observer.disconnect();
};
