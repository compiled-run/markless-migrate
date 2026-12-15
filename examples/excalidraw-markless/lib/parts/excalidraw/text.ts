// Text editing: AppText's startTextEditing and handleTextWysiwyg, App's double click and Enter on a selection, and textWysiwyg's editor
// over the canvas, for free text and for text bound to a container (no arrow labels, sticky notes, frames or font loading here).
import { cropDoubleClick } from './crop.ts';
import { transformHandleAt } from './selection.ts';
import { topLayerFrameAt } from './frames.ts';
import { applyForTool } from './cursor.ts';
import { finishGeneric } from './shape.ts';
import { elementAt, elementsAt, hitThreshold, insertNewElement, isToolLocked, setState, strokeWidth, type Editor, type El, type Press, type Session } from './state.ts';

const DOUBLE_TAP_POSITION_THRESHOLD = 35;

/** The text tool's handlePointerDown for a text or free space (an arrow endpoint and a container's pending centre click are not ported). */
export function textDown(ed: Editor, press: Press): Session | undefined {
	const { e, state } = ed;
	if (state.editingTextElement) return undefined;
	const { x: sceneX, y: sceneY } = press.origin;
	const hit = elementAt(ed, sceneX, sceneY);
	if (hit && e.isTextElement(hit)) {
		startTextEditing(ed, { sceneX, sceneY, textElement: hit, autoEdit: false });
		return undefined;
	}
	startTextEditing(ed, { sceneX, sceneY, container: null, textElement: null, insertAtParentCenter: false, autoEdit: false });
	return {
		up(event) {
			const el = ed.state.newElement;
			if (!el || !e.isTextElement(el)) return;
			if (el.width < e.getMinTextElementWidth(e.getFontString({ fontSize: el.fontSize, fontFamily: el.fontFamily }), el.lineHeight)) ed.scene.mutateElement(el, { autoResize: true });
			ed.toolChanged();
			handleTextWysiwyg(ed, el, { isExistingElement: true });
			finishGeneric(ed, el, event, press);
		},
	};
}

/** App's handleCanvasClick: the last two completed clicks, which decide whether a browser double click is one. */
const clicks = new WeakMap<Editor, { x: number; y: number }[]>();
export function canvasClick(ed: Editor, event: MouseEvent): void {
	clicks.set(ed, event.button !== 0 ? [] : [...(clicks.get(ed) ?? []).slice(-1), { x: event.clientX, y: event.clientY }]);
}

/** shouldHandleBrowserCanvasDoubleClick. */
function isDoubleClick(ed: Editor): boolean {
	const done = clicks.get(ed) ?? [];
	if (done.length === 0) return true;
	if (done.length < 2) return false;
	const [first, second] = done;
	return ed.e.pointDistance(ed.e.pointFrom(first!.x, first!.y), ed.e.pointFrom(second!.x, second!.y)) <= DOUBLE_TAP_POSITION_THRESHOLD;
}

