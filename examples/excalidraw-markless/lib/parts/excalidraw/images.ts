// Image elements: App.tsx's insertImages (placeholders at the point, each initialized from its file and placed on a grid, selected,
// one undo step), initializeImage (the file's id, resized and read as a data URL, added to the app's files, its <img> in the image cache
// the renderer reads, its natural size), the image tool's file picker (onImageToolbarButtonClick) and addMissingFiles.
import { finalize } from './finalize.ts';
import { topLayerFrameAt } from './frames.ts';
import { setCursor } from './cursor.ts';
import { syncActionResult } from './menus.ts';
import { gridSize, setState, strokeWidth, type Editor, type El } from './state.ts';

/** BinaryFileData. */
export interface FileData {
	readonly mimeType: string;
	readonly id: string;
	readonly dataURL: string;
	readonly created: number;
	lastRetrieved?: number;
	version?: number;
}

/** App.addMissingFiles: files the app does not hold yet (an SVG's data URL normalized, its version bumped when that changed it). */
export function addMissingFiles(ed: Editor, files: Readonly<Record<string, FileData>> | readonly FileData[], replace = false): Record<string, FileData> {
	const { e } = ed;
	const next: Record<string, FileData> = replace ? {} : { ...ed.files };
	const added: Record<string, FileData> = {};
	for (const data of Array.isArray(files) ? files : Object.values(files)) {
		if (next[data.id]) continue;
		added[data.id] = data;
		next[data.id] = data;
		if (data.mimeType === e.MIME_TYPES.svg) {
			try {
				const restored = e.getDataURL_sync(e.normalizeSVG(e.dataURLToString(data.dataURL)), e.MIME_TYPES.svg);
				if (data.dataURL !== restored) {
					data.version = (data.version ?? 1) + 1;
					(data as { dataURL: string }).dataURL = restored;
				}
			} catch (error) {
				console.error(error);
			}
		}
	}
	ed.files = next;
	return added;
}

/** App.updateImageCache: the <img> of each file, created once; an image whose <img> fails is marked as errored. */
async function updateImageCache(ed: Editor, elements: readonly El[], files = ed.files): Promise<{ updatedFiles: Map<string, true>; erroredFiles: Map<string, true> }> {
	const { e } = ed;
	const { updatedFiles, erroredFiles } = await e.updateImageCache({ imageCache: ed.imageCache, fileIds: elements.map((element) => element.fileId), files, createImage: () => new Image() });
	if (erroredFiles.size) {
		ed.store.scheduleAction(e.CaptureUpdateAction.NEVER);
		ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().map((element: El) => (e.isInitializedImageElement(element) && erroredFiles.has(element.fileId) ? e.newElementWith(element, { status: 'error' }) : element)));
	}
	return { updatedFiles, erroredFiles };
}

/** App.addNewImagesToImageCache: the images not cached yet, drawn once their <img> is in. */
export async function addNewImagesToImageCache(ed: Editor, elements: readonly El[] = ed.e.getInitializedImageElements(ed.scene.getNonDeletedElements()), files = ed.files): Promise<void> {
	const uncached = elements.filter((element) => !element.isDeleted && !ed.imageCache.has(element.fileId));
	if (!uncached.length) return;
	const { updatedFiles } = await updateImageCache(ed, uncached, files);
	if (!updatedFiles.size) return;
	for (const element of uncached) if (updatedFiles.has(element.fileId)) ed.e.ShapeCache.delete(element);
	ed.scene.triggerUpdate();
	ed.repaint();
}

/** App.newImagePlaceholder: a 100 px square (at this zoom) centred on the point, in the frame under it. */
function newImagePlaceholder(ed: Editor, sceneX: number, sceneY: number): El {
	const { e, state } = ed;
	const [x, y] = e.getGridPoint(sceneX, sceneY, gridSize(ed, ed.lastPointerDown));
	const size = 100 / state.zoom.value;
	return e.newImageElement({
		type: 'image', strokeColor: state.currentItemStrokeColor, backgroundColor: state.currentItemBackgroundColor, fillStyle: state.currentItemFillStyle, strokeWidth: strokeWidth(ed, 'image'),
		strokeStyle: state.currentItemStrokeStyle, roughness: state.currentItemRoughness, roundness: null, opacity: state.currentItemOpacity, locked: false,
		frameId: topLayerFrameAt(ed, { x, y })?.id ?? null, x: x - size / 2, y: y - size / 2, width: size, height: size,
	});
}

/** App.getImageNaturalDimensions: the image's own size, at most half the canvas height (at this zoom), centred where the placeholder was. */
function naturalDimensions(ed: Editor, element: El, image: HTMLImageElement): Record<string, unknown> {
	const { state } = ed;
	const maxHeight = Math.min(Math.max(state.height - 120, 160), Math.floor(state.height * 0.5) / state.zoom.value);
	const height = Math.min(image.naturalHeight, maxHeight);
	const width = height * (image.naturalWidth / image.naturalHeight);
	return { x: element.x + element.width / 2 - width / 2, y: element.y + element.height / 2 - height / 2, width, height, crop: null };
}

