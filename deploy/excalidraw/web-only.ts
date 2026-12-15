import ts from 'typescript';

/**
 * Emscripten's woff2 loader as a web-only build (`-s ENVIRONMENT=web`) would emit it: each `if (ENVIRONMENT_IS_NODE)` statement, found in the
 * syntax tree, is replaced by its `else` branch, so the Node-only reads (`process`, `require`, `__dirname`) are gone. Fails when there is none.
 */
export function webOnly(source: string, file: string): string {
	const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const found: ts.IfStatement[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isIfStatement(node) && ts.isIdentifier(node.expression) && node.expression.text === 'ENVIRONMENT_IS_NODE') found.push(node);
		else ts.forEachChild(node, visit);
	};
	visit(tree);
	if (!found.length) throw new Error(`${file}: no \`if (ENVIRONMENT_IS_NODE)\` statement to drop; the loader's shape changed`);
	let out = source;
	for (const node of found.reverse()) out = `${out.slice(0, node.getStart(tree))}${node.elseStatement ? node.elseStatement.getText(tree) : ''}${out.slice(node.end)}`;
	return out;
}
