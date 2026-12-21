// The original's passkey sign-in asks /webauthn/authentication for options first. Passkeys are out of this port's
// scope, so that address does not exist here and the button reports the failure the way the original reports one.
export async function passkeyLogin(setMessage: (message: string) => void): Promise<string> {
	try {
		setMessage('Generating Authentication Options');
		const response = await fetch('/webauthn/authentication');
		await response.json();
		throw new Error('Passkeys are not available');
	} catch (error) {
		setMessage('Login with a passkey');
		return `Failed to authenticate with passkey: ${error instanceof Error ? error.message : 'Unknown Error'}`;
	}
}
