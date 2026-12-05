// The engine's Store and History as App.tsx wires them: captures scheduled where the app schedules them, committed after every update
// (componentDidUpdate), recorded for undo; undo and redo applied as actionHistory's executeHistoryAction does.
import { syncActionResult } from './menus.ts';
import type { Editor } from './state.ts';

export function startHistory(ed: Editor): void {
	ed.store = new ed.e.Store(ed.host);
	ed.history = new ed.e.History(ed.store);
	ed.store.onDurableIncrementEmitter.on((increment: { delta: unknown }) => ed.history.record(increment.delta));
	ed.history.onHistoryChangedEmitter.on(() => ed.toolChanged());
}

export const capture = (ed: Editor): void => ed.store.scheduleCapture();

export const commit = (ed: Editor): void => ed.store.commit(ed.scene.getElementsMapIncludingDeleted(), ed.state);

/** actionUndo and actionRedo (executeHistoryAction), their result taken as syncActionResult takes it: unless something is being drawn,
 * dragged or typed, the step's elements and state; either way the context menu closes. */
export function travel(ed: Editor, direction: 'undo' | 'redo'): void {
	const { state, e } = ed;
	const busy = state.multiElement || state.resizingElement || state.editingTextElement || state.newElement || state.selectedElementsAreBeingDragged || state.selectionElement || ed.host.flowchart?.isCreatingChart;
	const result = busy ? undefined : ed.history[direction](e.arrayToMap(ed.scene.getElementsIncludingDeleted()), state, undefined);
	if (!result) {
		syncActionResult(ed, { captureUpdate: e.CaptureUpdateAction.EVENTUALLY });
		return;
	}
	const [elements, next] = result;
	syncActionResult(ed, { elements: e.orderByFractionalIndex(Array.from(elements.values())), appState: next, captureUpdate: e.CaptureUpdateAction.NEVER });
}
