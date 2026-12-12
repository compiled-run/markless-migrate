// SearchMenu without its React sidebar: handleSearch over the scene's texts (debounced as upstream), each match's preview and the lines it
// highlights on the canvas, the focused match, given to the page's declared list by mmlist. SearchMenu.tsx renders JSX, so its search
// functions are copied out of it. Frames are not ported, so only texts are searched.
import { setState, type Editor, type El } from './state.ts';

const LIST = 'find-on-canvas-results';
const INPUT = '.layer-ui__search input';
const SEARCH_DEBOUNCE = 350;
const WORDS_BEFORE = 2;
const WORDS_AFTER = 5;
const MAX_ALLOWED_CHARS = 20;
const FONT_SIZE_LEGIBILITY_THRESHOLD = 14;

interface Match {
	readonly element: El;
	readonly searchQuery: string;
	readonly index: number;
	readonly preview: { readonly indexInSearchQuery: number; readonly previewText: string; readonly moreBefore: boolean; readonly moreAfter: boolean };
	readonly matchedLines: readonly { offsetX: number; offsetY: number; width: number; height: number; showOnCanvas: boolean }[];
}

interface Search {
	/** searchQueryAtom: the input's value, kept across openings. */
	input: string;
	items: Match[];
	focusIndex: number | null;
	searchedQuery: string | null;
	lastSceneNonce: number | undefined;
	/** handleSearch: lodash's debounce of the search, as SearchMenu makes it. */
	handle?: ((query: string, focus: boolean) => void) & { cancel(): void };
}
const searches = new WeakMap<Editor, Search>();
const searchOf = (ed: Editor): Search => {
	let search = searches.get(ed);
	if (!search) searches.set(ed, (search = { input: '', items: [], focusIndex: null, searchedQuery: null, lastSceneNonce: undefined }));
	return search;
};
const isOpen = (ed: Editor) => ed.state.openSidebar?.name === ed.e.DEFAULT_SIDEBAR.name && ed.state.openSidebar?.tab === ed.e.CANVAS_SEARCH_TAB;

function getMatchPreview(text: string, index: number, searchQuery: string): Match['preview'] {
	const substrBeforeQuery = text.slice(0, index);
	const wordsBeforeQuery = substrBeforeQuery.split(/\s+/);
	const isQueryCompleteBefore = substrBeforeQuery.endsWith(' ');
	const startWordIndex = wordsBeforeQuery.length - WORDS_BEFORE - 1 - (isQueryCompleteBefore ? 0 : 1);
	let wordsBeforeAsString = wordsBeforeQuery.slice(startWordIndex <= 0 ? 0 : startWordIndex).join(' ') + (isQueryCompleteBefore ? ' ' : '');
	wordsBeforeAsString = wordsBeforeAsString.length > MAX_ALLOWED_CHARS ? wordsBeforeAsString.slice(-MAX_ALLOWED_CHARS) : wordsBeforeAsString;
	const substrAfterQuery = text.slice(index + searchQuery.length);
	const wordsAfter = substrAfterQuery.split(/\s+/);
	const isQueryCompleteAfter = !substrAfterQuery.startsWith(' ');
	const numberOfWordsToTake = isQueryCompleteAfter ? WORDS_AFTER + 1 : WORDS_AFTER;
	const wordsAfterAsString = (isQueryCompleteAfter ? '' : ' ') + wordsAfter.slice(0, numberOfWordsToTake).join(' ');
	return { indexInSearchQuery: wordsBeforeAsString.length, previewText: wordsBeforeAsString + searchQuery + wordsAfterAsString, moreBefore: startWordIndex > 0, moreAfter: wordsAfter.length > numberOfWordsToTake };
}

