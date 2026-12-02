import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { tanstackEngine } from '../parts/form-tanstack.ts';
import { begin, choose, drag, end, toolForKey, type DrawnElement, type Editor, type Engine, type EngineScene } from '../parts/excalidraw/editor.ts';
import { fieldsOf, formAct, formValues, initialState, issuesByField, type FormAction, type FormLibrary, type FormSpec, type FormState, type Issue, type Validate } from '../parts/form-library.ts';

// shadcn's form demos, with the schemas their pages validate with; each sequence and what each field showed after every
// step is what the old page showed for the same steps, read from its form library.
const bugReport = z.object({
	title: z.string().min(5, 'Bug title must be at least 5 characters.').max(32, 'Bug title must be at most 32 characters.'),
	description: z.string().min(20, 'Description must be at least 20 characters.').max(100, 'Description must be at most 100 characters.'),
});
const profile = z.object({
	username: z
		.string()
		.min(3, 'Username must be at least 3 characters.')
		.max(10, 'Username must be at most 10 characters.')
		.regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores.'),
});
const validator = (schema: z.ZodType): Validate => (values) => ((schema as unknown as { '~standard': { validate: (v: unknown) => { issues?: Issue[] } } })['~standard'].validate(values).issues ?? []);

const spec = (library: FormLibrary, names: readonly string[]): FormSpec => ({ library, fields: names.map((name) => ({ name, path: [name] })), defaults: Object.fromEntries(names.map((n) => [n, ''])) });

type Step = readonly [FormAction, string];
function run(s: FormSpec, schema: z.ZodType, steps: readonly Step[]): void {
	let state: FormState = initialState(s);
	for (const [action, expected] of steps) {
		const result = formAct(s, state, action, validator(schema));
		state = result.state;
		const shown = s.fields.map((f) => (state.errors[f.name] ?? []).join('+')).join(' | ');
		assert.equal(`${shown}${result.focus ? ` focus=${result.focus}` : ''}${result.submit ? ` submit=${JSON.stringify(result.submit)}` : ''}`, expected, JSON.stringify(action));
	}
}

const change = (field: string, value: string): FormAction => ({ k: 'change', field, value });
const SUBMIT: FormAction = { k: 'submit' };
const BOTH = 'Bug title must be at least 5 characters. | Description must be at least 20 characters.';

test('react-hook-form and Formisch: nothing before a submit, then every change validates its field; a failed submit focuses its first invalid field', () => {
	for (const library of ['react-hook-form', 'formisch'] as const) {
		run(spec(library, ['title', 'description']), bugReport, [
			[change('title', 'ab'), ' | '],
			[change('description', 'x'), ' | '],
			[SUBMIT, `${BOTH} focus=title`],
			[change('title', 'abcde'), ' | Description must be at least 20 characters.'],
			[change('title', 'abcd'), BOTH],
			[change('description', 'x123456789012345678901'), 'Bug title must be at least 5 characters. | '],
			[SUBMIT, 'Bug title must be at least 5 characters. |  focus=title'],
			[change('title', 'abcde'), ' | '],
			[SUBMIT, ' |  submit={"title":"abcde","description":"x123456789012345678901"}'],
			[{ k: 'reset' }, ' | '],
			[change('title', 'ab'), ' | '],
			[SUBMIT, `${BOTH} focus=title`],
		]);
	}
});

// TanStack Form runs on its own core: the same sequences, through tanstackEngine.
async function runTanstack(s: FormSpec, schema: z.ZodType, validators: readonly string[], steps: readonly (readonly [FormAction, string])[]): Promise<void> {
	const engine = await tanstackEngine({ ...s, shape: formValues(s, s.defaults) }, schema as never, validators);
	for (const [action, expected] of steps) {
		const result = await engine.act(action);
		const shown = fieldsOf(s, result.state).map((f) => (result.state.errors[f.name] ?? []).join('+')).join(' | ');
		assert.equal(`${shown}${result.submit ? ` submit=${JSON.stringify(result.submit)}` : ''}`, expected, JSON.stringify(action));
	}
}

