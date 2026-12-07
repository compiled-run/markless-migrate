// A component on React state whose state reaches what its Radix Root portals (src/library/react-state.ts `layer`): the
// render is found in the layer its trigger on the page opens (src/convert/react-state.ts), and the layer's markup is
// written with that state's bindings, in the page that declares it.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import { body, elementChildren, parseDocument, type Element } from '../src/convert/dom.ts';
import { ReactStatePlan } from '../src/convert/react-state.ts';
import { emitElement } from '../src/convert/tsrx.ts';
import { scanLibraries } from '../src/library/index.ts';
import type { StateComponent } from '../src/library/types.ts';

async function facts(files: Record<string, string>): Promise<StateComponent[]> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-layer-state-'));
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
import { Dialog } from "radix-ui"
export default function Page() {
  const [count, setCount] = React.useState(0)
  const [hasDestroyButton, setHasDestroyButton] = React.useState(true)
  return (
    <div data-dialogs="">
      <Dialog.Root>
        <Dialog.Trigger data-slot="dialog-trigger">open</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Content data-slot="dialog-content">
            <Dialog.Title data-slot="dialog-title">title</Dialog.Title>
            {hasDestroyButton && (
              <div>
                <button type="button" onClick={() => setHasDestroyButton(false)}>destroy me</button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <button type="button" onClick={() => setCount((c) => c + 1)}>{count}</button>
    </div>
  )
}
`;

const page = (controls: string) => body(parseDocument(`<body><main><div data-dialogs=""><button type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="${controls}" data-state="closed" data-slot="dialog-trigger">open</button><button type="button">0</button></div></main></body>`));
const layer = (key: string): Element[] => elementChildren(parseFragment(`<div role="dialog" id="${key}" data-state="closed" data-slot="dialog-content" tabindex="-1" hidden data-mm-layer="${key}"><h2 data-slot="dialog-title">title</h2><div><button type="button">destroy me</button></div></div>`) as unknown as Element);

test("state that reaches a Radix Root's Portal is found in the layer the Root's trigger opens: its markup there is bound, its state declared once", async () => {
	const list = await facts({ 'app/page.tsx': PAGE });
	assert.deepEqual(list.map((c) => c.refused), [undefined]);
	const root = page('dlg');
	const tops = layer('dlg');
	const plan = new ReactStatePlan(list);
	assert.equal(plan.add(root, undefined, undefined, [{ key: 'other', tops: layer('other') }, { key: 'dlg', tops }]), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.ok(out.includes('onClick={() => (count_0 = ((c) => c + 1)(count_0))}>{count_0}</button>'), out);
	const inLayer = emitElement(tops[0]!, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual([...new Set(declarations)], ['let count_0 = state(0);', 'let hasDestroyButton_0 = state(true);']);
	assert.ok(inLayer.includes('@if (hasDestroyButton_0) { <><div><button type="button" onClick={() => (hasDestroyButton_0 = false)}>destroy me</button></div></> }'), inLayer);
});

test('a layer no trigger of the match opens is not searched for its Portal', async () => {
	const list = await facts({ 'app/page.tsx': PAGE });
	assert.equal(new ReactStatePlan(list).add(page('dlg'), undefined, undefined, [{ key: 'other', tops: layer('other') }]), 0);
});
