// Drafts a .tsrx from one of the original's .tsx files: layout components become plain elements with the classes the
// original's own kit gives them, `&&`, `?:` and `.map` become @if and @for, labels become their message keys. The logic
// above the markup is copied as it stands, to be written by hand; what the script cannot decide is marked TODO.
// Usage: UMAMI=<original's folder> node from-react.mjs <file.tsx>              (prints the draft)
//        UMAMI=<original's folder> node from-react.mjs --all <output folder>   (drafts every component)
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.UMAMI;
const req = createRequire(`${root}/package.json`);
const ts = req('typescript');
const React = req('react');
const { renderToStaticMarkup } = req('react-dom/server');
const zen = await import(pathToFileURL(`${root}/node_modules/@umami/react-zen/dist/index.mjs`).href);
const lucide = req('lucide-react');

const messagesTs = readFileSync(`${root}/src/components/messages.ts`, 'utf8');
const keys = {};
for (const m of messagesTs.matchAll(/^ {2}(\w+): '((?:label|message)\.[^']+)'/gm)) keys[(m[2].startsWith('label') ? 'labels.' : 'messages.') + m[1]] = m[2];

let source;
const imports = new Map();
let lines = [];
const K = ts.SyntaxKind;
const text = (n) => n.getText(source);
const LAYOUT = new Set(['Row', 'Column', 'Grid', 'Box', 'Flexbox', 'Text', 'Heading', 'Icon', 'Button', 'Loading', 'Label', 'StatusLight', 'Alert', 'AlertTitle']);
const styleProps = new Set('display color backgroundColor border borderWidth borderColor borderRadius shadow padding paddingX paddingY paddingTop paddingRight paddingBottom paddingLeft margin marginX marginY marginTop marginRight marginBottom marginLeft spaceX spaceY width minWidth maxWidth height minHeight maxHeight position textAlign top right bottom left overflow overflowX overflowY cursor opacity pointerEvents alignContent alignItems alignSelf justifyContent justifyItems justifySelf flexBasis flexGrow flexShrink fill gridArea gridRow gridColumn order zIndex theme hover focus active as className style direction wrap gap gapX gapY reverse size weight align spacing lineHeight whitespace wordBreak transform indent verticalAlign truncate italic underline strikethrough columns rows autoFlow variant rotate strokeWidth strokeColor fillColor icon placement'.split(' '));
const isIcon = (name) => (imports.get(name) ?? '').includes('components/icons') || imports.get(name) === 'lucide-react';
const isSvg = (name) => (imports.get(name) ?? '').includes('components/svg');
const kebab = (s) => (lucide[s]?.displayName ?? s).replace(/([a-z])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').replace(/([a-zA-Z])(\d)/g, '$1-$2').toLowerCase().replace(/-/g, '');

/** The value of a literal expression, or undefined when it is not one. */
function literal(n) {
	if (!n) return { v: true };
	if (ts.isStringLiteralLike(n)) return { v: n.text };
	if (ts.isJsxExpression(n)) return literal(n.expression);
	if (ts.isNumericLiteral(n)) return { v: Number(n.text) };
	if (n.kind === K.TrueKeyword) return { v: true };
	if (n.kind === K.FalseKeyword) return { v: false };
	if (n.kind === K.UndefinedKeyword || (ts.isIdentifier(n) && n.text === 'undefined')) return { v: undefined };
	if (ts.isPrefixUnaryExpression(n) && ts.isNumericLiteral(n.operand)) return { v: -Number(n.operand.text) };
	if (ts.isObjectLiteralExpression(n)) {
		const o = {};
		for (const p of n.properties) {
			const v = ts.isPropertyAssignment(p) ? literal(p.initializer) : undefined;
			if (!v) return undefined;
			o[ts.isStringLiteralLike(p.name) ? p.name.text : text(p.name)] = v.v;
		}
		return { v: o };
	}
	return undefined;
}

/** What the original's kit renders for these props: tag, class and attributes. */
function shell(name, props) {
	const child = name === 'Icon' ? React.createElement('svg') : 'x';
	const html = renderToStaticMarkup(React.createElement(zen[name], props, child));
	const style = html.match(/^<style[^>]*>([\s\S]*?)<\/style>/);
	const rest = style ? html.slice(style[0].length) : html;
	const m = rest.match(/^<(\w+)([^>]*)>/);
	const attrs = {};
	for (const a of m[2].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2].replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&gt;/g, '>').replace(/&quot;/g, "'");
	const svg = rest.match(/<svg([^>]*)>/);
	if (name === 'Icon' && svg) for (const a of svg[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[`svg:${a[1]}`] = a[2];
	if (name === 'Grid') {
		// Its widths by breakpoint come in a style sheet per element: here they are variables one rule reads (.cols, .rows)
		delete attrs.id;
		for (const [prop, short] of [['columns', 'cols'], ['rows', 'rows']]) {
			const v = props[prop];
			if (v && typeof v === 'object') {
				attrs.class = `${attrs.class ?? ''} ${short}`.trim();
				attrs.style = [attrs.style, ...Object.entries(v).map(([bp, w]) => `--${short}${bp === 'base' ? '' : `-${bp}`}:${/^\d+$/.test(w) ? `repeat(${w}, minmax(0, 1fr))` : w}`)].filter(Boolean).join(';');
			}
		}
	}
	return { tag: m[1], attrs };
}

const q = (s) => (s.includes("'") ? '`' + s + '`' : `'${s}'`);
const attr = (k, v) => (v === '' ? k : `${k}="${v.replaceAll('"', '&quot;')}"`);
const EVENTS = { onPress: 'onClick', onMouseOver: 'onMouseover', onMouseOut: 'onMouseout', onMouseEnter: 'onMouseenter', onMouseLeave: 'onMouseleave', onKeyDown: 'onKeydown', onDoubleClick: 'onDblclick' };
const NAMES = { className: 'class', htmlFor: 'for', isDisabled: 'disabled', autoFocus: 'autofocus', tabIndex: 'tabindex', srcSet: 'srcset', colSpan: 'colspan', rowSpan: 'rowspan' };

/** An expression as it goes into markup or code: labels to message keys, JSX inside converted. */
function expr(n) {
	let out = '';
	let at = n.getStart(source);
	const walk = (c) => {
		if (ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c) || ts.isJsxFragment(c)) {
			out += source.text.slice(at, c.getStart(source)) + jsx(c, 0).join('\n');
			at = c.getEnd();
			return;
		}
		if (ts.isPropertyAccessExpression(c) && keys[text(c)]) {
			out += source.text.slice(at, c.getStart(source)) + `'${keys[text(c)]}'`;
			at = c.getEnd();
			return;
		}
		ts.forEachChild(c, walk);
	};
	walk(n);
	return out + source.text.slice(at, n.getEnd());
}

const tab = (d) => '\t'.repeat(d);
const strip = (n) => (ts.isParenthesizedExpression(n) ? strip(n.expression) : n);
const isJsx = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n);
const hasJsx = (n) => isJsx(n) || !!ts.forEachChild(n, (c) => hasJsx(c) || undefined);

