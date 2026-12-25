import { before } from './prism-manual.ts';
import 'prismjs/components/prism-core.js';
// The languages prism-react-renderer bundles, in its order, that the tsx grammar is built from.
import 'prismjs/components/prism-markup.js';
import 'prismjs/components/prism-regex.js';
import 'prismjs/components/prism-clike.js';
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-javadoclike.js';
import 'prismjs/components/prism-css.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-jsdoc.js';
import 'prismjs/components/prism-js-extras.js';
import 'prismjs/components/prism-jsx.js';
import 'prismjs/components/prism-tsx.js';

export type PrismLike = { languages: Record<string, unknown>; tokenize: (code: string, grammar: unknown) => unknown[]; hooks: { run: (name: string, env: unknown) => void } };
const page = window as unknown as { Prism?: unknown };
export const Prism = page.Prism as PrismLike;
page.Prism = before;
