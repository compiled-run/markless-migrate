// The journeys: what each page must show, and what is pressed. Titles and texts are read from the seed, never from a page.
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { HERE } from './config.mjs';

const db = new DatabaseSync(path.join(HERE, 'fixtures/seed.db'), { readOnly: true });
const notes = db.prepare("SELECT id, title, content FROM Note WHERE ownerId = (SELECT id FROM User WHERE username = 'kody') ORDER BY updatedAt, rowid").all();
db.close();

const noteStep = (note) => ({ href: `/users/kody/notes/${note.id}`, path: `/users/kody/notes/${note.id}`, selector: '#note-title', text: note.title, body: note.content });
const editStep = (note) => ({ href: `/users/kody/notes/${note.id}/edit`, path: `/users/kody/notes/${note.id}/edit`, selector: 'input[name="title"]', text: note.title });
const usersStep = { path: '/users', selector: 'h1', text: 'Epic Notes Users' };
const profileStep = { href: '/users/kody', path: '/users/kody', selector: 'h1', text: 'Kody' };
const listStep = { href: '/users/kody/notes', path: '/users/kody/notes', selector: 'main h1', text: "Kody's Notes" };

/** `n` changes from sample to sample, so no single pair of notes decides a number; every version gets the same n. */
export function journey(name, n) {
	const pick = (i) => notes[(n * 5 + i) % notes.length];
	switch (name) {
		case 'switch': return { steps: [noteStep(pick(0)), noteStep(pick(1 + (n % (notes.length - 1))))] };
		case 'edit': return { steps: [noteStep(pick(0)), editStep(pick(0))] };
		case 'users': return { steps: [usersStep, profileStep, listStep] };
		case 'backforward': return { steps: [noteStep(pick(0)), noteStep(pick(1)), noteStep(pick(2)), { ...noteStep(pick(1)), history: -1 }, { ...noteStep(pick(2)), history: 1 }] };
		case 'first': return { steps: [noteStep(pick(0))] };
		case 'rapid': return { steps: Array.from({ length: 11 }, (_, i) => noteStep(pick(i))), rapid: true };
	}
	throw new Error(`no journey ${name}`);
}
/** The pages asked for in the server-only measurement and used to warm the servers up. */
export const PAGES = { users: '/users', profile: '/users/kody', notes: '/users/kody/notes', note: `/users/kody/notes/${notes[0].id}`, edit: `/users/kody/notes/${notes[0].id}/edit` };
export const NOTE_PATHS = notes.map((note) => `/users/kody/notes/${note.id}`);
