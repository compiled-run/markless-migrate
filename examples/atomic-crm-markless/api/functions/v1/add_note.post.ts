// POST /api/functions/v1/add_note {resource, note}: a note saved with what it changes in its contact or deal (the port's own).
import type { EndpointHttpContext } from '@markless/router';
import { addNote } from '../../../server/functions.ts';
import { bodyOf, json, withSale } from '../../../server/http.ts';

export default function add(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => {
		const { resource, note } = await bodyOf(ctx.request);
		const record = resource === 'contact_notes' ? note?.contact_id : resource === 'deal_notes' ? note?.deal_id : undefined;
		if (!Number.isInteger(record)) return json({ message: 'Missing the resource or the note\'s record' }, { status: 400 });
		return json(await addNote(db, resource, note, sale), { status: 201 });
	});
}
