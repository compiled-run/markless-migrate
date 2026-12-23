const files = import.meta.glob('../src/generated/messages/*.json', { eager: true, query: '?raw', import: 'default' });

/** Each language's messages as JSON text, parsed when someone first uses the language. */
export const messageFiles: Readonly<Record<string, string>> = Object.fromEntries(
	Object.entries(files).map(([path, text]) => [path.split('/').at(-1)!.replace('.json', ''), text as string]),
);
