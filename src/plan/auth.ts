import { access, writeFile } from 'node:fs/promises';
import type { Browser, BrowserContext } from 'playwright';
import type { AuthFile, LoginStep, Target } from '../check/auth.ts';
import type { AuthGuard, SourceRoute } from '../source/index.ts';
import type { RouteUnionEntry } from './source.ts';

const LOGIN = /(^|\/)(log-?in|sign-?in|sign_in|signin)\/?$/i;
const SIGNED_IN = 'signed-in';

export interface ProposedAuth extends AuthFile {
	readonly note: string;
	/** Each guarded route with the role it asks for and where the guard is: `/admin: admin (middleware.ts:28)`. */
	readonly guards: readonly string[];
}

/** A pattern made concrete with a crawled sample of its longest dynamic prefix: `/:lang/login` becomes `/en/login`. */
export function concrete(pattern: string, union: readonly RouteUnionEntry[], prefer?: string): string {
	if (!pattern.includes(':') && !pattern.includes('*')) return pattern;
	const parts = pattern.split('/');
	for (let n = parts.length - 1; n > 1; n--) {
		const prefix = parts.slice(0, n).join('/');
		const samples = union.find((u) => u.route === prefix)?.crawled ?? [];
		const sample = (prefer && samples.includes(prefer) ? prefer : samples[0]) ?? undefined;
		if (sample && !parts.slice(n).some((p) => p.startsWith(':') || p.startsWith('*'))) return `${sample}/${parts.slice(n).join('/')}`;
	}
	return pattern;
}

/**
 * Where the guards send a visitor who is not signed in. Guards can disagree (an onboarding guard that sends to the sign-up page
 * while every other guard sends to the login page): a target named like a login page wins, then the one guarding the most routes,
 * then the first seen.
 */
function loginTarget(guards: readonly AuthGuard[]): string | undefined {
	const weight = new Map<string, number>();
	for (const g of guards) if (g.redirectTo) weight.set(g.redirectTo, (weight.get(g.redirectTo) ?? 0) + Math.max(1, g.routes.length));
	const named = (to: string) => (LOGIN.test(to) ? 1 : 0);
	return [...weight].sort(([a, x], [b, y]) => named(b) - named(a) || y - x)[0]?.[0];
}

/** Roles and the login route from the source scan's auth guards; undefined when it found none. */
export function proposeAuth(guards: readonly AuthGuard[], routes: readonly SourceRoute[], union: readonly RouteUnionEntry[], home?: string): ProposedAuth | undefined {
	if (!guards.length) return undefined;
	const named = [...new Set(guards.map((g) => g.role).filter((r): r is string => Boolean(r)))].sort();
	const roles = [SIGNED_IN, ...named.filter((r) => r !== SIGNED_IN)];
	const target = loginTarget(guards) ?? routes.find((r) => r.kind === 'page' && LOGIN.test(r.path))?.path;
	const loginRoute = target ? concrete(target, union, home) : undefined;
	const guarded = guards.flatMap((g) => g.routes.map((r) => `${concrete(r, union, home)}: ${g.role ?? SIGNED_IN} (${g.file}:${g.line})`));
	const env = (role: string) => role.toUpperCase().replace(/\W+/g, '_');
	return {
		note: 'Starter written by plan from the auth guards in the source. Set each role\'s credentials in the environment (never in this file), check the login steps against the login page, then pass this file to check --auth. A role can use "storageState": "file.json" instead of "login".',
		...(loginRoute ? { loginRoute } : {}),
		roles: Object.fromEntries(roles.map((role) => [role, { login: [{ goto: loginRoute ?? '/login' }, { fill: { label: 'Email' }, value: `\${${env(role)}_EMAIL}` }, { fill: { label: 'Password' }, value: `\${${env(role)}_PASSWORD}` }, { click: { role: 'button', name: 'Sign in' } }, { wait: `!${loginRoute ?? '/login'}` }] as LoginStep[] }])),
		guards: guarded,
	};
}

