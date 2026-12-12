// FontPicker's list without its React components: useFontCatalog's fonts (the scene's, then the available ones, our own leading), the
// selected and hovered rows, FontPickerList's hover preview and its leave, Quick search, fontPickerKeyHandler's keys and the choice,
// through actionChangeFontFamily as its PanelComponent calls it. The rows are the ones convert captured: each is marked, and hidden when the
// catalog leaves it out; a group the capture did not hold for a font cannot be given it (a declared list cannot be written in a popover).
import { fontFamilyAction } from './fonts.ts';
import { runAction } from './menus.ts';
import { closePopover, getFormValue, popoverTrigger } from './properties.ts';
import type { Editor, El } from './state.ts';

const ROW = 'button.dropdown-menu-item[value]';
const TRIGGER = '[data-openpopup="fontFamily"]';
const SEARCH = 'input.QuickSearch__input';

interface Font {
	readonly value: number;
	readonly text: string;
	readonly deprecated?: boolean;
}

interface Picker {
	trigger: Element;
	/** The selected (and bound) texts as they were when the picker opened: what a preview is taken back to. */
	readonly cached: Map<string, El>;
	/** FontPickerList's local hover and the app's currentHoveredFontFamily, as one. */
	hovered: number | null;
	search: string;
}

const pickers = new WeakMap<Editor, Picker>();

/** getFontFamilyLabel for our own families: their FONT_FAMILY name. */
const labelOf = (ed: Editor, family: number, registered?: { fontFaces?: { family?: string }[] }): string =>
	Object.entries(ed.e.FONT_FAMILY as Record<string, number>).find(([, id]) => id === family)?.[0] ?? registered?.fontFaces?.[0]?.family ?? 'Unknown';

/** The PanelComponent's selectedFontFamily: while the picker is open, read from the elements as they were when it opened. */
function selectedFamily(ed: Editor, picker?: Picker): number | null {
	const { e } = ed;
	if (picker && picker.cached.size) {
		const values = new Set([...picker.cached.values()].flatMap((el) => (e.isTextElement(el) ? [el.fontFamily] : [])));
		return values.size === 1 ? [...values][0]! : null;
	}
	const map = ed.scene.getNonDeletedElementsMap();
	return getFormValue(ed, (el) => (e.isTextElement(el) ? el.fontFamily : (e.getBoundTextElement(el, map)?.fontFamily ?? null)), (el) => e.isTextElement(el) || e.getBoundTextElement(el, map) !== null, (hasSelection) => (hasSelection ? null : ed.state.currentItemFontFamily || e.DEFAULT_FONT_FAMILY));
}

/** useFontCatalog without providers, favorites or more fonts: the scene's fonts, then the available ones (ours leading, deprecated ones only when chosen). */
export function catalog(ed: Editor, selected: number | null, search: string): { readonly scene: Font[]; readonly available: Font[] } {
	const { e } = ed;
	const fonts = ed.host.fonts.instance;
	const sceneFamilies = new Set<number>(fonts.getSceneFamilies());
	const all: Font[] = [];
	for (const [family, registered] of fonts.registered as Map<number, { metadata: { private?: boolean; fallback?: boolean; deprecated?: boolean } }>) {
		if (registered.metadata.private || registered.metadata.fallback) continue;
		all.push({ value: family, text: labelOf(ed, family, registered as never), ...(registered.metadata.deprecated ? { deprecated: true } : {}) });
	}
	all.sort((a, b) => (a.text.toLowerCase() > b.text.toLowerCase() ? 1 : -1));
	const leadingOrder = [e.FONT_FAMILY.Excalifont, e.FONT_FAMILY.Nunito, e.FONT_FAMILY['Comic Shanns'], e.FONT_FAMILY['Lilita One']] as number[];
	const available = all.filter((font) => !sceneFamilies.has(font.value) && (!font.deprecated || font.value === selected));
	const leading = leadingOrder.flatMap((family) => available.find((font) => font.value === family) ?? []);
	const deprecated = available.filter((font) => font.deprecated && !leading.includes(font));
	const placed = new Set([...leading, ...deprecated]);
	const matches = (font: Font) => font.text.toLowerCase().includes(search.toLowerCase());
	return { scene: all.filter((font) => sceneFamilies.has(font.value)).filter(matches), available: [...leading, ...deprecated, ...available.filter((font) => !placed.has(font))].filter(matches) };
}

