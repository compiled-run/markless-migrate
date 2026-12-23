// Writes api/: one file for each method of each handler carried over in src/app/api, src/app/compat/api.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Answered in middleware/, because an api/ file refuses a browser's write from another site.
const collected = new Set(['send', 'batch', 'record']);
// These answer with a token for the browser to keep; the server's pages need it as a cookie too.
const signsIn = new Set(['auth/login', 'auth/sso', '2fa/verify', 'me/password']);
const header = '// Written by scripts/api-routes.mjs.\n';

for (const root of ['src/app/api', 'src/app/compat/api']) {
	for (const entry of readdirSync(root, { recursive: true })) {
		if (!entry.endsWith('route.ts')) continue;
		const route = dirname(entry);
		if (collected.has(route)) continue;
		const source = readFileSync(join(root, entry), 'utf8');
		const methods = [
			...source.matchAll(/^export (?:async )?(?:function|const) (GET|POST|PUT|PATCH|DELETE)\b/gm),
			...source.matchAll(/^export \{[^}]*\b(GET|POST|PUT|PATCH|DELETE)\b[^}]*\}/gm),
		].map(([, method]) => method);
		if (!methods.length) throw new Error(`No method in ${entry}`);
		for (const method of new Set(methods)) {
			const session = signsIn.has(route) && method === 'POST';
			const file = join('api', `${route}/index.${method.toLowerCase()}.ts`);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(
				file,
				`${header}import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { ${method} } from '@/${root.slice(4)}/${route}/route';
${session ? `import { withSession } from '${'../'.repeat(route.split('/').length + 1)}server/sign-in.ts';\n` : ''}
export default function endpoint(http: EndpointHttpContext) {
	return ${session ? `withSession(answer(http, ${method}), http.request)` : `answer(http, ${method})`};
}
`,
			);
		}
	}
}
