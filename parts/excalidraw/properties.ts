// actionProperties.tsx without its React panels: each action's `perform` as upstream writes it, on the engine's functions, and the
// captured panel's controls read as the value their PanelComponent passes, with the panel showing the state as it renders it.
import { bucketFillColor } from './bucket-fill.ts';
import { activeEyeDropper, setActiveEyeDropper } from './eyedropper.ts';
import { closeLayer, layerOf, top } from '../layer.ts';
import { runAction, type Action } from './menus.ts';
import { afterDeclared, isLive, showDeclared, type AppState, type Editor, type El, type Engine } from './state.ts';

const PANEL = '.selected-shape-actions';
const PICK = '[data-testid^="color-top-pick-"]';
const PICKER = '.color-picker-container';
const TRIGGER = '.color-picker__button.active-color[data-openpopup]';
const FILL = 'button[data-testid^="fill-"]';
const OPACITY = 'input.range-input[data-testid="opacity"]';
const FONT_SIZE_RELATIVE_INCREASE_STEP = 0.1;

/** actionProperties' changeProperty: the callback on every selected or edited element; a sticky note keeps its invariants. */
function changeProperty(e: Engine, elements: readonly El[], appState: AppState, callback: (element: El) => El, includeBoundText = false): El[] {
	const selectedElementIds = e.arrayToMap(e.getSelectedElements(elements, appState, { includeBoundTextElement: includeBoundText }));
	return elements.map((element) => {
		if (!selectedElementIds.get(element.id) && element.id !== appState.editingTextElement?.id) return element;
		const nextElement = callback(element);
		return e.isStickyNoteElement(nextElement) ? e.normalizeStickyNote(nextElement) : nextElement;
	});
}

/** actionProperties' getFormValue: the edited text's value, else the selection's common value, else the default. */
export function getFormValue<T>(ed: Editor, getValue: (element: El) => T, elementPredicate: true | ((element: El) => boolean), defaultValue: T | ((hasSelection: boolean) => T)): T | null {
	const { e, state } = ed;
	const elements = ed.scene.getElementsIncludingDeleted();
	const fallback = (hasSelection: boolean) => (typeof defaultValue === 'function' ? (defaultValue as (h: boolean) => T)(hasSelection) : defaultValue);
	let ret: T | null = null;
	if (state.editingTextElement) ret = getValue(state.editingTextElement);
	if (!ret) {
		if (e.isSomeElementSelected(e.getNonDeletedElements(elements), state)) {
			const selected = ed.scene.getSelectedElements(state);
			const targets = elementPredicate === true ? selected : selected.filter(elementPredicate);
			ret = e.reduceToCommonValue(targets, getValue) ?? fallback(true);
		} else ret = fallback(false);
	}
	return ret;
}

function offsetElementAfterFontResize(prevElement: El, nextElement: El, scene: El): El {
	if (prevElement.containerId || !nextElement.autoResize) return nextElement;
	return scene.mutateElement(nextElement, {
		x: prevElement.textAlign === 'left' ? prevElement.x : prevElement.x + (prevElement.width - nextElement.width) / (prevElement.textAlign === 'center' ? 2 : 1),
		y: prevElement.y + (prevElement.height - nextElement.height) / 2,
	});
}

function changeFontSize(e: Engine, elements: readonly El[], appState: AppState, app: El, getNewFontSize: (element: El) => number, fallbackValue?: number) {
	const newFontSizes = new Set<number>();
	const elementsMap = app.scene.getNonDeletedElementsMap();
	const updatedElements = changeProperty(
		e,
		elements,
		appState,
		(oldElement) => {
			if (!e.isTextElement(oldElement)) return oldElement;
			const newFontSize = getNewFontSize(oldElement);
			newFontSizes.add(newFontSize);
			const container = app.scene.getContainerElement(oldElement);
			const newElement = e.newElementWith(oldElement, e.getBaseFontSizeUpdate(oldElement, newFontSize, elementsMap));
			e.redrawTextBoundingBox(newElement, container, app.scene, app.renderEnvironment);
			return offsetElementAfterFontResize(oldElement, newElement, app.scene);
		},
		true,
	);
	for (const element of e.getSelectedElements(elements, appState, { includeBoundTextElement: true })) {
		if (e.isTextElement(element)) e.updateBoundElements(element, app.scene, { renderEnvironment: app.renderEnvironment });
	}
	return {
		elements: updatedElements,
		appState: { ...appState, currentItemFontSize: newFontSizes.size === 1 ? [...newFontSizes][0] : (fallbackValue ?? appState.currentItemFontSize) },
		captureUpdate: e.CaptureUpdateAction.IMMEDIATELY,
	};
}