/** FontPickerList's hoveredFont: the hovered family, else the selected one, among the fonts shown. */
function hoveredFont(picker: Picker, fonts: readonly Font[], selected: number | null): Font | undefined {
	const family = picker.hovered ?? selected;
	return family == null ? undefined : fonts.find((font) => font.value === family);
}

/** The rows FontPickerList renders, on the captured rows of the open picker: selected and hovered (getDropdownMenuItemClassName), the ones the catalog leaves out hidden, a group with none left hidden. */
function showRows(ed: Editor, picker: Picker): void {
	const selected = selectedFamily(ed, picker);
	const { scene, available } = catalog(ed, selected, picker.search);
	const shown = [...scene, ...available];
	const hovered = hoveredFont(picker, shown, selected);
	const lists = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].filter((list) => list.querySelector(ROW) && popoverTrigger(list) === picker.trigger);
	for (const list of lists) {
		for (const row of list.querySelectorAll<HTMLElement>(ROW)) {
			const value = Number(row.getAttribute('value'));
			const isSelected = value === selected;
			const isHovered = value === hovered?.value;
			row.hidden = !shown.some((font) => font.value === value);
			row.classList.toggle('dropdown-menu-item--selected', isSelected);
			row.classList.toggle('dropdown-menu-item--hovered', isHovered);
			row.tabIndex = isSelected ? 0 : -1;
		}
		for (const group of list.querySelectorAll<HTMLElement>('.dropdown-menu-group')) group.hidden = !group.querySelector(`${ROW}:not([hidden])`);
		showEmpty(ed, list, !list.querySelector(`${ROW}:not([hidden])`));
	}
}

// What ScrollableList shows in place of its children while it has none (a search that found no font).
const emptied = new WeakMap<HTMLElement, { placeholder: HTMLElement; hid: HTMLElement[] }>();

/** ScrollableList's placeholder: with no row to show, the list holds only `div.empty` with fontList.empty; with rows, its children again. */
function showEmpty(ed: Editor, list: HTMLElement, empty: boolean): void {
	const shown = emptied.get(list);
	if (empty && !shown) {
		const hid = [...list.children].filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hidden);
		for (const child of hid) child.hidden = true;
		const placeholder = document.createElement('div');
		placeholder.className = 'empty';
		placeholder.textContent = ed.e.t('fontList.empty');
		list.append(placeholder);
		emptied.set(list, { placeholder, hid });
	} else if (!empty && shown) {
		shown.placeholder.remove();
		for (const child of shown.hid) if (!child.matches('.dropdown-menu-group')) child.hidden = false;
		emptied.delete(list);
	}
}

/** The rows for the selection and scene as they are, given whenever they change so the list's first render holds them. */
export function showFontRows(ed: Editor): void {
	const picker = pickers.get(ed);
	showRows(ed, picker ?? { trigger: ed.container, cached: new Map(), hovered: null, search: '' });
}

/** onPopupChange(true): the selected texts (or the one being edited) cached as they are, nothing hovered, no search. */
export function openFontPicker(ed: Editor, trigger: Element): void {
	const { e } = ed;
	const cached = new Map<string, El>();
	const editing = ed.state.editingTextElement;
	if (editing?.type === 'text') cached.set(editing.id, e.newElementWith(ed.scene.getElement(editing.id) || editing, {}, true));
	else for (const el of e.getSelectedElements(ed.scene.getNonDeletedElements(), ed.state, { includeBoundTextElement: true })) cached.set(el.id, e.newElementWith(el, {}, true));
	const picker: Picker = { trigger, cached, hovered: null, search: '' };
	pickers.set(ed, picker);
	for (const input of document.querySelectorAll<HTMLInputElement>(SEARCH)) if (popoverTrigger(input) === trigger) input.value = '';
	showRows(ed, picker);
}

/** onLeave: a preview taken back (getResetData), the highlight back on the selected font. */
function leave(ed: Editor, picker: Picker): void {
	if (picker.hovered === null) return;
	picker.hovered = null;
	runAction(ed, fontFamilyAction(ed.e), { currentHoveredFontFamily: null, cachedElements: new Map(picker.cached), resetAll: true });
	showRows(ed, picker);
}

/** The popover closed however it closed: a preview still shown is taken back (the PanelComponent's cleanup). */
export function closeFontPicker(ed: Editor): void {
	const picker = pickers.get(ed);
	if (!picker) return;
	leave(ed, picker);
	pickers.delete(ed);
	showRows(ed, { ...picker, hovered: null, search: '', cached: new Map() });
}

