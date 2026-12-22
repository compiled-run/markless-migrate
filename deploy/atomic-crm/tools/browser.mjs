// The browser of every tool here: it finds this machine and nothing else, so no page asks an outside host (Gravatar,
// favicon services, the telemetry host) for anything, on either side.
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
export { devices };
export const launch = (options = {}) => chromium.launch({ ...options, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', ...(options.args ?? [])] });
