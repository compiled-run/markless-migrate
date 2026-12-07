// A Radix Dialog.Root whose modal prop reads React state (src/library/react-state.ts): the state is written on the
// dialog's trigger as data-mm-modal (src/convert/parts.ts CONFIG_PROPS), which parts/radix/dialog.ts reads as it opens.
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
	const dir = await mkdtemp(join(tmpdir(), 'mm-dialog-modal-'));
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
  const [modal, setModal] = React.useState(true)
  return (
    <div data-dialogs="">
      <Dialog.Root modal={modal}>
        <Dialog.Trigger data-slot="dialog-trigger">open</Dialog.Trigger>
        <Dialog.Portal><Dialog.Content data-slot="dialog-content"><Dialog.Title>title</Dialog.Title></Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      <label><input type="checkbox" checked={modal} onChange={(event) => setModal(event.target.checked)} /> modal</label>
    </div>
  )
}
`;

test("a Dialog.Root's modal read from state is written on its trigger as data-mm-modal, which the old page did not have; the checkbox that sets it is bound", async () => {
	const list = await facts({ 'app/page.tsx': PAGE });
	assert.deepEqual(list.map((c) => c.refused), [undefined]);
	const root = body(parseDocument('<body><main><div data-dialogs=""><button type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="d" data-state="closed" data-slot="dialog-trigger">open</button><label><input type="checkbox" checked=""> modal</label></div></main></body>'));
	const plan = new ReactStatePlan(list);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let modal_0 = state(true);']);
	assert.ok(out.includes('data-slot="dialog-trigger" data-mm-modal={(modal_0) ? "true" : "false"}>open</button>'), out);
	assert.ok(out.includes('onInput={(event) => (modal_0 = event.target.checked)}'), out);
});
