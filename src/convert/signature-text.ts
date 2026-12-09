import { childrenOf, isElement, type Element, type ParentNode } from './dom.ts';

const SIGNATURE_CHARACTERS = 60;

// The characters JavaScript's \s matches (and String.prototype.trim removes): ECMAScript's WhiteSpace and LineTerminator.
function isSpace(code: number): boolean {
	return code === 0x20 || (code >= 0x09 && code <= 0x0d) || code === 0xa0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000 || code === 0xfeff;
}

/**
 * An element's text as a signature holds it: its text nodes in document order (not inside a <template> or an element of
 * `skip`), trimmed, each run of whitespace one space, its first 60 characters. That is
 * `text.trim().replace(/\s+/g, ' ').slice(0, 60)`, read only as far as the 60 characters go: a signature is asked of
 * every element of a page, and building each one's whole text made garbage the size of the page many times over.
 */
export function signatureText(el: ParentNode, skip?: ReadonlySet<Element>): string {
	let out = '';
	let space = false;
	const read = (node: ParentNode): boolean => {
		for (const child of childrenOf(node)) {
			if (child.nodeName === '#text') {
				const text = (child as unknown as { value: string }).value;
				for (let i = 0; i < text.length; i++) {
					if (isSpace(text.charCodeAt(i))) {
						space = out.length > 0;
						continue;
					}
					if (space) {
						out += ' ';
						space = false;
						if (out.length >= SIGNATURE_CHARACTERS) return true;
					}
					out += text[i];
					if (out.length >= SIGNATURE_CHARACTERS) return true;
				}
			} else if (isElement(child) && child.tagName !== 'template' && !skip?.has(child) && read(child)) return true;
		}
		return false;
	};
	read(el);
	return out;
}
