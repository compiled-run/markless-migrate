import { useRequest } from 'nitro/context';

/** Where this installation answers from, as the visitor wrote it. */
export function originOf(): string {
	const { headers } = useRequest();
	const host = headers.get('x-forwarded-host') ?? headers.get('host') ?? 'localhost';
	return `${headers.get('x-forwarded-proto') ?? (process.env.FORCE_SSL ? 'https' : 'http')}://${host}`;
}
