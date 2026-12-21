// The original's polyglot translate(), English only (translations are out of scope): `%{name}` interpolation and
// `smart_count` plurals written `one |||| many`.
import MESSAGES from './messages.json';

export function t(key: string, args: Record<string, unknown> = {}): string {
	let value: unknown = MESSAGES;
	for (const part of key.split('.')) value = (value as Record<string, unknown> | undefined)?.[part];
	let text = typeof value === 'string' ? value : typeof args._ === 'string' ? args._ : key;
	if (text.includes('||||')) {
		const forms = text.split('||||').map((s) => s.trim());
		const n = Number(args.smart_count ?? 1);
		text = (n === 1 ? forms[0] : forms[1] ?? forms[0])!;
	}
	return text.replace(/%\{(\w+)\}/g, (_, name: string) => (args[name] === undefined ? `%{${name}}` : String(args[name])));
}
