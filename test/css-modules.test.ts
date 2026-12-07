// A CSS module's classes as the old site's build renamed them (src/convert/css-modules.ts), found by its rules' order and
// shape in a built stylesheet; a component on React state whose className reads them is written with the built names.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cssModuleClasses } from '../src/convert/css-modules.ts';
import { body, parseDocument } from '../src/convert/dom.ts';
import { ReactStatePlan } from '../src/convert/react-state.ts';
import { emitElement } from '../src/convert/tsrx.ts';
import { scanLibraries } from '../src/library/index.ts';
import type { StateComponent } from '../src/library/types.ts';

// As Vite writes it: empty rules dropped, nesting resolved, minified, other modules' rules around it.
const MODULE = `.trigger {
}
.box,
.sheet {
  position: fixed;
  padding: 50px;
}
@keyframes fade {
  from { opacity: 0; }
}
.open {
  &[data-state='open'] {
    animation: fade 150ms ease-out;
  }
}
.fast {
  animation-duration: 50ms;
}
@media (min-width: 640px) {
  .box { padding: 20px; }
}
`;
const BUILT = `._row_a1b2_1{display:flex}._box_x9_3,._sheet_x9_4{position:fixed;padding:50px}@keyframes _fade_x9_1{0%{opacity:0}}._open_x9_11[data-state=open]{animation:_fade_x9_1 .15s ease-out}._fast_x9_16{animation-duration:50ms}@media (min-width:640px){._box_x9_3{padding:20px}}._col_c3_1{display:grid}`;

test('a CSS module is found in a built stylesheet by its rules in order: each class its rules name gets its built name', () => {
	const names = cssModuleClasses(MODULE, ['._other_q_1{color:red}', BUILT]);
	assert.deepEqual(Object.fromEntries(names ?? []), { box: '_box_x9_3', sheet: '_sheet_x9_4', open: '_open_x9_11', fast: '_fast_x9_16' });
	assert.equal(cssModuleClasses(MODULE, ['._a_1{position:fixed}']), undefined, 'not built here');
	assert.equal(cssModuleClasses('.a { color: red; }', ['._a_1{color:red}._b_2{color:blue}']), undefined, 'a rule that more than one built rule fits is not taken');
	assert.equal(cssModuleClasses('.a { color: red; } .a.b { color: blue; }', ['._a_1{color:red}._c_2._b_3{color:blue}']), undefined, 'each class is one built name throughout');
});

async function facts(files: Record<string, string>): Promise<StateComponent[]> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-css-modules-'));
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

const PAGE = `import * as React from "react"
import styles from "./panel.module.css"
export default function Page() {
  const [animated, setAnimated] = React.useState(false)
  return (
    <div data-panel="">
      <div className={animated ? styles.box + " " + styles.open + " " + styles.fast : styles.box}>panel</div>
      <label><input type="checkbox" checked={animated} onChange={(event) => setAnimated(event.target.checked)} /> animated</label>
    </div>
  )
}
`;

test("a className that reads a CSS module's classes beside state is written with the classes' built names, found on the page by the one it shows at load", async () => {
	const list = await facts({ 'app/page.tsx': PAGE, 'app/panel.module.css': MODULE });
	assert.deepEqual(list.map((c) => c.refused), [undefined]);
	assert.deepEqual(list[0]!.slots!.filter((s) => s.kind === 'class').map((s) => [s.module, s.local]), [['app/panel.module.css', 'box'], ['app/panel.module.css', 'open'], ['app/panel.module.css', 'fast']]);
	const names = cssModuleClasses(MODULE, [BUILT]);
	const root = body(parseDocument('<body><main><div data-panel=""><div class="_box_x9_3">panel</div><label><input type="checkbox"> animated</label></div></main></body>'));
	assert.equal(new ReactStatePlan(list).add(root), 0, 'a class whose built name is not known leaves the component in React');
	const plan = new ReactStatePlan(list, (module, local) => (module === 'app/panel.module.css' ? names?.get(local) : undefined));
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let animated_0 = state(false);']);
	assert.ok(out.includes('class={animated_0 ? "_box_x9_3" + " " + "_open_x9_11" + " " + "_fast_x9_16" : "_box_x9_3"}>panel</div>'), out);
});
