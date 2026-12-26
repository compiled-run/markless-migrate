// /auth-callback: ra-supabase's AuthCallback, reached from public/auth-callback.html (copied from the original), which
// turns an emailed link's `#access_token=...&type=...` into `/#/auth-callback?...`. The port's own links carry a token
// for /set-password, so this page sends what it gets there: an invite or recovery opens /set-password with the same
// query, anything else the dashboard.
import type { PageProps } from '@markless/router';
import { authCallback } from '../lib/behaviors.ts';

export default function AuthCallback({ url }: PageProps) @{
	<div id="root" data-from={url.pathname} attach={authCallback}>
		<div class="loader-container"><div class="loader">Loading...</div></div>
	</div>
}