function block(n, d) {
	n = strip(n);
	if (isJsx(n)) return jsx(n, d);
	if (n.kind === K.NullKeyword || text(n) === 'undefined') return [];
	return holder(n, d);
}

/** A `{…}` child. */
function holder(n, d) {
	n = strip(n);
	if (isJsx(n)) return jsx(n, d);
	if (ts.isStringLiteralLike(n)) return [tab(d) + n.text];
	if (hasJsx(n)) {
		if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.AmpersandAmpersandToken) return [`${tab(d)}@if (${expr(n.left)}) {`, ...block(n.right, d + 1), `${tab(d)}}`];
		if (ts.isConditionalExpression(n)) {
			const no = block(n.whenFalse, d + 1);
			// One @if straight inside another's @else is an @else if
			if (/^\t*@if /.test(no[0] ?? '') && no.at(-1) === `${tab(d + 1)}}` && !no.slice(1, -1).some((l) => l.startsWith(`${tab(d + 1)}@`)))
				return [`${tab(d)}@if (${expr(n.condition)}) {`, ...block(n.whenTrue, d + 1), `${tab(d)}} @else ${no[0].trim()}`, ...no.slice(1).map((l) => l.replace(/^\t/, ''))];
			return [`${tab(d)}@if (${expr(n.condition)}) {`, ...block(n.whenTrue, d + 1), ...(no.length ? [`${tab(d)}} @else {`, ...no] : []), `${tab(d)}}`];
		}
		if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'map') {
			const fn = n.arguments[0];
			const [item, index] = fn.parameters ?? [];
			let body = fn.body;
			let pre = [];
			if (body && ts.isBlock(body)) {
				const ret = body.statements.find(ts.isReturnStatement);
				pre = body.statements.filter((s) => s !== ret).map((s) => `${tab(d + 1)}${expr(s)}`);
				body = ret?.expression;
			}
			if (item && body) {
				body = strip(body);
				const open = ts.isJsxElement(body) ? body.openingElement : body;
				const key = open.attributes?.properties.find((p) => ts.isJsxAttribute(p) && text(p.name) === 'key');
				return [`${tab(d)}@for (const ${text(item.name)} of ${expr(n.expression.expression)}${index ? `; index ${text(index.name)}` : ''}; key ${key ? expr(key.initializer.expression ?? key.initializer) : 'TODO'}) {`, ...pre, ...block(body, d + 1), `${tab(d)}}`];
			}
		}
		return [`${tab(d)}{/* TODO */ ${expr(n)}}`];
	}
	return [`${tab(d)}{${expr(n)}}`];
}

