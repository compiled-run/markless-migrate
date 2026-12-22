// Fetches and builds every version compared, from scratch, into .work/ (BENCH_WORK to put it elsewhere).
// Safe to run again: a version whose inputs did not change is not built again.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { HERE, REPO, RESULTS, WORK, ORIGINAL_COMMIT, PREFETCH_MAX_AGE } from './config.mjs';

const heavy = path.join(homedir(), '.claude/bin/heavy');
const run = (cwd, command, args, { queue = false, env = {} } = {}) => {
	console.log(`[setup] ${path.relative(HERE, cwd) || '.'}: ${command} ${args.join(' ')}`);
	// `heavy` is a build queue some machines have; elsewhere the command runs as it is.
	const [bin, argv] = queue && existsSync(heavy) ? [heavy, [command, ...args]] : [command, args];
	const done = spawnSync(bin, argv, { cwd, stdio: 'inherit', env: { ...process.env, HEAVY_MAX_WAIT: '0', ...env } });
	if (done.status !== 0) throw new Error(`${command} ${args.join(' ')} failed in ${cwd}`);
};
const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8' }).trim();
const stamp = (dir) => (existsSync(path.join(dir, '.bench-stamp')) ? readFileSync(path.join(dir, '.bench-stamp'), 'utf8') : '');
const setStamp = (dir, value) => writeFileSync(path.join(dir, '.bench-stamp'), value);
const hash = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16);

mkdirSync(path.join(WORK, 'versions'), { recursive: true });
mkdirSync(RESULTS, { recursive: true });

if (!existsSync(path.join(WORK, 'cert.pem')))
	run(WORK, 'openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key.pem', '-out', 'cert.pem', '-days', '825', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost']);

// ---- The original ----
const original = path.join(WORK, 'original');
if (stamp(original) !== ORIGINAL_COMMIT) {
	mkdirSync(original, { recursive: true });
	if (!existsSync(path.join(original, '.git'))) {
		run(original, 'git', ['init', '--quiet']);
		run(original, 'git', ['remote', 'add', 'origin', 'https://github.com/epicweb-dev/epic-stack.git']);
	}
	run(original, 'git', ['fetch', '--quiet', '--depth', '1', 'origin', ORIGINAL_COMMIT]);
	run(original, 'git', ['checkout', '--quiet', ORIGINAL_COMMIT]);
	cpSync(path.join(original, '.env.example'), path.join(original, '.env'));
	run(original, 'npm', ['ci', '--no-audit', '--no-fund'], { queue: true });
	run(original, 'npx', ['prisma', 'migrate', 'deploy']);
	run(original, 'npx', ['prisma', 'generate', '--sql']);
	setStamp(original, ORIGINAL_COMMIT);
}

/** Every React Router link gets prefetch="<mode>"; one that already has a value gets this one instead. */
function setLinkPrefetch(dir, mode) {
	const changed = [];
	for (const entry of readdirSync(path.join(dir, 'app'), { recursive: true })) {
		if (!entry.endsWith('.tsx')) continue;
		const file = path.join(dir, 'app', entry);
		const before = readFileSync(file, 'utf8');
		if (!/import \{[^}]*\b(Nav)?Link\b[^}]*\} from 'react-router'/.test(before)) continue;
		const after = before
			.replace(/<(NavLink|Link)(?=[\s>])([^>]*?)\s+prefetch="[a-z]+"/g, '<$1$2')
			.replace(/<(NavLink|Link)(?=[\s>])/g, `<$1 prefetch="${mode}"`);
		if (after !== before) changed.push(entry), writeFileSync(file, after);
	}
	if (!changed.length) throw new Error('no link found to change');
	return changed;
}