function normalizeWrappedText(wrappedText: string, originalText: string): string {
	const wrappedLines = wrappedText.split('\n');
	const normalizedLines: string[] = [];
	let originalIndex = 0;
	for (let i = 0; i < wrappedLines.length; i++) {
		let currentLine = wrappedLines[i]!;
		const nextLine = wrappedLines[i + 1];
		if (nextLine) {
			const nextLineIndexInOriginal = originalText.indexOf(nextLine, originalIndex);
			if (nextLineIndexInOriginal > currentLine.length + originalIndex) {
				let j = nextLineIndexInOriginal - (currentLine.length + originalIndex);
				while (j > 0) {
					currentLine += ' ';
					j--;
				}
			}
		}
		normalizedLines.push(currentLine);
		originalIndex = originalIndex + currentLine.length;
	}
	return normalizedLines.join('\n');
}

function getMatchedLines(ed: Editor, textElement: El, searchQuery: string, index: number): Match['matchedLines'] {
	const { e } = ed;
	const lines = normalizeWrappedText(textElement.text, textElement.originalText).split('\n');
	const lineIndexRanges = [];
	let currentIndex = 0;
	let lineNumber = 0;
	for (const line of lines) {
		const startIndex = currentIndex;
		const endIndex = startIndex + line.length - 1;
		lineIndexRanges.push({ line, startIndex, endIndex, lineNumber });
		currentIndex = endIndex + 1;
		lineNumber++;
	}
	let startIndex = index;
	let remainingQuery = textElement.originalText.slice(index, index + searchQuery.length);
	const matchedLines: Match['matchedLines'][number][] = [];
	const font = e.getFontString(textElement);
	for (const range of lineIndexRanges) {
		if (remainingQuery === '') break;
		if (startIndex >= range.startIndex && startIndex <= range.endIndex) {
			const matchCapacity = range.endIndex + 1 - startIndex;
			const textToStart = range.line.slice(0, startIndex - range.startIndex);
			const matchedWord = remainingQuery.slice(0, matchCapacity);
			remainingQuery = remainingQuery.slice(matchCapacity);
			const offset = e.measureText(textToStart, font, textElement.lineHeight, ed.host.renderEnvironment);
			if (textToStart === '') offset.width = 0;
			if (textElement.textAlign !== 'left' && range.line.length > 0) {
				const lineLength = e.measureText(range.line, font, textElement.lineHeight, ed.host.renderEnvironment);
				offset.width += textElement.textAlign === 'center' ? (textElement.width - lineLength.width) / 2 : textElement.width - lineLength.width;
			}
			const { width, height } = e.measureText(matchedWord, font, textElement.lineHeight, ed.host.renderEnvironment);
			matchedLines.push({ offsetX: offset.width, offsetY: range.lineNumber * offset.height, width, height, showOnCanvas: true });
			startIndex += matchCapacity;
		}
	}
	return matchedLines;
}

const escapeSpecialCharacters = (string: string) => string.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/** handleSearch's body: every match in the texts, top to bottom, and the first one in view. */
function findMatches(ed: Editor, searchQuery: string): { readonly items: Match[]; readonly focusIndex: number | null } {
	if (!searchQuery) return { items: [], focusIndex: null };
	const texts = ed.scene.getNonDeletedElements().filter((el: El) => ed.e.isTextElement(el));
	texts.sort((a: El, b: El) => a.y - b.y);
	const items: Match[] = [];
	const regex = new RegExp(escapeSpecialCharacters(searchQuery), 'gi');
	for (const textEl of texts) {
		let match: RegExpExecArray | null = null;
		const text = textEl.originalText;
		while ((match = regex.exec(text)) !== null) {
			const matchedLines = getMatchedLines(ed, textEl, searchQuery, match.index);
			if (matchedLines.length > 0) items.push({ element: textEl, searchQuery, preview: getMatchPreview(text, match.index, searchQuery), index: match.index, matchedLines });
		}
	}
	const visibleIds = new Set(ed.host.visibleElements.map((el: El) => el.id));
	return { items, focusIndex: items.findIndex((item) => visibleIds.has(item.element.id)) };
}

