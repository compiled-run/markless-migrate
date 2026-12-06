// actionAlign.tsx, actionDistribute.tsx and actionGroup.tsx without their React buttons: each perform and keyTest as upstream writes them,
// the panel's buttons read by their label, and what each button's `hidden` shows of its predicate.
import type { Action } from './menus.ts';
import type { AppState, Editor, El, Engine } from './state.ts';

const PANEL = '.selected-shape-actions';

/** actionAlign's alignActionsPredicate. */
export const alignActionsPredicate = (e: Engine, appState: AppState, app: El): boolean => {
	const selectedElements = app.scene.getSelectedElements(appState);
	return e.getSelectedElementsByGroup(selectedElements, app.scene.getNonDeletedElementsMap(), appState).length > 1 && !selectedElements.some((el: El) => e.isFrameLikeElement(el));
};

/** actionDistribute's enableActionGroup. */
const distributePredicate = (e: Engine, appState: AppState, app: El): boolean => {
	const selectedElements = app.scene.getSelectedElements(appState);
	return e.getSelectedElementsByGroup(selectedElements, app.scene.getNonDeletedElementsMap(), appState).length > 2 && !selectedElements.some((el: El) => e.isFrameLikeElement(el));
};

/** actionGroup's allElementsInSameGroup. */
function allElementsInSameGroup(e: Engine, elements: readonly El[], editingGroupId: string | null): boolean {
	if (elements.length >= 2) {
		const editingGroupIndex = editingGroupId ? elements[0].groupIds.indexOf(editingGroupId) : -1;
		const groupIds = editingGroupIndex > -1 ? elements[0].groupIds.slice(0, editingGroupIndex) : elements[0].groupIds;
		for (const groupId of groupIds) if (elements.every((element) => e.isElementInGroup(element, groupId))) return true;
	}
	return false;
}

/** actionGroup's enableActionGroup. */
export const groupPredicate = (e: Engine, appState: AppState, app: El): boolean => {
	const selectedElements = app.scene.getSelectedElements({ selectedElementIds: appState.selectedElementIds, includeBoundTextElement: false });
	return selectedElements.length >= 2 && !allElementsInSameGroup(e, selectedElements, appState.editingGroupId) && !e.frameAndChildrenSelectedTogether(selectedElements);
};

export const ungroupPredicate = (e: Engine, appState: AppState): boolean => e.getSelectedGroupIds(appState).length > 0;

export function arrangeActions(e: Engine): Readonly<Record<string, Action>> {
	const { CaptureUpdateAction, KEYS, CODES } = e;
	const cmd = (event: KeyboardEvent) => event[KEYS.CTRL_OR_CMD as 'metaKey'];
	const align = (elements: readonly El[], appState: AppState, app: El, alignment: { position: string; axis: string }) => {
		const updatedElementsMap = e.arrayToMap(e.alignElements(app.scene.getSelectedElements(appState), alignment, app.scene, appState, app.renderEnvironment));
		return e.updateFrameMembershipOfSelectedElements(elements.map((element) => updatedElementsMap.get(element.id) || element), appState, app);
	};
	const distribute = (elements: readonly El[], appState: AppState, app: El, distribution: { space: string; axis: string }) => {
		const updatedElementsMap = e.arrayToMap(e.distributeElements(app.scene.getSelectedElements(appState), app.scene.getNonDeletedElementsMap(), distribution, appState, app.scene, app.renderEnvironment));
		return e.updateFrameMembershipOfSelectedElements(elements.map((element) => updatedElementsMap.get(element.id) || element), appState, app);
	};
	const aligned = (name: string, position: string, axis: string, keyTest?: Action['keyTest']): Action => ({
		name,
		perform: (elements, appState, _value, app) => ({ appState, elements: align(elements, appState, app, { position, axis }), captureUpdate: CaptureUpdateAction.IMMEDIATELY }),
		...(keyTest ? { keyTest } : {}),
	});
	const distributed = (name: string, axis: string, code: string): Action => ({
		name,
		perform: (elements, appState, _value, app) => ({ appState, elements: distribute(elements, appState, app, { space: 'between', axis }), captureUpdate: CaptureUpdateAction.IMMEDIATELY }),
		keyTest: (event) => !cmd(event) && event.altKey && event.code === code,
	});
	const actions: Action[] = [
		aligned('alignTop', 'start', 'y', (event) => cmd(event) && event.shiftKey && event.key === KEYS.ARROW_UP),
		aligned('alignBottom', 'end', 'y', (event) => cmd(event) && event.shiftKey && event.key === KEYS.ARROW_DOWN),
		aligned('alignLeft', 'start', 'x', (event) => cmd(event) && event.shiftKey && event.key === KEYS.ARROW_LEFT),
		aligned('alignRight', 'end', 'x', (event) => cmd(event) && event.shiftKey && event.key === KEYS.ARROW_RIGHT),
		aligned('alignVerticallyCentered', 'center', 'y'),
		aligned('alignHorizontallyCentered', 'center', 'x'),
		distributed('distributeHorizontally', 'x', CODES.H),
		distributed('distributeVertically', 'y', CODES.V),
		{ name: 'group', perform: (elements, appState, _value, app) => group(e, elements, appState, app), keyTest: (event) => !event.shiftKey && cmd(event) && event.key === KEYS.G },
		{ name: 'ungroup', perform: (elements, appState, _value, app) => ungroup(e, elements, appState, app), keyTest: (event) => event.shiftKey && cmd(event) && event.key === KEYS.G.toUpperCase() },
	];
	return Object.fromEntries(actions.map((action) => [action.name, action]));
}