/** handleCanvasDoubleClick for shapes and text: a group is entered, else text is edited in the shape (or the text) there, or created. */
export function canvasDoubleClick(ed: Editor, event: MouseEvent): void {
	const { e, state, scene } = ed;
	if (state.editingTextElement || !isDoubleClick(ed) || event.altKey || state.multiElement) return;
	if (state.activeTool.type !== state.preferredSelectionTool.type) return;
	const selected = scene.getSelectedElements(state);
	let { x: sceneX, y: sceneY } = e.viewportCoordsToSceneCoords(event, state);
	if (selected.length === 1 && e.isLinearElement(selected[0])) {
		const line = selected[0];
		const editor = state.selectedLinearElement;
		if (((event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && e.isSimpleArrow(line)) || e.isLineElement(line)) && (!editor?.isEditing || editor.elementId !== line.id)) {
			toggleLinearEditor(ed);
			return;
		}
		if (editor && e.isElbowArrow(line)) {
			const map = scene.getNonDeletedElementsMap();
			const hitCoords = e.LinearElementEditor.getSegmentMidpointHitCoords(editor, { x: sceneX, y: sceneY }, state, map);
			const midPoint = hitCoords ? e.LinearElementEditor.getSegmentMidPointIndex(editor, state, hitCoords, map) : -1;
			if (midPoint && midPoint > -1) {
				ed.store.scheduleCapture();
				e.LinearElementEditor.deleteFixedSegment(line, scene, midPoint);
				const nextCoords = e.LinearElementEditor.getSegmentMidpointHitCoords({ ...editor, segmentMidPointHoveredCoords: null }, { x: sceneX, y: sceneY }, state, map);
				const nextIndex = nextCoords ? e.LinearElementEditor.getSegmentMidPointIndex(editor, state, nextCoords, map) : null;
				setState(ed, { selectedLinearElement: { ...editor, initialState: { ...editor.initialState, segmentMidpoint: { index: nextIndex, value: hitCoords, added: false } }, segmentMidPointHoveredCoords: nextCoords } });
				ed.repaint();
				return;
			}
		} else if (editor?.isEditing && editor.elementId === line.id && e.isLineElement(line)) return;
	}
	if (cropDoubleClick(ed, sceneX, sceneY, event.altKey, (elements, x, y) => transformHandleAt(ed, elements, x, y, state.lastPointerDownWith))) return;
	const selectedGroupIds = e.getSelectedGroupIds(state);
	if (selectedGroupIds.length > 0) {
		const hit = elementAt(ed, sceneX, sceneY);
		const groupId = hit && e.getSelectedGroupIdForElement(hit, state.selectedGroupIds);
		if (groupId) {
			ed.store.scheduleCapture();
			setState(ed, e.selectGroupsForSelectedElements({ editingGroupId: groupId, selectedElementIds: { [hit.id]: true } }, scene.getNonDeletedElements(), state, ed.host));
			ed.repaint();
			return;
		}
	}
	if (state.viewModeEnabled || state.selectedLinearElement?.isEditing) return;
	const container = !event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && (selected.length === 1 ? (e.isTextBindableContainer(selected[0], false) ? selected[0] : null) : containerAt(ed, sceneX, sceneY));
	if (container) {
		const map = scene.getNonDeletedElementsMap();
		if (e.hasBoundTextElement(container) || !e.isTransparent(container.backgroundColor) || e.hitElementItself({ point: e.pointFrom(sceneX, sceneY), element: container, elementsMap: map, threshold: hitThreshold(ed, container) })) {
			const mid = e.getContainerCenter(container, map);
			sceneX = mid.x;
			sceneY = mid.y;
		}
	}
	startTextEditing(ed, { sceneX, sceneY, insertAtParentCenter: !event.altKey, container: container || null });
	ed.repaint();
}

/** onKeyDown's Enter on one selected element: a line (or any linear element with Cmd/Ctrl) into the line editor, a text or text container edited. */
export function enterKey(ed: Editor, event: KeyboardEvent): boolean {
	const { e, state } = ed;
	if (event.key !== e.KEYS.ENTER) return false;
	const selected = ed.scene.getSelectedElements(state);
	if (selected.length !== 1) return false;
	const element = selected[0];
	if (event[e.KEYS.CTRL_OR_CMD as 'metaKey'] || e.isLineElement(element)) {
		if (e.isLinearElement(element) && (!state.selectedLinearElement?.isEditing || state.selectedLinearElement.elementId !== element.id)) {
			ed.store.scheduleCapture();
			if (!e.isElbowArrow(element)) toggleLinearEditor(ed);
			return true;
		}
		return false;
	}
	if (!e.isTextElement(element) && !e.isValidTextContainer(element)) return false;
	const mid = e.getContainerCenter(element, ed.scene.getNonDeletedElementsMap());
	startTextEditing(ed, { sceneX: mid.x, sceneY: mid.y, container: e.isTextElement(element) ? undefined : element });
	ed.repaint();
	return true;
}