/** The appState.searchMatches the canvas highlights, with the focused match marked. */
function syncSearchMatches(ed: Editor, search: Search): void {
	setState(ed, {
		searchMatches: search.items.length
			? { focusedId: search.focusIndex !== null ? (search.items[search.focusIndex]?.element.id ?? null) : null, matches: search.items.map((m, i) => ({ id: m.element.id, focus: i === search.focusIndex, matchedLines: m.matchedLines })) }
			: null,
	});
}

/** MatchList's rows: frame matches would come first; the text matches under their heading, the focused one active. */
function showRows(ed: Editor, search: Search): void {
	const items = search.items.map((m, i) => ({
		key: m.element.id + m.index,
		group: ed.e.t('search.texts'),
		class: i === search.focusIndex ? 'layer-ui__result-item active' : 'layer-ui__result-item',
		preview: [(m.preview.moreBefore ? '...' : '') + m.preview.previewText.slice(0, m.preview.indexInSearchQuery), m.preview.previewText.slice(m.preview.indexInSearchQuery + m.searchQuery.length) + (m.preview.moreAfter ? '...' : '')],
		match: m.preview.previewText.slice(m.preview.indexInSearchQuery, m.preview.indexInSearchQuery + m.searchQuery.length),
	}));
	ed.container.dispatchEvent(new CustomEvent('mmlist', { bubbles: true, detail: { name: LIST, items } }));
}

/**
 * SearchMenu's count line: with matches, "<focused> / <n> results" (or the count alone with none focused); with a query searched
 * and nothing found, search.noMatch. The next and previous buttons beside the count are not ported.
 */
function showCount(ed: Editor, search: Search): void {
	const { t } = ed.e;
	const query = search.input.trim();
	const n = search.items.length;
	const count = `${n} ${n === 1 ? t('search.singleResult') : t('search.multipleResults')}`;
	const text = n > 0 ? (search.focusIndex !== null && search.focusIndex > -1 ? `${search.focusIndex + 1} / ${count}` : count) : query && search.searchedQuery ? t('search.noMatch') : '';
	for (const holder of document.querySelectorAll<HTMLElement>('.layer-ui__search .layer-ui__search-count')) {
		const shown = holder.firstElementChild as HTMLElement | null;
		if (!text) {
			holder.replaceChildren();
			continue;
		}
		if (shown?.textContent === text) continue;
		const line = document.createElement('div');
		if (n === 0) line.style.margin = '1rem auto';
		line.textContent = text;
		holder.replaceChildren(line);
	}
}

/** The focus effect: a match out of view, or too small to read, is brought into view. */
function focusMatch(ed: Editor, search: Search): void {
	const { e } = ed;
	const match = search.focusIndex !== null ? search.items[search.focusIndex] : undefined;
	if (!match) return;
	const zoomValue = ed.state.zoom.value;
	const matchAsElement = e.newTextElement({
		text: match.searchQuery,
		x: match.element.x + (match.matchedLines[0]?.offsetX ?? 0),
		y: match.element.y + (match.matchedLines[0]?.offsetY ?? 0),
		width: match.matchedLines[0]?.width,
		height: match.matchedLines[0]?.height,
		fontSize: match.element.fontSize,
		fontFamily: match.element.fontFamily,
	});
	const isTextTiny = matchAsElement.fontSize * zoomValue < FONT_SIZE_LEGIBILITY_THRESHOLD;
	const { offsetLeft, offsetTop, scrollX, scrollY, zoom } = ed.state;
	const inView = e.isElementCompletelyInViewport([matchAsElement], ed.canvas.width / window.devicePixelRatio, ed.canvas.height / window.devicePixelRatio, { offsetLeft, offsetTop, scrollX, scrollY, zoom }, ed.scene.getNonDeletedElementsMap(), ed.host.viewport.getOffsets());
	if (!inView || isTextTiny) ed.host.viewport.setViewport({ target: e.getCommonBounds([matchAsElement]), fit: isTextTiny && matchAsElement.fontSize < FONT_SIZE_LEGIBILITY_THRESHOLD ? 'contain' : 'scale-down', animation: { duration: 300 }, offsets: { ui: true } });
}

