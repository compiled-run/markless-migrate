// A submit or reset handler that reads its event's currentTarget (`new FormData(event.currentTarget)`) runs deferred on
// Markless, after the event has left the form and currentTarget is null: it reads the event's target, the form itself.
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
	const dir = await mkdtemp(join(tmpdir(), 'mm-state-target-'));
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
  const [sent, setSent] = React.useState("");
  return (
    <form data-saved="" onSubmit={async (event) => {
      event.preventDefault();
      await Promise.resolve();
      setSent(String(new FormData(event.currentTarget).get("q")));
    }} onReset={(event) => setSent(event.currentTarget.id)}>
      <input name="q" />
      <button type="button" onClick={(event) => setSent(event.currentTarget.type)}>Type</button>
      <p>{sent}</p>
    </form>
  );
}
`;

test("a submit or reset handler reads the form as its event's target, and any other handler's currentTarget is left as it is", async () => {
	const [fact] = await facts({ 'app/page.tsx': PAGE });
	assert.ok(fact);
	assert.equal(fact.refused, undefined, fact.refused);
	const root = body(parseDocument('<body><main><form data-saved=""><input name="q"><button type="button">Type</button><p></p></form></main></body>'));
	const plan = new ReactStatePlan([fact]);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	const submit = out.slice(out.indexOf('onSubmit={') + 'onSubmit={'.length, out.indexOf('} onReset={'));
	assert.match(submit, /new FormData\(event\.target\)/);
	assert.doesNotMatch(submit, /currentTarget/);
	assert.match(out, /onReset=\{\(event\) => \(sent_0 = event\.target\.id\)\}/);
	assert.match(out, /onClick=\{\(event\) => \(sent_0 = event\.currentTarget\.type\)\}/);
	// Run as a deferred Markless handler runs: currentTarget is gone by then, the target is the form.
	const form = { id: 'f' };
	const run = new Function('FormData', `let sent_0 = ""; const submit = ${submit}; return submit({ target: ${JSON.stringify(form)}, currentTarget: null, preventDefault() {} }).then(() => sent_0);`);
	class Data {
		readonly form: unknown;
		constructor(form: unknown) {
			if (!form) throw new TypeError("Failed to construct 'FormData'");
			this.form = form;
		}
		get(name: string) {
			return `${name} of ${(this.form as { id: string }).id}`;
		}
	}
	assert.equal(await run(Data), 'q of f');
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { state } from '@markless/core';\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], source);
});
