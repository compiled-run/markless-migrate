// The original's route actions (form posts), by path. Filled in page by page.
import { loginAction } from './pages/login.ts';
import { deleteNoteAction, noteEditorAction } from './pages/notes.ts';

type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const actions: Array<[string, Handler]> = [
	['/login', loginAction],
	['/users/:username/notes/new', noteEditorAction],
	['/users/:username/notes/:noteId/edit', noteEditorAction],
	['/users/:username/notes/:noteId', deleteNoteAction],
];
