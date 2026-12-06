// A component that keeps React state (facts from src/library/react-state.ts) is found on the page and written on
// Markless state (src/convert/react-state.ts): state() per instance, bound attributes and text, @if, @for, and its
// handlers with their setter calls as assignments. Each case compiles.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { attr, body, parseDocument, textContent, walk, type Element } from '../src/convert/dom.ts';
import { ReactStatePlan, type CapturedRow } from '../src/convert/react-state.ts';
import { emitChildren, emitElement } from '../src/convert/tsrx.ts';
import { scanLibraries } from '../src/library/index.ts';
import type { StateComponent } from '../src/library/types.ts';

async function facts(files: Record<string, string>): Promise<StateComponent[]> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-state-convert-'));
	try {
		for (const [rel, text] of Object.entries({ 'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0' } }), ...files })) {
			await mkdir(join(dir, rel, '..'), { recursive: true });
			await writeFile(join(dir, rel), text);
		}
		return (await scanLibraries(dir)).stateComponents ?? [];
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

function convert(list: StateComponent[], html: string, opens?: (el: Element) => boolean) {
	const root = body(parseDocument(`<body><main>${html}</main></body>`));
	const plan = new ReactStatePlan(list);
	const found = plan.add(root, undefined, opens);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	return { plan, found, out, declarations };
}

async function compiles(declarations: string[], out: string, computed = false): Promise<void> {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { ${computed ? 'computed, ' : ''}state } from '@markless/core';\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], source);
}

const BUTTON = 'import * as React from "react"\nexport function Button({ className, variant, asChild, ...props }: any) {\n\tconst Comp = asChild ? "span" : "button"\n\treturn <Comp data-slot="button" data-variant={variant} className={className} {...props} />\n}\n';
const PRE = `"use client"
import * as React from "react"
import { Button } from "./ui/button"
export function CodeCollapsiblePre({ className, children, ...props }: React.ComponentProps<"pre">) {
  const id = React.useId()
  const [isOpened, setIsOpened] = React.useState(false)
  return (
    <>
      <pre id={id} data-state={isOpened ? "open" : "closed"} className={className} {...props}>
        {children}
      </pre>
      <Button variant="ghost" aria-expanded={isOpened} aria-controls={id} onClick={() => setIsOpened(!isOpened)}>
        {isOpened ? "Collapse" : "Expand"}
      </Button>
      {!isOpened && (
        <button type="button" tabIndex={-1} aria-hidden onClick={() => setIsOpened(true)}>
          Expand
        </button>
      )}
    </>
  )
}
`;
// As the old shadcn docs page served it (components/code-collapsible-pre.tsx under a rehype figure).
const FIGURE = (id: string) => `<figure data-rehype-pretty-code-figure=""><figcaption>Prompt</figcaption><pre id="${id}" data-state="closed" class="data-[state=closed]:max-h-64" tabindex="0" data-prompt="" data-collapsible=""><button data-slot="copy-button">Copy</button><code>line one</code></pre><button data-slot="button" data-variant="ghost" data-size="sm" class="absolute" aria-expanded="false" aria-controls="${id}">Expand</button><button type="button" tabindex="-1" aria-hidden="true" class="absolute inset-x-0">Expand</button></figure>`;

