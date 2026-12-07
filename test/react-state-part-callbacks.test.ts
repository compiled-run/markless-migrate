// A library callback the part runs on a DOM event (Radix Form.Root's onClearServerErrors, run after the app's submit
// and reset handlers) sets state as that event's handler does: composed after the app's own, as the library composes it.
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
	const dir = await mkdtemp(join(tmpdir(), 'mm-state-callbacks-'));
	try {
		for (const [rel, text] of Object.entries({ 'package.json': JSON.stringify({ name: 'state', dependencies: { next: '16.0.0', react: '19.0.0', 'radix-ui': '1.4.3' } }), ...files })) {
			await mkdir(join(dir, rel, '..'), { recursive: true });
			await writeFile(join(dir, rel), text);
		}
		return (await scanLibraries(dir)).stateComponents ?? [];
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

const PAGE = `import * as React from "react"
import { Form } from "radix-ui"
export default function Signup() {
  const [sent, setSent] = React.useState(0)
  const [error, setError] = React.useState("")
  return (
    <>
      <Form.Root data-slot="form" onClearServerErrors={() => setError("")} onSubmit={async (event) => {
        event.preventDefault();
        setSent(sent + 1);
        await wait(10);
        setError("taken");
      }} onReset={() => setSent(0)}>
        <Form.Field data-slot="form-field" name="user">
          <Form.Control data-slot="form-control" />
        </Form.Field>
        <Form.Submit data-slot="form-submit">Send</Form.Submit>
      </Form.Root>
      <p data-sent="">Sent {sent}</p>
      <p className="error">{error}</p>
    </>
  )
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
`;

const HTML = '<form data-slot="form"><div data-slot="form-field"><input data-slot="form-control" name="user"></div><button data-slot="form-submit" type="submit">Send</button></form><p data-sent="">Sent 0</p><p class="error"></p>';

test("Form.Root's onClearServerErrors runs after the app's submit handler, cancelled or not, and after a reset no handler cancelled", async () => {
	const [fact] = await facts({ 'app/page.tsx': PAGE });
	assert.ok(fact);
	assert.equal(fact.refused, undefined, fact.refused);
	const root = body(parseDocument(`<body><main>${HTML}</main></body>`));
	const plan = new ReactStatePlan([fact]);
	assert.equal(plan.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => plan.bind(el) });
	assert.deepEqual(declarations, ['let sent_0 = state(0);', 'let error_0 = state("");']);
	const submit = out.slice(out.indexOf('onSubmit={') + 'onSubmit={'.length, out.indexOf('} onReset={'));
	// The app's async handler first, then the clear whether or not it cancelled the submit; the cancel stays where the page reads it.
	assert.match(submit, /^\(mmEvent\) => \{ mmEvent\.preventDefault\(\);\n.*const mmOwn = \(async \(event\) => \{.*error_0 = "taken".*\}\)\(mmEvent\);\n\(\(\) => \(error_0 = ""\)\)\(mmEvent\);\nreturn mmOwn;\n\}$/s);
	assert.match(out, /onReset=\{\(mmEvent\) => \{\nconst mmOwn = \(\(\) => \(sent_0 = 0\)\)\(mmEvent\);\nif \(!mmEvent\.defaultPrevented\) \(\(\) => \(error_0 = ""\)\)\(mmEvent\);\nreturn mmOwn;\n\}\}/);
	// Run as the page runs it: the clear lands before the handler's awaited error, which then stays.
	const run = new Function(`let sent_0 = 0, error_0 = "old"; const submit = ${submit}; submit({ preventDefault() {} }); const now = [sent_0, error_0]; return new Promise((done) => setTimeout(() => done({ now, later: [sent_0, error_0] }), 50));`);
	assert.deepEqual(await run(), { now: [1, ''], later: [1, 'taken'] });
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { state } from '@markless/core';\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], source);
});