/** The documented way to let the browser use data fetched ahead: an answer to a prefetch may be kept for a short while. Epic Stack does not send this. */
const CACHE_PREFETCHED = `
// Added by the benchmark: see bench/epic-navigation/README.md.
app.use((req, res, next) => {
	const purpose = req.get('sec-purpose') ?? req.get('purpose') ?? ''
	if (req.method === 'GET' && purpose.includes('prefetch')) {
		const writeHead = res.writeHead
		res.writeHead = function (...args) {
			if (!res.getHeader('cache-control')) res.setHeader('cache-control', 'private, max-age=${PREFETCH_MAX_AGE}')
			return writeHead.apply(res, args)
		}
	}
	next()
})
`;
const keepDiff = (name) => {
	const diff = ['app', 'server'].map((part) => spawnSync('diff', ['-ru', `original/${part}`, `versions/${name}/${part}`], { cwd: WORK, encoding: 'utf8' }).stdout).join('');
	// Without diff's timestamps, so the kept file only changes when the change does.
	writeFileSync(path.join(HERE, 'changes', `${name}.diff`), diff.replace(/^((?:---|\+\+\+) \S+)\t.*$/gm, '$1'));
};
for (const mode of [null, 'intent', 'viewport']) {
	const name = mode ? `original-${mode}` : 'original';
	const dir = path.join(WORK, 'versions', name);
	const key = hash(ORIGINAL_COMMIT, mode ?? 'published', setLinkPrefetch.toString());
	if (stamp(dir) !== key) {
		rmSync(dir, { recursive: true, force: true });
		cpSync(original, dir, { recursive: true, filter: (from) => !['node_modules', '.git', 'build', '.bench-stamp'].includes(path.relative(original, from).split(path.sep)[0]) });
		symlinkSync(path.join(original, 'node_modules'), path.join(dir, 'node_modules'));
		if (mode) setLinkPrefetch(dir, mode);
		run(dir, 'npm', ['run', 'build'], { queue: true, env: { NODE_ENV: 'production' } });
		setStamp(dir, key);
	}
	if (!mode) continue;
	keepDiff(name);
	// The same build behind a server that lets the browser keep what it fetched ahead.
	const kept = `${dir}-cached`;
	const keptKey = hash(key, CACHE_PREFETCHED);
	if (stamp(kept) !== keptKey) {
		rmSync(kept, { recursive: true, force: true });
		cpSync(dir, kept, { recursive: true, filter: (from) => !['node_modules', '.bench-stamp'].includes(path.relative(dir, from).split(path.sep)[0]) });
		symlinkSync(path.join(original, 'node_modules'), path.join(kept, 'node_modules'));
		const server = path.join(kept, 'server/index.ts');
		const text = readFileSync(server, 'utf8');
		const spot = 'app.use(compression())\n';
		if (!text.includes(spot)) throw new Error('server/index.ts changed: no place found for the prefetch header');
		writeFileSync(server, text.replace(spot, spot + CACHE_PREFETCHED));
		setStamp(kept, keptKey);
	}
	keepDiff(`${name}-cached`);
}

// ---- The port ----
const source = path.join(REPO, 'examples/epic-stack-markless');
const port = path.join(WORK, 'port');
const tree = git('rev-parse', 'HEAD:examples/epic-stack-markless');
const dirty = git('status', '--porcelain', '--', 'examples/epic-stack-markless');
if (dirty) throw new Error(`the port has uncommitted changes; the numbers would belong to no commit:\n${dirty}`);
if (stamp(port) !== tree) {
	mkdirSync(port, { recursive: true });
	for (const entry of readdirSync(port)) if (entry !== 'node_modules') rmSync(path.join(port, entry), { recursive: true, force: true });
	cpSync(source, port, { recursive: true, filter: (from) => !['node_modules', '.output', '.migrate'].includes(path.relative(source, from).split(path.sep)[0]) });
	run(port, 'npm', ['ci', '--no-audit', '--no-fund'], { queue: true });
	setStamp(port, tree);
}
const configFile = path.join(port, 'vite.config.ts');
const config = readFileSync(path.join(source, 'vite.config.ts'), 'utf8');
const call = /\brouter\(\s*(\{\s*prefetch:\s*false\s*,?\s*\})?\s*\)/;
if (!call.test(config)) throw new Error('vite.config.ts no longer calls router() or router({ prefetch: false }); setup.mjs must be told how to make the two builds');
for (const [name, text] of [['port-default', 'router()'], ['port-noprefetch', 'router({ prefetch: false })']]) {
	const dir = path.join(WORK, 'versions', name);
	const key = hash(tree, text);
	if (stamp(dir) === key) continue;
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	rmSync(path.join(port, '.output'), { recursive: true, force: true });
	writeFileSync(configFile, config.replace(call, text));
	run(port, 'npm', ['run', 'build'], { queue: true });
	renameSync(path.join(port, '.output'), path.join(dir, '.output'));
	setStamp(dir, key);
}
writeFileSync(
	path.join(WORK, 'versions.json'),
	JSON.stringify({ originalCommit: ORIGINAL_COMMIT, portCommit: git('log', '-1', '--format=%H', '--', 'examples/epic-stack-markless'), portTree: tree, portShips: call.exec(config)[0], markless: JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8')).dependencies['@markless/router'] }, null, '\t') + '\n',
);
console.log('[setup] ready');
