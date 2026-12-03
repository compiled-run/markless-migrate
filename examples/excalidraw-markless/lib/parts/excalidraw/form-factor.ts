// App.tsx's editorInterface: the form factor measured from the container, and the root classes the phone layout's styles key off.
import type { Editor } from './state.ts';

/** App.tsx's refreshEditorInterface, run when the editor starts and when the container is resized. */
export function refreshEditorInterface(ed: Editor): void {
	const { e } = ed;
	const { width, height } = ed.container.getBoundingClientRect();
	const previous = ed.host.editorInterface;
	ed.host.editorInterface = {
		...previous,
		desktopUIMode: e.loadDesktopUIModePreference() ?? previous.desktopUIMode,
		formFactor: e.getFormFactor(width, height),
		userAgent: e.createUserAgentDescriptor(navigator.userAgent),
		canFitSidebar: width > e.MQ_RIGHT_SIDEBAR_MIN_WIDTH,
		isLandscape: width > height,
	};
	showFormFactor(ed);
}

/** App.tsx's root classes `excalidraw--mobile` and `excalidraw--mobile-toolbar` (the default UI is always on here). */
export function showFormFactor(ed: Editor): void {
	const phone = ed.host.editorInterface.formFactor === 'phone';
	ed.container.classList.toggle('excalidraw--mobile', phone);
	ed.container.classList.toggle('excalidraw--mobile-toolbar', phone && !ed.state.viewModeEnabled);
}

/** handleCanvasPointerDown: a pen or touch press marks the screen as a touch screen for the rest of the session. */
export function notePointerType(ed: Editor, event: PointerEvent): void {
	if (!ed.host.editorInterface.isTouchScreen && (event.pointerType === 'pen' || event.pointerType === 'touch')) ed.host.editorInterface = { ...ed.host.editorInterface, isTouchScreen: true };
}
