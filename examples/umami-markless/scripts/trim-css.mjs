// The original's kit ships one style sheet with every class it could ever need (styles/zen.css, 405 KB). Like Tailwind
// would, this keeps the rules whose classes stand somewhere in the port.
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import postcss from 'postcss';

const used = new Set();
for (const file of globSync([
	'components/**/*.tsrx',
	'pages/**/*.tsrx',
	'lib/**/*.{ts,tsrx}',
	'server/**/*.ts',
	'document.tsrx',
]))
	for (const word of readFileSync(file, 'utf8').split(/[\s"'`<>{}]+/)) used.add(word);
// A class may hold quotes itself ([&_svg:not([class*='size-'])]:size-4): those are looked for as a whole
const text = globSync(['components/**/*.tsrx', 'lib/**/*.{ts,tsrx}'])
	.map((file) => readFileSync(file, 'utf8'))
	.join('\n');
const isUsed = (name) => used.has(name) || (/['"<>{}]/.test(name) && text.includes(name));
const classesIn = (selector) =>
	[...selector.matchAll(/\.((?:\\[0-9a-f]{1,6} ?|\\.|[\w-]|[\u0080-\uffff])+)/gi)].map(([, name]) =>
		name
			.replace(/\\([0-9a-f]{1,6}) ?/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
			.replace(/\\(.)/g, '$1'),
	);

const sheet = postcss.parse(readFileSync('styles/zen.css', 'utf8'));
sheet.walkRules((rule) => {
	if (rule.parent.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return;
	const kept = rule.selectors.filter((selector) => classesIn(selector).every(isUsed));
	if (kept.length === 0) rule.remove();
	else rule.selectors = kept;
});
for (let empty = 1; empty;) {
	empty = 0;
	sheet.walkAtRules((rule) => {
		if (rule.nodes?.length !== 0 || rule.name === 'layer') return;
		rule.remove();
		empty++;
	});
}
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/zen.css', sheet.toString());
