// A component whose state gives Radix Form fields their server errors (serverInvalid, a message's forceMatch, a message
// rendered under a condition) is converted: the state plan writes what the state gives each field on its element, where
// parts/radix/form.ts reads it, and leaves the messages, which the page shows none of at load, to RadixFormPlan.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import { body, parseDocument } from '../src/convert/dom.ts';
import { RadixFormPlan, radixForms } from '../src/convert/radix-form.ts';
import { ReactStatePlan } from '../src/convert/react-state.ts';
import { emitChildren, emitElement, mergeBindings } from '../src/convert/tsrx.ts';
import { scanLibraries } from '../src/library/index.ts';
import type { StateComponent } from '../src/library/types.ts';
import type { Element } from '../src/convert/dom.ts';

async function facts(files: Record<string, string>): Promise<StateComponent[]> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-radix-form-server-'));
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

// The Cypress story of radix-ui 1.4.3's apps/storybook/stories/form.stories.tsx, cut down to its server-side fields.
const SOURCE = `import * as React from 'react';
import { Form } from 'radix-ui';

export default function Signup() {
  const [serverErrors, setServerErrors] = React.useState<{ email?: boolean; pin?: boolean }>({});
  return (
    <>
      <Form.Root data-slot="form">
        <Form.Field data-slot="form-field" name="name">
          <Form.Label data-slot="form-label">Name (required)</Form.Label>
          <Form.Control data-slot="form-control" type="text" required />
          <Form.Message data-slot="form-message" match="valueMissing" />
        </Form.Field>
        <Form.Field data-slot="form-field" name="email" serverInvalid={serverErrors.email}>
          <Form.Label data-slot="form-label">Email</Form.Label>
          <Form.Control data-slot="form-control" type="email" />
          <Form.Message data-slot="form-message" match="typeMismatch" />
          {serverErrors.email ? (
            <Form.Message data-slot="form-message">Email is actually required server side!</Form.Message>
          ) : null}
        </Form.Field>
        <Form.Field data-slot="form-field" name="pin" serverInvalid={serverErrors.pin}>
          <Form.Label data-slot="form-label">Pin (4 digits)</Form.Label>
          <Form.Control data-slot="form-control" type="text" pattern="\\d{4,4}" />
          <Form.Message data-slot="form-message" match="patternMismatch" forceMatch={serverErrors.pin} />
        </Form.Field>
        <Form.Submit data-slot="form-submit">submit</Form.Submit>
      </Form.Root>
      <button type="button" onClick={() => setServerErrors({ email: true, pin: true })}>{serverErrors.email ? 'Checked' : 'Check on the server'}</button>
    </>
  );
}
`;

const PAGE = `<div id="root"><form data-slot="form"><div data-slot="form-field"><label data-slot="form-label" for="radix-_r_0_">Name (required)</label><input title="" data-slot="form-control" required id="radix-_r_0_" type="text" name="name"></div><div data-slot="form-field"><label data-slot="form-label" for="radix-_r_2_">Email</label><input title="" data-slot="form-control" id="radix-_r_2_" type="email" name="email"></div><div data-slot="form-field"><label data-slot="form-label" for="radix-_r_4_">Pin (4 digits)</label><input title="" data-slot="form-control" pattern="\\d{4,4}" id="radix-_r_4_" type="text" name="pin"></div><button type="submit" data-slot="form-submit">submit</button></form><button type="button">Check on the server</button></div>`;

test("the state's server errors reach each field's element, and its messages stay the form plan's arms", async () => {
	const [fact] = await facts({ 'app/page.tsx': SOURCE });
	assert.ok(fact);
	assert.equal(fact.refused, undefined, fact.refused);
	const root = body(parseDocument(`<body>${PAGE}</body>`));
	const forms = new RadixFormPlan(radixForms('app/page.tsx', SOURCE));
	assert.equal(forms.add('/', root, (html) => emitChildren(parseFragment(html) as unknown as Element)), 1, forms.notes.join('\n'));
	const states = new ReactStatePlan([fact]);
	assert.equal(states.add(root), 1);
	const declarations: string[] = [];
	const out = emitElement(root.childNodes[0] as never, { declarations, bind: (el) => mergeBindings(forms.bind(el), states.bind(el)) });
	assert.ok(declarations.includes('let serverErrors_0 = state({});'), declarations.join('\n'));
	// Each server-side field carries its serverInvalid and what its messages are given, in source order.
	assert.match(out, /<div data-slot="form-field" data-valid=\{rf0\.v\["email"\]\} data-invalid=\{rf0\.i\["email"\]\} data-mm-server-invalid=\{serverErrors_0\.email\} data-mm-rf-given=\{"" \+ \(\(serverErrors_0\.email\) \? "1" : "0"\)\}>/);
	assert.match(out, /<div data-slot="form-field" data-valid=\{rf0\.v\["pin"\]\} data-invalid=\{rf0\.i\["pin"\]\} data-mm-server-invalid=\{serverErrors_0\.pin\} data-mm-rf-given=\{"" \+ \(\(serverErrors_0\.pin\) \? "1" : "0"\)\}>/);
	assert.match(out, /aria-invalid=\{rf0\.a\["email"\]\}/);
	// The messages are the form plan's arms alone: the server message shows while the field's given value is "1".
	assert.match(out, /@if \(rf0\.s\[2\]\) \{ <span id="radix-rf0m2" data-slot="form-message">Email is actually required server side!<\/span> \}<\/div>/);
	assert.equal(out.match(/Email is actually required server side!/g)?.length, 1);
	assert.match(forms.files().get('radix-forms.ts')!, /\{"field":"email","id":"radix-rf0m2","when":0\},\{"field":"pin","id":"radix-rf0m3","match":"patternMismatch","force":0\}/);
	assert.match(out, /onClick=\{\(\) => \(serverErrors_0 = \{ email: true, pin: true \}\)\}/);
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const source = `import { state } from '@markless/core';\nconst mount = (_: string) => {};\nexport default function Page() @{\n\t${declarations.join('\n\t')}\n\t${out}\n}\n`;
	const result = await compileTsrxModule({ filename: 'pages/t.tsrx', source, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], source);
});
