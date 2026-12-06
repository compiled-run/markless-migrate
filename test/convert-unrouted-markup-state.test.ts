// A markup expression on React state that Markless cannot keep current as written (a class list built as an array and
// joined) is read through a computed() of it (src/library/react-state.ts), so the page compiles and follows the state.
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
	const dir = await mkdtemp(join(tmpdir(), 'mm-unrouted-'));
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

async function diagnostics(declarations: string[], out: string): Promise<string[]> {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { computed, state } from '@markless/core';\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	return collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => d.code);
}

const PAGE = `import * as React from "react"
export default function Page() {
  const [animated, setAnimated] = React.useState(false)
  const [count, setCount] = React.useState(0)
  return (
    <div data-panel="">
      <div className={["box", animated && "open", animated && "fast"].filter(Boolean).join(" ")} title={count > 0 ? "counted" : "none"}>{[count, "times"].join(" ")}</div>
      <label><input type="checkbox" checked={animated} onChange={(event) => setAnimated(event.target.checked)} /> animated</label>
      <button type="button" onClick={() => setCount(count + 1)}>count</button>
    </div>
  )
}
`;

test('a class list built as an array and joined is a computed() the class reads; an expression Markless keeps current as it is stays written in place', async () => {
	const list = await facts({ 'app/page.tsx': PAGE });
	assert.deepEqual(list.map((c) => c.refused), [undefined]);
	const root = body(parseDocument('<body><main><div data-panel=""><div class="box" title="none">0 times</div><label><input type="checkbox"> animated</label><button type="button">count</button></div></main></body>'));
	const plan = new ReactStatePlan(list);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let animated_0 = state(false);', 'let count_0 = state(0);', 'const className2_0 = computed(() => ["box", animated_0 && "open", animated_0 && "fast"].filter(Boolean).join(" "));', 'const text3_0 = computed(() => [count_0, "times"].join(" "));']);
	assert.ok(out.includes('<div class={className2_0} title={count_0 > 0 ? "counted" : "none"}>{text3_0}</div>'), out);
	assert.deepEqual(await diagnostics(declarations, out), []);
});
