// walk is one generator with a stack: the elements it gives, and when it reads each list, are a generator per element's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { childrenOf, isElement, parseDocument, remove, walk, type Element, type ParentNode } from '../src/convert/dom.ts';

// The walk as convert first wrote it: a generator per element, yield* down every level.
function* nested(root: ParentNode): Generator<Element> {
	if (isElement(root)) yield root;
	for (const child of childrenOf(root)) if (isElement(child)) yield* nested(child);
}

const page = () =>
	parseDocument(
		`<!doctype html><html><head><title>t</title></head><body><main id="m"><p class="drop">a<b>b<i>c</i></b>text</p><ul>${'<li class="x"><span>i</span><!-- c --></li>'.repeat(4)}</ul><template><div>inside</div></template><section><div class="drop"><em>e</em></div><div><em class="grow">g</em></div></section></main><footer>f</footer></body></html>`,
	);
const tags = (els: Iterable<Element>) => [...els].map((e) => `${e.tagName}${e.attrs.map((a) => `.${a.value}`).join('')}`);

test('walk gives every element in document order, root first, as a generator per element did', () => {
	for (const root of [page(), childrenOf(page())[1] as Element]) assert.deepEqual(tags(walk(root)), tags(nested(root)));
	const template = [...walk(page())].find((e) => e.tagName === 'template')!;
	assert.deepEqual(tags(walk(template)), tags(nested(template)), 'a template walks its content');
	assert.deepEqual(tags(walk(parseDocument(''))), tags(nested(parseDocument(''))));
});

test('a caller changing the page while it walks sees what it saw with a generator per element', () => {
	// Removing the element just given, adding children to it, and replacing a list being walked.
	const change = (el: Element) => {
		if (el.attrs.some((a) => a.value === 'drop')) remove(el);
		if (el.attrs.some((a) => a.value === 'grow')) el.childNodes.push(...childrenOf(parseDocument('<body><u>new</u><s>too</s></body>').childNodes[1] as Element).flatMap((n) => (isElement(n) && n.tagName === 'body' ? childrenOf(n) : [])));
		if (el.attrs.some((a) => a.value === 'x')) el.parentNode!.childNodes = [...el.parentNode!.childNodes].reverse();
	};
	const run = (walker: (root: ParentNode) => Generator<Element>) => {
		const doc = page();
		const seen: string[] = [];
		for (const el of walker(doc)) {
			seen.push(...tags([el]));
			change(el);
		}
		return seen;
	};
	assert.deepEqual(run(walk), run(nested));
	// A walk left early leaves nothing pending.
	const early = walk(page());
	assert.equal(early.next().value?.tagName, 'html');
	assert.deepEqual(early.return(undefined), { done: true, value: undefined });
});
