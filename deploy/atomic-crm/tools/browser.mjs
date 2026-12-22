// The browser of every tool here: it finds this machine and nothing else, so no page asks an outside host (Gravatar,
// favicon services, the telemetry host) for anything, on either side.
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
export { devices };
// GATE=user:password answers the password gate of a guarded port (deploy/spend-guard), as a browser does once asked.
const [username, ...rest] = (process.env.GATE ?? '').split(':');
const gate = process.env.GATE ? { httpCredentials: { username, password: rest.join(':') } } : {};
export async function launch(options = {}) {
	const browser = await chromium.launch({ ...options, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', ...(options.args ?? [])] });
	const newContext = browser.newContext.bind(browser);
	browser.newContext = (context = {}) => newContext({ ...gate, ...context });
	return browser;
}
