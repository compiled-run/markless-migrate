// The browser of every tool here: it finds this machine and nothing else, so no page asks an outside host (Gravatar,
// favicon services, the telemetry host) for anything, on either side.
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
export { devices };
// GATE=user:password answers the password gate of a guarded port (deploy/spend-guard), as a browser does once asked.
// As a plain header: with httpCredentials, as with any page.route, Playwright intercepts every request, and then reports
// the early script requests a new page abandons after the page is there and waits for them, so `networkidle` sometimes
// never comes. The browser's own events show nothing open.
const gate = process.env.GATE ? { extraHTTPHeaders: { authorization: `Basic ${btoa(process.env.GATE)}` } } : {};
export async function launch(options = {}) {
	const browser = await chromium.launch({ ...options, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', ...(options.args ?? [])] });
	const newContext = browser.newContext.bind(browser);
	browser.newContext = (context = {}) => newContext({ ...gate, ...context });
	return browser;
}
