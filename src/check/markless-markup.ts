/** What Markless's own packages write into a page, by exact name; on main test/markless-markup.test.ts reads each name from the published package. */
export const MARKLESS_MARKUP = {
	/** @markless/serializer PROTOCOL_LOCATOR_PATHS_ATTRIBUTE, beside the container attribute: where each element was served. */
	container: 'data-async-container',
	paths: 'data-markless-paths',
	/** @markless/router appends it to <body> after an in-place navigation, with its live region in a shadow root. */
	announcer: 'markless-route-announcer',
} as const;
