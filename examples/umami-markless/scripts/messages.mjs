// The original's message files, each with English where a translation lacks a line (as its useLocale does), for the
// server (src/generated/messages) and as a script the document loads for the visitor's language (public/i18n).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const from = 'public/intl/messages';
const read = (file) => JSON.parse(readFileSync(`${from}/${file}`, 'utf8'));
const english = read('en-US.json');
const merge = (base, over = {}) => {
	const out = { ...base };
	for (const [key, value] of Object.entries(over))
		out[key] = value && typeof value === 'object' && base[key] ? merge(base[key], value) : value;
	return out;
};
mkdirSync('src/generated/messages', { recursive: true });
mkdirSync('public/i18n', { recursive: true });
for (const file of readdirSync(from)) {
	const locale = file.replace('.json', '');
	const messages = merge(english, read(file));
	writeFileSync(`src/generated/messages/${file}`, JSON.stringify(messages));
	writeFileSync(`public/i18n/${locale}.js`, `window.umamiMessages=${JSON.stringify({ locale, messages })}`);
}