/** actionToggleLinearEditor: the selected line's editor on or off, captured at once. */
export function toggleLinearEditor(ed: Editor): void {
	const editor = ed.state.selectedLinearElement;
	if (!editor) return;
	setState(ed, { selectedLinearElement: { ...editor, isEditing: !editor.isEditing } });
	ed.store.scheduleAction(ed.e.CaptureUpdateAction.IMMEDIATELY);
	ed.repaint();
}

/** getTextBindableContainerAtPosition: the innermost container centred on the point, else the top one under it. */
function containerAt(ed: Editor, x: number, y: number): El | null {
	const { e, scene } = ed;
	const elements = scene.getNonDeletedElements();
	const map = scene.getNonDeletedElementsMap();
	const hits: { container: El; area: number }[] = [];
	for (let index = elements.length - 1; index >= 0; --index) {
		const element = elements[index];
		if (e.isFrameLikeElement(element)) continue;
		const [x1, y1, x2, y2] = e.getElementAbsoluteCoords(element, map);
		const isArrow = e.isArrowElement(element);
		if (isArrow ? !e.hitElementItself({ point: e.pointFrom(x, y), element, elementsMap: map, threshold: hitThreshold(ed, element) }) : !(x1 < x && x < x2 && y1 < y && y < y2)) continue;
		if (e.isTextBindableContainer(element, false)) hits.push({ container: element, area: isArrow ? 0 : (x2 - x1) * (y2 - y1) });
		if (isArrow || e.isOpaqueForBinding(element)) break;
	}
	const innermost = hits.filter(({ container }) => snappedToCenter(ed, x, y, container)).reduce<(typeof hits)[number] | null>((inner, hit) => (!inner || hit.area < inner.area ? hit : inner), null);
	return (innermost ?? hits[0])?.container ?? null;
}

/** getTextWysiwygSnappedToCenterPosition. */
function snappedToCenter(ed: Editor, x: number, y: number, container: El | null | undefined): { elementCenterX: number; elementCenterY: number } | undefined {
	if (!container) return undefined;
	const { e } = ed;
	let elementCenterX = container.x + container.width / 2;
	let elementCenterY = container.y + container.height / 2;
	const center = e.getContainerCenter(container, ed.scene.getNonDeletedElementsMap());
	if (center) {
		elementCenterX = center.x;
		elementCenterY = center.y;
	}
	return Math.hypot(x - elementCenterX, y - elementCenterY) < e.TEXT_TO_CENTER_SNAP_THRESHOLD ? { elementCenterX, elementCenterY } : undefined;
}

/** getSelectedTextElement. */
function selectedTextElement(ed: Editor, container?: El | null): El | null {
	const selected = ed.scene.getSelectedElements(ed.state);
	if (selected.length !== 1) return null;
	if (ed.e.isTextElement(selected[0])) return selected[0];
	return container ? ed.e.getBoundTextElement(selected[0], ed.scene.getNonDeletedElementsMap()) : null;
}

/** getTextElementAtPosition: bound text included. */
function textElementAt(ed: Editor, x: number, y: number): El | null {
	const element = elementAt(ed, x, y, elementsAt(ed, x, y, true));
	return element && ed.e.isTextElement(element) && !element.isDeleted ? element : null;
}

/** getTextCreationGridPoint. */
function creationGridPoint(ed: Editor, x: number, y: number): { x: number; y: number } | null {
	const size = ed.host.getEffectiveGridSize();
	return size === null ? null : { x: Math.floor(x / size) * size, y: Math.floor(y / size) * size };
}

interface StartText {
	sceneX: number;
	sceneY: number;
	insertAtParentCenter?: boolean;
	container?: El | null;
	autoEdit?: boolean;
	textElement?: El | null;
	/** Where an existing text's caret goes (initialCaretSceneCoords), as the press that started the editing was on the screen. */
	caretAt?: { clientX: number; clientY: number };
}

