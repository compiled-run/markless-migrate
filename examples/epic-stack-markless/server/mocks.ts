// MOCKS=true, as the original's tests/mocks: outside services answered in-process (msw). Email is written to
// EMAIL_FIXTURES_DIR/<to>.json (the original's tests read their codes from there), stored images are read from
// IMAGE_FIXTURES_DIR, and the Pwned Passwords range API finds nothing.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

const emailDir = process.env.EMAIL_FIXTURES_DIR;
const imageDir = process.env.IMAGE_FIXTURES_DIR;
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
			const file = await readFile(join(imageDir, ...key));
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
	http.get('https://api.pwnedpasswords.com/range/:prefix', () => new HttpResponse('', { status: 200 })),
);

server.listen({ onUnhandledRequest: 'bypass' });
console.info('🔶 Mock server installed');
