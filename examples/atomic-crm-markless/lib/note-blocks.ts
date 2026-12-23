// A note's Markdown as plain data that the page draws with elements of its own (components/note-blocks.tsrx): it is there with the
// page, where HTML could only be put in once the page has woken (LOG "Content that came in more than one step"), and no HTML
// of a visitor's is written, so nothing has to be made safe but the addresses. What this does not know (tables, lists in lists, the small headings,
// HTML, marks within marks) gives null, and `markdown` in lib/markdown.ts draws the note in the browser, as before.
import type { Token, Tokens } from 'marked';
import { richText, setUp } from './markdown.ts';

export interface NoteInline {
	readonly key: number;
	readonly kind: 'text' | 'strong' | 'em' | 'del' | 'code' | 'link' | 'br';
	readonly text: string;
	readonly href: string;
}
export interface NoteBlock {
	readonly key: number;
	readonly kind: 'p' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'quote' | 'pre' | 'hr';
	readonly inlines: NoteInline[];
	readonly items: { readonly key: number; readonly inlines: NoteInline[] }[];
	readonly text: string;
}

const SAFE_ADDRESS = /^(?:https?:\/\/|mailto:|tel:)/i;
class Unknown extends Error {}

/** The characters `marked` leaves as entities in its tokens. */
const plain = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[e]!);
const only = (tokens: Token[] | undefined): string => {
	if (tokens?.length !== 1 || (tokens[0]!.type !== 'text' && tokens[0]!.type !== 'escape')) throw new Unknown();
	return plain((tokens[0] as Tokens.Text).text);
};
function inlines(tokens: Token[] | undefined): NoteInline[] {
	return (tokens ?? []).map((token, key) => {
		const one = (kind: NoteInline['kind'], text = '', href = ''): NoteInline => ({ key, kind, text, href });
		if ((token.type === 'text' && !(token as Tokens.Text).tokens) || token.type === 'escape') return one('text', plain((token as Tokens.Text).text));
		if (token.type === 'strong' || token.type === 'em' || token.type === 'del') return one(token.type, only((token as Tokens.Strong).tokens));
		if (token.type === 'codespan') return one('code', plain((token as Tokens.Codespan).text));
		if (token.type === 'br') return one('br');
		if (token.type === 'link' && SAFE_ADDRESS.test((token as Tokens.Link).href) && !(token as Tokens.Link).title) return one('link', only((token as Tokens.Link).tokens), (token as Tokens.Link).href);
		throw new Unknown();
	});
}
function blocks(tokens: Token[]): NoteBlock[] {
	return tokens
		.filter((token) => token.type !== 'space')
		.map((token, key) => {
			const one = (kind: NoteBlock['kind'], more: Partial<NoteBlock> = {}): NoteBlock => ({ key, kind, inlines: [], items: [], text: '', ...more });
			if (token.type === 'paragraph') return one('p', { inlines: inlines(token.tokens) });
			if (token.type === 'heading' && (token as Tokens.Heading).depth < 4) return one(`h${(token as Tokens.Heading).depth}` as NoteBlock['kind'], { inlines: inlines(token.tokens) });
			if (token.type === 'hr') return one('hr');
			if (token.type === 'code' && !(token as Tokens.Code).lang) return one('pre', { text: `${(token as Tokens.Code).text}\n` });
			if (token.type === 'blockquote' && token.tokens?.length === 1 && token.tokens[0]!.type === 'paragraph') return one('quote', { inlines: inlines((token.tokens[0] as Tokens.Paragraph).tokens) });
			const list = token as Tokens.List;
			if (token.type === 'list' && !list.loose && (!list.ordered || list.start === 1))
				return one(list.ordered ? 'ol' : 'ul', {
					items: list.items.map((item, at) => {
						if (item.task || item.tokens.length !== 1 || item.tokens[0]!.type !== 'text') throw new Unknown();
						return { key: at, inlines: inlines((item.tokens[0] as Tokens.Text).tokens) };
					}),
				});
			throw new Unknown();
		});
}

/** Loaded once for a page's notes: `(text) => its blocks`, or null where it is only paragraphs or more than this draws. */
export async function noteBlocks(texts: readonly (string | null | undefined)[]): Promise<(text: string | null | undefined) => NoteBlock[] | null> {
	if (!texts.some((text) => richText(text))) return () => null;
	const marked = setUp((await import('marked')).Marked);
	return (text) => {
		const rich = richText(text);
		if (!rich) return null;
		try {
			return blocks(marked.lexer(rich));
		} catch (error) {
			if (error instanceof Unknown) return null;
			throw error;
		}
	};
}
