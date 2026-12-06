// A handler may declare a local under its component's state name (`const data = …` beside `const [data, setData]`):
// inside the local's scope the name is the local, outside it the state. Each case compiles.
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
	const dir = await mkdtemp(join(tmpdir(), 'mm-state-shadow-'));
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
export default function Saved() {
  const [data, setData] = React.useState({})
  return (
    <form data-saved="" onSubmit={(event) => {
      event.preventDefault();
      const data = { sent: event.type };
      setData(data);
    }}>
      <input name="q" />
      <button type="button" onClick={() => {
        for (const data of [1]) void data;
        setData({ ...data, kept: true });
      }}>Keep</button>
      <pre>{JSON.stringify(data)}</pre>
    </form>
  )
}
`;

test("a handler's local under the state's name is its own inside its scope, and the state outside it", async () => {
	const [fact] = await facts({ 'app/page.tsx': PAGE });
	assert.ok(fact);
	assert.equal(fact.refused, undefined, fact.refused);
	const root = body(parseDocument('<body><main><form data-saved=""><input name="q"><button type="button">Keep</button><pre>{}</pre></form></main></body>'));
	const plan = new ReactStatePlan([fact]);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let data_0 = state({});']);
	// The submit's local is read as itself and given to the state.
	assert.match(out, /const data = \{ sent: event\.type \};\s+\(data_0 = data\);/);
	// The loop's local ends with its loop: the spread after it reads the state.
	assert.match(out, /for \(const data of \[1\]\) void data;\s+\(data_0 = \{ \.\.\.data_0, kept: true \}\);/);
	assert.match(out, /<pre>\{JSON\.stringify\(data_0\)\}<\/pre>/);
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { state } from '@markless/core';\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], source);
});
