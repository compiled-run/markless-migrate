// lib/note-blocks.ts draws a note as the original's `marked` does, or leaves it to the browser: compared as HTML, without the
// <span> each piece of plain text stands in.
import { Marked } from 'marked';
import { expect, test } from 'vitest';
import { setUp } from '../lib/markdown.ts';
import { noteBlocks, type NoteBlock, type NoteInline } from '../lib/note-blocks.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const line = (parts: readonly NoteInline[]) => parts.map((i) => (i.kind === 'text' ? esc(i.text) : i.kind === 'br' ? '<br>' : i.kind === 'link' ? `<a href="${i.href}">${esc(i.text)}</a>` : `<${i.kind}>${esc(i.text)}</${i.kind}>`)).join('');
const html = (blocks: readonly NoteBlock[]) =>
	blocks.map((b) => (b.kind === 'hr' ? '<hr>' : b.kind === 'pre' ? `<pre><code>${esc(b.text)}</code></pre>` : b.kind === 'quote' ? `<blockquote><p>${line(b.inlines)}</p></blockquote>` : b.kind === 'ul' || b.kind === 'ol' ? `<${b.kind}>${b.items.map((i) => `<li>${line(i.inlines)}</li>`).join('')}</${b.kind}>` : `<${b.kind}>${line(b.inlines)}</${b.kind}>`)).join('');
const original = (text: string) => (setUp(Marked).parse(text) as string).replace(/>\n+(?=<|$)/g, '>').replace(/href="[^"]*"/g, (href) => href.replace(/&amp;/g, '&'));

const DRAWN = {
	'a heading, a list, bold and a link': '# Plan\n\n- **call** them\n- see https://example.com/a?b=1&c=2\n\nthen *wait*',
	'lines and signs': 'First line\nsecond "line" & <3, it\'s 5 > 4\n\nthird',
	'a numbered list and code': '1. one\n2. `two & <b>`\n\n---\n\n    indented <code>',
	'a quote and a named link': '> said [the site](https://example.com) ~~never~~',
	'an address in a sentence': 'Mail me@example.com or https://example.com, please',
	'escaped marks': 'a \\* b \\_c\\_ **d**',
};
for (const [name, text] of Object.entries(DRAWN))
	test(`${name}: the same as the original's`, async () => {
		const blocks = (await noteBlocks([text]))(text);
		expect(blocks).not.toBeNull();
		expect(html(blocks!)).toBe(original(text));
	});

const LEFT = {
	'HTML': 'an <img src=x onerror=alert(1)> *b*',
	'an address that runs a script': '[click](javascript:alert(1))',
	'an address of a file': '[click](file:///etc/passwd)',
	'a table': '| a | b |\n|---|---|\n| 1 | 2 |',
	'a list in a list': '- a\n  - b',
	'marks within marks': '**a *b* c**',
	'a picture': '![x](https://example.com/x.png)',
	'an image address as a link title': '[a](https://example.com "t")',
};
for (const [name, text] of Object.entries(LEFT)) test(`${name}: left to the browser, which makes it safe`, async () => expect((await noteBlocks([text]))(text)).toBeNull());

test('a note of only paragraphs stays one', async () => expect((await noteBlocks(['Hello there', '*x*']))('Hello there')).toBeNull());