/** onHover: the family previewed on the selected texts, their containers first set back as they were (resetContainers). */
function hover(ed: Editor, picker: Picker, family: number): void {
	if (picker.hovered === family) return;
	picker.hovered = family;
	runAction(ed, fontFamilyAction(ed.e), { currentHoveredFontFamily: family, cachedElements: new Map(picker.cached), resetContainers: true });
	showRows(ed, picker);
}

/** onSelect: the family applied, the hover cleared and the popup closed. */
function select(ed: Editor, picker: Picker, family: number): void {
	picker.hovered = null;
	runAction(ed, fontFamilyAction(ed.e), { openPopup: null, currentHoveredFontFamily: null, currentItemFontFamily: family });
	pickers.delete(ed);
	closePopover(ed, picker.trigger);
	showRows(ed, { ...picker, cached: new Map(), search: '' });
}

/** FontPickerListItem's onClick. */
export function fontRowClick(ed: Editor, target: Element): boolean {
	const picker = pickers.get(ed);
	const row = target.closest(ROW);
	if (!picker || !row || popoverTrigger(row) !== picker.trigger) return false;
	select(ed, picker, Number(row.getAttribute('value')));
	return true;
}

/** A row's onMouseMove, and the popover's onPointerLeave. */
export function fontPointer(ed: Editor, event: PointerEvent): void {
	const picker = pickers.get(ed);
	if (!picker || !(event.target instanceof Element) || popoverTrigger(event.target) !== picker.trigger) return;
	if (event.type === 'pointerleave' || event.type === 'pointerout') {
		const into = event.relatedTarget instanceof Element ? popoverTrigger(event.relatedTarget) : null;
		if (into !== picker.trigger) leave(ed, picker);
		return;
	}
	const row = event.target.closest(ROW);
	if (row) hover(ed, picker, Number(row.getAttribute('value')));
}

/** QuickSearch's onChange: the rows filtered; with nothing hovered among them, the first one is (FontPickerList's effect). */
export function fontSearchInput(ed: Editor, target: Element): boolean {
	const picker = pickers.get(ed);
	if (!picker || !(target instanceof HTMLInputElement) || !target.matches(SEARCH) || popoverTrigger(target) !== picker.trigger) return false;
	picker.search = target.value;
	const selected = selectedFamily(ed, picker);
	const { scene, available } = catalog(ed, selected, picker.search);
	const shown = [...scene, ...available];
	if (!hoveredFont(picker, shown, selected) && picker.search) {
		if (shown[0]) hover(ed, picker, shown[0].value);
		else leave(ed, picker);
	}
	showRows(ed, picker);
	return true;
}

/** fontPickerKeyHandler: Shift+F back to the search, Escape closes, Enter picks the hovered font, the arrows move the hover round. */
export function fontPickerKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	const picker = pickers.get(ed);
	if (!picker || popoverTrigger(target) !== picker.trigger) return false;
	const { KEYS } = ed.e;
	const selected = selectedFamily(ed, picker);
	const { scene, available } = catalog(ed, selected, picker.search);
	const fonts = [...scene, ...available];
	const current = hoveredFont(picker, fonts, selected);
	const at = current ? fonts.indexOf(current) : -1;
	if (!event[KEYS.CTRL_OR_CMD as 'metaKey'] && event.shiftKey && event.key.toLowerCase() === KEYS.F) {
		[...document.querySelectorAll<HTMLInputElement>(SEARCH)].find((input) => popoverTrigger(input) === picker.trigger)?.focus();
	} else if (event.key === KEYS.ESCAPE) {
		leave(ed, picker);
		pickers.delete(ed);
		closePopover(ed, picker.trigger);
	} else if (event.key === KEYS.ENTER) {
		if (current) select(ed, picker, current.value);
	} else if (event.key === KEYS.ARROW_DOWN) {
		const next = fonts[at + 1] ?? fonts[0];
		if (next) hover(ed, picker, next.value);
	} else if (event.key === KEYS.ARROW_UP) {
		const previous = at > 0 ? fonts[at - 1] : fonts[fonts.length - 1];
		if (previous) hover(ed, picker, previous.value);
	} else return false;
	event.preventDefault();
	event.stopPropagation();
	return true;
}

export const isFontTrigger = (el: Element): boolean => el.matches(TRIGGER);