function children(kids, d) {
	const out = [];
	for (const c of kids) {
		if (ts.isJsxText(c)) {
			const t = c.text.replace(/\s*\n\s*/g, '\n').split('\n').filter((l) => l.trim()).join(' ');
			if (t.trim()) out.push(tab(d) + t);
		} else if (ts.isJsxExpression(c)) {
			if (c.expression) out.push(...holder(c.expression, d));
		} else out.push(...jsx(c, d));
	}
	return out;
}

function jsx(n, d) {
	if (ts.isJsxFragment(n)) return [`${tab(d)}<>`, ...children(n.children, d + 1), `${tab(d)}</>`];
	const open = ts.isJsxElement(n) ? n.openingElement : n;
	const kids = ts.isJsxElement(n) ? n.children : [];
	let name = text(open.tagName);
	const own = [];
	const props = {};
	const cond = [];
	for (const p of open.attributes.properties) {
		if (ts.isJsxSpreadAttribute(p)) {
			own.push(`{...${expr(p.expression)}}`);
			continue;
		}
		const k = text(p.name);
		if (k === 'key') continue;
		const init = p.initializer && ts.isJsxExpression(p.initializer) ? p.initializer.expression : p.initializer;
		if (LAYOUT.has(name) && styleProps.has(k)) {
			const v = literal(p.initializer);
			if (v) {
				props[k] = v.v;
				continue;
			}
			const c = strip(init);
			if (ts.isConditionalExpression(c)) {
				const a = literal(strip(c.whenTrue));
				const b = literal(strip(c.whenFalse));
				if (a && b) {
					cond.push([k, expr(c.condition), a.v, b.v]);
					continue;
				}
			}
			own.push(`/* TODO ${k}={${expr(init)}} */`);
			continue;
		}
		if (k === 'style') {
			const v = literal(p.initializer);
			if (v) {
				own.push(attr('style', Object.entries(v.v).map(([a, b]) => `${a.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${typeof b === 'number' && !/^(flex|opacity|zIndex|order|lineHeight|fontWeight)/.test(a) ? `${b}px` : b}`).join(';')));
				continue;
			}
		}
		const to = EVENTS[k] ?? NAMES[k] ?? k;
		if (!p.initializer) own.push(to);
		else if (ts.isStringLiteral(p.initializer)) own.push(attr(to, p.initializer.text));
		else own.push(`${to}={${expr(init)}}`);
	}
	let attrs = [];
	if (LAYOUT.has(name)) {
		const make = (pick) => shell(name, { ...props, ...Object.fromEntries(cond.map(([k, , a, b]) => [k, pick ? a : b])) });
		const same = new Set(cond.map((c) => c[1])).size <= 1;
		const a = make(true);
		const b = cond.length ? make(false) : a;
		if (!same) own.push(`/* TODO several tests: ${cond.map((c) => `${c[0]}=${c[1]}`).join(' | ').replaceAll('*/', '')} */`);
		for (const k of new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)])) {
			if (k.startsWith('svg:') || k === 'disabled') continue;
			const x = a.attrs[k];
			const y = b.attrs[k];
			attrs.push(x === y ? attr(k, x) : `${k}={${cond[0][1]} ? ${x === undefined ? 'undefined' : q(x)} : ${y === undefined ? 'undefined' : q(y)}}`);
		}
		if (name === 'Icon') {
			const svg = kids.find((c) => !ts.isJsxText(c));
			const extra = Object.entries(a.attrs).filter(([k]) => k.startsWith('svg:')).map(([k, v]) => attr(k.slice(4), v));
			const inner = [];
			const put = (c) => {
				c = strip(c);
				if (ts.isJsxExpression(c)) return put(c.expression);
				if (ts.isConditionalExpression(c)) {
					inner.push(`${tab(d + 1)}@if (${expr(c.condition)}) {`);
					put(c.whenTrue);
					inner.push(`${tab(d + 1)}} @else {`);
					put(c.whenFalse);
					inner.push(`${tab(d + 1)}}`);
					return;
				}
				if (ts.isJsxSelfClosingElement(c)) {
					const g = text(c.tagName);
					inner.push(`${tab(d + 1)}<${isIcon(g) ? `lucide.${kebab(g)}` : g} ${extra.join(' ')} />`);
					return;
				}
				inner.push(`${tab(d + 1)}{/* TODO icon, ${extra.join(' ')} */ ${expr(c)}}`);
			};
			if (svg) put(svg);
			return [`${tab(d)}<span ${[...attrs, ...own].join(' ')}>`, ...inner, `${tab(d)}</span>`];
		}
		if (name === 'Button' && !cond.length && !props.className) attrs = attrs.map((x) => (x.startsWith('class=') ? `class={button('${props.variant ?? 'default'}'${props.size ? `, '${props.size}'` : ''})}` : x));
		if (name === 'Button' || name === 'Loading') attrs = attrs.filter((x) => !x.startsWith('tabindex'));
		name = a.tag;
		if (kids.length === 0 && zen[text(open.tagName)] === zen.Loading) return [`${tab(d)}<Loading ${JSON.stringify(props)} />`];
	} else if (isIcon(name)) name = `lucide.${kebab(name)}`;
	else if (name === 'Link') name = 'a';
	const head = `${name}${[...attrs, ...own].map((x) => ` ${x}`).join('')}`;
	const inside = children(kids, d + 1);
	if (!inside.length) return [`${tab(d)}<${head}${/^[a-z]+$/.test(name) && !['img', 'input', 'br', 'hr', 'canvas'].includes(name) ? `></${name}>` : ' />'}`];
	if (inside.length === 1 && inside[0].length + head.length < 150 && !inside[0].includes('@')) return [`${tab(d)}<${head}>${inside[0].trim()}</${name}>`];
	return [`${tab(d)}<${head}>`, ...inside, `${tab(d)}</${name}>`];
}

