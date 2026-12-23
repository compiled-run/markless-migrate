import { signOut } from '../lib/sign-out.ts';

export default function Logout() @{
	<main attach={signOut}><title>Logout | Umami</title></main>
}