test('TanStack Form: a submit shows every field\'s errors and focuses nothing; a change takes its field\'s submit errors away until the next submit', async () => {
	await runTanstack(spec('tanstack-form', ['title', 'description']), bugReport, ['onSubmit'], [
		[change('title', 'ab'), ' | '],
		[SUBMIT, BOTH],
		[change('title', 'abcde'), ' | Description must be at least 20 characters.'],
		[change('title', 'abcd'), ' | Description must be at least 20 characters.'],
		[change('description', 'x123456789012345678901'), ' | '],
		[SUBMIT, 'Bug title must be at least 5 characters. | '],
		[change('title', 'abcde'), ' | '],
		[SUBMIT, ' |  submit={"title":"abcde","description":"x123456789012345678901"}'],
		[{ k: 'reset' }, ' | '],
		[SUBMIT, BOTH],
	]);
});

test('a field failing two checks: react-hook-form shows the first message, TanStack Form and Formisch every message', () => {
	const steps = (library: FormLibrary) => (library === 'react-hook-form' ? 'Username must be at least 3 characters.' : 'Username must be at least 3 characters.+Username can only contain letters, numbers, and underscores.');
	for (const library of ['react-hook-form', 'formisch'] as const) {
		const s = spec(library, ['username']);
		run(s, profile, [
			[change('username', 'a!'), ''],
			[SUBMIT, `${steps(library)} focus=username`],
			[change('username', 'a!b'), 'Username can only contain letters, numbers, and underscores.'],
			[change('username', 'ab'), 'Username must be at least 3 characters.'],
			[change('username', 'abc'), ''],
		]);
	}
});

test('TanStack Form shows every message a field fails, and a change takes them away until the next submit', async () => {
	await runTanstack(spec('tanstack-form', ['username']), profile, ['onSubmit'], [
		[change('username', 'a!'), ''],
		[SUBMIT, 'Username must be at least 3 characters.+Username can only contain letters, numbers, and underscores.'],
		[change('username', 'a!b'), ''],
		[change('username', 'ab'), ''],
	]);
});

test('a field\'s value sits at its path in the values the schema validates, and an issue names the field by that path', () => {
	const s: FormSpec = { library: 'react-hook-form', fields: [{ name: 'emails.0.address', path: ['emails', 0, 'address'] }, { name: 'emails.1.address', path: ['emails', 1, 'address'] }], defaults: { 'emails.0.address': '', 'emails.1.address': 'b@c.de' } };
	assert.deepEqual(formValues(s, s.defaults), { emails: [{ address: '' }, { address: 'b@c.de' }] });
	assert.deepEqual(issuesByField(s, [{ message: 'Enter a valid email address.', path: ['emails', 0, { key: 'address' }] }]), { 'emails.0.address': ['Enter a valid email address.'] });
});

test('a control whose blur the old page handled (TanStack Form\'s handleBlur) takes its field\'s submit errors away when it loses focus', async () => {
	await runTanstack(spec('tanstack-form', ['title', 'description']), bugReport, ['onSubmit'], [
		[SUBMIT, BOTH],
		[{ k: 'blur', field: 'title' }, ' | Description must be at least 20 characters.'],
	]);
});

// shadcn's array demo: a list of email rows, each valid as an email; react-hook-form's zod schema and Formisch's valibot
// one give an empty row one message (react-hook-form) or two (Formisch: an address is required, and must be an email).
const contacts = z.object({ emails: z.array(z.object({ address: z.string().min(1, 'Enter an email address.').email('Enter a valid email address.') })).min(1).max(5) });
const listSpec = (library: FormLibrary): FormSpec => ({ library, fields: [], lists: [{ name: 'emails', path: ['emails'], subs: [{ name: 'address', path: ['address'], item: '' }], rows: 2, ...(library === 'react-hook-form' ? { focusAppended: true } : {}) }], defaults: { 'emails.0.address': '', 'emails.1.address': '' } });

function runList(s: FormSpec, steps: readonly (readonly [FormAction, string])[]): void {
	let state = initialState(s);
	for (const [action, expected] of steps) {
		const result = formAct(s, state, action, validator(contacts));
		state = result.state;
		const rows = (state.rows?.emails ?? []).map((_, i) => `${state.values[`emails.${i}.address`] || '_'}:${(state.errors[`emails.${i}.address`] ?? []).map((m) => (m.startsWith('Enter a valid') ? 'V' : 'E')).join('')}`).join(' ');
		assert.equal(`${rows}${result.focus ? ` focus=${result.focus}` : ''}`, expected, JSON.stringify(action));
	}
}

