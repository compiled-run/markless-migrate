// What the phone's page of one note shows (pages/contacts/[id]/notes/[noteId].tsrx).
import { NOTE_STATUSES } from './config.ts';
import { hexToRgb } from './contacts.ts';
import { getOne } from './data.ts';
import { formatRelativeDate } from './dates.ts';
import { paragraphs, richText } from './markdown.ts';
import { noteBlocks } from './note-blocks.ts';

export async function notePage(contactId: number, noteId: number, meId: number) {
	const [note, contact] = await Promise.all([getOne('contact_notes', noteId), getOne('contacts', contactId)]);
	const sale = note.sales_id != null && note.sales_id !== meId ? await getOne('sales', note.sales_id).catch(() => null) : null;
	const blocks = (await noteBlocks([note.text]))(note.text);
	const status = NOTE_STATUSES.find((s) => s.value === note.status);
	return {
		id: noteId,
		text: (note.text ?? '') as string,
		editTitle: `Edit note for ${contact.first_name} ${contact.last_name}`,
		title: `Note for ${contact.first_name} ${contact.last_name}`,
		who: note.sales_id === meId ? 'Me' : sale ? `${sale.first_name} ${sale.last_name}` : '',
		hasStatus: Boolean(status),
		statusLabel: status?.label ?? '',
		statusColor: status ? `background-color: ${hexToRgb(status.color)};` : '',
		date: formatRelativeDate(note.date),
		paragraphs: blocks ? [] : paragraphs(note.text),
		blocks,
		rich: blocks ? '' : richText(note.text),
	};
}
