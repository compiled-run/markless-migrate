import type { EndpointHttpContext } from '@markless/router';
import { avatar } from '../../../server/avatar.ts';

/** A visitor's face: always the same for the same id, so a browser asks once. */
export default function face({ params }: EndpointHttpContext<{ seed: string }>) {
	const seed = params.seed.replace(/\.svg$/, '');
	if (!/^[0-9a-f-]{36}$/.test(seed)) return new Response(null, { status: 404 });
	return new Response(avatar(seed), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=31536000, immutable' } });
}
