// Excalidraw's editor on its own React-free engine: the controller App.tsx is (tools, pointer drawing, app state), calling the
// engine's Scene, newElement, dragNewElement and renderStaticScene unchanged. The engine is a module the site loads on mount.
import type { Part } from '../index.ts';

type AppState = Record<string, unknown> & {
	readonly zoom: { readonly value: number };
	readonly scrollX: number;
	readonly scrollY: number;
	readonly offsetLeft: number;
	readonly offsetTop: number;
	readonly width: number;
	readonly height: number;
	readonly currentItemRoundness: string;
	readonly currentItemStrokeWidthKey: string;
	readonly activeTool: Record<string, unknown>;
	readonly selectedElementIds: Readonly<Record<string, true>>;
};

/** An element as the engine makes it: the controller reads only these. */
export interface DrawnElement {
	readonly id: string;
	readonly type: string;
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

export interface EngineScene {
	insertElement(element: DrawnElement): void;
	mutateElement(element: DrawnElement, updates: object, options: { informMutation: boolean; isDragging: boolean }): unknown;
	replaceAllElements(elements: readonly DrawnElement[]): void;
	getElementsIncludingDeleted(): readonly DrawnElement[];
	getNonDeletedElementsMap(): unknown;
}

/** The names the controller uses from Excalidraw's packages (element, common, the editor's appState, renderer and scene). */
export interface Engine {
	readonly getDefaultAppState: () => object;
	readonly Scene: new () => EngineScene;
	readonly Renderer: new (scene: EngineScene) => { getRenderableElements(options: object): { readonly elementsMap: unknown; readonly visibleElements: readonly unknown[] } };
	readonly renderStaticScene: (config: object, throttle?: boolean) => void;
	readonly rough: { canvas(canvas: HTMLCanvasElement): unknown };
	readonly newElement: (options: object) => DrawnElement;
	readonly dragNewElement: (options: object) => void;
	readonly getNormalizedDimensions: (element: DrawnElement) => object;
	readonly isInvisiblySmallElement: (element: DrawnElement) => boolean;
	readonly isUsingAdaptiveRadius: (type: string) => boolean;
	readonly getStrokeWidthByKey: (type: string, key: string) => number;
	readonly viewportCoordsToSceneCoords: (event: { clientX: number; clientY: number }, state: AppState) => { x: number; y: number };
	readonly getGridPoint: (x: number, y: number, gridSize: number | null) => readonly [number, number];
	readonly shouldMaintainAspectRatio: (event: MouseEvent) => boolean;
	readonly shouldResizeFromCenter: (event: MouseEvent) => boolean;
	readonly ROUNDNESS: { readonly ADAPTIVE_RADIUS: number; readonly PROPORTIONAL_RADIUS: number };
}

/** The toolbar's tools this controller draws with, and the keys Tools.tsx gives them. */
export const TOOLS: Readonly<Record<string, { readonly letter: string; readonly numeric: string; readonly draws: boolean }>> = {
	selection: { letter: 'v', numeric: '1', draws: false },
	rectangle: { letter: 'r', numeric: '2', draws: true },
};

/** The tool a key chooses, as findShapeByKey reads it (CapsLock-insensitive, no modifiers). */
export function toolForKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | undefined {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return undefined;
	const key = event.key.toLowerCase();
	return Object.keys(TOOLS).find((type) => TOOLS[type]!.letter === key || TOOLS[type]!.numeric === key);
}

interface Drawing {
	readonly element: DrawnElement;
	readonly origin: { readonly x: number; readonly y: number };
	last: { x: number; y: number };
}

export interface Editor {
	readonly container: HTMLElement;
	readonly canvas: HTMLCanvasElement;
	readonly interactive: HTMLCanvasElement;
	tool: string;
	engine?: Engine;
	scene?: EngineScene;
	renderer?: InstanceType<Engine['Renderer']>;
	rc?: unknown;
	state?: AppState;
	drawing?: Drawing;
	frame?: number;
}

/** The element a pointer down with a drawing tool starts, as createGenericElementOnPointerDown makes it (no grid, no frame). */
export function begin(editor: Editor, event: { clientX: number; clientY: number }): Drawing | undefined {
	const { engine: e, scene, state } = editor;
	if (!e || !scene || !state || !TOOLS[editor.tool]?.draws) return undefined;
	const origin = e.viewportCoordsToSceneCoords(event, state);
	const [x, y] = e.getGridPoint(origin.x, origin.y, null);
	const type = editor.tool;
	const element = e.newElement({
		type,
		x,
		y,
		strokeColor: state.currentItemStrokeColor,
		backgroundColor: state.currentItemBackgroundColor,
		fillStyle: state.currentItemFillStyle,
		strokeWidth: e.getStrokeWidthByKey(type, state.currentItemStrokeWidthKey),
		strokeStyle: state.currentItemStrokeStyle,
		roughness: state.currentItemRoughness,
		opacity: state.currentItemOpacity,
		roundness: state.currentItemRoundness === 'round' ? { type: e.isUsingAdaptiveRadius(type) ? e.ROUNDNESS.ADAPTIVE_RADIUS : e.ROUNDNESS.PROPORTIONAL_RADIUS } : null,
		locked: false,
		frameId: null,
	});
	scene.insertElement(element);
	editor.state = { ...state, newElement: element, multiElement: null };
	return (editor.drawing = { element, origin: { x, y }, last: { x, y } });
}

/** Sizes the element being drawn to the pointer, as maybeDragNewGenericElement does. */
export function drag(editor: Editor, event: MouseEvent): void {
	const { engine: e, scene, state, drawing } = editor;
	if (!e || !scene || !state || !drawing) return;
	const pointer = e.viewportCoordsToSceneCoords(event, state);
	drawing.last = pointer;
	const [x, y] = e.getGridPoint(pointer.x, pointer.y, null);
	e.dragNewElement({
		newElement: drawing.element,
		elementType: editor.tool,
		originX: drawing.origin.x,
		originY: drawing.origin.y,
		x,
		y,
		width: Math.abs(drawing.origin.x - x),
		height: Math.abs(drawing.origin.y - y),
		shouldMaintainAspectRatio: e.shouldMaintainAspectRatio(event),
		shouldResizeFromCenter: e.shouldResizeFromCenter(event),
		zoom: state.zoom.value,
		scene,
		widthAspectRatio: null,
		originOffset: null,
		informMutation: false,
	});
}

/** Ends the drawing as onPointerUpFromPointerDownHandler does: a too small element is dropped, the rest normalized and selected, and the tool goes back to selection. */
export function end(editor: Editor): void {
	const { engine: e, scene, state, drawing } = editor;
	editor.drawing = undefined;
	if (!e || !scene || !state || !drawing) return;
	const { element } = drawing;
	if (e.isInvisiblySmallElement(element)) {
		scene.replaceAllElements(scene.getElementsIncludingDeleted().filter((el) => el.id !== element.id));
		editor.state = { ...state, newElement: null };
		return;
	}
	scene.mutateElement(element, e.getNormalizedDimensions(element), { informMutation: false, isDragging: false });
	editor.state = { ...state, newElement: null, selectedElementIds: { [element.id]: true } };
	choose(editor, 'selection');
}

/** Sets the active tool and the toolbar's look of it (the chosen button is pressed), and the canvas cursor as setCursorForShape does. */
export function choose(editor: Editor, tool: string): void {
	editor.tool = tool;
	if (editor.state) editor.state = { ...editor.state, activeTool: { ...editor.state.activeTool, type: tool } };
	for (const button of editor.container.querySelectorAll('button[data-testid^="toolbar-"][aria-pressed]')) {
		const on = button.getAttribute('data-testid') === `toolbar-${tool}`;
		button.setAttribute('aria-pressed', String(on));
		button.classList.toggle('ToolIcon--checked', on);
	}
	editor.interactive.style.cursor = TOOLS[tool]?.draws ? 'crosshair' : '';
}

const editors = new Map<HTMLElement, Editor>();
const CONTAINER = '.excalidraw-container';
const STATIC = 'canvas.excalidraw__canvas.static';
const INTERACTIVE = 'canvas.excalidraw__canvas.interactive';

/** Sizes both canvases to the container at the device pixel ratio (StaticCanvas, InteractiveCanvas), and the app state to the container (updateDOMRect). */
function layout(editor: Editor): void {
	const { width, height, left, top } = editor.container.getBoundingClientRect();
	const scale = window.devicePixelRatio;
	for (const canvas of [editor.canvas, editor.interactive]) {
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;
		canvas.width = width * scale;
		canvas.height = height * scale;
	}
	if (editor.state) editor.state = { ...editor.state, width, height, offsetLeft: left, offsetTop: top };
}

function paint(editor: Editor): void {
	const { engine: e, scene, renderer, state } = editor;
	if (!e || !scene || !renderer || !state) return;
	const scale = window.devicePixelRatio;
	const { elementsMap, visibleElements } = renderer.getRenderableElements({ zoom: state.zoom, offsetLeft: state.offsetLeft, offsetTop: state.offsetTop, scrollX: state.scrollX, scrollY: state.scrollY, height: state.height, width: state.width, editingTextElement: null, newElement: null, selectedElements: [], selectedElementsAreBeingDragged: false, frameToHighlight: null });
	e.renderStaticScene({
		canvas: editor.canvas,
		rc: editor.rc,
		scale,
		elementsMap,
		allElementsMap: scene.getNonDeletedElementsMap(),
		visibleElements,
		appState: state,
		renderConfig: { imageCache: new Map(), isExporting: false, scale, renderGrid: false, renderLinks: true, canvasBackgroundColor: state.viewBackgroundColor, embedsValidationStatus: new Map(), elementsPendingErasure: new Set(), pendingFlowchartNodes: null, theme: state.theme },
	});
}

function schedule(editor: Editor): void {
	editor.frame ??= requestAnimationFrame(() => {
		editor.frame = undefined;
		paint(editor);
	});
}

async function start(editor: Editor, load: () => Promise<Engine>): Promise<void> {
	const engine = await load();
	const scene = new engine.Scene();
	editor.engine = engine;
	editor.scene = scene;
	editor.renderer = new engine.Renderer(scene);
	editor.rc = engine.rough.canvas(editor.canvas);
	editor.state = { ...(engine.getDefaultAppState() as AppState) };
	layout(editor);
	choose(editor, editor.tool);
	new ResizeObserver(() => {
		layout(editor);
		paint(editor);
	}).observe(editor.container);
	paint(editor);
}

function editorOf(target: Element): Editor | undefined {
	const container = target.closest<HTMLElement>(CONTAINER);
	return container ? editors.get(container) : undefined;
}

const isEditable = (t: Element) => (t instanceof HTMLElement && t.isContentEditable) || t.matches('input, textarea, select');

/** The editor's part: `load` imports the engine module, so the engine is fetched only when a page shows the canvas. */
export function editor(load: () => Promise<Engine>): Part {
	return {
		mount(el) {
			const container = el.closest<HTMLElement>(CONTAINER);
			if (!container || editors.has(container)) return;
			const canvas = container.querySelector<HTMLCanvasElement>(STATIC);
			const interactive = container.querySelector<HTMLCanvasElement>(INTERACTIVE);
			if (!canvas || !interactive) return;
			const pressed = container.querySelector('button[data-testid^="toolbar-"][aria-pressed="true"]')?.getAttribute('data-testid')?.slice('toolbar-'.length);
			const made: Editor = { container, canvas, interactive, tool: pressed && TOOLS[pressed] ? pressed : 'selection' };
			editors.set(container, made);
			void start(made, load);
		},
		click(target) {
			const button = target.closest('button[data-testid^="toolbar-"]');
			const tool = button?.getAttribute('data-testid')?.slice('toolbar-'.length);
			const ed = button && editorOf(button);
			if (!ed || !tool || !TOOLS[tool]) return false;
			choose(ed, tool);
			return true;
		},
		shortcut(target, event) {
			if (event.defaultPrevented || isEditable(target)) return;
			const tool = toolForKey(event);
			const ed = editorOf(target) ?? editors.values().next().value;
			if (!ed || !tool) return;
			choose(ed, tool);
		},
		pointerdown(target, event) {
			if (!target.matches(INTERACTIVE) || event.button !== 0) return false;
			const ed = editorOf(target);
			if (!ed || !begin(ed, event)) return false;
			schedule(ed);
			const move = (e: PointerEvent) => {
				drag(ed, e);
				schedule(ed);
			};
			const up = () => {
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', up);
				end(ed);
				schedule(ed);
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up);
			return true;
		},
	};
}
