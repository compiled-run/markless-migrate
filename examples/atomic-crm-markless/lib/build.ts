// A tab stays open while another build is put online. A piece of a page from that one put into this one's document is only partly
// alive: the document does not know where its code is (`Failed to resolve module specifier`), and the old code files are gone.
// The router has no check for it (0.25.0). So every request for a piece says which build asks, the server refuses it to
// another one (middleware/request.ts), and the router then loads the address as a whole document, from the new build.
declare const __ATOMIC_BUILD__: string | undefined;

// Functions only: the bundler may put them in the Worker's entry file, which may export nothing else.
const HEADER = 'x-atomic-build';
const PIECE = '/_markless/fragment/';
/** Not under the tests, nor in dev, where every edit is another one. */
const own = (): string => (typeof __ATOMIC_BUILD__ === 'undefined' || import.meta.env.DEV ? '' : __ATOMIC_BUILD__);

export const buildHeader = (): string => HEADER;
export const isPiece = (request: Request): boolean => new URL(request.url).pathname.startsWith(PIECE);
/** A piece of a page asked for by a tab of another build, or of one that does not say. */
export const ofAnotherBuild = (request: Request): boolean => own() !== '' && isPiece(request) && request.headers.get(HEADER) !== own();
/** For the document's head. */
export const buildScript = (): string => (own() ? `(${sayBuild.toString()})(${JSON.stringify(own())},${JSON.stringify(HEADER)},${JSON.stringify(PIECE)})` : '');

/** Written there as text: it must not use anything outside itself. */
function sayBuild(build: string, header: string, piece: string): void {
	// A page drawn again in place (lib/refresh.ts) that was loaded whole instead has the mark of it in its address.
	if (location.search.endsWith('&')) history.replaceState(history.state, '', location.pathname + location.search.replace(/[?&]?&$/, '') + location.hash);
	const fetchIt = window.fetch;
	const ours = (input: RequestInfo | URL) => new URL(input instanceof Request ? input.url : String(input), location.href).pathname.startsWith(piece);
	window.fetch = (input, init) => {
		if (!ours(input)) return fetchIt(input, init);
		const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
		headers.set(header, build);
		const answer = fetchIt(input, { ...init, headers });
		// lib/page-ahead.ts keeps what is seen of a page.
		(window as { atomicPiece?: (url: string, answer: Promise<Response>) => void }).atomicPiece?.(input instanceof Request ? input.url : String(input), answer);
		return answer;
	};
	// Code this page had not loaded yet, gone with its build: the same address again, whole. Only if there is another build, once.
	let asked = false;
	addEventListener('unhandledrejection', (event) => {
		if (asked || !/dynamically imported module|module specifier|importing a module script/i.test(String((event.reason as Error)?.message))) return;
		asked = true;
		void window.fetch(`${piece}login`, { cache: 'no-store' }).then((response) => {
			if (response.status === 409) location.reload();
			else asked = false;
		}, () => (asked = false));
	});
}
