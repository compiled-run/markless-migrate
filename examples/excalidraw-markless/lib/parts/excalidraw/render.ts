// What App.tsx renders into its canvases each update: the static scene, the element being drawn (its own canvas upstream, composited onto the
// static one here, as the page's markup is Markless's), and the interactive layer (selection, handles).
import type { Editor } from './state.ts';

const sizeCanvas = (canvas: HTMLCanvasElement, width: number, height: number, scale: number) => {
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
	canvas.width = width * scale;
	canvas.height = height * scale;
};

/** Sizes the canvases to the container at the device pixel ratio, and the app state to the container (updateDOMRect). */
export function layout(ed: Editor): void {
	const { width, height, left, top } = ed.container.getBoundingClientRect();
	const scale = window.devicePixelRatio;
	for (const canvas of [ed.canvas, ed.interactive, ...(ed.newCanvas ? [ed.newCanvas] : [])]) sizeCanvas(canvas, width, height, scale);
	ed.state = { ...ed.state, width, height, offsetLeft: left, offsetTop: top };
}

const staticConfig = (ed: Editor, scale: number, renderGrid: boolean) => ({
	imageCache: new Map(),
	isExporting: false,
	scale,
	renderGrid,
	renderLinks: true,
	canvasBackgroundColor: ed.state.viewBackgroundColor,
	embedsValidationStatus: new Map(),
	elementsPendingErasure: ed.pendingErasure,
	pendingFlowchartNodes: null,
	theme: ed.state.theme,
	isFontBlocked: ed.host.fonts?.isFontBlocked,
});

/** NewElementCanvas's canvas, kept off the page: what it draws lands between the static scene and the interactive layer. */
function newElementCanvas(ed: Editor): HTMLCanvasElement {
	if (!ed.newCanvas) {
		const canvas = document.createElement('canvas');
		sizeCanvas(canvas, ed.state.width, ed.state.height, window.devicePixelRatio);
		ed.newCanvas = canvas;
	}
	return ed.newCanvas;
}

/** The canvases' CSS size, written again where the page's markup put back a size captured with a tool's state. */
function keepSize(ed: Editor): void {
	for (const canvas of [ed.canvas, ed.interactive]) {
		if (canvas.style.width !== `${ed.state.width}px`) canvas.style.width = `${ed.state.width}px`;
		if (canvas.style.height !== `${ed.state.height}px`) canvas.style.height = `${ed.state.height}px`;
	}
}

export function paint(ed: Editor): void {
	const { e, scene, state } = ed;
	const scale = window.devicePixelRatio;
	keepSize(ed);
	const selectedElements = scene.getSelectedElements(state);
	const { elementsMap, visibleElements, newElementCanvasElement } = ed.renderer.getRenderableElements({
		zoom: state.zoom,
		offsetLeft: state.offsetLeft,
		offsetTop: state.offsetTop,
		scrollX: state.scrollX,
		scrollY: state.scrollY,
		height: state.height,
		width: state.width,
		editingTextElement: state.editingTextElement,
		newElement: state.newElement,
		selectedElements,
		selectedElementsAreBeingDragged: state.selectedElementsAreBeingDragged,
		frameToHighlight: state.frameToHighlight,
	});
	ed.host.visibleElements = visibleElements;
	ed.host.hasRenderableElements = elementsMap.size > 0;
	const allElementsMap = scene.getNonDeletedElementsMap();
	e.renderStaticScene({ canvas: ed.canvas, rc: ed.rc, scale, elementsMap, allElementsMap, visibleElements, appState: state, renderConfig: staticConfig(ed, scale, state.gridModeEnabled === true) });
	if (newElementCanvasElement) {
		const canvas = newElementCanvas(ed);
		e.renderNewElementScene({ canvas, scale, newElement: newElementCanvasElement, elementsMap, allElementsMap, rc: ed.rc, renderConfig: staticConfig(ed, scale, false), appState: state });
		const context = ed.canvas.getContext('2d')!;
		context.save();
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.drawImage(canvas, 0, 0);
		context.restore();
	}
	e.renderInteractiveScene({
		app: ed.host,
		canvas: ed.interactive,
		elementsMap,
		visibleElements,
		selectedElements,
		allElementsMap,
		scale,
		appState: state,
		renderConfig: {
			remotePointerViewportCoords: new Map(),
			remotePointerButton: new Map(),
			remoteSelectedElementIds: new Map(),
			remotePointerUsernames: new Map(),
			remotePointerUserStates: new Map(),
			selectionColor: e.getSelectionColor(ed.container),
			renderScrollbars: false,
			lastViewportPosition: ed.host.lastViewportPosition,
		},
		editorInterface: ed.host.editorInterface,
		callback: () => ed.host.scheduleImageRefresh(),
		animationState: { bindingHighlight: undefined },
		deltaTime: 0,
	});
}