function draft(file) {
	source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	imports.clear();
	lines = [];
	for (const s of source.statements) if (ts.isImportDeclaration(s)) for (const e of s.importClause?.namedBindings?.elements ?? []) imports.set(e.name.text, s.moduleSpecifier.text);
	for (const s of source.statements) {
		if (ts.isImportDeclaration(s)) continue;
		let fn = s;
		let name = s.name?.text;
		if (ts.isVariableStatement(s)) {
			const dec = s.declarationList.declarations[0];
			fn = strip(dec.initializer ?? dec);
			name = text(dec.name);
		}
		if (!(fn.parameters && fn.body && hasJsx(fn.body))) {
			lines.push(`${expr(s)}\n`);
			continue;
		}
		const params = fn.parameters.map(text).join(', ');
		lines.push(`export function ${name ?? 'Page'}(${params}) @{`);
		const statements = ts.isBlock(fn.body) ? fn.body.statements : [];
		const last = statements.at(-1);
		for (const b of statements) if (b !== last) lines.push(`\t${expr(b)}`);
		const shown = ts.isBlock(fn.body) ? last?.expression : fn.body;
		lines.push(shown ? `\n${block(shown, 1).join('\n')}` : `\t${expr(last)}`);
		lines.push('}\n');
	}
	return lines.join('\n');
}

if (process.argv[2] === '--all') {
	const out = process.argv[3];
	for (const file of globSync('{app,components}/**/*.tsx', { cwd: `${root}/src` })) {
		if (/\.test\.tsx$|^app\/api\//.test(file)) continue;
		const to = `${out}/${file.replace(/x$/, 'rx')}`;
		mkdirSync(dirname(to), { recursive: true });
		try {
			writeFileSync(to, draft(`${root}/src/${file}`));
		} catch (error) {
			console.log(`failed: ${file}: ${error.message}`);
		}
	}
} else console.log(draft(process.argv[2]));