test('the code block Expand: each instance on its own state, the fade an @if on it, both buttons setting it as the source does', async () => {
	const list = await facts({ 'components/ui/button.tsx': BUTTON, 'components/code-collapsible-pre.tsx': PRE });
	const { found, out, declarations, plan } = convert(list, FIGURE('_R_a_') + '<p>between</p>' + FIGURE('_R_b_'));
	assert.equal(found, 2);
	assert.deepEqual(declarations, ['let isOpened_0 = state(false);', 'let isOpened_1 = state(false);']);
	assert.ok(out.includes('<pre id="_R_a_" class="data-[state=closed]:max-h-64" tabindex="0" data-prompt="" data-collapsible="" data-state={isOpened_0 ? "open" : "closed"}>'), out);
	assert.ok(out.includes('<button data-slot="button" data-variant="ghost" data-size="sm" class="absolute" aria-controls="_R_a_" aria-expanded={(isOpened_0) ? "true" : "false"} onClick={() => (isOpened_0 = !isOpened_0)}>{isOpened_0 ? "Collapse" : "Expand"}</button>'), out);
	// The fade is removed while open, not hidden: an @if around the button the page showed.
	assert.match(out, /@if \(!isOpened_0\) \{ <><button type="button" tabindex="-1" aria-hidden="true" class="absolute inset-x-0" onClick=\{\(\) => \(isOpened_0 = true\)\}>Expand<\/button><\/> \}<\/figure>/);
	assert.match(out, /isOpened_1 = !isOpened_1/);
	assert.equal(plan.counts.get('CodeCollapsiblePre'), 2);
	await compiles(declarations, out);
});

test('a page element that only looks alike is left alone: a closed pre without the Expand row, or an expanded one', async () => {
	const list = await facts({ 'components/ui/button.tsx': BUTTON, 'components/code-collapsible-pre.tsx': PRE });
	assert.equal(convert(list, '<figure><pre data-state="closed"><code>x</code></pre><button data-slot="button" aria-expanded="false">Copy</button></figure>').found, 0);
	assert.equal(convert(list, FIGURE('_R_c_').replace('aria-expanded="false"', 'aria-expanded="true"')).found, 0);
});

test('an arm the page does not show is written from the source, and a derived value is a computed()', async () => {
	const list = await facts({
		'app/page.tsx': `import * as React from "react"
export default function Panel() {
  const [open, setOpen] = React.useState(false)
  const label = open ? "Hide details" : "Show details"
  return (
    <section data-panel="">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open ? <p className="body">Details here</p> : <p className="hint">Nothing shown</p>}
    </section>
  )
}
`,
	});
	const { found, out, declarations, plan } = convert(list, '<section data-panel=""><button type="button" aria-expanded="false">Show details</button><p class="hint">Nothing shown</p></section>');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let open_0 = state(false);', 'const label_0 = computed(() => open_0 ? "Hide details" : "Show details");']);
	assert.ok(plan.declaresComputed(declarations[1]!));
	assert.match(out, /@if \(open_0\) \{ <><p class="body">Details here<\/p><\/> \} @else \{ <><p class="hint">Nothing shown<\/p><\/> \}/);
	await compiles(declarations, out, true);
});

test('a list on state is a keyed @for in place of the rows the page showed', async () => {
	const list = await facts({
		'app/page.tsx': `import * as React from "react"
const START = [{ id: "a", name: "Apples" }, { id: "b", name: "Pears" }]
export default function Fruit() {
  const [items, setItems] = React.useState(START)
  return (
    <div data-fruit="">
      <ul>{items.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
      <button type="button" onClick={() => setItems([])}>Clear the list</button>
    </div>
  )
}
`,
	});
	const { found, out, declarations } = convert(list, '<div data-fruit=""><ul><li>Apples</li><li>Pears</li></ul><button type="button">Clear the list</button></div>');
	assert.equal(found, 1);
	assert.ok(out.includes('<ul>@for (const item of items_0; key item.id) { <li>{item.name}</li> }</ul>'), out);
	assert.match(out, /onClick=\{\(\) => \(items_0 = \[\]\)\}/);
	await compiles(declarations, out);
});

