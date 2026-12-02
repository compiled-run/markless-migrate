// The engine's Store and History as App.tsx wires them: captures scheduled where the app schedules them, committed after every update
// (componentDidUpdate), recorded for undo; undo and redo applied as actionHistory's executeHistoryAction does.
import { setState, type Editor } from './state.ts';

export function startHistory(ed: Editor): void {
	ed.store = new ed.e.Store(ed.host);
	ed.history = new ed.e.History(ed.store);
	ed.store.onDurableIncrementEmitter.on((increment: { delta: unknown }) => ed.history.record(increment.delta));
	ed.history.onHistoryChangedEmitter.on(() => ed.toolChanged());
}

export const capture = (ed: Editor): void => ed.store.scheduleCapture();

export const commit = (ed: Editor): void => ed.store.commit(ed.scene.getElementsMapIncludingDeleted(), ed.state);

/** Undo or redo, unless something is being drawn, dragged or typed. */
export function travel(ed: Editor, direction: 'undo' | 'redo'): void {
	const { state, e } = ed;
	if (state.multiElement || state.resizingElement || state.editingTextElement || state.newElement || state.selectedElementsAreBeingDragged || state.selectionElement) return;
	const result = ed.history[direction](e.arrayToMap(ed.scene.getElementsIncludingDeleted()), state, undefined);
	if (!result) return;
	const [elements, next] = result;
	ed.scene.replaceAllElements(e.orderByFractionalIndex(Array.from(elements.values())));
	setState(ed, next);
	ed.store.scheduleAction(e.CaptureUpdateAction.NEVER);
	ed.toolChanged();
	ed.repaint();
}