/** The login form's fields as the page labels them, so the starter's steps fit the real page. */
export async function readLoginForm(browser: Browser, url: string, open?: (browser: Browser) => Promise<BrowserContext>): Promise<{ user?: Target; password?: Target; submit?: Target; passwordless?: boolean } | undefined> {
	const page = open ? await (await open(browser)).newPage() : await browser.newPage();
	try {
		const response = await page.goto(url, { waitUntil: 'load', timeout: 15_000 });
		if (!response?.ok()) return undefined;
		return await page.evaluate(() => {
			const fields = 'input:not([type="hidden"]):not([type="password"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"])';
			const password = document.querySelector<HTMLInputElement>('input[type="password"]');
			// A sign-in that asks only for a name (a demo's "Username" and "Login"): the one form on the page with a field and a submit button.
			// A form declared GET (a header's search box) never signs anyone in.
			const declaredGet = (f: HTMLFormElement) => (f.getAttribute('method') ?? '').toLowerCase() === 'get' || Boolean(f.querySelector('input[type="search"]'));
			const form = password?.form ?? [...document.forms].find((f) => !declaredGet(f) && f.querySelector(fields) && f.querySelector('button:not([type="button"]), input[type="submit"]'));
			if (!form) return undefined;
			const name = (el: HTMLInputElement | HTMLButtonElement) => (el.labels?.[0]?.textContent ?? '').replace(/\s+/g, ' ').trim() || el.getAttribute('aria-label') || '';
			const inputs = [...form.querySelectorAll<HTMLInputElement>(fields)];
			const user = password ? inputs.find((i) => i.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING) : inputs[0];
			const submit = form.querySelector<HTMLButtonElement>('button:not([type="button"]), input[type="submit"]');
			const target = (el: HTMLInputElement | undefined) => (el ? (name(el) ? { label: name(el) } : el.placeholder ? { placeholder: el.placeholder } : { label: el.name }) : undefined);
			const button = submit ? (submit.textContent ?? '').trim() || (submit as unknown as HTMLInputElement).value : '';
			if (!password) return { user: target(user), submit: button ? { role: 'button', name: button } : undefined, passwordless: true };
			return { user: target(user), password: target(password), submit: button ? { role: 'button', name: button } : undefined };
		});
	} catch {
		return undefined;
	} finally {
		await page.context().close();
	}
}

const fieldVariable = (t: Target) => (typeof t === 'string' ? t : (Object.values(t)[0] ?? 'USER')).toString().toUpperCase().replace(/\W+/g, '_').replace(/^_|_$/g, '') || 'USER';

export function withLoginForm(proposed: ProposedAuth, form: Awaited<ReturnType<typeof readLoginForm>>): ProposedAuth {
	if (!form) return proposed;
	const roles = Object.fromEntries(
		Object.entries(proposed.roles).map(([role, spec]) => [
			role,
			{
				login: (spec.login ?? []).flatMap((step): LoginStep | LoginStep[] => {
					if ('fill' in step && /_PASSWORD\}$/.test(step.value) && form.passwordless) return [];
					// The variable is named after the field the page asks for: a "Username" box gets ${ROLE_USERNAME}, not ${ROLE_EMAIL}.
					if ('fill' in step && /_EMAIL\}$/.test(step.value) && form.user && form.passwordless && !/mail/i.test(JSON.stringify(form.user))) return [{ ...step, fill: form.user, value: step.value.replace(/_EMAIL\}$/, `_${fieldVariable(form.user)}}`) }];
					if ('fill' in step && /_EMAIL\}$/.test(step.value) && form.user) return { ...step, fill: form.user };
					if ('fill' in step && /_PASSWORD\}$/.test(step.value) && form.password) return { ...step, fill: form.password };
					if ('click' in step && form.submit) return { click: form.submit };
					return step;
				}),
			},
		]),
	);
	return { ...proposed, roles };
}

/** Writes the starter unless a file is already there: it holds the user's own edits. */
export async function writeStarterAuth(path: string, proposed: ProposedAuth): Promise<boolean> {
	if (await access(path).then(() => true, () => false)) return false;
	await writeFile(path, `${JSON.stringify(proposed, null, '\t')}\n`);
	return true;
}
