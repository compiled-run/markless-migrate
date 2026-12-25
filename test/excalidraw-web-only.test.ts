import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webOnly } from '../deploy/excalidraw/web-only.ts';

test('each if (ENVIRONMENT_IS_NODE) statement gives way to its else branch', () => {
	const source = 'let a;\nif (ENVIRONMENT_IS_NODE) {\n  a = require("fs");\n  process.on("x", f);\n} else if (ENVIRONMENT_IS_SHELL) {\n  a = 1;\n} else {\n  a = 2;\n}\nif (ENVIRONMENT_IS_NODE) b = __dirname;\nuse(a);\n';
	const out = webOnly(source, 'bindings.ts');
	assert.equal(out, 'let a;\nif (ENVIRONMENT_IS_SHELL) {\n  a = 1;\n} else {\n  a = 2;\n}\n\nuse(a);\n');
});

test('the Node test inside another branch is dropped too, and other tests are kept', () => {
	const out = webOnly('if (ready) {\n  if (ENVIRONMENT_IS_NODE) { require("x"); }\n  go();\n}\nif (ENVIRONMENT_IS_WEB) web();\n', 'b.ts');
	assert.equal(out, 'if (ready) {\n  \n  go();\n}\nif (ENVIRONMENT_IS_WEB) web();\n');
});

test('a loader without the shape it expects stops the vendoring', () => {
	assert.throws(() => webOnly('if (typeof process !== "undefined") require("fs");\n', 'b.ts'), /no `if \(ENVIRONMENT_IS_NODE\)` statement/);
});