/** AppText.startTextEditing: the text to edit (one selected, a container's label, the one there) or a new one, bound to the container when centred on it. */
export function startTextEditing(ed: Editor, { sceneX, sceneY, insertAtParentCenter = true, container, autoEdit = true, textElement, caretAt }: StartText): void {
	const { e, scene, state } = ed;
	let shouldBindToContainer = false;
	let parentCenterPosition = insertAtParentCenter ? snappedToCenter(ed, sceneX, sceneY, container) : undefined;
	if (container && parentCenterPosition && !e.getBoundTextElement(container, scene.getNonDeletedElementsMap())) shouldBindToContainer = true;
	const existing = textElement !== undefined ? textElement : selectedTextElement(ed, container) || (container && e.isArrowElement(container) ? e.getBoundTextElement(container, scene.getNonDeletedElementsMap()) : null) || textElementAt(ed, sceneX, sceneY);
	const fontFamily = existing?.fontFamily || state.currentItemFontFamily;
	const lineHeight = existing?.lineHeight || e.getLineHeight(fontFamily);
	const fontSize = state.currentItemFontSize;
	if (!existing && shouldBindToContainer && container && !e.isArrowElement(container) && !e.isStickyNoteElement(container)) {
		const minWidth = e.getApproxMinLineWidth(e.getFontString({ fontSize, fontFamily }), lineHeight, ed.host.renderEnvironment);
		const minHeight = e.getApproxMinLineHeight(fontSize, lineHeight);
		const newHeight = Math.max(container.height, minHeight);
		const newWidth = Math.max(container.width, minWidth);
		scene.mutateElement(container, { height: newHeight, width: newWidth });
		sceneX = container.x + newWidth / 2;
		sceneY = container.y + newHeight / 2;
		if (parentCenterPosition) parentCenterPosition = snappedToCenter(ed, sceneX, sceneY, container);
	}
	const grid = creationGridPoint(ed, sceneX, sceneY);
	const position = parentCenterPosition
		? { x: parentCenterPosition.elementCenterX, y: parentCenterPosition.elementCenterY }
		: !existing
			? { x: grid?.x ?? sceneX, y: grid === null ? sceneY - e.getLineHeightInPx(fontSize, lineHeight) / 2 : grid.y }
			: { x: sceneX, y: sceneY };
	const bindsToArrow = shouldBindToContainer && container && e.isArrowElement(container);
	// A container ranks above a frame: the text joins the frame under it only when its container is in that frame.
	const topLayerFrame = topLayerFrameAt(ed, position);
	const frameId = topLayerFrame && (!shouldBindToContainer || !container || container.frameId === topLayerFrame.id) ? topLayerFrame.id : null;
	const element =
		existing ||
		e.newTextElement({
			x: position.x,
			y: position.y,
			strokeColor: shouldBindToContainer && e.isStickyNoteElement(container) ? container.strokeColor : state.currentItemStrokeColor,
			backgroundColor: state.currentItemBackgroundColor,
			fillStyle: state.currentItemFillStyle,
			strokeWidth: strokeWidth(ed, 'text'),
			strokeStyle: state.currentItemStrokeStyle,
			roughness: state.currentItemRoughness,
			opacity: state.currentItemOpacity,
			text: '',
			fontSize,
			baseFontSize: shouldBindToContainer && e.isStickyNoteElement(container) ? fontSize : null,
			fontFamily,
			textAlign: parentCenterPosition ? 'center' : state.currentItemTextAlign,
			verticalAlign: parentCenterPosition ? e.VERTICAL_ALIGN.MIDDLE : e.DEFAULT_VERTICAL_ALIGN,
			containerId: shouldBindToContainer ? container?.id : undefined,
			labelPosition: bindsToArrow ? e.DEFAULT_BOUND_TEXT_LABEL_POSITION : null,
			groupIds: shouldBindToContainer ? (container?.groupIds ?? []) : [],
			lineHeight,
			angle: shouldBindToContainer && container && !e.isArrowElement(container) ? container.angle : 0,
			frameId,
			renderEnvironment: ed.host.renderEnvironment,
		});
	if (!existing && shouldBindToContainer && container) scene.mutateElement(container, { boundElements: (container.boundElements || []).concat({ type: 'text', id: element.id }) });
	setState(ed, { editingTextElement: element });
	if (!existing) {
		if (container && shouldBindToContainer) scene.insertElementsAtIndex([element], scene.getElementIndex(container.id) + 1);
		else insertNewElement(ed, element);
	}
	if (autoEdit || existing || shouldBindToContainer) handleTextWysiwyg(ed, element, { isExistingElement: !!existing, caretAt: existing ? caretAt : undefined });
	else setState(ed, { newElement: element, multiElement: null });
}

