// The long lists of the preferences, worked out in the browser when one is opened.
import { LANGUAGES } from './languages.ts';

export type Named = { readonly id: string; readonly label: string };
export type Kind = 'timezone' | 'language';

export function choicesOf(kind: Kind, text = ''): readonly Named[] {
	const all = kind === 'language' ? LANGUAGES : Intl.supportedValuesOf('timeZone').map((id) => ({ id, label: id }));
	const words = text.toLowerCase();
	return all.filter(({ id, label }) => id.toLowerCase().includes(words) || label.toLowerCase().includes(words));
}
