// The original's route actions (form posts), by path. Filled in page by page.
import { forgotPasswordAction, onboardingAction, resetPasswordAction, signupAction, verifyAction } from './pages/auth.ts';
import { authGithubAction, authGithubCallback, connectionsAction, onboardingProviderAction } from './github.ts';
import { loginAction } from './pages/login.ts';
import { changeEmailAction, createPasswordAction, passwordAction, profileSettingsAction } from './pages/settings.ts';
import { deleteNoteAction, noteEditorAction } from './pages/notes.ts';

type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const actions: Array<[string, Handler]> = [
	['/login', loginAction],
	['/auth/github', authGithubAction],
	// The GitHub button's own trip here; a visitor sent back by GitHub arrives by GET (resources.ts).
	['/auth/github/callback', authGithubCallback],
	['/onboarding/:provider', onboardingProviderAction],
	['/settings/profile/connections', connectionsAction],
	['/settings/profile', profileSettingsAction],
	['/settings/profile/password', passwordAction],
	['/settings/profile/password/create', createPasswordAction],
	['/settings/profile/change-email', changeEmailAction],
	['/signup', signupAction],
	['/verify', verifyAction],
	['/onboarding', onboardingAction],
	['/forgot-password', forgotPasswordAction],
	['/reset-password', resetPasswordAction],
	['/users/:username/notes/new', noteEditorAction],
	['/users/:username/notes/:noteId/edit', noteEditorAction],
	['/users/:username/notes/:noteId', deleteNoteAction],
];