test('a row function that declares consts before it returns the row is a @for over a computed() of the list, its row reading each const as the code it stands for', async () => {
	const list = await facts({
		'app/page.tsx': `import * as React from "react"
export default function Counter() {
  const [count, setCount] = React.useState(0)
  return (
    <div data-counter="">
      <button type="button" onClick={() => setCount((c) => c + 1)}>Add a row</button>
      <ol data-rows="">
        {[...Array(count)].map((_, index) => {
          const n = index + 1;
          const label = \`Row \${n}\`;
          return <li key={index} data-row={\`row-\${n}\`} title={label}>Row {n} of the list</li>;
        })}
      </ol>
    </div>
  )
}
`,
	});
	assert.equal(list[0]!.refused, undefined);
	const { found, out, declarations } = convert(list, '<div data-counter=""><button type="button">Add a row</button><ol data-rows=""></ol></div>');
	assert.equal(found, 1);
	// A keyed @for resumes over a state or computed() alone: the list it maps is a computed() of its own.
	assert.deepEqual(declarations, ['let count_0 = state(0);', 'const list0_0 = computed(() => [...Array(count_0)]);']);
	assert.ok(out.includes('<ol data-rows="">@for (const _ of list0_0; index index; key index) { <li data-row={`row-${(index + 1)}`} title={(`Row ${(index + 1)}`)}>Row {(index + 1)} of the list</li> }</ol>'), out);
	await compiles(declarations, out, true);
});

test("a toast Provider renders its children alone and a Viewport shows the region Radix renders around its list: the state around them is found", async () => {
	const list = await facts({
		'app/page.tsx': `import * as React from "react"
import { Toast } from "radix-ui"
export default function Notices() {
  const [count, setCount] = React.useState(0)
  return (
    <Toast.Provider data-slot="toast-provider">
      <button type="button" data-notify="" onClick={() => setCount((c) => c + 1)}>Notify</button>
      <p data-count="">{count}</p>
      <Toast.Viewport data-slot="toast-viewport" />
    </Toast.Provider>
  )
}
`,
	});
	assert.equal(list[0]!.refused, undefined);
	const { found, out, declarations } = convert(list, '<button type="button" data-notify="">Notify</button><p data-count="">0</p><div role="region" aria-label="Notifications (F8)" tabindex="-1" style="pointer-events: none;"><ol tabindex="-1" data-slot="toast-viewport"></ol></div>');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let count_0 = state(0);']);
	assert.ok(out.includes('<p data-count="">{count_0}</p>'), out);
	assert.match(out, /onClick=\{\(\) => \(count_0 = \(\(c\) => c \+ 1\)\(count_0\)\)\}/);
	await compiles(declarations, out);
});

