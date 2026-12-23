import { api } from './api.ts';
import { dropToken } from './session.ts';

export async function signOut(): Promise<void> {
	// The server ends the session its token names; signing out here happens even if that fails
	await api.post('/auth/logout').catch(() => undefined);
	dropToken();
	await fetch('/api/session', { method: 'DELETE' }).catch(() => undefined);
	location.replace('/login');
}