/** AppText.getTextViewportOffsets: the side UI a text at these bounds keeps clear of (the stats panel only beside it). */
function textViewportOffsets(ed: Editor, bounds?: readonly number[]): Record<'top' | 'right' | 'bottom' | 'left', number> {
	const { e, host, state } = ed;
	const padding = e.TEXT_VIEWPORT_PADDING;
	const stats = bounds && host.viewport.getSideUIRect('stats');
	const { scrollY, zoom } = state;
	const isBesideStats = !!stats && !!bounds && (bounds[1]! + scrollY) * zoom.value < stats.bottom + padding && (bounds[3]! + scrollY) * zoom.value > stats.top - padding;
	const panels = ['stats', 'stylesPanel'].filter((name) => name !== 'stats' || isBesideStats);
	const { left, right } = host.viewport.getSideInsets(['sidebar', ...panels], { reserve: { stylesPanel: true } });
	return { top: padding, right: right + padding, bottom: padding, left: left + padding };
}

/** AppText.getMaxTextWidth: the widest a text may grow as it is typed, in scene units. */
function textMaxWidth(ed: Editor, offsets: { left: number; right: number }): number {
	const { e, state } = ed;
	const { zoom } = state;
	const viewWidth = state.width - offsets.left - offsets.right;
	return Math.min(viewWidth > 0 ? viewWidth / zoom.value : Infinity, zoom.value < 1 ? Math.min(e.TEXT_MAX_WRAP_WIDTH / zoom.value, e.TEXT_MAX_WRAP_WIDTH_ZOOMED_OUT) : e.TEXT_MAX_WRAP_WIDTH);
}

/** getTextViewportOffsets and getMaxTextWidth: how wide a free text may grow before it wraps. */
function maxTextWidth(ed: Editor, bounds: readonly number[]): { offsets: Record<string, number>; maxWidth: number } {
	const offsets = textViewportOffsets(ed, bounds);
	return { offsets, maxWidth: textMaxWidth(ed, offsets) };
}

/** The part of App.text the vendored actions call (actionTextAutoResize). */
export const appText = (ed: Editor) => ({
	getTextViewportOffsets: (bounds?: readonly number[]) => textViewportOffsets(ed, bounds),
	getMaxTextWidth: (offsets: { left: number; right: number }) => textMaxWidth(ed, offsets),
});

