// MOCKS=true, as the original's tests/mocks: outside services answered in-process (msw). Email is written to
// EMAIL_FIXTURES_DIR/<to>.json (the original's tests read their codes from there), stored images are read from
// IMAGE_FIXTURES_DIR (or UPLOAD_DIR, where uploads are written), the Pwned Passwords range API finds nothing, and
// GitHub answers from GITHUB_FIXTURES_DIR/users.0.local.json (the users the original's tests insert) and ghost.jpg.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

const emailDir = process.env.EMAIL_FIXTURES_DIR;
const imageDir = process.env.IMAGE_FIXTURES_DIR;
const uploadDir = process.env.UPLOAD_DIR;
const githubDir = process.env.GITHUB_FIXTURES_DIR;
const types: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

const server = setupServer(
	http.post('https://api.resend.com/emails', async ({ request }) => {
		if (!request.headers.get('Authorization')) throw new Error('Header "Authorization" required');
		const email = (await request.json()) as { to: string; from: string; subject: string; text: string; html: string };
		console.info('🔶 mocked email contents:', email);
		if (emailDir) {
			await mkdir(emailDir, { recursive: true });
			await writeFile(join(emailDir, `${email.to}.json`), JSON.stringify(email));
		}
		return HttpResponse.json({ id: crypto.randomUUID(), from: email.from, to: email.to, created_at: new Date().toISOString() });
	}),
	http.get(`${process.env.AWS_ENDPOINT_URL_S3}/${process.env.BUCKET_NAME}/:key*`, async ({ params }) => {
		const key = params.key as string[];
		try {
			if (!imageDir) throw new Error('no IMAGE_FIXTURES_DIR');
			const file = await readFile(join(imageDir, ...key)).catch(() => {
				if (!uploadDir) throw new Error('no UPLOAD_DIR');
				return readFile(join(uploadDir, ...key));
			});
			return new HttpResponse(file, {
				headers: {
					'Content-Type': types[extname(key.at(-1) ?? '')] ?? 'application/octet-stream',
					'Content-Length': file.length.toString(),
					'Cache-Control': 'public, max-age=31536000, immutable',
				},
			});
		} catch {
			return new HttpResponse('Not found', { status: 404 });
		}
	}),
	http.put(`${process.env.AWS_ENDPOINT_URL_S3}/${process.env.BUCKET_NAME}/:key*`, async ({ request, params }) => {
		if (!request.headers.get('Authorization')?.includes(`Credential=${process.env.AWS_ACCESS_KEY_ID}/`)) {
			return new HttpResponse('Unauthorized', { status: 401 });
		}
		if (!uploadDir) return new HttpResponse('no UPLOAD_DIR', { status: 500 });
		const path = join(uploadDir, ...(params.key as string[]));
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, Buffer.from(await request.arrayBuffer()));
		return new HttpResponse(null, { status: 201 });
	}),
	http.get('https://api.pwnedpasswords.com/range/:prefix', () => new HttpResponse('', { status: 200 })),
	http.post('https://github.com/login/oauth/access_token', async ({ request }) => {
		const code = new URLSearchParams(await request.text()).get('code');
		const user = (await githubUsers()).find((u) => u.code === code) ?? (await insertGitHubUser(code));
		return HttpResponse.json(
			{ access_token: user.accessToken, token_type: '__MOCK_TOKEN_TYPE__' },
			{ headers: { 'content-type': 'application/x-www-form-urlencoded' } },
		);
	}),
	http.get('https://api.github.com/user/emails', async ({ request }) => {
		const user = await githubUser(request);
		return user instanceof Response ? user : HttpResponse.json(user.emails);
	}),
	http.get('https://api.github.com/user/:id', async ({ params }) => {
		const user = (await githubUsers()).find((u) => u.profile.id === Number(params.id));
		return user ? HttpResponse.json(user.profile) : new HttpResponse('Not Found', { status: 404 });
	}),
	http.get('https://api.github.com/user', async ({ request }) => {
		const user = await githubUser(request);
		return user instanceof Response ? user : HttpResponse.json(user.profile);
	}),
	http.get('https://github.com/ghost.png', async () => {
		if (!githubDir) return new HttpResponse('Not Found', { status: 404 });
		return new HttpResponse(await readFile(join(githubDir, 'ghost.jpg')), { headers: { 'content-type': 'image/jpg' } });
	}),
);

// The original's createGitHubUser (tests/mocks/github.ts): a random GitHub account for a code nobody prepared.
async function insertGitHubUser(code: string | null) {
	const { faker } = await import('@faker-js/faker');
	const createEmail = () => ({ email: faker.internet.email(), verified: faker.datatype.boolean(), primary: false, visibility: faker.helpers.arrayElement(['public', null]) });
	const primaryEmail = { ...createEmail(), verified: true, primary: true };
	const emails = [
		{ email: faker.internet.email(), verified: false, primary: false, visibility: 'public' },
		{ email: faker.internet.email(), verified: true, primary: false, visibility: null },
		primaryEmail,
	];
	const userCode = code ?? faker.string.uuid();
	const user = {
		code: userCode,
		accessToken: `${userCode}_mock_access_token`,
		profile: {
			login: faker.internet.username().slice(0, 20),
			id: faker.number.int(),
			name: faker.person.fullName(),
			avatar_url: 'https://github.com/ghost.png',
			emails: emails.map((e) => e.email),
		},
		emails,
		primaryEmail: primaryEmail.email,
	};
	if (githubDir) {
		const users = (await githubUsers()).filter((u) => u.code !== userCode);
		users.push(user);
		await writeFile(join(githubDir, 'users.0.local.json'), JSON.stringify(users, null, 2));
	}
	return user;
}

type GitHubUser = { code: string; accessToken: string; profile: { id: number; login: string }; emails: unknown[] };

async function githubUsers(): Promise<GitHubUser[]> {
	if (!githubDir) return [];
	try {
		return JSON.parse(await readFile(join(githubDir, 'users.0.local.json'), 'utf8')) as GitHubUser[];
	} catch {
		return [];
	}
}

async function githubUser(request: Request) {
	const accessToken = request.headers.get('authorization')?.slice('Bearer '.length);
	if (!accessToken) return new Response('Unauthorized', { status: 401 });
	return (await githubUsers()).find((u) => u.accessToken === accessToken) ?? new Response('Not Found', { status: 404 });
}

server.listen({ onUnhandledRequest: 'bypass' });
console.info('🔶 Mock server installed');