/** The property actions the captured panels render, by upstream name. */
export function propertyActions(e: Engine): Readonly<Record<string, Action>> {
	const { CaptureUpdateAction } = e;
	const changeColor = (property: 'strokeColor' | 'backgroundColor'): Action['perform'] => (elements, appState, value, app) => {
		const { color, ...appStateUpdates } = (value ?? {}) as { color?: string };
		if (color === undefined) return { appState: { ...appState, ...appStateUpdates }, captureUpdate: CaptureUpdateAction.EVENTUALLY };
		const target = e.resolveColorTarget(appState, elements, property);
		const elementsMap = e.arrayToMap(elements);
		let nextElements: El[];
		if (property === 'strokeColor') {
			nextElements = e.syncStickyNoteInk(changeProperty(e, elements, appState, (el) => (e.hasStrokeColor(el.type) ? e.newElementWith(el, e.getColorUpdate(el, 'strokeColor', color, elementsMap)) : el), true), elementsMap);
		} else {
			const selectedElements = app.scene.getSelectedElements(appState);
			const shouldEnablePolygon = !e.isTransparent(color) && selectedElements.length > 0 && selectedElements.every((el: El) => e.isLineElement(el) && e.canBecomePolygon(el.points));
			if (shouldEnablePolygon) {
				const selectedElementsMap = e.arrayToMap(selectedElements);
				nextElements = elements.map((el) => (selectedElementsMap.has(el.id) && e.isLineElement(el) ? e.newElementWith(el, { backgroundColor: color, ...e.toggleLinePolygonState(el, true) }) : el));
			} else {
				nextElements = changeProperty(e, elements, appState, (el) => (e.getColorTargetElement(el, 'backgroundColor', elementsMap) === el ? e.newElementWith(el, e.getColorUpdate(el, 'backgroundColor', color, elementsMap)) : el));
				const editingText = appState.editingTextElement && elementsMap.get(appState.editingTextElement.id);
				const editingTarget = editingText && e.getColorTargetElement(editingText, 'backgroundColor', elementsMap);
				if (editingTarget && editingTarget !== editingText) nextElements = nextElements.map((el) => (el.id === editingTarget.id ? e.newElementWith(el, e.getColorUpdate(el, 'backgroundColor', color, elementsMap)) : el));
			}
		}
		return { elements: nextElements, appState: { ...appState, ...appStateUpdates, ...e.getColorTargetAppStateUpdates(target, color) }, captureUpdate: CaptureUpdateAction.IMMEDIATELY };
	};
	const actions: Action[] = [
		{ name: 'changeStrokeColor', perform: changeColor('strokeColor') },
		{ name: 'changeBackgroundColor', perform: changeColor('backgroundColor') },
		{
			name: 'changeFillStyle',
			perform: (elements, appState, value) => ({
				elements: changeProperty(e, elements, appState, (el) => (e.hasFillStyle(el.type) ? e.newElementWith(el, { fillStyle: value }) : el)),
				appState: { ...appState, currentItemFillStyle: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{
			name: 'changeStrokeWidth',
			perform: (elements, appState, value) => {
				e.invariant(value, 'actionChangeStrokeWidth: value must be defined');
				return {
					elements: changeProperty(e, elements, appState, (el) => e.newElementWith(el, { strokeWidth: e.getStrokeWidthByKey(el.type, value) })),
					appState: { ...appState, currentItemStrokeWidthKey: value },
					captureUpdate: CaptureUpdateAction.IMMEDIATELY,
				};
			},
		},
		{
			name: 'changeSloppiness',
			perform: (elements, appState, value) => ({
				elements: changeProperty(e, elements, appState, (el) => e.newElementWith(el, { seed: e.randomInteger(), roughness: value })),
				appState: { ...appState, currentItemRoughness: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{
			name: 'changeFreedrawMode',
			perform: (elements, appState, value) => {
				const variability = value || 'constant';
				return {
					elements: changeProperty(e, elements, appState, (el) => (el.type !== 'freedraw' ? el : e.newElementWith(el, { strokeOptions: { ...el.strokeOptions, variability } }))),
					appState: { ...appState, currentItemStrokeVariability: variability },
					captureUpdate: CaptureUpdateAction.IMMEDIATELY,
				};
			},
		},
		{
			name: 'changeStrokeStyle',
			perform: (elements, appState, value) => ({
				elements: changeProperty(e, elements, appState, (el) => e.newElementWith(el, { strokeStyle: value })),
				appState: { ...appState, currentItemStrokeStyle: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{
			name: 'changeOpacity',
			perform: (elements, appState, value) => ({
				elements: changeProperty(e, elements, appState, (el) => e.newElementWith(el, { opacity: value }), true),
				appState: { ...appState, currentItemOpacity: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{
			name: 'changeFontSize',
			perform: (elements, appState, value, app) =>
				changeFontSize(e, elements, appState, app, () => {
					e.invariant(value, 'actionChangeFontSize: Expected a font size value');
					return value as number;
				}, value as number),
		},
		{
			name: 'decreaseFontSize',
			perform: (elements, appState, _value, app) => changeFontSize(e, elements, appState, app, (element) => Math.round((1 / (1 + FONT_SIZE_RELATIVE_INCREASE_STEP)) * e.getBaseFontSize(element, app.scene.getNonDeletedElementsMap()))),
			keyTest: (event) => event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.shiftKey && (event.key === e.KEYS.CHEVRON_LEFT || event.key === e.KEYS.COMMA),
		},
		{
			name: 'increaseFontSize',
			perform: (elements, appState, _value, app) => changeFontSize(e, elements, appState, app, (element) => Math.round(e.getBaseFontSize(element, app.scene.getNonDeletedElementsMap()) * (1 + FONT_SIZE_RELATIVE_INCREASE_STEP))),
			keyTest: (event) => event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.shiftKey && (event.key === e.KEYS.CHEVRON_RIGHT || event.key === e.KEYS.PERIOD),
		},
		{
			name: 'changeTextAlign',
			perform: (elements, appState, value, app) => ({
				elements: changeProperty(
					e,
					elements,
					appState,
					(oldElement) => {
						if (!e.isTextElement(oldElement)) return oldElement;
						const newElement = e.newElementWith(oldElement, { textAlign: value });
						e.redrawTextBoundingBox(newElement, app.scene.getContainerElement(oldElement), app.scene, app.renderEnvironment);
						return newElement;
					},
					true,
				),
				appState: { ...appState, currentItemTextAlign: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{
			name: 'changeRoundness',
			perform: (elements, appState, value) => ({
				elements: changeProperty(e, elements, appState, (el) =>
					e.isElbowArrow(el) ? el : e.newElementWith(el, { roundness: value === 'round' ? { type: e.isUsingAdaptiveRadius(el.type) ? e.ROUNDNESS.ADAPTIVE_RADIUS : e.ROUNDNESS.PROPORTIONAL_RADIUS } : null }),
				),
				appState: { ...appState, currentItemRoundness: value },
				captureUpdate: CaptureUpdateAction.IMMEDIATELY,
			}),
		},
		{ name: 'changeArrowType', perform: (elements, appState, value, app) => changeArrowType(e, elements, appState, value as string, app) },
		{
			name: 'changeArrowhead',
			perform: (elements, appState, value, app) => {
				const { position, type } = value as { position: 'start' | 'end'; type: string | null };
				return {
					elements: changeProperty(e, elements, appState, (el) => {
						if (!e.isLinearElement(el)) return el;
						const element = e.newElementWith(el, position === 'start' ? { startArrowhead: type } : { endArrowhead: type });
						return e.isElbowArrow(element) ? e.newElementWith(element, e.updateElbowArrowRoute(element, app.scene.getNonDeletedElementsMap())) : element;
					}),
					appState: { ...appState, [position === 'start' ? 'currentItemStartArrowhead' : 'currentItemEndArrowhead']: type },
					captureUpdate: CaptureUpdateAction.IMMEDIATELY,
				};
			},
		},
		...layerActions(e),
		{
			name: 'duplicateSelection',
			perform: (elements, appState) => duplicateSelection(e, elements, appState),
			keyTest: (event) => event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.key === e.KEYS.D,
		},
	];
	return Object.fromEntries(actions.map((action) => [action.name, action]));
}

/** actionZindex.tsx's four actions, in the Layers row's order. */
function layerActions(e: Engine): Action[] {
	const { CODES, KEYS, isDarwin } = e;
	const cmd = (event: KeyboardEvent) => event[KEYS.CTRL_OR_CMD as 'metaKey'];
	const result = (elements: readonly El[], appState: AppState) => ({ elements, appState, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY });
	return [
		{ name: 'sendToBack', perform: (elements, appState) => result(e.moveAllLeft(elements, appState), appState), keyTest: (event) => (isDarwin ? cmd(event) && event.altKey : cmd(event) && event.shiftKey) && event.code === CODES.BRACKET_LEFT },
		{ name: 'sendBackward', perform: (elements, appState, _v, app) => result(e.moveOneLeft(elements, appState, app.scene), appState), keyTest: (event) => cmd(event) && !event.shiftKey && event.code === CODES.BRACKET_LEFT },
		{ name: 'bringForward', perform: (elements, appState, _v, app) => result(e.moveOneRight(elements, appState, app.scene), appState), keyTest: (event) => cmd(event) && !event.shiftKey && event.code === CODES.BRACKET_RIGHT },
		{ name: 'bringToFront', perform: (elements, appState) => result(e.moveAllRight(elements, appState), appState), keyTest: (event) => (isDarwin ? cmd(event) && event.altKey : cmd(event) && event.shiftKey) && event.code === CODES.BRACKET_RIGHT },
	];
}
const LAYERS = ['sendToBack', 'sendBackward', 'bringForward', 'bringToFront'] as const;

/** actionDuplicateSelection's perform without the host's onDuplicate, font loading and list markers, which this editor has none of. */
function duplicateSelection(e: Engine, elements: readonly El[], appState: AppState) {
	if (appState.selectedElementsAreBeingDragged) return false;
	const duplication = e.duplicateElements({
		type: 'in-place',
		elements,
		idsOfElementsToDuplicate: e.arrayToMap(e.getSelectedElements(elements, appState, { includeBoundTextElement: true, includeElementsInFrames: true })),
		appState,
		randomizeSeed: true,
		overrides: ({ origElement, origIdToDuplicateId }: { origElement: El; origIdToDuplicateId: Map<string, string> }) => ({
			x: origElement.x + e.DEFAULT_GRID_SIZE / 2,
			y: origElement.y + e.DEFAULT_GRID_SIZE / 2,
			frameId: (origElement.frameId && origIdToDuplicateId.get(origElement.frameId)) ?? origElement.frameId,
		}),
	});
	const { duplicatedElements, elementsWithDuplicates } = duplication;
	return {
		elements: e.syncMovedIndices(elementsWithDuplicates, e.arrayToMap(duplicatedElements)),
		appState: { ...appState, ...e.getSelectionStateForElements(duplicatedElements, e.getNonDeletedElements(elementsWithDuplicates), appState) },
		captureUpdate: e.CaptureUpdateAction.IMMEDIATELY,
	};
}

/** actionChangeArrowType's perform. */
function changeArrowType(e: Engine, elements: readonly El[], appState: AppState, value: string, app: El) {
	const { ARROW_TYPE, LinearElementEditor } = e;
	const newElements = changeProperty(e, elements, appState, (el) => {
		if (!e.isArrowElement(el)) return el;
		const elementsMap = app.scene.getNonDeletedElementsMap();
		const startPoint = LinearElementEditor.getPointAtIndexGlobalCoordinates(el, 0, elementsMap);
		const endPoint = LinearElementEditor.getPointAtIndexGlobalCoordinates(el, -1, elementsMap);
		const at = { ...el, x: startPoint[0], y: startPoint[1], angle: 0 };
		let newElement = e.newElementWith(el, {
			x: value === ARROW_TYPE.elbow ? startPoint[0] : el.x,
			y: value === ARROW_TYPE.elbow ? startPoint[1] : el.y,
			roundness: value === ARROW_TYPE.round ? { type: e.ROUNDNESS.PROPORTIONAL_RADIUS } : null,
			elbowed: value === ARROW_TYPE.elbow,
			angle: value === ARROW_TYPE.elbow ? 0 : el.angle,
			points: value === ARROW_TYPE.elbow || el.elbowed ? [LinearElementEditor.pointFromAbsoluteCoords(at, startPoint, elementsMap), LinearElementEditor.pointFromAbsoluteCoords(at, endPoint, elementsMap)] : el.points,
		});
		if (e.isElbowArrow(newElement)) {
			newElement.fixedSegments = null;
			const map = app.scene.getNonDeletedElementsMap();
			app.dismissLinearEditor();
			const startGlobalPoint = LinearElementEditor.getPointAtIndexGlobalCoordinates(newElement, 0, map);
			const endGlobalPoint = LinearElementEditor.getPointAtIndexGlobalCoordinates(newElement, -1, map);
			const startElement = newElement.startBinding && map.get(newElement.startBinding.elementId);
			const endElement = newElement.endBinding && map.get(newElement.endBinding.elementId);
			const toElbowBinding = (arrow: El, binding: El, bindable: El, startOrEnd: 'start' | 'end') =>
				bindable && binding ? (binding.mode === 'inside' ? binding : { ...binding, ...e.calculateFixedPointForElbowArrowBinding(arrow, bindable, startOrEnd, map, appState.zoom, appState.isBindingEnabled) }) : null;
			const startBinding = toElbowBinding(newElement, newElement.startBinding, startElement, 'start');
			const endBinding = toElbowBinding(newElement, newElement.endBinding, endElement, 'end');
			newElement = {
				...newElement,
				startBinding,
				endBinding,
				...e.updateElbowArrowPoints(newElement, map, {
					points: [startGlobalPoint, endGlobalPoint].map((p: number[]) => e.pointFrom(p[0]! - newElement.x, p[1]! - newElement.y)),
					startBinding,
					endBinding,
					fixedSegments: null,
				}),
			};
		} else {
			const map = app.scene.getNonDeletedElementsMap();
			for (const end of ['start', 'end'] as const) {
				const binding = newElement[`${end}Binding`];
				const bound = binding && map.get(binding.elementId);
				if (bound) e.bindBindingElement(newElement, bound, binding.mode, end, app.scene, appState.zoom);
			}
		}
		return newElement;
	});
	const newState: AppState = { ...appState, currentItemArrowType: value };
	const selectedId = appState.selectedLinearElement?.elementId;
	const selected = selectedId && newElements.find((el) => el.id === selectedId);
	if (selected) newState.selectedLinearElement = new LinearElementEditor(selected, e.arrayToMap(elements));
	return { elements: newElements, appState: newState, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY };
}

/** The RadioSelection groups the panel renders, by input name: the action and each option's value in order. */
const RADIOS = (e: Engine): Readonly<Record<string, { readonly action: string; readonly values: readonly unknown[] }>> => ({
	'stroke-width': { action: 'changeStrokeWidth', values: ['thin', 'medium', 'bold'] },
	strokeStyle: { action: 'changeStrokeStyle', values: ['solid', 'dashed', 'dotted'] },
	sloppiness: { action: 'changeSloppiness', values: [0, 1, 2] },
	edges: { action: 'changeRoundness', values: ['sharp', 'round'] },
	arrowtypes: { action: 'changeArrowType', values: [e.ARROW_TYPE.sharp, e.ARROW_TYPE.round, e.ARROW_TYPE.elbow] },
	'strokeOptions.variability': { action: 'changeFreedrawMode', values: ['constant', 'variable'] },
	'font-size': { action: 'changeFontSize', values: [e.FONT_SIZES.sm, e.FONT_SIZES.md, e.FONT_SIZES.lg, e.FONT_SIZES.xl] },
	'text-align': { action: 'changeTextAlign', values: ['left', 'center', 'right'] },
});
const FILLS = ['hachure', 'cross-hatch', 'solid'] as const;
const COLOR_ACTION: Readonly<Record<string, { readonly action: string; readonly property: 'strokeColor' | 'backgroundColor' }>> = {
	elementStroke: { action: 'changeStrokeColor', property: 'strokeColor' },
	elementBackground: { action: 'changeBackgroundColor', property: 'backgroundColor' },
};

const inPanel = (el: Element) => el.closest(PANEL) !== null;
const optionIndex = (input: HTMLInputElement) => [...input.closest('.buttonList, fieldset')!.querySelectorAll(`input[type="radio"][name="${CSS.escape(input.name)}"]`)].indexOf(input);
const pickerType = (el: Element) => el.closest(PICKER)?.querySelector(TRIGGER)?.getAttribute('data-openpopup') ?? '';

/**
 * A press in the panel: the action and value its PanelComponent's handler passes. Undefined: not one of the panel's controls.
 * The colour picker's popover, the arrowhead and font pickers are popovers convert does not capture yet.
 */
export function panelClick(ed: Editor, target: Element, event?: MouseEvent): boolean {
	if (!inPanel(target)) return false;
	const actions = ed.properties;
	const pick = target.closest(PICK);
	const color = pick && COLOR_ACTION[pickerType(pick)];
	if (pick && color) {
		runAction(ed, actions[color.action]!, { color: pick.getAttribute('title') });
		return true;
	}
	const layer = target.closest('.zIndexButton');
	if (layer) {
		const name = LAYERS[[...layer.parentElement!.querySelectorAll('.zIndexButton')].indexOf(layer)];
		if (name) runAction(ed, actions[name]!);
		return name !== undefined;
	}
	const button = target.closest('button[aria-label]');
	const label = button?.getAttribute('aria-label');
	if (button && label === ed.e.t('labels.duplicateSelection')) {
		runAction(ed, actions.duplicateSelection!);
		return true;
	}
	if (button && label === ed.e.t('labels.delete')) {
		ed.deleteSelection();
		return true;
	}
	const fill = target.closest(FILL);
	if (fill) {
		const value = FILLS[[...fill.parentElement!.querySelectorAll(FILL)].indexOf(fill)];
		const zigzag = event?.altKey && value === 'hachure' && ed.scene.getSelectedElements(ed.state).filter((el: El) => ed.e.hasFillStyle(el.type)).every((el: El) => el.fillStyle === 'hachure');
		if (value) runAction(ed, actions.changeFillStyle!, zigzag ? 'zigzag' : value);
		return value !== undefined;
	}
	return false;
}

// The popovers convert captured inside the panel: each is a layer keyed like its trigger, which says what it picks.
const LAYER = '[data-mm-layer]';
const PALETTE = '.color-picker-content--default:not(.shades) > button[data-testid^="color-"]';
const SHADE = '.color-picker-content--default > button[aria-label="Shade"]';
// The declared states that show a picker's row of shades (ShadeList for a palette colour), one per picker type.
// The phone's panel pickers have their own, captured at the phone's width.
const SHADES: Readonly<Record<'strokeColor' | 'backgroundColor', readonly string[]>> = {
	strokeColor: ['rectangle-selected-stroke-shades', 'phone-shapes-stroke-shades', 'stickynote-text-shades'],
	backgroundColor: ['rectangle-selected-background-shades', 'phone-shapes-background-shades'],
};
const HEX = 'input.color-picker-input';
// getArrowheadOptions, in the picker's order: its visible section, then the one More options shows.
const ARROWHEADS = [null, 'arrow', 'triangle', 'triangle_outline', 'circle', 'circle_outline', 'diamond', 'diamond_outline', 'bar', 'cardinality_one', 'cardinality_many', 'cardinality_one_or_many', 'cardinality_exactly_one', 'cardinality_zero_or_one', 'cardinality_zero_or_many'] as const;
/** The arrowhead picker's options in document order, both sections. */
const arrowheadOptions = (within: Element) => [...(within.closest('.picker') ?? within).querySelectorAll('.picker-content .picker-option')];

/** ColorInput's onKeyDown: every key but Tab stops at the hex input, so neither the popover nor App.onKeyDown sees it (Escape included:
 * it focuses the eyedropper trigger's ref, which is not attached on this layout, and the picker stays open with the tool kept). */
export function hexInputKeeps(target: Element, event: KeyboardEvent): boolean {
	return target.matches(HEX) && event.key !== 'Tab';
}

/** Whether an Escape stays in the hex input: ColorInput keeps it, unless a dropdown menu is open, whose DropdownMenuContent listens on
 * the document's capture and closes first (the canvas background's picker sits in the main menu). */
export function escapeStaysInHex(target: Element, event: KeyboardEvent): boolean {
	if (event.key !== 'Escape' || !hexInputKeeps(target, event)) return false;
	const shown = (el: Element): boolean => (typeof el.checkVisibility === 'function' ? el.checkVisibility() : getComputedStyle(el).display !== 'none');
	return ![...document.querySelectorAll('.dropdown-menu')].some(shown);
}

/** The trigger of the captured popover the element sits in (any copy of it: every copy picks the same). */
export function popoverTrigger(el: Element): Element | null {
	const key = el.closest(LAYER)?.getAttribute('data-mm-layer');
	if (!key) return null;
	// Alike panels (each tool's) share a layer key: the trigger is the open one, else the one shown.
	const all = [...document.querySelectorAll<HTMLElement>(`[data-mm-key="${CSS.escape(key)}"]`)];
	return all.find((t) => t.getAttribute('aria-expanded') === 'true') ?? all.find((t) => t.checkVisibility()) ?? all[0] ?? null;
}

/** PickerColorList's colours: each palette entry at the active shade (the current colour's, else the picker type's default). */
function paletteColors(ed: Editor, property: 'strokeColor' | 'backgroundColor', current: string | null): { readonly keys: string[]; readonly colors: string[]; readonly name: string | null } {
	const { e } = ed;
	const { palette } = e.resolveColorTarget(ed.state, ed.scene.getElementsIncludingDeleted(), property);
	const found = e.getColorNameAndShadeFromColor({ color: current, palette });
	const shade = found?.shade ?? (property === 'backgroundColor' ? e.DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX : e.DEFAULT_ELEMENT_STROKE_COLOR_INDEX);
	const keys = Object.keys(palette);
	return { keys, colors: keys.map((key) => (Array.isArray(palette[key]) ? palette[key][shade] : palette[key]) || 'transparent'), name: found?.colorName ?? null };
}

/** ShadeList's colours: the palette entry the current colour belongs to, with the shade it is, when that entry has shades. */
function shadesOf(ed: Editor, property: 'strokeColor' | 'backgroundColor', current: string | null): { readonly name: string; readonly shade: number; readonly colors: readonly string[] } | null {
	const { palette } = ed.e.resolveColorTarget(ed.state, ed.scene.getElementsIncludingDeleted(), property);
	const found = ed.e.getColorNameAndShadeFromColor({ color: current || 'transparent', palette });
	const colors = found && palette[found.colorName];
	return found && Array.isArray(colors) ? { name: found.colorName, shade: found.shade, colors } : null;
}

/** The colour the panel shows for a picker (its PanelComponent's getFormValue). */
function currentColor(ed: Editor, property: 'strokeColor' | 'backgroundColor'): string | null {
	const { e, state } = ed;
	const elements = ed.scene.getElementsIncludingDeleted();
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const target = e.resolveColorTarget(state, elements, property);
	// The bucket fill's picker shows getBucketFillBackgroundColor (green for transparent).
	if (property === 'backgroundColor' && state.activeTool.type === 'bucketfill') return bucketFillColor(ed, state.currentItemBackgroundColor);
	return getFormValue(ed, (el) => (property === 'backgroundColor' ? e.getColorTargetElement(el, 'backgroundColor', elementsMap).backgroundColor : el.strokeColor), true, (s) => (!s ? target.currentValue : null));
}

/**
 * IconPicker's trigger shows the chosen option's icon. Its markup for each choice is a declared state's variant
 * (`arrowhead-start-icon`, `arrowhead-end-icon`, lib/site/states.json): the declaration's own steps choose Triangle, a variant
 * is keyed by the arrowhead's type, and the default arrowhead (none at the start, an arrow at the end) is the page's own markup.
 */
const ARROWHEAD_ICON = { start: { name: 'arrowhead-start-icon', initial: null }, end: { name: 'arrowhead-end-icon', initial: 'arrow' } } as const;
function arrowheadIcon(ed: Editor, position: 'start' | 'end'): void {
	const { name, initial } = ARROWHEAD_ICON[position];
	const value = arrowheadValue(ed, position === 'start');
	if (value === initial || value === undefined) showDeclared(ed, name, false);
	else showDeclared(ed, name, true, value === 'triangle' ? undefined : String(value === null ? 'none' : value));
}

/** A press in a captured popover: a palette colour (PickerColorList's onClick) or an arrowhead (IconPicker's onClick). */
// IconPicker's moreOptionsAtom: one jotai atom, so More options opened in one arrowhead picker is open in the other too, until reload.
const MORE_OPTIONS = ['arrowhead-start-more', 'arrowhead-end-more'] as const;
const moreOptions = new WeakMap<Editor, boolean>();

/** IconPicker's Collapsible "More options": its press toggles the shared atom, and both arrowhead pickers show it (declared states). */
export function moreOptionsClick(ed: Editor, target: Element): boolean {
	const picker = target.closest('.picker-collapsible')?.closest<HTMLElement>('[role="dialog"].picker');
	if (!picker) return false;
	const on = !moreOptions.get(ed);
	moreOptions.set(ed, on);
	for (const name of MORE_OPTIONS) showDeclared(ed, name, on);
	// The atom's change renders IconPicker again, and the chosen option's ref (an inline callback, so called on every render) focuses
	// it a tick later: the press on the Collapsible does not leave the focus on the picker's content.
	setTimeout(() => picker.querySelector<HTMLElement>('.picker-content .picker-option.active')?.focus());
	return true;
}

export function popoverClick(ed: Editor, target: Element): boolean {
	const trigger = popoverTrigger(target);
	if (!trigger) return false;
	const type = trigger.getAttribute('data-openpopup') ?? '';
	const color = COLOR_ACTION[type];
	// ColorInput's eye dropper trigger: it opens the eye dropper, or closes the one open; the pick is the picker's onChange.
	if (target.closest('.excalidraw-eye-dropper-trigger') && (color || type === 'canvasBackground')) {
		if (activeEyeDropper(ed)) setActiveEyeDropper(ed, null);
		else
			setActiveEyeDropper(ed, {
				keepOpenOnAlt: false,
				colorPickerType: color ? (type as 'elementStroke' | 'elementBackground') : 'canvasBackground',
				onSelect: (picked) => {
					if (color) runAction(ed, ed.properties[color.action]!, { color: picked });
					else runAction(ed, { name: 'changeViewBackgroundColor', perform: (_, appState, v) => ({ appState: { ...appState, ...(v as AppState) }, captureUpdate: ed.e.CaptureUpdateAction.IMMEDIATELY }) }, { viewBackgroundColor: picked });
				},
			});
		return true;
	}
	const swatch = color && target.closest(PALETTE);
	if (color && swatch) {
		const { keys, colors } = paletteColors(ed, color.property, currentColor(ed, color.property));
		const value = colors[keys.indexOf(swatch.getAttribute('data-testid')!.slice('color-'.length))];
		if (value !== undefined) runAction(ed, ed.properties[color.action]!, { color: value });
		return value !== undefined;
	}
	const shade = color && target.closest(SHADE);
	if (color && shade) {
		const value = shadesOf(ed, color.property, currentColor(ed, color.property))?.colors[[...shade.parentElement!.querySelectorAll(SHADE)].indexOf(shade)];
		if (value !== undefined) runAction(ed, ed.properties[color.action]!, { color: value });
		return value !== undefined;
	}
	const option = target.closest('.picker-content .picker-option');
	const position = trigger.getAttribute('aria-label') === 'arrowhead_start' ? 'start' : trigger.getAttribute('aria-label') === 'arrowhead_end' ? 'end' : null;
	if (option && position) {
		const type = ARROWHEADS[arrowheadOptions(option).indexOf(option)];
		if (type === undefined) return false;
		runAction(ed, ed.properties.changeArrowhead!, { position, type });
		arrowheadIcon(ed, position);
		return true;
	}
	return false;
}

/** ColorInput's changeColor in a panel colour popover: a colour normalizeInputColor accepts is applied, anything else marks the input. */
export function popoverInput(ed: Editor, target: Element): boolean {
	if (!(target instanceof HTMLInputElement) || !target.matches(HEX)) return false;
	const color = COLOR_ACTION[popoverTrigger(target)?.getAttribute('data-openpopup') ?? ''];
	if (!color) return false;
	const value = target.value.toLowerCase().trim();
	const normalized = ed.e.normalizeInputColor(value);
	if (normalized) runAction(ed, ed.properties[color.action]!, { color: normalized });
	const invalid = !normalized && value.length > 0;
	// ColorInput keeps what it read, lowercased and trimmed, as the input's value.
	if (target.value !== value.replace(/^#/, '')) target.value = value.replace(/^#/, '');
	target.setAttribute('aria-invalid', String(invalid));
	target.closest('.color-picker__input-label')?.classList.toggle('has-error', invalid);
	// ColorInput's error message (role="alert") under the input: markup of a declared state per popover; the message is the one changeColor sets.
	const names = INVALID_STATES[color.property];
	for (const name of names) showDeclared(ed, name, invalid);
	if (invalid) {
		const message = ed.e.t(/^#?[0-9a-f]+$/.test(value) ? 'colorPicker.invalidHexLength' : 'colorPicker.invalidColor');
		// The popover's layer stays; the state's arm may write the input again inside it.
		const scope = target.closest('[data-mm-layer]') ?? target.closest('[role="dialog"]') ?? document;
		const kept = target.value;
		const focused = document.activeElement === target;
		afterDeclared(ed, new Set(names), () => {
			const alert = scope.querySelector('.color-picker__error-message');
			if (alert && alert.textContent !== message) alert.textContent = message;
			// The state's markup holds the input as captured (its value too): what the visitor typed stays, with the focus.
			const input = scope.querySelector<HTMLInputElement>(HEX);
			if (input && input.value !== kept) input.value = kept;
			if (input && focused && document.activeElement !== input) input.focus();
		});
	}
	return true;
}

/** The declared states that show ColorInput's error message in each panel colour popover (lib/site/states.json). */
const INVALID_STATES: Readonly<Record<'strokeColor' | 'backgroundColor', readonly string[]>> = {
	strokeColor: ['stroke-hex-invalid', 'stickynote-text-hex-invalid'],
	backgroundColor: ['background-hex-invalid'],
};

/**
 * A press on a panel popover's trigger while it is open closes it, as Radix Popover's trigger toggles it (the popover part finds the open
 * popover by the trigger's aria-controls, which convert's capture left naming the original's id).
 */
export function popoverToggleClick(ed: Editor, target: Element): boolean {
	const trigger = target.closest<HTMLElement>('[data-openpopup][aria-expanded="true"][data-mm-key]');
	return trigger ? closePopover(ed, trigger) : false;
}

/** The open panel popover of this trigger closed; PropertiesPopover's onCloseAutoFocus: the editor focused unless an interactive element outside it is. */
export function closePopover(ed: Editor, trigger: Element): boolean {
	const key = trigger.getAttribute('data-mm-key');
	const shown = key ? [...document.querySelectorAll<HTMLElement>(`[data-mm-layer="${CSS.escape(key)}"]`)].find((el) => !el.hidden) : undefined;
	const layer = shown && layerOf(shown.firstElementChild ?? shown);
	if (!layer) return false;
	trigger.setAttribute('aria-expanded', 'false');
	trigger.setAttribute('data-state', 'closed');
	const active = document.activeElement;
	// Focus inside the popover goes with it. A press on the trigger leaves the focus there, and the trigger is interactive, so it
	// keeps it (the font picker's); a colour picker's content took it back as the press ended (keepFocusInPicker), so the
	// container takes it there.
	const gone = !active || layer.nodes.some((node) => node.contains(active));
	closeLayer(layer, true);
	if (gone || !ed.e.isInteractive(active)) ed.container.focus();
	return true;
}

/** Picker's first section on opening, focused as PickerColorList and ShadeList focus their chosen button; a custom colour leaves the picker focused. */
export function focusPicker(ed: Editor, trigger: Element): void {
	const color = COLOR_ACTION[trigger.getAttribute('data-openpopup') ?? ''];
	const key = trigger.getAttribute('data-mm-key');
	// IconPicker: the option of the current value takes the focus a tick after it mounts (its ref's setTimeout).
	const position = trigger.getAttribute('aria-label');
	if ((position === 'arrowhead_start' || position === 'arrowhead_end') && key) {
		const layer = [...document.querySelectorAll<HTMLElement>(`[data-mm-layer="${CSS.escape(key)}"]`)].find((el) => !el.hidden);
		layer?.querySelector<HTMLElement>('.picker-content .picker-option.active')?.focus();
		return;
	}
	if (!color || !key) return;
	// ColorInput mounts again with each opening, with no error message.
	for (const name of INVALID_STATES[color.property]) showDeclared(ed, name, false);
	const layer = [...document.querySelectorAll<HTMLElement>(`[data-mm-layer="${CSS.escape(key)}"]`)].find((el) => !el.hidden);
	const current = currentColor(ed, color.property);
	const { palette } = ed.e.resolveColorTarget(ed.state, ed.scene.getElementsIncludingDeleted(), color.property);
	const found = ed.e.getColorNameAndShadeFromColor({ color: current, palette });
	if (!layer || (current && !found)) return;
	layer.querySelector<HTMLElement>(`${found?.shade != null ? SHADE : PALETTE}.active`)?.focus();
}

/** What the captured popovers show: the palette at the active shade with the current colour marked, the hex, the arrowheads chosen. */
function showPopovers(ed: Editor): void {
	const { e, state } = ed;
	for (const layer of document.querySelectorAll(LAYER)) {
		const trigger = popoverTrigger(layer);
		const color = trigger && COLOR_ACTION[trigger.getAttribute('data-openpopup') ?? ''];
		if (color) {
			const current = currentColor(ed, color.property);
			const { keys, colors, name } = paletteColors(ed, color.property, current);
			for (const swatch of layer.querySelectorAll<HTMLElement>(PALETTE)) {
				const key = swatch.getAttribute('data-testid')!.slice('color-'.length);
				const value = colors[keys.indexOf(key)];
				if (value === undefined) continue;
				swatch.style.setProperty('--swatch-color', e.applyDarkModeFilter(value, state.theme === e.THEME.DARK));
				swatch.classList.toggle('active', name === key);
				swatch.classList.toggle('is-transparent', value === 'transparent');
				swatch.classList.toggle('has-outline', !e.isColorDark(value, 255));
			}
			for (const input of layer.querySelectorAll<HTMLInputElement>(HEX)) if (input !== document.activeElement && current) input.value = current.replace('#', '');
			const shades = shadesOf(ed, color.property, current);
			for (const name of SHADES[color.property]) showDeclared(ed, name, shades !== null);
			if (shades) {
				layer.querySelectorAll<HTMLElement>(SHADE).forEach((button, i) => {
					const shadeColor = shades.colors[i];
					if (shadeColor === undefined) return;
					const display = e.applyDarkModeFilter(shadeColor, state.theme === e.THEME.DARK);
					button.title = `${shades.name} - ${i + 1}`;
					button.style.setProperty('--swatch-color', display);
					button.classList.toggle('active', i === shades.shade);
					button.querySelector<HTMLElement>('.color-picker__button__hotkey-label')?.style.setProperty('color', e.isColorDark(display) ? '#fff' : '#000');
				});
			}
			continue;
		}
		const position = trigger?.getAttribute('aria-label');
		if (position !== 'arrowhead_start' && position !== 'arrowhead_end') continue;
		const value = arrowheadValue(ed, position === 'arrowhead_start');
		const picker = layer.querySelector('.picker');
		if (picker) arrowheadOptions(picker).forEach((option, i) => option.classList.toggle('active', ARROWHEADS[i] === value));
	}
}

/** getShapeActionPredicates' fill: the Fill row shows for a fillable tool or selection whose background is not transparent. */
export function showsFill(ed: Editor): boolean {
	const { e, state } = ed;
	return (e.hasFillStyle(state.activeTool.type) && !e.isTransparent(state.currentItemBackgroundColor)) || ed.scene.getSelectedElements(state).some((el: El) => e.hasFillStyle(el.type) && !e.isTransparent(el.backgroundColor));
}

/** A radio chosen or the opacity slider moved (RadioSelection's and Range's onChange). */
export function panelInput(ed: Editor, target: Element): boolean {
	if (!inPanel(target) || !(target instanceof HTMLInputElement)) return false;
	if (target.matches(OPACITY)) {
		runAction(ed, ed.properties.changeOpacity!, +target.value);
		return true;
	}
	const group = target.type === 'radio' ? RADIOS(ed.e)[target.name] : undefined;
	const value = group?.values[optionIndex(target)];
	if (!group || value === undefined) return false;
	runAction(ed, ed.properties[group.action]!, value);
	return true;
}

/** The page states convert recorded for a selection (lib/site/states.json), by element type: one is on while the panel shows that selection. */
const SELECTED = new Set(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'text']);
/** The types whose selection together shows the panel recorded as `shapes-selected` (several shapes, a group). */
const SHAPES = new Set(['rectangle', 'diamond', 'ellipse']);

/** Which declared selection state the page should show: the selected elements' one type, or several shapes, while the panel is shown for a selection. */
export function selectionState(ed: Editor): string | null {
	const { e, state } = ed;
	// LayerUI keeps the panel through a drag of the selection (showSelectedShapeActions alone decides).
	if (state.activeTool.type !== 'selection' || state.editingTextElement || state.newElement || state.multiElement) return null;
	const elements = ed.scene.getNonDeletedElements();
	if (!e.showSelectedShapeActions(state, elements)) return null;
	const selected = ed.scene.getSelectedElements(state);
	const types = new Set<string>(selected.map((el: El) => el.type));
	if (selected.length > 1 && [...types].every((type) => SHAPES.has(type))) return 'shapes-selected';
	// A mix of shapes with one arrow or one text: the panels the two declared mixes recorded.
	const others = [...types].filter((type) => !SHAPES.has(type));
	if (selected.length > 1 && others.length === 1 && others.length < types.size && (others[0] === 'arrow' || others[0] === 'text')) return `shapes-and-${others[0]}-selected`;
	const [type] = types;
	// A sticky note's panel has the font rows once it holds a label.
	if (selected.length === 1 && type === 'stickynote') return e.getBoundTextElement(selected[0], ed.scene.getNonDeletedElementsMap()) ? 'stickynote-selected' : 'empty-stickynote-selected';
	// A shape holding a label: its panel has the text rows (the declared state's variant is the shape; a rectangle is its default).
	if (selected.length === 1 && SHAPES.has(type!) && e.getBoundTextElement(selected[0], ed.scene.getNonDeletedElementsMap())) return 'labelled-shape-selected';
	return selected.length === 1 && SELECTED.has(type!) ? `${type}-selected` : null;
}

/** What each PanelComponent shows of the state, written into the captured controls: the chosen option, the colour, the opacity. */
export function showProperties(ed: Editor): void {
	closeUnmountedPopovers(ed);
	const { e, state } = ed;
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const elements = ed.scene.getElementsIncludingDeleted();
	const has = (key: string) => (element: El) => Object.hasOwn(element, key);
	const textOf = (element: El) => (e.isTextElement(element) ? element : e.getBoundTextElement(element, elementsMap));
	const hasText = (element: El) => e.isTextElement(element) || e.getBoundTextElement(element, elementsMap) !== null;
	const values: Record<string, unknown> = {
		'stroke-width': getFormValue(ed, (el) => e.STROKE_WIDTH_KEYS.find((key: string) => e.getStrokeWidthByKey(el.type, key) === el.strokeWidth) ?? null, has('strokeWidth'), (s) => (s ? null : state.currentItemStrokeWidthKey)),
		strokeStyle: getFormValue(ed, (el) => el.strokeStyle, has('strokeStyle'), (s) => (s ? null : state.currentItemStrokeStyle)),
		sloppiness: getFormValue(ed, (el) => el.roughness, has('roughness'), (s) => (s ? null : state.currentItemRoughness)),
		edges: getFormValue(ed, (el) => (e.getTargetElements(e.getNonDeletedElements(elements), state).some((t: El) => t.roundness?.type === e.ROUNDNESS.LEGACY) ? null : el.roundness ? 'round' : 'sharp'), (el) => !e.isArrowElement(el) && has('roundness')(el), (s) => (s ? null : state.currentItemRoundness)),
		arrowtypes: getFormValue(ed, (el) => (e.isArrowElement(el) ? (el.elbowed ? e.ARROW_TYPE.elbow : el.roundness ? e.ARROW_TYPE.round : e.ARROW_TYPE.sharp) : null), (el) => e.isArrowElement(el), (s) => (s ? null : state.currentItemArrowType)),
		'strokeOptions.variability': getFormValue(ed, (el) => el.strokeOptions?.variability, (el) => el.type === 'freedraw', (s) => (s ? null : state.currentItemStrokeVariability)) ?? state.currentItemStrokeVariability,
		'font-size': getFormValue(ed, (el) => (textOf(el) ? e.getBaseFontSize(textOf(el), elementsMap) : null), hasText, (s) => (s ? null : state.currentItemFontSize || e.DEFAULT_FONT_SIZE)),
		'text-align': getFormValue(ed, (el) => textOf(el)?.textAlign ?? null, hasText, (s) => (s ? null : state.currentItemTextAlign)),
	};
	const radios = RADIOS(e);
	for (const input of document.querySelectorAll<HTMLInputElement>(`${PANEL} input[type="radio"]`)) {
		const group = radios[input.name];
		// Radios of one name are one group across the page's copies: only the copy shown is written.
		if (!group || !isLive(input)) continue;
		const on = group.values[optionIndex(input)] === values[input.name];
		input.closest('label')?.classList.toggle('active', on);
		input.checked = on;
	}
	const fillStyle = getFormValue(ed, (el) => el.fillStyle, (el) => e.hasFillStyle(el.type), (s) => (s ? null : state.currentItemFillStyle));
	const fills = ed.scene.getSelectedElements(state).filter((el: El) => e.hasFillStyle(el.type));
	const zigzag = fills.length > 0 && fills.every((el: El) => el.fillStyle === 'zigzag');
	for (const button of document.querySelectorAll(`${PANEL} ${FILL}`)) {
		const value = FILLS[[...button.parentElement!.querySelectorAll(FILL)].indexOf(button)];
		button.classList.toggle('active', (value === 'hachure' && zigzag) || value === fillStyle);
	}
	for (const trigger of document.querySelectorAll<HTMLElement>(`${PANEL} ${TRIGGER}`)) {
		const kind = COLOR_ACTION[trigger.getAttribute('data-openpopup')!];
		if (!kind) continue;
		const color = currentColor(ed, kind.property);
		const display = color ? e.applyDarkModeFilter(color, state.theme === e.THEME.DARK) : null;
		if (display) trigger.style.setProperty('--swatch-color', display);
		else trigger.style.removeProperty('--swatch-color');
		trigger.classList.toggle('is-transparent', !color || color === 'transparent');
		trigger.classList.toggle('has-outline', !color || !e.isColorDark(color, e.COLOR_OUTLINE_CONTRAST_THRESHOLD));
		for (const pick of trigger.closest(PICKER)!.querySelectorAll<HTMLElement>(PICK)) {
			const pickColor = pick.getAttribute('title')!;
			pick.classList.toggle('active', pickColor === color);
			pick.style.setProperty('--swatch-color', e.applyDarkModeFilter(pickColor, state.theme === e.THEME.DARK));
		}
	}
	showPopovers(ed);
	const opacity = getFormValue(ed, (el) => el.opacity, true, (s) => (s ? null : state.currentItemOpacity));
	for (const input of document.querySelectorAll<HTMLInputElement>(`${PANEL} ${OPACITY}`)) {
		const value = opacity ?? state.currentItemOpacity;
		const min = +input.min || 0;
		const max = +input.max || 100;
		input.value = String(value);
		// ReactDOM writes a controlled input's value to its attribute too.
		input.setAttribute('value', String(value));
		input.style.setProperty('--color-slider-track', opacity !== null ? '' : 'var(--button-bg)');
		const wrapper = input.closest<HTMLElement>('.range-wrapper');
		wrapper?.style.setProperty('--range-progress', String((value - min) / (max - min || 1)));
		const bubble = wrapper?.querySelector('.value-bubble');
		// Range renders the value only when it is above the minimum; the captured bubble's text node carries it.
		const text = bubble?.firstChild;
		if (text?.nodeType === Node.TEXT_NODE) (text as Text).data = value !== min ? String(value) : '';
	}
}

/** The panel's popover trigger for an openPopup, as the panel shows it (not the canvas background's). */
const panelTrigger = (type: string): HTMLElement | undefined =>
	[...document.querySelectorAll<HTMLElement>(`${PANEL} [data-openpopup="${type}"]`)].find((el) => el.offsetParent !== null);

/** App.onKeyDown's G, S and Shift+F: the background, stroke or font picker of the panel opened (its trigger pressed, as the popover opens it). */
export function pickerKey(ed: Editor, event: KeyboardEvent): boolean {
	const { e, state } = ed;
	const cmd = event[e.KEYS.CTRL_OR_CMD as 'metaKey'];
	const selected = ed.scene.getSelectedElements(state);
	const selectionTool = state.activeTool.type === 'selection' && !selected.length;
	let type: string | undefined;
	if ((event.key === e.KEYS.G || event.key === e.KEYS.S) && !event.altKey && !cmd) {
		if (selectionTool) return false;
		if (event.key === e.KEYS.S) type = 'elementStroke';
		else if (e.hasBackground(state.activeTool.type) || selected.some((el: El) => e.hasBackground(el.type))) type = 'elementBackground';
	} else if (!cmd && event.shiftKey && event.key.toLowerCase() === e.KEYS.F) {
		if (selectionTool) return false;
		const elementsMap = ed.scene.getNonDeletedElementsMap();
		if (state.activeTool.type === 'text' || selected.some((el: El) => e.isTextElement(el) || e.getBoundTextElement(el, elementsMap))) type = 'fontFamily';
	}
	if (!type) return false;
	openPanelPopover(type);
	return true;
}

/** setAppState({ openPopup }) for a panel popover: its trigger pressed, as the popover port opens it, unless it is open. */
export function openPanelPopover(type: string): void {
	const trigger = panelTrigger(type);
	if (trigger && trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
}

/** The command palette's Canvas background: the main menu toggled, its canvas background picker opened once the menu shows. */
export function openCanvasBackground(ed: Editor): void {
	const visible = (selector: string) => [...ed.container.querySelectorAll<HTMLElement>(selector)].find((el) => el.offsetParent !== null);
	const menu = visible('[data-testid="main-menu-trigger"]');
	if (!menu) return;
	const open = menu.getAttribute('aria-expanded') === 'true';
	// The menu port opens and closes the main menu on its trigger's press.
	menu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' }));
	if (open) return;
	requestAnimationFrame(() => requestAnimationFrame(() => visible('[data-openpopup="canvasBackground"]')?.click()));
}

/**
 * A panel popover goes with its trigger: when the panel no longer shows it (an undo took the selection away), the popover React
 * rendered inside the panel is gone too, and the focus it held returns to the container (PropertiesPopover's onCloseAutoFocus).
 */
function closeUnmountedPopovers(ed: Editor): void {
	for (let layer = top(); layer?.trigger.hasAttribute('data-openpopup') && (!layer.trigger.isConnected || layer.trigger.offsetParent === null); layer = top()) {
		layer.trigger.setAttribute('aria-expanded', 'false');
		layer.trigger.setAttribute('data-state', 'closed');
		const active = document.activeElement;
		const held = !active || layer.nodes.some((node) => node.contains(active));
		closeLayer(layer, true);
		if (held || !ed.e.isInteractive(active)) ed.container.focus();
	}
}

/**
 * ColorPicker's onFocusOutside: while its popover is open, focus that leaves for an element that takes no text (its own trigger
 * focused, a Tab out) goes back to the picker's content, and the popover stays open; a press under way on a button outside
 * gives it back once the pointer is released. So a key pressed then is the picker's (Escape closes only the picker).
 */
export function keepFocusInPicker(ed: Editor): void {
	// ColorPicker's onFocusOutside ends in event.preventDefault(): its popover never closes for focus leaving it.
	document.addEventListener('mmfocusoutside', (event) => {
		const key = (event.target as Element | null)?.getAttribute?.('data-mm-key');
		const layer = key ? document.querySelector(`[data-mm-layer="${CSS.escape(key)}"]:not([hidden])`) : null;
		if (layer?.querySelector('.color-picker-content')) event.preventDefault();
	});
	document.addEventListener('focusin', (event) => {
		const target = event.target;
		if (!(target instanceof HTMLElement)) return;
		const content = [...document.querySelectorAll<HTMLElement>(`${LAYER}:not([hidden]) .color-picker-content`)].find((el) => el.checkVisibility());
		if (!content || content.contains(target) || target.closest('.top-picks-dnd__context-menu') || target.matches('input, textarea, [contenteditable="true"]')) return;
		if (!ed.container.ownerDocument.contains(content)) return;
		// A popover closing (its trigger no longer expanded) gives the focus back as onCloseAutoFocus does.
		const key = content.closest(LAYER)?.getAttribute('data-mm-layer');
		if (!key || !document.querySelector(`[data-mm-key="${CSS.escape(key)}"][aria-expanded="true"]`)) return;
		if (target.matches(':active')) window.addEventListener('pointerup', () => content.focus(), { once: true });
		else content.focus();
	});
}

// Picker's colorPickerKeyNavHandler: the palette's hotkeys (colorPickerHotkeyBindings), Shift+1 to 5 for a shade, and the arrows
// within the section that has the keyboard (activeColorPickerSectionAtom), by picker content.
const HOTKEYS = ['q', 'w', 'e', 'r', 't', 'a', 's', 'd', 'f', 'g', 'z', 'x', 'c', 'v', 'b'];
const COLORS_PER_ROW = 5;
const sections = new WeakMap<Element, 'baseColors' | 'shades' | 'hex'>();

/** keyboardNavHandlers' arrowHandler: the next index in a grid COLORS_PER_ROW wide, wrapping as the picker wraps. */
function arrowStep(key: string, current: number | null, length: number): number | undefined {
	const at = current ?? -1;
	const rows = Math.ceil(length / COLORS_PER_ROW);
	if (key === 'ArrowLeft') return at - 1 < 0 ? length - 1 : at - 1;
	if (key === 'ArrowRight') return (at + 1) % length;
	if (key === 'ArrowDown') return at + COLORS_PER_ROW >= length ? at % COLORS_PER_ROW : at + COLORS_PER_ROW;
	if (key === 'ArrowUp') {
		const prev = at - COLORS_PER_ROW;
		const next = prev < 0 ? COLORS_PER_ROW * rows + prev : prev;
		return next >= length ? undefined : next;
	}
	return undefined;
}

/** A key pressed in an open colour picker: true when the picker took it (the swatch it chose pressed and focused, as Picker's effect focuses it). */
export function pickerNavKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	const content = target.closest('.color-picker-content');
	const layer = content?.closest<HTMLElement>(LAYER);
	if (!content || !layer || event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey']) return false;
	// ColorInput's onKeyDown stops every key but Tab at the hex input.
	const inHex = target.matches(HEX);
	if (inHex && event.key !== 'Tab') return false;
	const key = layer.getAttribute('data-mm-layer');
	const trigger = key ? document.querySelector(`[data-mm-key="${CSS.escape(key)}"][aria-expanded="true"]`) : null;
	const color = COLOR_ACTION[trigger?.getAttribute('data-openpopup') ?? ''];
	if (!color) return false;
	const { palette } = ed.e.resolveColorTarget(ed.state, ed.scene.getElementsIncludingDeleted(), color.property);
	const current = currentColor(ed, color.property);
	const found = ed.e.getColorNameAndShadeFromColor({ color: current, palette }) as { colorName: string; shade: number | null } | null;
	const names = Object.keys(palette);
	const kept = sections.get(content);
	// The hex input has the keyboard while it is focused (its onFocus); a swatch's key is the swatches' section's.
	let section: 'baseColors' | 'shades' | 'hex' = inHex ? 'hex' : kept && kept !== 'hex' ? kept : found?.shade != null ? 'shades' : 'baseColors';
	const press = (button: HTMLElement | undefined) => {
		if (!button) return;
		const testId = button.getAttribute('data-testid');
		const shade = [...content.querySelectorAll(SHADE)].indexOf(button);
		button.click();
		// Picker's effect focuses the chosen swatch of the section that has the keyboard, as the page renders it: the swatch pressed,
		// found again where it shows (the active class is not read: the editor's frame writes it after Markless has rendered).
		requestAnimationFrame(() => {
			const shown = [...document.querySelectorAll<HTMLElement>(`${LAYER}:not([hidden]) .color-picker-content`)].find((el) => el.checkVisibility()) ?? content;
			const visible = (list: HTMLElement[]) => list.filter((el) => el.checkVisibility());
			const chosen = section === 'shades' ? [...shown.querySelectorAll<HTMLElement>(SHADE)][shade] : testId ? visible([...shown.querySelectorAll<HTMLElement>(`button[data-testid="${CSS.escape(testId)}"]`)])[0] : undefined;
			(chosen ?? button).focus();
		});
	};
	const base = (name: string) => content.querySelector<HTMLElement>(`button[data-testid="color-${CSS.escape(name)}"]`) ?? undefined;
	const shadeButton = (i: number) => [...content.querySelectorAll<HTMLElement>(SHADE)][i];
	let handled = false;
	if (event.key === 'Tab') {
		// keyboardNavHandlers' Tab: the next section (Shift: the previous), round, of the base colours, the shades (when the colour
		// has one) and the hex input; the section's effect focuses its chosen swatch (ColorInput's, the input). Back on the base
		// colours with a colour not in the palette, black is chosen. The custom colours' section is not ported.
		const order: ('baseColors' | 'shades' | 'hex')[] = ['baseColors', ...(found?.shade != null ? (['shades'] as const) : []), 'hex'];
		const next = order[(order.length + order.indexOf(section) + (event.shiftKey ? -1 : 1)) % order.length]!;
		section = next;
		if (next === 'baseColors' && !found) press(base('black'));
		requestAnimationFrame(() => {
			const shown = [...document.querySelectorAll<HTMLElement>(`${LAYER}:not([hidden]) .color-picker-content`)].find((el) => el.checkVisibility()) ?? content;
			const selector = next === 'hex' ? HEX : next === 'shades' ? `${SHADE}.active` : 'button[data-testid^="color-"].active';
			[...shown.querySelectorAll<HTMLElement>(selector)].find((el) => el.checkVisibility())?.focus();
		});
		handled = true;
	} else if (found && event.shiftKey && /^Digit[1-5]$/.test(event.code) && Array.isArray(palette[found.colorName])) {
		section = 'shades';
		press(shadeButton(Number(event.code.slice(-1)) - 1));
		handled = true;
	} else if (HOTKEYS.includes(event.key) && !event.altKey) {
		const name = names[HOTKEYS.indexOf(event.key)];
		section = 'baseColors';
		if (name) press(base(name));
		handled = true;
	} else if (section === 'shades' && found?.shade != null) {
		const next = arrowStep(event.key, found.shade, COLORS_PER_ROW);
		if (next !== undefined) {
			press(shadeButton(next));
			handled = true;
		}
	} else if (section === 'baseColors' && found) {
		const next = arrowStep(event.key, names.indexOf(found.colorName), names.length);
		if (next !== undefined) {
			press(base(names[next]!));
			handled = true;
		}
	}
	sections.set(content, section);
	if (handled) {
		event.preventDefault();
		event.stopPropagation();
	}
	return handled;
}

/** The arrowhead the picker shows as chosen (its PanelComponent's getFormValue). */
function arrowheadValue(ed: Editor, start: boolean): string | null {
	const { e, state } = ed;
	return getFormValue(ed, (el) => (e.isLinearElement(el) && e.canHaveArrowheads(el.type) ? e.getArrowheadForPicker(start ? el.startArrowhead : el.endArrowhead) : start ? state.currentItemStartArrowhead : state.currentItemEndArrowhead), true, (s) => (s ? null : start ? state.currentItemStartArrowhead : state.currentItemEndArrowhead));
}

// IconPicker's PICKER_COLUMNS: its arrow keys move by rows of this many options, section by section.
const PICKER_COLUMNS = 4;

/**
 * IconPicker's handleKeyDown in the arrowhead picker: an option's key binding chooses it, Tab the next (Shift+Tab the previous),
 * the arrows move through the options (down and up by rows of the sections shown), Enter and Escape close the picker; every key
 * stops there. A choice focuses the chosen option (its ref's setTimeout).
 */
export function iconPickerKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	const picker = target.closest('.picker');
	const layer = picker?.closest<HTMLElement>(LAYER);
	const key = layer?.getAttribute('data-mm-layer');
	const trigger = key ? document.querySelector<HTMLElement>(`[data-mm-key="${CSS.escape(key)}"][aria-expanded="true"]`) : null;
	const position = trigger?.getAttribute('aria-label');
	if (!picker || !trigger || (position !== 'arrowhead_start' && position !== 'arrowhead_end')) return false;
	const options = arrowheadOptions(picker);
	const index = ARROWHEADS.indexOf(arrowheadValue(ed, position === 'arrowhead_start') as never);
	const choose = (i: number) => {
		const type = ARROWHEADS[i];
		if (type === undefined) return;
		runAction(ed, ed.properties.changeArrowhead!, { position: position === 'arrowhead_start' ? 'start' : 'end', type });
		arrowheadIcon(ed, position === 'arrowhead_start' ? 'start' : 'end');
		setTimeout(() => (picker.querySelectorAll<HTMLElement>('.picker-content .picker-option')[i] ?? options[i] as HTMLElement | undefined)?.focus());
	};
	const bound = options.findIndex((o) => o.getAttribute('aria-keyshortcuts') === event.key.toLowerCase());
	if (!(event.metaKey || event.altKey || event.ctrlKey) && bound >= 0) {
		choose(bound);
		event.preventDefault();
	} else if (event.key === 'Tab') {
		if (index >= 0) choose(event.shiftKey ? (options.length + index - 1) % options.length : (index + 1) % options.length);
	} else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
		if (index >= 0) choose(event.key === 'ArrowRight' ? (index + 1) % options.length : (options.length + index - 1) % options.length);
		event.preventDefault();
	} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
		// getNavigationRows: each shown section's options in rows of PICKER_COLUMNS (the hidden section once More options shows it).
		const rows = [...picker.querySelectorAll<HTMLElement>('.picker-content')].filter((c) => c.checkVisibility()).flatMap((content) => {
			const own = [...content.querySelectorAll('.picker-option')].map((o) => options.indexOf(o));
			return Array.from({ length: Math.ceil(own.length / PICKER_COLUMNS) }, (_, r) => own.slice(r * PICKER_COLUMNS, r * PICKER_COLUMNS + PICKER_COLUMNS));
		});
		const row = rows.findIndex((r) => r.includes(index));
		if (row >= 0) {
			const next = rows[(rows.length + row + (event.key === 'ArrowDown' ? 1 : -1)) % rows.length]!;
			choose(next[Math.min(rows[row]!.indexOf(index), next.length - 1)] ?? index);
		}
		event.preventDefault();
	} else if (event.key === 'Escape' || event.key === 'Enter') {
		event.preventDefault();
		trigger.setAttribute('aria-expanded', 'false');
		trigger.setAttribute('data-state', 'closed');
		const open = layerOf(picker);
		if (open) closeLayer(open);
	}
	event.stopPropagation();
	return true;
}
