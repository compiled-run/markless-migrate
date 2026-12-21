// The original's notes routes: users/$username/notes/_layout.tsx (owner and note list), $noteId.tsx (view and
// delete), new.tsx and $noteId_.edit.tsx with +shared/note-editor.server.tsx (create and update).
import { createId as cuid } from '@paralleldrive/cuid2';
import { formatDistanceToNow } from 'date-fns';
import { NoteEditorSchema } from '../../lib/schemas.ts';
import { requireUserId, requireUserWithPermission } from '../auth.ts';
import { isPostgres, prisma } from '../db.ts';
import { reply } from '../forms.ts';
import { redirect } from '../http.ts';
import type { Context } from '../loaders.ts';
import { redirectWithToast } from '../toast.ts';

async function owner(username: string) {
	const found = await prisma.user.findFirst({
		select: { id: true, name: true, username: true, image: { select: { objectKey: true } }, notes: { select: { id: true, title: true } } },
		where: { username },
	});
	if (!found) throw new Response('Owner not found', { status: 404 });
	// The original asks for the notes in no order. SQLite answers through its (ownerId, updatedAt) index, so the list
	// runs from the least to the most recently updated, ties in insertion (rowid) order: an edited note moves to the
	// end. Postgres promises no order, so the port asks it for that one (seq is the insertion number, see
	// prisma/postgres/migrations).
	if (isPostgres) {
		found.notes = await prisma.$queryRawUnsafe<Array<{ id: string; title: string }>>(
			'SELECT "id", "title" FROM "Note" WHERE "ownerId" = $1 ORDER BY "updatedAt", "seq"',
			found.id,
		);
	}
	return found;
}

export async function notesLoader(context: Context) {
	return { owner: await owner(context.params.username!) };
}

export async function noteLoader(context: Context) {
	const ownerData = await owner(context.params.username!);
	const note = await prisma.note.findUnique({
		where: { id: context.params.noteId },
		select: { id: true, title: true, content: true, ownerId: true, updatedAt: true, images: { select: { id: true, altText: true, objectKey: true } } },
	});
	if (!note) {
		context.status = 404;
		return { owner: ownerData, note: null, timeAgo: '' };
	}
	return { owner: ownerData, note: { ...note, updatedAt: note.updatedAt.toISOString() }, timeAgo: formatDistanceToNow(new Date(note.updatedAt)) };
}

export async function noteNewLoader(context: Context) {
	const ownerData = await owner(context.params.username!);
	await requireUserId(context.request);
	return { owner: ownerData };
}

export async function noteEditLoader(context: Context) {
	const ownerData = await owner(context.params.username!);
	const userId = await requireUserId(context.request);
	const note = await prisma.note.findFirst({
		select: { id: true, title: true, content: true, images: { select: { id: true, altText: true, objectKey: true } } },
		where: { id: context.params.noteId, ownerId: userId },
	});
	if (!note) context.status = 404;
	return { owner: ownerData, note };
}

export async function deleteNoteAction(request: Request) {
	const userId = await requireUserId(request);
	const formData = await request.formData();
	if (formData.get('intent') !== 'delete-note' || typeof formData.get('noteId') !== 'string') {
		return reply({ intent: ['Invalid input'] });
	}
	const note = await prisma.note.findFirst({
		select: { id: true, ownerId: true, owner: { select: { username: true } } },
		where: { id: String(formData.get('noteId')) },
	});
	if (!note) throw new Response('Not found', { status: 404 });
	await requireUserWithPermission(request, note.ownerId === userId ? 'delete:note:own' : 'delete:note:any');
	await prisma.note.delete({ where: { id: note.id } });
	return redirectWithToast(`/users/${note.owner.username}/notes`, {
		type: 'success',
		title: 'Success',
		description: 'Your note has been deleted.',
	});
}

/** Reads `images[i].id` / `images[i].altText` the way Conform nests them. New files are not uploaded (out of scope). */
function imagesOf(formData: FormData) {
	const images: Array<{ id?: string; altText?: string }> = [];
	for (const [name, value] of formData) {
		const match = /^images\[(\d+)\]\.(id|altText)$/.exec(name);
		if (!match || typeof value !== 'string' || value === '') continue;
		(images[Number(match[1])] ??= {})[match[2] as 'id' | 'altText'] = value;
	}
	return images.filter(Boolean);
}

export async function noteEditorAction(request: Request) {
	const userId = await requireUserId(request);
	const formData = await request.formData();
	const values = {
		id: (formData.get('id') as string | null) || undefined,
		title: (formData.get('title') as string | null) || undefined,
		content: (formData.get('content') as string | null) || undefined,
	};
	const parsed = NoteEditorSchema.safeParse(values);
	const errors: Record<string, string[]> = {};
	if (!parsed.success) for (const issue of parsed.error.issues) (errors[issue.path.join('.')] ??= []).push(issue.message);
	if (values.id) {
		const note = await prisma.note.findUnique({ select: { id: true }, where: { id: values.id, ownerId: userId } });
		if (!note) (errors[''] ??= []).push('Note not found');
	}
	if (!parsed.success || Object.keys(errors).length) return reply(errors);
	const { title, content } = parsed.data;
	const noteId = parsed.data.id ?? cuid();
	const imageUpdates = imagesOf(formData).filter((image): image is { id: string; altText?: string } => Boolean(image.id));
	const updated = await prisma.note.upsert({
		select: { id: true, owner: { select: { username: true } } },
		where: { id: noteId },
		create: { id: noteId, ownerId: userId, title, content },
		update: {
			title,
			content,
			images: {
				deleteMany: { id: { notIn: imageUpdates.map((image) => image.id) } },
				updateMany: imageUpdates.map((image) => ({ where: { id: image.id }, data: { altText: image.altText } })),
			},
		},
	});
	return redirect(`/users/${updated.owner.username}/notes/${updated.id}`);
}
