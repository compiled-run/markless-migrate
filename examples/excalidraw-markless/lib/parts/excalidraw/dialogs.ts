// The dialogs App.tsx opens through appState.openDialog, as convert recorded them for the declared states of lib/site/states.json;
// Modal and Dialog's own behaviour: Escape or a press on the backdrop closes, focus moves in on open and goes back on close.
import { setState, showDeclared, type Editor } from './state.ts';

/** openDialog's name -> the declared state that shows that dialog. */
const DIALOGS: Readonly<Record<string, string>> = { help: 'help-open', imageExport: 'export-image-open' };
const MODAL = '.Modal[role="dialog"]';
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const returnTo = new WeakMap<Editor, Element | null>();

export function openDialog(ed: Editor, name: string): void {
	const declared = DIALOGS[name];
	if (!declared) return;
	if (ed.state.openDialog?.name) closeDialog(ed, false);
	returnTo.set(ed, document.activeElement);
	setState(ed, { openDialog: { name }, openMenu: null });
	showDeclared(ed, declared, true);
	// Dialog's effect once its island mounts: the first focusable other than the close button, else the first.
	requestAnimationFrame(() => {
		const island = document.querySelector(`${MODAL} .Island`);
		const focusable = island ? [...island.querySelectorAll<HTMLElement>(FOCUSABLE)] : [];
		(focusable[1] ?? focusable[0])?.focus();
	});
	ed.repaint();
}

/** Dialog's onClose: the dialog hidden, focus back where it was. */
export function closeDialog(ed: Editor, refocus = true): void {
	const declared = DIALOGS[ed.state.openDialog?.name ?? ''];
	if (!declared) return;
	setState(ed, { openDialog: null, openMenu: null });
	showDeclared(ed, declared, false);
	if (refocus) (returnTo.get(ed) as HTMLElement | null)?.focus?.();
	ed.repaint();
}

/** A press that opens or closes a dialog: the main menu's Help and Export image items, the footer's Help button, the backdrop. */
export function dialogClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	if (target.closest('.Modal__background')) {
		closeDialog(ed);
		return { close: true };
	}
	const item = target.closest('[data-testid="help-menu-item"], [data-testid="image-export-button"], button.help-icon');
	if (!item) return undefined;
	openDialog(ed, item.getAttribute('data-testid') === 'image-export-button' ? 'imageExport' : 'help');
	return { close: true };
}

/** Modal's Escape, and App.onKeyDown's ? (help) and Cmd/Ctrl+Shift+E (export image). */
export function dialogKey(ed: Editor, event: KeyboardEvent): boolean {
	if (ed.state.openDialog?.name && event.key === 'Escape') {
		closeDialog(ed);
		return true;
	}
	if (event.key === ed.e.KEYS.QUESTION_MARK) {
		openDialog(ed, 'help');
		return true;
	}
	if (event.key.toLowerCase() === ed.e.KEYS.E && event.shiftKey && event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey']) {
		openDialog(ed, 'imageExport');
		return true;
	}
	return false;
}