test('a list: rows added and taken out move their values and errors; Formisch validates again on each once submitted, react-hook-form focuses a row it adds', () => {
	const steps = (library: FormLibrary) => [
		[SUBMIT, `_:${library === 'formisch' ? 'EV' : 'E'} _:${library === 'formisch' ? 'EV' : 'E'} focus=emails.0.address`],
		[change('emails.0.address', 'a@b.co'), `a@b.co: _:${library === 'formisch' ? 'EV' : 'E'}`],
		[change('emails.1.address', 'x'), 'a@b.co: x:V'],
		[{ k: 'append', list: 'emails' }, library === 'formisch' ? 'a@b.co: x:V _:EV' : 'a@b.co: x:V _: focus=emails.2.address'],
		[{ k: 'remove', list: 'emails', row: 0 }, library === 'formisch' ? 'x:V _:EV' : 'x:V _:'],
		[{ k: 'remove', list: 'emails', row: 1 }, 'x:V'],
		[{ k: 'reset' }, '_: _:'],
	] as const;
	for (const library of ['react-hook-form', 'formisch'] as const) runList(listSpec(library), steps(library));
});

test('TanStack Form\'s list validated on blur: a field shows the errors a blur found once touched, a row added starts untouched, Reset leaves one row', async () => {
	const emails = z.object({ emails: z.array(z.object({ address: z.string().email('V') })).min(1).max(5) });
	const s: FormSpec = { library: 'tanstack-form', fields: [], lists: [{ name: 'emails', path: ['emails'], subs: [{ name: 'address', path: ['address'], item: '' }], rows: 1 }], defaults: { 'emails.0.address': '' } };
	await runTanstack(s, emails, ['onBlur'], [
		[{ k: 'append', list: 'emails' }, ' | '],
		[change('emails.1.address', 'bad'), ' | '],
		[{ k: 'blur', field: 'emails.1.address' }, ' | V'],
		[change('emails.1.address', 'a@b.co'), ' | V'],
		[{ k: 'blur', field: 'emails.0.address' }, 'V | '],
		[{ k: 'reset' }, ''],
	]);
});

// Excalidraw's editor part, with an engine that records what the controller asks of it.
const calls: [string, unknown][] = [];
const fakeScene = (): EngineScene & { elements: DrawnElement[] } => {
	const scene = {
		elements: [] as DrawnElement[],
		insertElement: (el: DrawnElement) => void scene.elements.push(el),
		mutateElement: (el: DrawnElement, updates: object) => Object.assign(el, updates),
		replaceAllElements: (els: readonly DrawnElement[]) => void (scene.elements = [...els]),
		getElementsIncludingDeleted: () => scene.elements,
		getNonDeletedElementsMap: () => new Map(scene.elements.map((el) => [el.id, el])),
	};
	return scene;
};
const engine = {
	newElement: (options: object) => ({ id: 'a', width: 0, height: 0, ...options }) as DrawnElement,
	dragNewElement: (options: { newElement: DrawnElement; x: number; y: number; originX: number; originY: number }) => {
		calls.push(['drag', options]);
		Object.assign(options.newElement, { width: options.x - options.originX, height: options.y - options.originY });
	},
	getNormalizedDimensions: (el: DrawnElement) => ({ x: el.x, y: el.y, width: Math.abs(el.width), height: Math.abs(el.height) }),
	isInvisiblySmallElement: (el: DrawnElement) => el.width === 0 && el.height === 0,
	isUsingAdaptiveRadius: (type: string) => type === 'rectangle',
	getStrokeWidthByKey: () => 2,
	viewportCoordsToSceneCoords: ({ clientX, clientY }: { clientX: number; clientY: number }, s: { offsetLeft: number; offsetTop: number }) => ({ x: clientX - s.offsetLeft, y: clientY - s.offsetTop }),
	getGridPoint: (x: number, y: number) => [x, y] as const,
	shouldMaintainAspectRatio: () => false,
	shouldResizeFromCenter: () => false,
	ROUNDNESS: { ADAPTIVE_RADIUS: 3, PROPORTIONAL_RADIUS: 2 },
} as unknown as Engine;

