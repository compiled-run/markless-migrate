// Excalidraw's own engine at the pinned commit (vendor/excalidraw, copied by deploy/excalidraw/vendor-engine.ts): the names the editor part calls.
export {
	Scene, LinearElementEditor, newElement, newLinearElement, newArrowElement, newFreeDrawElement, newTextElement, newElementWith, dragNewElement,
	getNormalizedDimensions, isInvisiblySmallElement, isUsingAdaptiveRadius, isLinearElement, isTextElement, isBindingElement, isElbowArrow, isLineElement, isFreeDrawElement,
	hitElementItself, hitElementBoundingBox, hitElementBoundingBoxOnly, hasBoundingBox, getElementWithTransformHandleType, getTransformHandleTypeFromCoords,
	getResizeOffsetXY, getResizeArrowDirection, transformElements, dragSelectedElements, getDragOffsetXY, getCommonBounds, getElementsWithinSelection,
	getSelectedElements, isSomeElementSelected, makeNextSelectedElementIds, deepCopyElement, getCursorForResizingElement, bindOrUnbindBindingElement,
	refreshTextDimensions, getMinTextElementWidth, getLineHeightInPx, isPathALoop, isValidPolygon, orderByFractionalIndex,
} from '@excalidraw/element';
export { Store, History, CaptureUpdateAction } from '@excalidraw/history';
export {
	ROUNDNESS, ARROW_TYPE, CURSOR_TYPE, DEFAULT_STROKE_STREAMLINE, DEFAULT_STROKE_STREAMLINE_PRECISE, DEFAULT_COLLISION_THRESHOLD, DRAGGING_THRESHOLD, MINIMUM_ARROW_SIZE,
	TEXT_AUTOWRAP_THRESHOLD, LINE_CONFIRM_THRESHOLD, DEFAULT_TRANSFORM_HANDLE_SPACING, getGridPoint, getStrokeWidthByKey, shouldMaintainAspectRatio, shouldResizeFromCenter,
	shouldRotateWithDiscreteAngle, viewportCoordsToSceneCoords, sceneCoordsToViewportCoords, throttleRAF, createUserAgentDescriptor, getLineHeight, getFontString, arrayToMap, isShallowEqual, KEYS,
} from '@excalidraw/common';
export { pointFrom, pointDistance } from '@excalidraw/math';
export { getDefaultAppState, updateActiveTool } from '../../vendor/excalidraw/packages/excalidraw/appState.ts';
export { renderStaticScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/staticScene.ts';
export { renderInteractiveScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/interactiveScene.ts';
export { renderNewElementScene } from '../../vendor/excalidraw/packages/excalidraw/renderer/renderNewElementScene.ts';
export { getSelectionColor } from '../../vendor/excalidraw/packages/excalidraw/renderer/helpers.ts';
export { Renderer } from '../../vendor/excalidraw/packages/excalidraw/scene/Renderer.ts';
export { EraserTrail } from '../../vendor/excalidraw/packages/excalidraw/eraser/index.ts';
export { ExcalifontFontFaces as Excalifont } from '../../vendor/excalidraw/packages/excalidraw/fonts/Excalifont/index.ts';
export { default as rough } from 'roughjs/bin/rough';