test("a list whose rows are a library part's is written from the row the old page inserted when its control was used, where the page put it", async () => {
	const list = await facts({
		'app/page.tsx': `import * as React from "react"
import { Toast } from "radix-ui"
import styles from "./toast.module.css"
export default function Notices() {
  const [count, setCount] = React.useState(0)
  return (
    <div data-notices="">
      <button type="button" data-add="" onClick={() => setCount((c) => c + 1)}>Add a toast</button>
      {[...Array(count)].map((_, index) => (
        <Toast.Root key={index} open className={styles.root} data-testid={\`toast-\${index + 1}\`}>
          <Toast.Title className={styles.title}>Toast {index + 1} title</Toast.Title>
          <Toast.Close aria-label="Close">Close</Toast.Close>
        </Toast.Root>
      ))}
    </div>
  )
}
`,
		'app/toast.module.css': '.root { color: red } .title { font-weight: bold }',
	});
	assert.equal(list[0]!.refused, undefined);
	const html = '<div data-notices=""><button type="button" data-add="">Add a toast</button></div><div role="region" tabindex="-1"><ol tabindex="-1" data-viewport=""></ol></div>';
	const root = body(parseDocument(`<body><main>${html}</main></body>`));
	const name = (el: Element) => ({ sig: `${el.tagName}|${attr(el, 'data-slot') ?? ''}|${textContent(el).trim()}`, nth: 0 });
	const asks = new ReactStatePlan(list).asks(root, name);
	assert.deepEqual(asks.map((a) => attr(a.control, 'data-add')), ['']);
	// The press also announced the toast at the end of the body, which is not the row's shape.
	const rows: CapturedRow[] = [{ key: asks[0]!.key, inserted: [
		{ html: '<span role="status">Notification Toast 1 title</span>', parent: { sig: 'main||Add a toast', nth: 0 }, before: null },
		{ html: '<li tabindex="0" data-state="open" class="_root_x_1" data-testid="toast-1" style="user-select: none;"><div class="_title_x_2">Toast 1 title</div><button type="button" aria-label="Close">Close</button></li>', parent: { sig: 'ol|data-viewport|', nth: 0 }, before: null },
	] }];
	const plan = new ReactStatePlan(list);
	const viewport = [...walk(root)].find((el) => el.tagName === 'ol')!;
	const found = plan.add(root, undefined, undefined, [], { rows, name, locate: (sig) => (sig === 'ol|data-viewport|' ? viewport : undefined), emit: (fragment, bind) => emitChildren(fragment, { bind }) });
	assert.equal(found, 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.ok(out.includes('<ol tabindex="-1" data-viewport="">@for (const _ of [...Array(count_0)]; index index; key index) { <li tabindex="0" data-state="open" class="_root_x_1" style="user-select: none;" data-testid={`toast-${index + 1}`}><div class="_title_x_2">{"Toast " + (index + 1) + " title"}</div><button type="button" aria-label="Close">Close</button></li> }</ol>'), out);
	await compiles(declarations, out);
	// No row inserted where the page has nothing to put it: the component is left as the page shows it.
	assert.equal(new ReactStatePlan(list).add(root, undefined, undefined, [], { rows, name, locate: () => undefined, emit: (fragment, bind) => emitChildren(fragment, { bind }) }), 0);
});

test("a state a slider's value takes and its text reads follows the slider: the slider's root runs the callback on each value its port announces", async () => {
	const list = await facts({
		'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.0.0' } }),
		'components/ui/slider.tsx': 'import { Slider as P } from "radix-ui"\nexport function Slider(props: any) {\n\treturn <P.Root data-slot="slider" {...props} />\n}\n',
		'app/page.tsx': `import * as React from "react"
import { Slider } from "../components/ui/slider"
export default function Range() {
  const [value, setValue] = React.useState([200, 800])
  return <div data-range=""><span data-low="">{value[0]}</span><Slider value={value} onValueChange={(v) => setValue(v as [number, number])} /></div>
}
`,
	});
	const { found, out, declarations } = convert(list, '<div data-range=""><span data-low="">200</span><span data-slot="slider" dir="ltr" data-orientation="horizontal"><span data-slot="slider-track"><span data-slot="slider-range"></span></span><span><span role="slider" aria-valuenow="200" data-slot="slider-thumb"></span></span><span><span role="slider" aria-valuenow="800" data-slot="slider-thumb"></span></span></span></div>');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let value_0 = state([200,800]);']);
	assert.match(out, /<span data-low="">\{value_0\[0\]\}<\/span>/);
	assert.match(out, /<span data-slot="slider" dir="ltr" data-orientation="horizontal" onMmvalue=\{\(mmEvent\) => \(\(v\) => \(value_0 = v\)\)\(\(mmEvent as CustomEvent\)\.detail\)\}>/);
	await compiles(declarations, out);
});

test("a state a part's controlled prop only mirrors is not declared; the component's other state is, renumbered", async () => {
	const list = await facts({
		'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.0.0' } }),
		'app/page.tsx': `import * as React from "react"
import { Checkbox } from "radix-ui"
export default function Mixed() {
  const [on, setOn] = React.useState(true)
  const [count, setCount] = React.useState(0)
  return (
    <div data-mixed="">
      <Checkbox.Root checked={on} onCheckedChange={setOn} />
      <button type="button" onClick={() => setCount(count + 1)}>Add one</button>
      <span data-count={count}>{count}</span>
    </div>
  )
}
`,
	});
	const { found, out, declarations } = convert(list, '<div data-mixed=""><button type="button" role="checkbox" aria-checked="true" data-state="checked" value="on"></button><button type="button">Add one</button><span data-count="0">0</span></div>');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let count_0 = state(0);']);
	assert.ok(out.includes('<button type="button" role="checkbox" aria-checked="true" data-state="checked" value="on"></button>'), out);
	assert.ok(out.includes('onClick={() => (count_0 = count_0 + 1)}'), out);
	await compiles(declarations, out);
});