const button = (tool: string, pressed: boolean) => {
	const classes = new Set(pressed ? ['ToolIcon--checked'] : []);
	const attrs = new Map([['data-testid', `toolbar-${tool}`], ['aria-pressed', String(pressed)]]);
	return { attrs, classes, getAttribute: (n: string) => attrs.get(n) ?? null, setAttribute: (n: string, v: string) => void attrs.set(n, v), classList: { toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)) } };
};
const editorFor = () => {
	const buttons = [button('selection', true), button('rectangle', false)];
	const ed: Editor = {
		container: { querySelectorAll: () => buttons } as unknown as HTMLElement,
		canvas: {} as HTMLCanvasElement,
		interactive: { style: { cursor: '' } } as unknown as HTMLCanvasElement,
		tool: 'selection',
		engine,
		scene: fakeScene(),
		state: { zoom: { value: 1 }, scrollX: 0, scrollY: 0, offsetLeft: 10, offsetTop: 20, width: 800, height: 600, currentItemRoundness: 'round', currentItemStrokeWidthKey: 'medium', currentItemStrokeColor: '#1e1e1e', activeTool: { type: 'selection' }, selectedElementIds: {} },
	};
	return { ed, buttons };
};
const pointer = (clientX: number, clientY: number) => ({ clientX, clientY, shiftKey: false, altKey: false }) as MouseEvent;

test('R and 2 choose the rectangle, V and 1 the selection; a modifier or another key chooses nothing', () => {
	const key = (k: string, mods: Partial<KeyboardEvent> = {}) => toolForKey({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
	assert.equal(key('r'), 'rectangle');
	assert.equal(key('R'), 'rectangle');
	assert.equal(key('2'), 'rectangle');
	assert.equal(key('v'), 'selection');
	assert.equal(key('1'), 'selection');
	assert.equal(key('r', { metaKey: true }), undefined);
	assert.equal(key('x'), undefined);
});

test('choosing a tool presses its toolbar button only, and a drawing tool shows the crosshair', () => {
	const { ed, buttons } = editorFor();
	choose(ed, 'rectangle');
	assert.deepEqual(buttons.map((b) => [b.attrs.get('aria-pressed'), b.classes.has('ToolIcon--checked')]), [['false', false], ['true', true]]);
	assert.equal(ed.interactive.style.cursor, 'crosshair');
	assert.deepEqual(ed.state!.activeTool, { type: 'rectangle' });
	choose(ed, 'selection');
	assert.equal(ed.interactive.style.cursor, '');
});

test('a drag with the rectangle tool makes one rectangle in scene coordinates, selects it and goes back to selection', () => {
	const { ed, buttons } = editorFor();
	assert.equal(begin(ed, pointer(110, 120)), undefined, 'the selection tool draws nothing');
	choose(ed, 'rectangle');
	const drawing = begin(ed, pointer(110, 120))!;
	assert.deepEqual({ type: drawing.element.type, x: drawing.element.x, y: drawing.element.y }, { type: 'rectangle', x: 100, y: 100 });
	assert.deepEqual((drawing.element as unknown as { roundness: unknown }).roundness, { type: 3 });
	drag(ed, pointer(310, 220));
	assert.deepEqual(calls.at(-1)![1], { ...(calls.at(-1)![1] as object), originX: 100, originY: 100, x: 300, y: 200, width: 200, height: 100, zoom: 1, informMutation: false });
	end(ed);
	const scene = ed.scene as ReturnType<typeof fakeScene>;
	assert.deepEqual(scene.elements.map((el) => [el.type, el.x, el.y, el.width, el.height]), [['rectangle', 100, 100, 200, 100]]);
	assert.deepEqual(ed.state!.selectedElementIds, { a: true });
	assert.equal(ed.tool, 'selection');
	assert.equal(buttons[0]!.attrs.get('aria-pressed'), 'true');
	assert.equal(ed.drawing, undefined);
});

test('a click without a drag leaves no element and keeps the tool', () => {
	const { ed } = editorFor();
	choose(ed, 'rectangle');
	begin(ed, pointer(50, 50));
	end(ed);
	assert.equal((ed.scene as ReturnType<typeof fakeScene>).elements.length, 0);
	assert.equal(ed.tool, 'rectangle');
});
