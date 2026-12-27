// The hint line under the toolbar: HintViewer's getHints for the states this editor has, written into the line's captured text and <kbd>s.
import { liveOne, type Editor, type El } from './state.ts';

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

/** HintViewer's getHints, without the search sidebar, crop editor, images and the held-Alt hint, which this editor lacks. */
export function hintFor(ed: Editor): string | string[] | null {
	const { e, state } = ed;
	const tag = (key: string | string[]) => `<kbd>${Array.isArray(key) ? key.map(e.getShortcutKey).join(' + ') : e.getShortcutKey(key)}</kbd>`;
	const { activeTool } = state;
	if (activeTool.type === 'eraser') return e.t('hints.eraserRevert', { shortcut: tag('Alt') });
	const selected: El[] = ed.scene.getSelectedElements(state);
	if (state.selectedLinearElement?.isDragging && selected[0]?.type === 'arrow') return e.t('hints.arrowBindModifiers', { shortcut_1: tag('Ctrl'), shortcut_2: tag('Alt') });
	if (activeTool.type === 'arrow' || activeTool.type === 'line') {
		if (state.multiElement !== null) return e.t('hints.linearElementMulti', { shortcut_1: tag('Escape'), shortcut_2: tag('Enter') });
		return activeTool.type === 'arrow' ? e.t('hints.arrowTool', { shortcut: tag('A') }) : e.t('hints.linearElement');
	}
	if (activeTool.type === 'freedraw') return e.t('hints.freeDraw');
	if (activeTool.type === 'text') return e.t('hints.text');
	if (activeTool.type === 'stickynote') return e.t('hints.stickynote');
	if (state.isResizing && state.lastPointerDownWith === 'mouse' && selected.length === 1) {
		const [target] = selected;
		if (e.isLinearElement(target) && target.points.length === 2) return e.t('hints.lockAngle', { shortcut: tag('Shift') });
		// A note's corners are proportional by default; its edges get the generic hint.
		if (e.isStickyNoteElement(target) && ed.host.activeResizeHandle?.length === 2) return e.t('hints.resizeStickyNote', { shortcut_1: tag('Shift'), shortcut_2: tag('Alt') });
		return e.t('hints.resize', { shortcut_1: tag('Shift'), shortcut_2: tag('Alt') });
	}
	if (state.isRotating && state.lastPointerDownWith === 'mouse') return e.t('hints.rotate', { shortcut: tag('Shift') });
	const autoResize = e.t('hints.toggleTextAutoResize', { shortcut: tag(['Alt', 'W']) });
	if (state.editingTextElement) {
		const finish = e.t('hints.text_editing', { shortcut_1: tag('Escape'), shortcut_2: tag(['CtrlOrCmd', 'Enter']) });
		return state.editingTextElement.containerId ? finish : [finish, autoResize];
	}
	if (selected.length === 1 && e.isTextElement(selected[0])) {
		const editText = e.t('hints.text_selected', { shortcut: tag('Enter') });
		return selected[0].autoResize ? editText : [editText, autoResize];
	}
	if (activeTool.type !== 'selection') return null;
	if (state.selectionElement && !selected.length && !state.editingTextElement && !state.selectedLinearElement?.isEditing) return e.t('hints.deepBoxSelect', { shortcut: tag('CtrlOrCmd') });
	if (state.gridModeEnabled && state.selectedElementsAreBeingDragged) return e.t('hints.disableSnapping', { shortcut: tag('CtrlOrCmd') });
	if (!selected.length) return e.t('hints.canvasPanning', { shortcut_1: tag(e.t('keys.mmb')), shortcut_2: tag('Space') });
	if (selected.length !== 1) return null;
	const [only] = selected;
	if (e.isLinearElement(only)) {
		const editor = state.selectedLinearElement;
		if (e.isArrowElement(only) && editor?.elementId === only.id && (editor.hoverPointIndex === 0 || editor.hoverPointIndex === only.points.length - 1)) return e.t('hints.toggleArrowhead');
		if (editor?.isEditing) return editor.selectedPointsIndices ? e.t('hints.lineEditor_pointSelected', { shortcut_1: tag('Delete'), shortcut_2: tag(['CtrlOrCmd', 'D']) }) : e.t('hints.lineEditor_nothingSelected', { shortcut_1: tag('Shift'), shortcut_2: tag('Alt') });
		return e.isLineElement(only) ? e.t('hints.lineEditor_line_info', { shortcut: tag('Enter') }) : e.t('hints.lineEditor_info', { shortcut_1: tag('CtrlOrCmd'), shortcut_2: tag(['CtrlOrCmd', 'Enter']) });
	}
	if (!state.newElement && !state.selectedElementsAreBeingDragged && e.isTextBindableContainer(only)) {
		const bindText = e.t('hints.bindTextToElement', { shortcut: tag('Enter') });
		return e.isFlowchartNodeElement(only) ? [bindText, e.t('hints.createFlowchart', { shortcut: tag(['CtrlOrCmd', '↑↓']) })] : bindText;
	}
	return null;
}

/** HintViewer's render: the hints joined, then split into text and shortcut keys. */
export function hintParts(hints: string | string[]): string[] {
	const hint = Array.isArray(hints) ? hints.map((h) => h.replace(/\. ?$/, '')).join(', ') : hints;
	return hint.split(/(<kbd>[^<]+<\/kbd>)/g).map((part, index) => (index % 2 === 1 ? (part.match(/^<kbd>([^<]+)<\/kbd>$/)?.[1] ?? part) : part));
}

/**
 * Writes the hint into the line the page was captured with (text, kbd, text, kbd, text): the text nodes and keys take the parts in order,
 * the keys left over are hidden, and a hint with more keys than the line has keeps the rest as text. No hint hides the line.
 */
export function showHint(ed: Editor, again = true): void {
	// A tool's choice renders its own line (the captured arm, in English) when Markless renders the choice, which can be after this
	// write: the line is written once more after that frame.
	if (again) requestAnimationFrame(() => requestAnimationFrame(() => showHint(ed, false)));
	const line = liveOne(ed.container, '.HintViewer');
	const span = line?.firstElementChild;
	if (!line || !span) return;
	const hints = ed.state.showHints === false ? null : hintFor(ed);
	line.style.display = hints ? '' : 'none';
	if (!hints) return;
	const parts = hintParts(hints);
	// A declared state's line already reads as its hint, keys boxed where the original boxes them.
	if (span.textContent === parts.join('')) return;
	const slots = [...span.childNodes];
	const texts = slots.filter((n): n is Text => n.nodeType === TEXT_NODE);
	const keys = slots.filter((n): n is HTMLElement => n.nodeType === ELEMENT_NODE);
	for (let i = 0; i < texts.length; i++) {
		const last = i === texts.length - 1;
		const text = last ? parts.slice(2 * i).join('') : (parts[2 * i] ?? '');
		if (texts[i]!.data !== text) texts[i]!.data = text;
		const key = keys[i];
		if (!key) continue;
		const label = last ? undefined : parts[2 * i + 1];
		key.style.display = label === undefined ? 'none' : '';
		const keyText = key.firstChild;
		if (label !== undefined && keyText?.nodeType === TEXT_NODE && (keyText as Text).data !== label) (keyText as Text).data = label;
	}
}
