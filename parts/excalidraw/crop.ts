// The image crop editor: App.tsx's startImageCropping and finishImageCropping (each a capture), Enter to start it on a lone selected image
// and Enter or Escape to end it, a double-click on an image to start it (on one of its handles in the editor, the side uncropped instead,
// AppSelectionTool.maybeUncropSides), and the handles cropping the image (maybeHandleCrop, without snapping). Moving the image inside its
// crop by dragging it is not ported.
import { setState, type Editor, type El, type Press } from './state.ts';

/** startImageCropping. */
export function startImageCropping(ed: Editor, image: El): void {
	ed.store.scheduleCapture();
	setState(ed, { croppingElementId: image.id });
	ed.repaint();
}

/** finishImageCropping. */
export function finishImageCropping(ed: Editor): void {
	if (!ed.state.croppingElementId) return;
	ed.store.scheduleCapture();
	setState(ed, { croppingElementId: null });
	ed.repaint();
}

/** App.onKeyDown outside inputs: Enter or Escape ends the crop editor; Enter on a lone selected image starts it. */
export function cropKey(ed: Editor, event: KeyboardEvent): boolean {
	const { e, state } = ed;
	if ((event.key === e.KEYS.ESCAPE || event.key === e.KEYS.ENTER) && state.croppingElementId) {
		finishImageCropping(ed);
		return true;
	}
	const selected = e.getSelectedElements(ed.scene.getNonDeletedElementsMap(), state);
	if (selected.length === 1 && e.isImageElement(selected[0]) && event.key === e.KEYS.ENTER) {
		startImageCropping(ed, selected[0]);
		return true;
	}
	return false;
}

/** handleCanvasDoubleClick on a lone selected image: a handle's side uncropped in the editor, else the editor started. */
export function cropDoubleClick(ed: Editor, sceneX: number, sceneY: number, altKey: boolean, handleAt: (elements: El[], x: number, y: number) => { transformHandleType: string } | null): boolean {
	const { e, state } = ed;
	const selected = ed.scene.getSelectedElements(state);
	if (selected.length !== 1 || !e.isImageElement(selected[0])) return false;
	const image = selected[0];
	const handle = image.id === state.croppingElementId ? handleAt([image], sceneX, sceneY)?.transformHandleType : undefined;
	if (!handle || handle === 'rotation') {
		startImageCropping(ed, image);
		return true;
	}
	const updates = e.uncropElementSides(image, ed.scene.getNonDeletedElementsMap(), handle, altKey);
	if (updates) {
		ed.store.scheduleCapture();
		ed.scene.mutateElement(image, updates);
		e.updateBoundElements(image, ed.scene, { renderEnvironment: ed.host.renderEnvironment });
	}
	ed.repaint();
	return true;
}

/** maybeHandleCrop: in the editor, a handle crops the image from where it was when the press began. */
export function crop(ed: Editor, press: Press, event: PointerEvent, gridSize: number | null): boolean {
	const { e, state } = ed;
	if (!state.croppingElementId) return false;
	const type = press.resize.handleType;
	const [x, y] = e.getGridPoint(press.lastCoords.x - press.resize.offset.x, press.lastCoords.y - press.resize.offset.y, gridSize);
	const element = ed.scene.getNonDeletedElementsMap().get(state.croppingElementId);
	if (!type || type === 'rotation' || !element || !e.isImageElement(element)) return false;
	const start = press.originalElements.get(element.id);
	const image = e.isInitializedImageElement(element) && ed.imageCache.get(element.fileId)?.image;
	if (start && e.isImageElement(start) && image && !(image instanceof Promise)) {
		ed.scene.mutateElement(element, e.cropElement(start, ed.scene.getNonDeletedElementsMap(), type, image.naturalWidth, image.naturalHeight, x, y, { shouldMaintainAspectRatio: e.shouldMaintainAspectRatio(event), shouldResizeFromCenter: e.shouldResizeFromCenter(event) }));
		e.updateBoundElements(element, ed.scene, { renderEnvironment: ed.host.renderEnvironment });
		setState(ed, { isCropping: true });
	}
	return true;
}
