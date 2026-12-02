// The text tool: AppText's startTextEditing for free text, a textarea over the canvas as textWysiwyg places it, and its onChange/onSubmit.
import { finishGeneric } from './shape.ts';
import { elementAt, insertNewElement, setState, strokeWidth, type Editor, type El, type Press, type Session } from './state.ts';

export function textDown(ed: Editor, press: Press): Session | undefined {
	const { e, state } = ed;
	if (state.editingTextElement) return undefined;
	const { x: sceneX, y: sceneY } = press.origin;
	const hit = elementAt(ed, sceneX, sceneY);
	if (hit && e.isTextElement(hit)) {
		setState(ed, { editingTextElement: hit });
		edit(ed, hit);
		return undefined;
	}
	const fontFamily = state.currentItemFontFamily;
	const lineHeight = e.getLineHeight(fontFamily);
	const fontSize = state.currentItemFontSize;
	const element = e.newTextElement({
		x: sceneX,
		y: sceneY - e.getLineHeightInPx(fontSize, lineHeight) / 2,
		strokeColor: state.currentItemStrokeColor,
		backgroundColor: state.currentItemBackgroundColor,
		fillStyle: state.currentItemFillStyle,
		strokeWidth: strokeWidth(ed, 'text'),
		strokeStyle: state.currentItemStrokeStyle,
		roughness: state.currentItemRoughness,
		opacity: state.currentItemOpacity,
		text: '',
		fontSize,
		baseFontSize: null,
		fontFamily,
		textAlign: state.currentItemTextAlign,
		verticalAlign: 'top',
		containerId: undefined,
		labelPosition: null,
		groupIds: [],
		lineHeight,
		angle: 0,
		frameId: null,
	});
	setState(ed, { editingTextElement: element });
	insertNewElement(ed, element);
	setState(ed, { newElement: element, multiElement: null });
	return {
		up(event) {
			const el = ed.state.newElement;
			if (!el || !e.isTextElement(el)) return;
			if (el.width < e.getMinTextElementWidth(e.getFontString({ fontSize: el.fontSize, fontFamily: el.fontFamily }), el.lineHeight)) ed.scene.mutateElement(el, { autoResize: true });
			ed.toolChanged();
			edit(ed, el);
			finishGeneric(ed, el, event);
		},
	};
}

/** textWysiwyg, reduced to what typing free text needs: the textarea sits on the text's place in its font; Escape or leaving it submits. */
function edit(ed: Editor, element: El): void {
	const { e } = ed;
	const input = document.createElement('textarea');
	input.className = 'excalidraw-wysiwyg';
	input.dir = 'auto';
	input.wrap = 'off';
	input.value = element.originalText;
	Object.assign(input.style, { position: 'fixed', left: '0', top: '0', display: 'inline-block', minHeight: '1em', margin: '0', padding: '0', border: '0', outline: '0', resize: 'none', background: 'transparent', overflow: 'hidden', zIndex: getComputedStyle(ed.container).getPropertyValue('--zIndex-wysiwyg') || '3', wordBreak: 'normal', whiteSpace: 'pre', overflowWrap: 'break-word', boxSizing: 'content-box' });
	const place = () => {
		const el = ed.scene.getElement(element.id) ?? element;
		const { x, y } = e.sceneCoordsToViewportCoords({ sceneX: el.x, sceneY: el.y }, ed.state);
		const zoom = ed.state.zoom.value;
		Object.assign(input.style, {
			font: e.getFontString(el),
			lineHeight: String(el.lineHeight),
			width: `${Math.max(el.width, 1) + 1}px`,
			height: `${el.height}px`,
			transformOrigin: '0 0',
			transform: `translate(${x}px, ${y}px) scale(${zoom})`,
			textAlign: el.textAlign,
			color: el.strokeColor,
			opacity: String(el.opacity / 100),
		});
	};
	const update = (text: string, isDeleted: boolean) => {
		const latest = ed.scene.getElement(element.id);
		if (!latest || latest.isDeleted) return;
		ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().map((el: El) => (el.id === latest.id ? e.newElementWith(el, { originalText: text, isDeleted, ...e.refreshTextDimensions(el, null, ed.scene.getElementsMapIncludingDeleted(), text) }) : el)));
	};
	let done = false;
	const submit = () => {
		if (done) return;
		done = true;
		const text = input.value;
		const isDeleted = !text.trim();
		update(text, isDeleted);
		if (!isDeleted) ed.store.scheduleCapture();
		input.remove();
		ed.typing = undefined;
		setState(ed, { newElement: null, editingTextElement: null });
		ed.toolChanged();
		ed.container.focus();
		ed.repaint();
	};
	input.addEventListener('input', () => {
		update(input.value, false);
		place();
		ed.repaint();
	});
	input.addEventListener('keydown', (event) => {
		event.stopPropagation();
		if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
			event.preventDefault();
			submit();
		}
	});
	input.addEventListener('blur', submit);
	place();
	// outside the page Markless renders, placed over the canvas
	document.documentElement.append(input);
	ed.typing = { element, input, submit };
	requestAnimationFrame(() => input.focus());
}