/** AppText.handleTextWysiwyg: the editor, its change and submit, the selection cleared, and an initial update of the element. */
export function handleTextWysiwyg(ed: Editor, element: El, { isExistingElement = false, caretAt }: { isExistingElement?: boolean; caretAt?: StartText['caretAt'] }): void {
	const { e, scene } = ed;
	const elementsMap = scene.getElementsMapIncludingDeleted();
	const updateElement = (nextOriginalText: string, isDeleted: boolean) => {
		const latest = scene.getElement(element.id);
		if (!latest || !e.isTextElement(latest) || latest.isDeleted) return;
		const container = e.getContainerElement(latest, elementsMap);
		const sticky = container && e.isStickyNoteElement(container) ? container : null;
		// Sticky notes: the fit owns both the label and the note's geometry.
		const layout = sticky ? e.getStickyNoteLayout(sticky, latest, { originalText: nextOriginalText, renderEnvironment: ed.host.renderEnvironment }) : null;
		const { offsets, maxWidth } = maxTextWidth(ed, e.getElementBounds(latest, elementsMap));
		scene.replaceAllElements(
			scene.getElementsIncludingDeleted().map((el: El) =>
				layout && el.id === sticky.id && e.isStickyNoteElement(el)
					? e.newElementWith(el, layout.container)
					: el.id === latest.id && e.isTextElement(el)
						? e.newElementWith(el, { originalText: nextOriginalText, isDeleted: isDeleted ?? el.isDeleted, ...(layout?.text ?? e.refreshTextDimensions(el, e.getContainerElement(el, elementsMap), elementsMap, nextOriginalText, maxWidth, ed.host.renderEnvironment)) })
						: el,
			),
		);
		const updated = scene.getNonDeletedElement(latest.id);
		if (latest.autoResize && updated && e.isTextElement(updated) && !updated.autoResize) {
			const scroll = e.scrollBoundsIntoView({ bounds: e.getElementBounds(updated, scene.getNonDeletedElementsMap()), appState: ed.state, offsets, tooLarge: 'leave' });
			if (scroll) ed.host.viewport.translate(scroll);
		}
		// The note may have grown or shrunk: arrows bound to it follow.
		const note = sticky && scene.getNonDeletedElement(sticky.id);
		if (note) e.updateBoundElements(note, scene, { renderEnvironment: ed.host.renderEnvironment });
	};
	textWysiwyg(ed, element, {
		caretAt,
		onChange(nextOriginalText) {
			updateElement(nextOriginalText, false);
			if (!element.isDeleted) e.updateBoundElements(element, scene, { renderEnvironment: ed.host.renderEnvironment });
			ed.repaint();
		},
		onSubmit({ viaKeyboard, nextOriginalText }) {
			const isDeleted = !nextOriginalText.trim();
			updateElement(nextOriginalText, isDeleted);
			const idToSelect = viaKeyboard && !isToolLocked(ed) ? element.containerId || (!isDeleted ? element.id : null) : null;
			if (idToSelect) setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [idToSelect]: true }, ed.state) });
			if (isDeleted) e.fixBindingsAfterDeletion(scene.getNonDeletedElements(), [element]);
			if (!isDeleted || isExistingElement) ed.store.scheduleCapture();
			setState(ed, { newElement: null, editingTextElement: null });
			if (isToolLocked(ed)) applyForTool(ed);
			ed.toolChanged();
			ed.container.focus();
			ed.repaint();
		},
	});
	setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({}, ed.state), selectedGroupIds: {}, editingGroupId: null, activeEmbeddable: null, showHyperlinkPopup: false });
	updateElement(element.originalText, false);
}

interface Wysiwyg {
	caretAt?: StartText['caretAt'];
	onChange(nextOriginalText: string): void;
	onSubmit(data: { viaKeyboard: boolean; nextOriginalText: string }): void;
}

/** textWysiwyg's getEditorPlacement: the box's width and the transform that pins the text's anchor where the canvas draws it. */
function placement(ed: Editor, p: { x: number; y: number; textWidth: number; textHeight: number; boxWidth: number; wraps: boolean; textAlign: string; angle: number }): { editorWidth: number; transform: string } {
	const { e, state } = ed;
	const editorWidth = p.wraps ? p.boxWidth : Math.ceil(p.boxWidth);
	const anchorRatio = p.textAlign === 'center' ? 0.5 : p.textAlign === 'right' ? 1 : 0;
	const [anchorX, anchorY] = e.pointRotateRads(e.pointFrom(p.x + p.textWidth * anchorRatio, p.y), e.pointFrom(p.x + p.textWidth / 2, p.y + p.textHeight / 2), p.angle);
	const { x, y } = e.sceneCoordsToViewportCoords({ sceneX: anchorX, sceneY: anchorY }, state);
	return { editorWidth, transform: `translate(${x}px, ${y}px) rotate(${(180 * p.angle) / Math.PI}deg) scale(${state.zoom.value}) translate(${-editorWidth * anchorRatio}px, 0px)` };
}