/** actionGroup's perform. */
function group(e: Engine, elements: readonly El[], appState: AppState, app: El) {
	const { CaptureUpdateAction } = e;
	if (!groupPredicate(e, appState, app)) return false;
	const selectedElements = e.getRootElements(app.scene.getSelectedElements({ selectedElementIds: appState.selectedElementIds, includeBoundTextElement: true }));
	if (selectedElements.length < 2) return { appState, elements, captureUpdate: CaptureUpdateAction.EVENTUALLY };
	const selectedGroupIds = e.getSelectedGroupIds(appState);
	if (selectedGroupIds.length === 1) {
		const elementIdsInGroup = new Set(e.getElementsInGroup(elements, selectedGroupIds[0]).map((element: El) => element.id));
		const combinedSet = new Set([...elementIdsInGroup, ...selectedElements.map((element: El) => element.id)]);
		if (combinedSet.size === elementIdsInGroup.size) return { appState, elements, captureUpdate: CaptureUpdateAction.EVENTUALLY };
	}
	let nextElements = [...elements];
	if (new Set(selectedElements.map((element: El) => element.frameId)).size > 1) {
		e.groupByFrameLikes(selectedElements).forEach((elementsInFrame: El[]) => e.removeElementsFromFrame(elementsInFrame, app.scene.getNonDeletedElementsMap()));
	}
	const newGroupId = e.randomId();
	const selectElementIds = e.arrayToMap(selectedElements);
	nextElements = nextElements.map((element) => (selectElementIds.get(element.id) ? e.newElementWith(element, { groupIds: e.addToGroup(element.groupIds, newGroupId, appState.editingGroupId) }) : element));
	const elementsInGroup = e.getElementsInGroup(nextElements, newGroupId);
	const lastGroupElementIndex = nextElements.lastIndexOf(elementsInGroup[elementsInGroup.length - 1]);
	const elementsAfterGroup = nextElements.slice(lastGroupElementIndex + 1);
	const elementsBeforeGroup = nextElements.slice(0, lastGroupElementIndex).filter((updatedElement) => !e.isElementInGroup(updatedElement, newGroupId));
	const reorderedElements = e.syncMovedIndices([...elementsBeforeGroup, ...elementsInGroup, ...elementsAfterGroup], e.arrayToMap(elementsInGroup));
	return {
		appState: { ...appState, ...e.selectGroup(newGroupId, { ...appState, selectedGroupIds: {} }, e.getNonDeletedElements(nextElements)) },
		elements: reorderedElements,
		captureUpdate: CaptureUpdateAction.IMMEDIATELY,
	};
}

