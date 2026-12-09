// signatureText reads an element's text only as far as its signature keeps it: always what the whole text gives.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, childrenOf, isElement, parseDocument, walk, type Element, type ParentNode } from '../src/convert/dom.ts';
import { signatureText } from '../src/convert/signature-text.ts';

// The signature's text as convert first wrote it: the element's whole text, trimmed and collapsed, cut to 60.
const whole = (node: ParentNode, skip?: ReadonlySet<Element>): string =>
	childrenOf(node)
		.map((n) => (n.nodeName === '#text' ? (n as unknown as { value: string }).value : isElement(n) && n.tagName !== 'template' && !skip?.has(n) ? whole(n, skip) : ''))
		.join('');
const expected = (el: Element, skip?: ReadonlySet<Element>) => whole(el, skip).trim().replace(/\s+/g, ' ').slice(0, 60);

// Every character \s matches, and some it does not (a zero-width space, a lone surrogate, an emoji's pair).
const SPACES = [' ', '\t', '\n', '\v', '\f', '\r', '\u00a0', '\u1680', '\u2000', '\u2005', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff'];
const OTHERS = ['a', 'Z', '7', '&amp;', '\u200b', '\u180e', '\ud83d', '\ud83d\ude00', '\u00e9', '<b>x</b>', '<template>hidden words</template>', '<!-- note -->', '<i class="skip">skipped</i>'];

test('the signature text is the whole text trimmed, its whitespace collapsed and cut to 60, for any text', () => {
	let seed = 7;
	const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
	const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
	for (let round = 0; round < 400; round++) {
		const run = (n: number) => Array.from({ length: n }, () => (random() < 0.45 ? pick(SPACES) : pick(OTHERS))).join('');
		const html = `<div id="r">${run(Math.floor(random() * 30))}<span>${run(Math.floor(random() * 80))}<em>${run(Math.floor(random() * 40))}</em></span>${run(Math.floor(random() * 20))}</div>`;
		const root = body(parseDocument(html));
		const skip = new Set([...walk(root)].filter((e) => e.attrs.some((a) => a.value === 'skip')));
		for (const el of walk(root)) {
			assert.equal(signatureText(el), expected(el), JSON.stringify(html));
			assert.equal(signatureText(el, skip), expected(el, skip), JSON.stringify(html));
		}
	}
	assert.equal(signatureText(body(parseDocument(`<p>  ${'word '.repeat(30)}  </p>`))), expected(body(parseDocument(`<p>  ${'word '.repeat(30)}  </p>`))));
});