/** textWysiwyg: a textarea over the text's place on the canvas, in its font, growing its container as the text does; Escape, Cmd/Ctrl+Enter or leaving it submits. */
function textWysiwyg(ed: Editor, element: El, { onChange, onSubmit, caretAt }: Wysiwyg): void {
	const { e, scene } = ed;
	const editable = document.createElement('textarea');
	let font: string | null = null;

	const updateStyle = () => {
		const updated = scene.getElement(element.id);
		if (!updated || !e.isTextElement(updated)) return;
		const map = scene.getNonDeletedElementsMap();
		let coordX = updated.x;
		let coordY = updated.y;
		const container = e.getContainerElement(updated, map);
		let width = updated.width;
		let height = updated.height;
		if (container && updated.containerId) {
			if (e.isArrowElement(container)) {
				const at = e.LinearElementEditor.getBoundTextElementPosition(container, updated, map);
				coordX = at.x;
				coordY = at.y;
			}
			const maxHeight = e.getBoundTextMaxHeight(container, updated);
			const propertiesUpdated = font !== null && font !== e.getFontString(updated);
			const original = e.isStickyNoteElement(container) ? undefined : propertiesUpdated ? e.updateOriginalContainerCache(container.id, container.height) : (e.originalContainerCache[container.id] ?? e.updateOriginalContainerCache(container.id, container.height));
			if (!original) {
				// The sticky fit owns the note's height; the editor only follows the fitted label.
				const at = e.computeBoundTextPosition(container, updated, map);
				coordX = at.x;
				coordY = at.y;
			} else if (!e.isArrowElement(container) && height > maxHeight) {
				scene.mutateElement(container, { height: e.computeContainerDimensionForBoundText(height, container.type) });
				e.updateBoundElements(container, scene, { renderEnvironment: ed.host.renderEnvironment });
				return;
			} else if (!e.isArrowElement(container) && container.height > original.height && height < maxHeight) {
				scene.mutateElement(container, { height: e.computeContainerDimensionForBoundText(height, container.type) });
				e.updateBoundElements(container, scene, { renderEnvironment: ed.host.renderEnvironment });
			} else {
				const at = e.computeBoundTextPosition(container, updated, map);
				coordX = at.x;
				coordY = at.y;
			}
		}
		const angle = e.getTextElementAngle(updated, container);
		if (container) width += 0.5;
		height *= 1.05;
		font = e.getFontString(updated);
		const { editorWidth, transform } = placement(ed, { x: coordX, y: coordY, textWidth: updated.width, textHeight: updated.height, boxWidth: width, wraps: !!container || !updated.autoResize, textAlign: updated.textAlign, angle });
		if (!updated.autoResize && editable.style.whiteSpace !== 'pre-wrap') Object.assign(editable.style, { whiteSpace: 'pre-wrap', wordBreak: 'break-word' });
		if (!container && updated.autoResize && editable.style.whiteSpace !== 'pre') Object.assign(editable.style, { whiteSpace: 'pre', wordBreak: 'normal' });
		Object.assign(editable.style, {
			font,
			lineHeight: String(updated.lineHeight),
			width: `${editorWidth}px`,
			height: `${height}px`,
			transformOrigin: '0 0',
			transform,
			textAlign: updated.textAlign,
			verticalAlign: updated.verticalAlign,
			color: e.applyDarkModeFilter(updated.strokeColor, ed.state.theme === e.THEME.DARK),
			opacity: String(updated.opacity / 100),
		});
		if (editable.scrollHeight > editable.clientHeight) editable.style.height = `${editable.scrollHeight}px`;
		editable.scrollTop = 0;
		scene.mutateElement(updated, { x: coordX, y: coordY });
	};

	editable.dir = 'auto';
	editable.tabIndex = 0;
	editable.dataset.type = 'wysiwyg';
	editable.wrap = 'off';
	editable.classList.add('excalidraw-wysiwyg');
	const wraps = e.isBoundToContainer(element) || !element.autoResize;
	Object.assign(editable.style, {
		position: 'fixed',
		left: '0',
		top: '0',
		display: 'inline-block',
		minHeight: '1em',
		backfaceVisibility: 'hidden',
		margin: '0',
		padding: '0',
		border: '0',
		outline: '0',
		resize: 'none',
		background: 'transparent',
		overflow: 'hidden',
		zIndex: getComputedStyle(ed.container).getPropertyValue('--zIndex-wysiwyg') || '3',
		wordBreak: wraps ? 'break-word' : 'normal',
		whiteSpace: wraps ? 'pre-wrap' : 'pre',
		overflowWrap: 'break-word',
		boxSizing: 'content-box',
	});
	editable.value = element.originalText;
	updateStyle();

	let followsScene = true;
	let destroyed = false;
	let viaKeyboard = false;
	const unbindUpdate = scene.onUpdate(() => {
		const latest = scene.getElement(element.id);
		if (!latest || latest.isDeleted) {
			queueMicrotask(() => {
				const current = scene.getElement(element.id);
				if (!current || current.isDeleted) submit();
			});
			return;
		}
		if (followsScene && e.isTextElement(latest)) {
			const next = e.normalizeText(latest.originalText);
			if (next !== editable.value) editable.value = next;
		}
		updateStyle();
		if (!document.activeElement?.closest('.properties-content')) editable.focus({ preventScroll: true });
	});

	const submit = () => {
		if (destroyed) return;
		destroyed = true;
		unbindUpdate();
		editable.oninput = null;
		editable.onkeydown = null;
		editable.onblur = null;
		const updated = scene.getElement(element.id);
		const map = scene.getNonDeletedElementsMap();
		const container = updated && !updated.isDeleted ? e.getContainerElement(updated, map) : null;
		if (updated && container) {
			if (editable.value.trim()) {
				const boundId = e.getBoundTextElementId(container);
				if (!boundId || boundId !== element.id) scene.mutateElement(container, { boundElements: (container.boundElements || []).concat({ type: 'text', id: element.id }) });
				else if (e.isArrowElement(container)) e.bumpVersion(container);
			} else scene.mutateElement(container, { boundElements: container.boundElements?.filter((el: El) => !e.isTextElement(el)) });
			e.redrawTextBoundingBox(updated, container, scene, ed.host.renderEnvironment);
		}
		ed.typing = undefined;
		onSubmit({ viaKeyboard, nextOriginalText: editable.value });
		editable.remove();
	};

	editable.oninput = () => {
		followsScene = false;
		const normalized = e.normalizeText(editable.value);
		if (editable.value !== normalized) {
			const start = editable.selectionStart;
			editable.value = normalized;
			editable.selectionStart = editable.selectionEnd = start;
		}
		onChange(editable.value);
	};
	editable.onkeydown = (event) => {
		event.stopPropagation();
		if (event.key === e.KEYS.ESCAPE) {
			event.preventDefault();
			viaKeyboard = true;
			submit();
		} else if (event.key === e.KEYS.ENTER && event[e.KEYS.CTRL_OR_CMD as 'metaKey']) {
			event.preventDefault();
			if (event.isComposing || event.keyCode === 229) return;
			viaKeyboard = true;
			submit();
		}
	};
	editable.onblur = () => {
		if (document.activeElement !== editable) submit();
	};
	editable.onpointerdown = (event) => event.stopPropagation();
	// The text is selected on init unless the caret goes where the press was.
	if (!caretAt) editable.select();
	// outside the page Markless renders, placed over the canvas
	document.documentElement.append(editable);
	ed.typing = { element, input: editable, submit };
	requestAnimationFrame(() => {
		editable.focus();
		if (!caretAt) return;
		// getCaretIndexFromInitialSceneCoords: the caret where the text, as the editor lays it out, is under the press.
		const at = document.caretPositionFromPoint?.(caretAt.clientX, caretAt.clientY);
		if (at?.offsetNode === editable) editable.setSelectionRange(at.offset, at.offset);
		else editable.select();
	});
}
