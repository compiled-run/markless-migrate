// The library hooks the state analysis ports, by package and export: what each hook's result is in a Markless port.
// A hook of a package not named here leaves its component in React (react-state.ts refuses it, naming the hook).

/**
 * - `translate`: a translation function for the app's default locale, as gt-react's `useGT()` gives (`` gt`Close` ``,
 *   `` gt({ context })`Local` ``): the port writes the message's source text, which is what the default locale shows.
 * - `messages`: the resolver of messages built ahead with a message builder (`useMessages()`'s `m(TITLE)` of a
 *   `` const TITLE = msg`Feedback` ``): the same source text.
 */
export type HookPort = 'translate' | 'messages';

export const HOOK_PORTS: Readonly<Record<string, Readonly<Record<string, HookPort>>>> = {
	'gt-react': { useGT: 'translate', useMessages: 'messages' },
};

/** Functions of a package that build a message for a `messages` resolver, without translating it. */
export const MESSAGE_BUILDERS: Readonly<Record<string, ReadonlySet<string>>> = {
	'gt-react': new Set(['msg']),
};

export function hookPort(source: string, imported: string): HookPort | undefined {
	return HOOK_PORTS[source]?.[imported];
}