test("a menu Root's dir read from state is written on its trigger as the attribute its port reads, which the old page did not have; the checkbox that sets it is bound", async () => {
	const list = await facts({
		'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.0.0' } }),
		'app/page.tsx': `import * as React from "react"
import { DropdownMenu } from "radix-ui"
export default function Submenus() {
  const [rtl, setRtl] = React.useState(false)
  return (
    <div data-submenus="">
      <label><input type="checkbox" checked={rtl} onChange={(event) => setRtl(event.currentTarget.checked)} />Right-to-left</label>
      <DropdownMenu.Root dir={rtl ? "rtl" : "ltr"}>
        <DropdownMenu.Trigger data-slot="dropdown-menu-trigger">Open</DropdownMenu.Trigger>
        <DropdownMenu.Portal><DropdownMenu.Content data-slot="dropdown-menu-content" /></DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}
`,
	});
	const { found, out, declarations } = convert(list, '<div data-submenus=""><label><input type="checkbox">Right-to-left</label><button type="button" id="t" aria-haspopup="menu" aria-expanded="false" data-state="closed" data-slot="dropdown-menu-trigger">Open</button></div>');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let rtl_0 = state(false);']);
	assert.ok(out.includes('data-slot="dropdown-menu-trigger" data-mm-dir={rtl_0 ? "rtl" : "ltr"}>Open</button>'), out);
	assert.ok(out.includes('onInput={(event) => (rtl_0 = event.currentTarget.checked)}'), out);
	await compiles(declarations, out);
});

test("a dialog's open state the app's own button sets is found where that button opens the dialog's layer: it carries the state for the dialog to follow and takes its announced changes", async () => {
	const list = await facts({
		'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.0.0' } }),
		'components/ui/button.tsx': 'export function Button(props: any) {\n\treturn <button data-slot="button" {...props} />\n}\n',
		'components/ui/dialog.tsx': 'import { Dialog as P } from "radix-ui"\nexport function Dialog(props: any) {\n\treturn <P.Root data-slot="dialog" {...props} />\n}\nexport function DialogContent({ children, ...props }: any) {\n\treturn <P.Portal><P.Content data-slot="dialog-content" {...props}>{children}</P.Content></P.Portal>\n}\n',
		'app/page.tsx': `import * as React from "react"
import { Button } from "../components/ui/button"
import { Dialog, DialogContent } from "../components/ui/dialog"
export default function CommandBasic() {
  const [open, setOpen] = React.useState(false)
  return (
    <div data-command="">
      <Button type="button" onClick={() => setOpen(true)}>Open Menu</Button>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent><p>Calendar</p></DialogContent></Dialog>
    </div>
  )
}
`,
	});
	const html = '<div data-command=""><button data-slot="button" type="button">Open Menu</button></div>';
	assert.equal(convert(list, html).found, 0, 'a button that opens no layer on the page is not the dialog\'s opener');
	const { found, out, declarations } = convert(list, html, (el) => attr(el, 'data-slot') === 'button');
	assert.equal(found, 1);
	assert.deepEqual(declarations, ['let open_0 = state(false);']);
	assert.ok(out.includes('data-mm-open={(open_0) ? "true" : "false"}'), out);
	assert.ok(out.includes('onClick={() => (open_0 = true)}'), out);
	assert.ok(out.includes('onMmopen={(mmEvent) => (((v) => (open_0 = typeof v === "function" ? v(open_0) : v)))((mmEvent as CustomEvent).detail)}'), out);
	await compiles(declarations, out);
});