function setFocus(ed: Editor, search: Search, index: number | null): void {
	search.focusIndex = index;
	syncSearchMatches(ed, search);
	showRows(ed, search);
	showCount(ed, search);
	focusMatch(ed, search);
	ed.repaint();
}

/** handleSearch: debounced, then the matches, the first one in view focused, the canvas highlights. */
function search(ed: Editor, query: string, focus: boolean): void {
	const state = searchOf(ed);
	state.handle ??= ed.e.lodashDebounce((q: string, withFocus: boolean) => {
		const found = findMatches(ed, q);
		state.items = found.items;
		state.searchedQuery = q;
		state.lastSceneNonce = ed.scene.getSceneNonce();
		if (withFocus) state.focusIndex = found.focusIndex;
		syncSearchMatches(ed, state);
		showRows(ed, state);
		showCount(ed, state);
		if (withFocus) focusMatch(ed, state);
		ed.repaint();
	}, SEARCH_DEBOUNCE);
	state.handle!(query, focus);
}

/**
 * The rows for the query kept from the last opening, given before the sidebar shows. SearchMenu's mount effect then searches
 * again through the debounced handleSearch (its refs start empty), and that sets appState.searchMatches a debounce later.
 */
export function startSearch(ed: Editor): void {
	const state = searchOf(ed);
	const found = findMatches(ed, state.input.trim());
	state.items = found.items;
	showRows(ed, state);
	showCount(ed, state);
	search(ed, state.input.trim(), false);
}

/** SearchMenu's unmount: the focus and the highlights cleared. */
export function stopSearch(ed: Editor): void {
	const state = searchOf(ed);
	state.handle?.cancel();
	state.focusIndex = null;
	state.searchedQuery = null;
	state.lastSceneNonce = undefined;
	setState(ed, { searchMatches: null });
}

/** The TextField's onChange. */
export function searchInput(ed: Editor, target: Element): boolean {
	if (!(target instanceof HTMLInputElement) || !target.matches(INPUT) || !isOpen(ed)) return false;
	searchOf(ed).input = target.value;
	// TextField is a controlled input: React writes its value attribute with each change, before the search's debounce.
	target.setAttribute('value', target.value);
	search(ed, target.value.trim(), true);
	return true;
}

/** A result picked (onItemClick). */
export function searchPick(ed: Editor, key: string): void {
	const state = searchOf(ed);
	const index = state.items.findIndex((m) => m.element.id + m.index === key);
	if (index !== -1) setFocus(ed, state, index);
}

/** The window keydown SearchMenu adds: Enter and the arrows step through the matches from inside the search. */
export function searchKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	const state = searchOf(ed);
	if (!isOpen(ed) || !target.closest('.layer-ui__search') || !state.items.length) return false;
	const count = state.items.length;
	const at = state.focusIndex;
	if (event.key === 'Enter' || event.key === 'ArrowDown') setFocus(ed, state, at === null ? 0 : (at + 1) % count);
	else if (event.key === 'ArrowUp') setFocus(ed, state, at === null ? 0 : at - 1 < 0 ? count - 1 : at - 1);
	else return false;
	event.stopPropagation();
	return true;
}

/** The search effect: a scene that changed while the sidebar is open is searched again for the same query. */
export function followScene(ed: Editor): void {
	const state = searchOf(ed);
	if (!isOpen(ed) || state.searchedQuery === null || ed.scene.getSceneNonce() === state.lastSceneNonce) return;
	state.lastSceneNonce = ed.scene.getSceneNonce();
	search(ed, state.input.trim(), false);
}
