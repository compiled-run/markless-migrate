// Whether a signed-in role's shared session lived through a route's check. Every stage but the session-ending journeys (each
// signed in afresh) runs in the session the role signed in with; a stage that ended it would leave every later stage, and every
// later route of the role, comparing signed-out pages without saying so. The page the server sends the role is read twice: the
// words it shows the role and not a visitor at the start, and whether it still shows them at the end. A page the server
// renders alike for both (an app that renders signed-in content in the browser) gives no words, and nothing is said.
import { appHeaders, type SideEnv } from './browser.ts';
import { request } from './http.ts';

const MAX_MARKS = 40;

async function words(env: SideEnv, route: string): Promise<Set<string>> {
	const response = await request(new URL(route, env.origin), { headers: appHeaders(env) });
	const html = await response.text();
	const text = html.replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
	return new Set(text.match(/\p{L}{3,}/gu) ?? []);
}

/** The words the route's page shows the role and not a visitor: what says the role is still signed in. None when the page shows both alike. */
export async function sessionMarks(env: SideEnv, route: string): Promise<readonly string[]> {
	if (!env.storageState?.cookies.length) return [];
	const [role, visitor] = await Promise.all([words(env, route), words({ ...env, storageState: undefined }, route)]);
	return [...role].filter((w) => !visitor.has(w)).slice(0, MAX_MARKS);
}

/** Why the role's session no longer looks signed in, when fewer than half of `marks` are on the page now; undefined while it does. */
export async function sessionLost(env: SideEnv, route: string, marks: readonly string[]): Promise<string | undefined> {
	if (!marks.length) return undefined;
	const now = await words(env, route);
	const gone = marks.filter((w) => !now.has(w));
	if (gone.length * 2 <= marks.length) return undefined;
	return `the page no longer shows the role ${gone.length} of the ${marks.length} words it showed it and not a visitor at the start (${gone.slice(0, 6).join(', ')})`;
}
