// Draws nothing. In an `@if` it has the browser draw the whole arm by running it (Markless's MARKLESS_BRANCH_ARM_RENDERS_IN_BROWSER)
// instead of from compiled markup, whose handlers are found by their place in the page: a popup that lib/popups.ts carries to
// the end of the body would lose them.
export function InBrowser() @{
	<span hidden></span>
}