/** actionUngroup's perform. */
function ungroup(e: Engine, elements: readonly El[], appState: AppState, app: El) {
	const { CaptureUpdateAction } = e;
	const groupIds = e.getSelectedGroupIds(appState);
	const elementsMap = e.arrayToMap(elements);
	if (groupIds.length === 0) return { appState, elements, captureUpdate: CaptureUpdateAction.EVENTUALLY };
	let nextElements = [...elements];
	const boundTextElementIds: string[] = [];
	nextElements = nextElements.map((element) => {
		if (e.isBoundToContainer(element)) boundTextElementIds.push(element.id);
		const nextGroupIds = e.removeFromSelectedGroups(element.groupIds, appState.selectedGroupIds);
		if (nextGroupIds.length === element.groupIds.length) return element;
		return e.newElementWith(element, { groupIds: nextGroupIds });
	});
	const updateAppState = e.selectGroupsForSelectedElements(appState, e.getNonDeletedElements(nextElements), appState, null);
	const selectedElements = app.scene.getSelectedElements(appState);
	const selectedElementFrameIds = new Set(selectedElements.filter((element: El) => element.frameId).map((element: El) => element.frameId));
	const targetFrames = e.getFrameLikeElements(elements).filter((frame: El) => selectedElementFrameIds.has(frame.id));
	for (const frame of targetFrames) if (frame) nextElements = e.replaceAllElementsInFrame(nextElements, e.getElementsInResizingFrame(nextElements, frame, appState, elementsMap), frame);
	updateAppState.selectedElementIds = Object.entries(updateAppState.selectedElementIds as Record<string, boolean>).reduce((acc: Record<string, true>, [id, selected]) => {
		if (selected && !boundTextElementIds.includes(id)) acc[id] = true;
		return acc;
	}, {});
	return { appState: { ...appState, ...updateAppState }, elements: nextElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY };
}

/** The panel's buttons for these actions, by aria-label (each PanelComponent's `t(label)`). */
const LABELS: Readonly<Record<string, string>> = {
	alignTop: 'labels.alignTop',
	alignBottom: 'labels.alignBottom',
	alignLeft: 'labels.alignLeft',
	alignRight: 'labels.alignRight',
	alignVerticallyCentered: 'labels.centerVertically',
	alignHorizontallyCentered: 'labels.centerHorizontally',
	distributeHorizontally: 'labels.distributeHorizontally',
	distributeVertically: 'labels.distributeVertically',
	group: 'labels.group',
	ungroup: 'labels.ungroup',
};

/** The action a panel button runs, by its label; undefined for any other button. */
export function arrangeForButton(ed: Editor, button: Element): Action | undefined {
	const label = button.getAttribute('aria-label');
	const name = Object.keys(LABELS).find((n) => ed.e.t(LABELS[n]) === label);
	return name ? ed.arrange[name] : undefined;
}

/** IconButton's `hidden` for each of these buttons: its predicate, with the ToolIcon and show/hide classes that follow it. */
export function showArrange(ed: Editor): void {
	const { e, state } = ed;
	const hidden: Record<string, boolean> = {};
	for (const name of Object.keys(LABELS)) {
		const predicate = name === 'group' ? groupPredicate(e, state, ed.host) : name === 'ungroup' ? ungroupPredicate(e, state) : name.startsWith('distribute') ? distributePredicate(e, state, ed.host) : alignActionsPredicate(e, state, ed.host);
		hidden[e.t(LABELS[name])] = !predicate;
	}
	for (const button of document.querySelectorAll<HTMLButtonElement>(`${PANEL} button.ToolIcon_type_button[aria-label]`)) {
		const off = hidden[button.getAttribute('aria-label')!];
		if (off === undefined) continue;
		button.hidden = off;
		button.classList.toggle('ToolIcon', !off);
		button.classList.toggle('ToolIcon_type_button--show', !off);
		button.classList.toggle('ToolIcon_type_button--hide', off);
	}
}
