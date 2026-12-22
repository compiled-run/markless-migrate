/** A part of a page drawn by the server, taken into this one to be looked at until its page is there: without Markless' marks,
 * which belong to the page it came in. Its pictures load from now on. */
export function withoutMarks(part: Element): HTMLElement {
	const copy = document.importNode(part, true) as HTMLElement;
	const walker = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
	const comments: Comment[] = [];
	while (walker.nextNode()) comments.push(walker.currentNode as Comment);
	for (const comment of comments) comment.remove();
	for (const el of [copy, ...copy.querySelectorAll('*')]) for (const { name } of [...el.attributes]) if (name.startsWith('data-markless')) el.removeAttribute(name);
	return copy;
}
