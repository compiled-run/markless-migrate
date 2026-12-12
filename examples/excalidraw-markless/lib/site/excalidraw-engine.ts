// Excalidraw's own engine at the pinned commit (vendor/excalidraw, copied by deploy/excalidraw/vendor-engine.ts): the names the editor part calls.
import LanguageDetector from 'i18next-browser-languagedetector';
export {
	Scene, LinearElementEditor, newElement, newLinearElement, newArrowElement, newFreeDrawElement, newTextElement, newElementWith, dragNewElement,
	getNormalizedDimensions, isInvisiblySmallElement, isUsingAdaptiveRadius, isLinearElement, isTextElement, isBindingElement, isElbowArrow, isLineElement, isFreeDrawElement,
	hitElementItself, hitElementBoundingBox, hitElementBoundingBoxOnly, hasBoundingBox, getElementWithTransformHandleType, getTransformHandleTypeFromCoords,
	getResizeOffsetXY, getResizeArrowDirection, transformElements, dragSelectedElements, getDragOffsetXY, getCommonBounds, getElementsWithinSelection,
	getSelectedElements, isSomeElementSelected, makeNextSelectedElementIds, deepCopyElement, getCursorForResizingElement, bindOrUnbindBindingElement,
	refreshTextDimensions, getMinTextElementWidth, getLineHeightInPx, isPathALoop, isValidPolygon, orderByFractionalIndex,
	getNonDeletedElements, isArrowElement, isTextBindableContainer, isFlowchartNodeElement,
	isStickyNoteElement, normalizeStickyNote, syncStickyNoteInk, hasStrokeColor, hasFillStyle, hasBackground, syncInvalidIndices, wrapText, getTextAnchorRatios, newFrameElement, getElementsInNewFrame, addElementsToFrame, getFrameLikeTitle, isElementInViewport, isFrameClippable, isCursorInFrame, getHoveredElementForBinding, getSnapOutlineMidPoint, isPointInElement, isBindingEnabled, isBindingElementType, getColorUpdate, getColorTargetElement, canBecomePolygon, toggleLinePolygonState,
	getBaseFontSize, getBaseFontSizeUpdate, getBoundTextElement, redrawTextBoundingBox, updateBoundElements, getTargetElements,
	updateElbowArrowPoints, calculateFixedPointForElbowArrowBinding, bindBindingElement, getUncroppedWidthAndHeight, convertToShape, convertToShapeHandlePointerMoveFromPointerDown, updateBoundPoint,
	moveOneLeft, moveOneRight, moveAllLeft, moveAllRight, duplicateElements, syncMovedIndices, showSelectedShapeActions,
	alignElements, distributeElements, updateFrameMembershipOfSelectedElements, getSelectedElementsByGroup, isFrameLikeElement, getRootElements, getSelectedGroupIds,
	getElementsInGroup, addToGroup, selectGroup, isElementInGroup, frameAndChildrenSelectedTogether, groupByFrameLikes, removeElementsFromFrame, removeFromSelectedGroups,
	isBoundToContainer, getFrameLikeElements, replaceAllElementsInFrame, getElementsInResizingFrame, excludeElementsInFramesFromSelection, getElementAbsoluteCoords, getContainingFrame, mutateElement, isInitializedImageElement,
	hasBoundTextElement, getContainerCenter, isValidTextContainer, isOpaqueForBinding, getApproxMinLineWidth, getApproxMinLineHeight, DEFAULT_BOUND_TEXT_LABEL_POSITION, getElementBounds,
	getContainerElement, fixBindingsAfterDeletion, getBoundTextMaxHeight, updateOriginalContainerCache, originalContainerCache, computeContainerDimensionForBoundText,
	computeBoundTextPosition, getTextElementAngle, normalizeText, getBoundTextElementId, bumpVersion, getSelectedGroupIdForElement,
	updateElbowArrowRoute, canHaveArrowheads, getArrowheadForPicker, measureText, isElementCompletelyInViewport,
	newStickyNoteElement, getStickyNoteLayout, getStickyNoteMinSize,
	handleFocusPointPointerDown, handleFocusPointDrag, handleFocusPointPointerUp, handleFocusPointHover, isSimpleArrow,
	advanceDuplicatedListMarkers, applyListMarkerAdvances, isBindableElement,
	getFrameArrowIdsToReattach, isBoundToElementNotIn, moveFrameArrows, removeArrowsWithoutEndInFrame, bindOrUnbindBindingElements, calculateFixedPointForNonElbowArrowBinding,
} from '@excalidraw/element';
export { Store, History, CaptureUpdateAction } from '@excalidraw/history';
export {
	ROUNDNESS, ARROW_TYPE, CURSOR_TYPE, DEFAULT_STROKE_STREAMLINE, DEFAULT_STROKE_STREAMLINE_PRECISE, DEFAULT_COLLISION_THRESHOLD, DRAGGING_THRESHOLD, MINIMUM_ARROW_SIZE,
	TEXT_AUTOWRAP_THRESHOLD, LINE_CONFIRM_THRESHOLD, DEFAULT_TRANSFORM_HANDLE_SPACING, getGridPoint, getStrokeWidthByKey, shouldMaintainAspectRatio, shouldResizeFromCenter,
	shouldRotateWithDiscreteAngle, viewportCoordsToSceneCoords, sceneCoordsToViewportCoords, throttleRAF, createUserAgentDescriptor, getLineHeight, getFontString, arrayToMap, isShallowEqual, KEYS,
	debounce, DEFAULT_SIDEBAR, CANVAS_SEARCH_TAB, LIBRARY_SIDEBAR_TAB, THEME, MIME_TYPES, CODES, ZOOM_STEP, getDateTime,
	isTransparent, isColorDark, applyDarkModeFilter, COLOR_OUTLINE_CONTRAST_THRESHOLD, STROKE_WIDTH_KEYS, FONT_SIZES, DEFAULT_FONT_SIZE, randomInteger, reduceToCommonValue, invariant,
	isDarwin, DEFAULT_GRID_SIZE, normalizeInputColor, randomId, isWritableElement, normalizeLink, EXPORT_DATA_TYPES,
	TEXT_TO_CENTER_SNAP_THRESHOLD, VERTICAL_ALIGN, DEFAULT_VERTICAL_ALIGN, TEXT_VIEWPORT_PADDING, TEXT_MAX_WRAP_WIDTH, TEXT_MAX_WRAP_WIDTH_ZOOMED_OUT,
	DEFAULT_ELEMENT_STROKE_COLOR_INDEX, DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX, getFormFactor, loadDesktopUIModePreference, MQ_RIGHT_SIDEBAR_MIN_WIDTH,
	FONT_FAMILY, DEFAULT_FONT_FAMILY, isFontMetadataAvailable, getFontFamilyString, IMAGE_RENDER_TIMEOUT, TOUCH_CTX_MENU_TIMEOUT, TAP_TWICE_TIMEOUT, FRAME_STYLE,
	DEFAULT_STICKY_NOTE_SIZE, isInteractive,
	ELEMENT_TRANSLATE_AMOUNT, ELEMENT_SHIFT_TRANSLATE_AMOUNT, DEFAULT_EXPORT_PADDING,
} from '@excalidraw/common';
export { default as throttle } from 'lodash.throttle';
export { default as lodashDebounce } from 'lodash.debounce';
export { pointFrom, pointDistance, pointRotateRads, vector, vectorFromPoint, vectorNormalize, vectorSubtract, vectorDot } from '@excalidraw/math';
export { getDefaultAppState, updateActiveTool, clearAppStateForLocalStorage, resolveInputDevice, DEFAULT_IMAGE_OPTIONS } from '../../vendor/excalidraw/packages/excalidraw/appState.ts';
export { restoreElements, restoreAppState } from '../../vendor/excalidraw/packages/excalidraw/data/restore.ts';
export { getViewportForZoomWithScrollConstraints, zoomToFitBounds, constrainScrollState, getScrollToContentState, scrollBoundsIntoView } from '../../vendor/excalidraw/packages/excalidraw/viewport.ts';
export { getNormalizedZoom } from '../../vendor/excalidraw/packages/excalidraw/scene/normalize.ts';
export { AppViewport } from '../../vendor/excalidraw/packages/excalidraw/components/App.viewport.ts';
export { AppWheel } from '../../vendor/excalidraw/packages/excalidraw/components/App.wheel.ts';
export { exportScene, getExportConfigFromAppState } from '../../vendor/excalidraw/packages/excalidraw/scene/export.ts';
export { prepareElementsForExport, exportCanvas } from '../../vendor/excalidraw/packages/excalidraw/data/index.ts';
export { saveAsJSON, loadFromJSON } from '../../vendor/excalidraw/packages/excalidraw/data/json.ts';
export { loadSceneOrLibraryFromBlob, normalizeFile } from '../../vendor/excalidraw/packages/excalidraw/data/blob.ts';
export { isImageFileHandle } from '../../vendor/excalidraw/packages/excalidraw/data/blob.ts';
export { AppArrowText } from '../../vendor/excalidraw/packages/excalidraw/components/App.arrowText.ts';
export { t, setLanguage, getLanguage, languages, defaultLang } from '../../vendor/excalidraw/packages/excalidraw/i18n.ts';
export { default as enLangData } from '../../vendor/excalidraw/packages/excalidraw/locales/en.json';
export { default as languageKeys } from './excalidraw-language-keys.json';
export { getShortcutKey } from '../../vendor/excalidraw/packages/excalidraw/shortcut.ts';
export { getColorNameAndShadeFromColor } from '../../vendor/excalidraw/packages/excalidraw/components/ColorPicker/colorPickerUtils.ts';
export { getShortcutFromShortcutName } from '../../vendor/excalidraw/packages/excalidraw/actions/shortcuts.ts';
export { STORAGE_KEYS, SAVE_TO_LOCAL_STORAGE_TIMEOUT, SYNC_BROWSER_TABS_TIMEOUT } from '../../vendor/excalidraw/excalidraw-app/app_constants.ts';
export { updateBrowserStateVersion, isBrowserStorageStateNewer } from '../../vendor/excalidraw/excalidraw-app/data/tabSync.ts';
export { renderStaticScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/staticScene.ts';
export { renderInteractiveScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/interactiveScene.ts';
export { renderNewElementScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/renderNewElementScene.ts';
export { getSelectionColor } from '../../vendor/excalidraw/packages/excalidraw/renderer/helpers.ts';
export { Renderer } from '../../vendor/excalidraw/packages/excalidraw/scene/Renderer.ts';
export { EraserTrail } from '../../vendor/excalidraw/packages/excalidraw/eraser/index.ts';
export { AppFonts } from '../../vendor/excalidraw/packages/excalidraw/components/App.fonts.ts';
export { default as rough } from 'roughjs/bin/rough';
export { AppStateObserver } from '../../vendor/excalidraw/packages/excalidraw/components/AppStateObserver.ts';
export { MinimapController } from '../../vendor/excalidraw/packages/excalidraw/components/Minimap/minimap-controller.chunk.ts';
export { actionToggleGridMode } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleGridMode.tsx';
export { actionToggleObjectsSnapMode } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleObjectsSnapMode.tsx';
export { actionToggleArrowBinding } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleArrowBinding.tsx';
export { actionToggleMidpointSnapping } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleMidpointSnapping.tsx';
export { actionToggleShowHints } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleShowHints.tsx';
export { resolveColorTarget, getColorTargetAppStateUpdates } from '../../vendor/excalidraw/packages/excalidraw/actions/colorTargets.ts';
export { getSelectionStateForElements, selectGroupsForSelectedElements } from '../../vendor/excalidraw/packages/excalidraw/components/App.selection.ts';
export { actionToggleZenMode } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleZenMode.tsx';
export { actionToggleViewMode } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleViewMode.tsx';
export { actionToggleStats } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleStats.tsx';
export { actionFlipHorizontal, actionFlipVertical } from '../../vendor/excalidraw/packages/excalidraw/actions/actionFlip.ts';
export { actionSelectAll } from '../../vendor/excalidraw/packages/excalidraw/actions/actionSelectAll.ts';
export { actionCopyStyles, actionPasteStyles } from '../../vendor/excalidraw/packages/excalidraw/actions/actionStyles.ts';
export { actionToggleElementLock, actionUnlockAllElements } from '../../vendor/excalidraw/packages/excalidraw/actions/actionElementLock.ts';
export { AppWrap } from '../../vendor/excalidraw/packages/excalidraw/components/App.wrap.ts';
export { LassoTrail } from '../../vendor/excalidraw/packages/excalidraw/lasso/index.ts';
export { DrawShapeTrail } from '../../vendor/excalidraw/packages/excalidraw/drawShapeTrail.ts';
export { AppFlowchart } from '../../vendor/excalidraw/packages/excalidraw/components/App.flowchart.ts';
export { actionTextAutoResize } from '../../vendor/excalidraw/packages/excalidraw/actions/actionTextAutoResize.ts';
export { actionToggleWrap } from '../../vendor/excalidraw/packages/excalidraw/actions/actionToggleWrap.ts';
export { actionUnbindText, actionBindText, actionWrapTextInContainer } from '../../vendor/excalidraw/packages/excalidraw/actions/actionBoundText.tsx';
export { actionSelectAllElementsInFrame, actionRemoveAllElementsFromFrame, actionupdateFrameRendering, actionWrapSelectionInFrame } from '../../vendor/excalidraw/packages/excalidraw/actions/actionFrame.ts';
export { deburr } from '../../vendor/excalidraw/packages/excalidraw/deburr.ts';
export { default as fuzzy } from 'fuzzy';

// excalidraw-app/app-language/language-detector.ts: the app's detector, set up as the app sets it up.
export const languageDetector = new LanguageDetector();
languageDetector.init({ languageUtils: {} });
export { nativeFileSystemSupported } from '../../vendor/excalidraw/packages/excalidraw/data/filesystem.ts';
// AppBucketFill and EyeDropper's helpers.
export { computeBucketFillPolygon, isBucketFillCompatible, isRestylableFill, ShapeCache, getCommonFrameId, isElementInFrame } from '@excalidraw/element';
export { BUCKET_FILL_BACKGROUND_PICKS, COLOR_PALETTE, removeDarkModeFilter, rgbToHex, getSizeFromPoints } from '@excalidraw/common';
export { clamp } from '@excalidraw/math';
// Image elements: insertion (App.insertImages, initializeImage), the files and the image cache the renderer reads, and the crop editor.
export { updateImageCache, positionElementsOnGrid, newImageElement, normalizeSVG, getInitializedImageElements, isImageElement, getFrameChildrenInsertionIndex, cropElement, uncropElementSides } from '@excalidraw/element';
export { IMAGE_MIME_TYPES, cloneJSON } from '@excalidraw/common';
// LibraryMenuBrowseButton's link carries the library format's version.
export { VERSIONS } from '@excalidraw/common';
// Collab's startCollaboration names a user without one so.
export { getRandomUsername } from '@excalidraw/random-username';
export { generateIdFromFile, resizeImageFile, getDataURL, getDataURL_sync, SVGStringToFile, isSupportedImageFile, dataURLToString } from '../../vendor/excalidraw/packages/excalidraw/data/blob.ts';
export { fileOpen } from '../../vendor/excalidraw/packages/excalidraw/data/filesystem.ts';
