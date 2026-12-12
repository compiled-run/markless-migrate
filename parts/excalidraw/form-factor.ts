// App.tsx's editorInterface: the form factor measured from the container, and the root classes the phone layout's styles key off.
import { rootClass, type Editor } from './state.ts';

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
	rootClass(ed, 'excalidraw--mobile', phone);
	rootClass(ed, 'excalidraw--mobile-toolbar', phone && !ed.state.viewModeEnabled);
	showShareLabel(ed);
}

// editorInterface's MQ_MIN_WIDTH_DESKTOP: from this editor width a desktop's collaboration trigger shows its label.
const MQ_MIN_WIDTH_DESKTOP = 1440;
const shareIcons = new WeakMap<HTMLElement, { readonly icon: readonly Node[]; readonly label: Text }>();

/**
 * LiveCollaborationTrigger: the share icon on a phone or tablet, or in an editor narrower than MQ_MIN_WIDTH_DESKTOP; else
 * labels.share as its text, the button as wide as the label (width: auto).
 */
function showShareLabel(ed: Editor): void {
	const iconOnly = ed.host.editorInterface.formFactor !== 'desktop' || ed.state.width < MQ_MIN_WIDTH_DESKTOP;
	for (const button of ed.container.querySelectorAll<HTMLElement>('button.excalidraw-button.collab-button')) {
		let kept = shareIcons.get(button);
		if (!kept) {
			const icon = [...button.childNodes].filter((node) => !(node instanceof Element && node.classList.contains('CollabButton-collaborators')));
			kept = { icon, label: document.createTextNode('') };
			shareIcons.set(button, kept);
		}
		const first = kept.icon[0];
		if (iconOnly && kept.label.parentNode === button) {
			kept.label.replaceWith(...kept.icon);
			button.style.removeProperty('width');
		} else if (!iconOnly && first?.parentNode === button) {
			kept.label.data = ed.e.t('labels.share');
			button.insertBefore(kept.label, first);
			for (const node of kept.icon) node.parentNode === button && button.removeChild(node);
			button.style.width = 'auto';
		} else if (!iconOnly) kept.label.data = ed.e.t('labels.share');
	}
}

/** handleCanvasPointerDown: a pen or touch press marks the screen as a touch screen for the rest of the session. */
export function notePointerType(ed: Editor, event: PointerEvent): void {
	if (!ed.host.editorInterface.isTouchScreen && (event.pointerType === 'pen' || event.pointerType === 'touch')) ed.host.editorInterface = { ...ed.host.editorInterface, isTouchScreen: true };
}
