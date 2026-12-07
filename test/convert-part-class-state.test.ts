// A library part the page shows as its own element (a Radix Separator.Root, Dialog.Content) whose className reads React
// state: written on that element as a class expression, as a host element's is (src/library/react-state.ts).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { body, parseDocument } from '../src/convert/dom.ts';
import { ReactStatePlan } from '../src/convert/react-state.ts';
import { emitElement } from '../src/convert/tsrx.ts';
import { scanLibraries } from '../src/library/index.ts';
import type { StateComponent } from '../src/library/types.ts';

async function facts(files: Record<string, string>): Promise<StateComponent[]> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-part-class-'));
	try {
		for (const [rel, text] of Object.entries({ 'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.0.0' } }), ...files })) {
			await mkdir(join(dir, rel, '..'), { recursive: true });
			await writeFile(join(dir, rel), text);
		}
		return (await scanLibraries(dir)).stateComponents ?? [];
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

const PAGE = `import * as React from "react"
import { Separator } from "radix-ui"
export default function Page() {
  const [dense, setDense] = React.useState(false)
  return (
    <div data-rows="">
      <Separator.Root data-slot="separator" className={dense ? "rule dense" : "rule"} />
      <label><input type="checkbox" checked={dense} onChange={(event) => setDense(event.target.checked)} /> dense</label>
    </div>
  )
}
`;

test("a library part's className read from state is written on the part's element, found on the page by the classes it shows at load", async () => {
	const list = await facts({ 'app/page.tsx': PAGE });
	assert.deepEqual(list.map((c) => c.refused), [undefined]);
	const html = (cls: string) => `<body><main><div data-rows=""><div data-slot="separator" role="none" data-orientation="horizontal" class="${cls}"></div><label><input type="checkbox"> dense</label></div></main></body>`;
	const other = body(parseDocument(html('line')));
	assert.equal(new ReactStatePlan(list).add(other), 0, 'a part showing classes the state does not give at load is not the instance');
	const root = body(parseDocument(html('rule')));
	const plan = new ReactStatePlan(list);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let dense_0 = state(false);']);
	assert.ok(out.includes('data-orientation="horizontal" class={dense_0 ? "rule dense" : "rule"}></div>'), out);
});