/** App.getLatestInitializedImageElement: the placeholder as it now is (it may have changed meanwhile), with its file. */
const latest = (ed: Editor, placeholder: El, fileId: string): El => ed.e.newElementWith(ed.scene.getElement(placeholder.id) ?? placeholder, { fileId });

/** App.initializeImage: the placeholder made the file's image. */
async function initializeImage(ed: Editor, placeholder: El, file: File): Promise<El> {
	const { e } = ed;
	if (!e.isSupportedImageFile(file)) throw new Error(e.t('errors.unsupportedFileType'));
	const mimeType = file.type;
	setCursor(ed, 'wait');
	if (mimeType === e.MIME_TYPES.svg) {
		try {
			file = e.SVGStringToFile(e.normalizeSVG(await file.text()), file.name);
		} catch (error) {
			console.warn(error);
			throw new Error(e.t('errors.svgImageInsertError'));
		}
	}
	// The id is the file's digest, taken before any resizing so it stays portable.
	const fileId: string = await e.generateIdFromFile(file);
	if (!fileId) throw new Error(e.t('errors.imageInsertError'));
	if (!ed.files[fileId]?.dataURL) {
		const { maxWidthOrHeight, maxFileSizeBytes } = e.DEFAULT_IMAGE_OPTIONS;
		try {
			file = await e.resizeImageFile(file, { maxWidthOrHeight });
		} catch (error) {
			console.error('Error trying to resizing image file on insertion', error);
		}
		if (file.size > maxFileSizeBytes) throw new Error(e.t('errors.fileTooBig', { maxSize: `${Math.trunc(maxFileSizeBytes / 1024 / 1024)}MB` }));
	}
	const dataURL = ed.files[fileId]?.dataURL || (await e.getDataURL(file));
	try {
		let element = latest(ed, placeholder, fileId);
		addMissingFiles(ed, [{ mimeType, id: fileId, dataURL, created: Date.now(), lastRetrieved: Date.now() }]);
		if (!ed.imageCache.get(fileId)) {
			void addNewImagesToImageCache(ed);
			const { erroredFiles } = await updateImageCache(ed, [element]);
			if (erroredFiles.size) throw new Error('Image cache update resulted with an error.');
		}
		const image = await ed.imageCache.get(fileId)?.image;
		if (image && ed.state.newElement?.id !== element.id) {
			element = latest(ed, placeholder, fileId);
			Object.assign(element, naturalDimensions(ed, element, image));
		}
		return element;
	} catch (error) {
		console.error(error);
		throw new Error(e.t('errors.imageInsertError'));
	}
}

/** App.insertImages: placeholders first, then each image in its place on a grid, selected, as one undo step; then actionFinalize. */
export async function insertImages(ed: Editor, files: readonly File[], sceneX: number, sceneY: number): Promise<void> {
	const { e } = ed;
	const padding = 50 / ed.state.zoom.value;
	const placeholders: El[] = e.positionElementsOnGrid(files.map(() => newImagePlaceholder(ed, sceneX, sceneY)), sceneX, sceneY, padding);
	ed.host.insertNewElements(placeholders);
	ed.repaint();
	const initialized: El[] = await Promise.all(
		placeholders.map(async (placeholder, i) => {
			try {
				return await initializeImage(ed, placeholder, await e.normalizeFile(files[i]));
			} catch (error) {
				setState(ed, { errorMessage: (error as Error).message || e.t('errors.imageInsertError') });
				return e.newElementWith(placeholder, { isDeleted: true });
			}
		}),
	);
	const initializedMap = e.arrayToMap(initialized);
	const positioned: El[] = e.positionElementsOnGrid(initialized.filter((element) => !element.isDeleted), sceneX, sceneY, padding);
	const positionedMap = e.arrayToMap(positioned);
	const elements = ed.scene.getElementsIncludingDeleted().map((element: El) => positionedMap.get(element.id) ?? initializedMap.get(element.id) ?? element);
	syncActionResult(ed, { appState: { ...ed.state, selectedElementIds: e.makeNextSelectedElementIds(Object.fromEntries(positioned.map((element) => [element.id, true])), ed.state) }, elements, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY });
	finalize(ed);
	ed.toolChanged();
	ed.repaint();
}

/** App.onImageToolbarButtonClick: the picker for one or more images, inserted at the middle of the canvas; a cancel goes back to selection. */
export async function pickImages(ed: Editor): Promise<void> {
	const { e, state } = ed;
	const { x, y } = e.viewportCoordsToSceneCoords({ clientX: state.width / 2 + state.offsetLeft, clientY: state.height / 2 + state.offsetTop }, state);
	try {
		const files: File[] = await e.fileOpen({ description: 'Image', extensions: Object.keys(e.IMAGE_MIME_TYPES), multiple: true });
		await insertImages(ed, files, x, y);
	} catch (error) {
		if ((error as Error).name !== 'AbortError') console.error(error);
		else console.warn(error);
		setState(ed, { newElement: null, activeTool: e.updateActiveTool(ed.state, { type: ed.state.preferredSelectionTool.type }) });
		finalize(ed);
		ed.toolChanged();
		ed.repaint();
	}
}
