// A team has the same pages as a visitor of their own, under /teams/:teamId. A route file has to hold its component (it
// cannot re-export another page's), so each is written out twice: this copies pages/<area> to pages/teams/[teamId]/<area>.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const note = '// Written by scripts/team-pages.mjs from';
for (const area of ['websites', 'links', 'pixels', 'boards', 'settings']) {
	const to = join('pages/teams/[teamId]', area);
	rmSync(to, { recursive: true, force: true });
	let files = [];
	try {
		files = readdirSync(join('pages', area), { recursive: true }).filter((file) => file.endsWith('.tsrx'));
	} catch {
		continue;
	}
	for (const file of files) {
		mkdirSync(dirname(join(to, file)), { recursive: true });
		writeFileSync(
			join(to, file),
			`${note} pages/${area}/${file}.\n${readFileSync(join('pages', area, file), 'utf8')}`,
		);
	}
}
