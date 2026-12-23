// The original's messages (next-intl, ICU text) in the visitor's language. On the server the language comes from the
// request (server/prefs.ts gives `source`); in the browser from the small script the document loads for that language.
type Messages = { readonly [key: string]: string | Messages };
type Source = () => { readonly locale: string; readonly messages: Messages };
type Values = Readonly<Record<string, string | number>>;

declare global {
	var umamiMessages: { locale: string; messages: Messages } | undefined;
}

let source: Source = () => globalThis.umamiMessages ?? { locale: 'en-US', messages: {} };

export function provideMessages(next: Source): void {
	source = next;
}

/** The message of a key such as `label.save`, with its values filled in; the key itself when there is none. */
export function t(key: string, values?: Values): string {
	const { locale, messages } = source();
	let at: string | Messages | undefined = messages;
	for (const part of key.split('.')) at = typeof at === 'object' ? at[part] : undefined;
	if (typeof at !== 'string') return key;
	return at.includes('{') ? fill(at, values ?? {}, locale) : at.replace(/'([<>][^']*)'/g, '$1');
}

/** ICU text: `{x}` and `{x, plural, one {…} other {…}}` (or select), nested. */
function fill(text: string, values: Values, locale: string): string {
	let out = '';
	for (let i = 0; i < text.length; i++) {
		if (text[i] !== '{') {
			out += text[i];
			continue;
		}
		const end = closing(text, i);
		out += argument(text.slice(i + 1, end), values, locale);
		i = end;
	}
	return out;
}

function closing(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === '{') depth++;
		if (text[i] === '}' && --depth === 0) return i;
	}
	return text.length;
}

function argument(inside: string, values: Values, locale: string): string {
	const [, name = '', kind, rest = ''] = /^\s*([^,\s]+)\s*(?:,\s*(plural|select)\s*,([\s\S]*))?$/.exec(inside) ?? [];
	const value = values[name];
	if (!kind) return String(value ?? `{${inside}}`);
	const arms = new Map<string, string>();
	for (const arm = /\s*(=?[^\s{]+)\s*\{/y; arm.lastIndex < rest.length; ) {
		const match = arm.exec(rest);
		if (!match) break;
		const end = closing(rest, arm.lastIndex - 1);
		arms.set(match[1]!, rest.slice(arm.lastIndex, end));
		arm.lastIndex = end + 1;
	}
	const pick = kind === 'plural' ? new Intl.PluralRules(locale).select(Number(value)) : String(value);
	const text = arms.get(`=${value}`) ?? arms.get(pick) ?? arms.get('other') ?? '';
	return fill(text.replaceAll('#', String(value)), values, locale);
}

/** The language on show. */
export const locale = (): string => source().locale;
