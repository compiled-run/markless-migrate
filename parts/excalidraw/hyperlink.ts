// The link editor: actionLink's perform and key, Hyperlink's editor popup placed by getCoordsForPopover, and its handleSubmit for a
// shape (embeddables are not ported). The popup's info view, shown after a submit upstream, is not captured, so a submit closes it.
import { runAction } from './menus.ts';
import { showDeclared, setState, type Editor, type El } from './state.ts';

const STATE = 'link-open';
const INPUT = 'input.excalidraw-hyperlinkContainer-input';
const POPUP_WIDTH = 380;
const SPACE_BOTTOM = 85;

const linked = (ed: Editor): El | undefined => {
	const selected = ed.scene.getSelectedElements(ed.state);
	return selected.length === 1 ? selected[0] : undefined;
};

/** actionLink's perform (its predicate: one element selected), and the editor's autoFocus with the input's text selected. */
export function openLink(ed: Editor): boolean {
	if (!linked(ed) || ed.state.showHyperlinkPopup === 'editor') return false;
	runAction(ed, { name: 'hyperlink', perform: (elements, appState) => ({ elements, appState: { ...appState, showHyperlinkPopup: 'editor', openMenu: null }, captureUpdate: ed.e.CaptureUpdateAction.IMMEDIATELY }) });
	return true;
}

/** handleSubmit: the input's link, normalized, on the element; then the popup closes. */
function submit(ed: Editor, input: HTMLInputElement): void {
	const element = linked(ed);
	if (element) ed.scene.mutateElement(element, { link: ed.e.normalizeLink(input.value) || null });
	setState(ed, { showHyperlinkPopup: false });
	ed.container.focus();
	ed.repaint();
}

/** The link button in the panel, and Cmd/Ctrl+K (actionLink's keyTest). */
export const linkForKey = (ed: Editor, event: KeyboardEvent): boolean => event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.key === ed.e.KEYS.K;
export const isLinkButton = (ed: Editor, target: Element): boolean => target.closest(`.selected-shape-actions button[aria-label="${CSS.escape(ed.e.t('labels.link.create'))}"], .selected-shape-actions button[aria-label="${CSS.escape(ed.e.t('labels.link.edit'))}"]`) !== null;

/** Enter or Escape in the input submits, as its onKeyDown does; other keys stay in the input. */
export function linkKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	if (!(target instanceof HTMLInputElement) || !target.matches(INPUT)) return false;
	event.stopPropagation();
	if (event.key === ed.e.KEYS.ENTER || event.key === ed.e.KEYS.ESCAPE) submit(ed, target);
	return true;
}

/** Shows the editor popup while the state asks for it and one element is selected, placed over that element; the input gets the focus once. */
export function showLink(ed: Editor): void {
	const { e, state } = ed;
	const element = linked(ed);
	const on = state.showHyperlinkPopup === 'editor' && element !== undefined && !state.contextMenu && !state.selectedElementsAreBeingDragged && !state.resizingElement && !state.isRotating && !state.openMenu;
	if (!on && state.showHyperlinkPopup === 'editor' && !element) setState(ed, { showHyperlinkPopup: false });
	const opening = on && !ed.shown.has(STATE);
	showDeclared(ed, STATE, on);
	if (!on) return;
	const place = () => {
		const popup = document.querySelector<HTMLElement>('.excalidraw-hyperlinkContainer');
		if (!popup) return false;
		const [x1, y1] = e.getElementAbsoluteCoords(element, ed.scene.getNonDeletedElementsMap());
		const { x, y } = e.sceneCoordsToViewportCoords({ sceneX: x1 + element.width / 2, sceneY: y1 }, state);
		popup.style.left = `${x - state.offsetLeft - POPUP_WIDTH / 2}px`;
		popup.style.top = `${y - state.offsetTop - SPACE_BOTTOM}px`;
		const input = popup.querySelector<HTMLInputElement>(INPUT);
		if (opening && input) {
			input.value = element.link ?? '';
			input.focus();
			input.select();
		}
		return true;
	};
	// Markless renders the state's popup after the event.
	if (!place()) requestAnimationFrame(place);
}
