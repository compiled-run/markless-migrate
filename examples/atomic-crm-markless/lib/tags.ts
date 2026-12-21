// acrm/contacts/BulkTagButton.tsx and tags/useCreateTag.ts: a tag applied to (or, when every selected contact has
// it, removed from) the selected contacts; a new tag is created first.
import { create, getMany, update } from './data.ts';
import { notify } from './notify.ts';

export const TAG_COLORS = ['#eddcd2', '#fff1e6', '#fde2e4', '#fad2e1', '#c5dedd', '#dbe7e4', '#f0efeb', '#d6e2e9', '#bcd4e6', '#99c1de'];

export async function applyTag(tagId: number, contactIds: readonly number[]): Promise<void> {
	const contacts = await getMany('contacts', contactIds);
	const toTag = contacts.filter((c) => !(c.tags ?? []).includes(tagId));
	const removing = toTag.length === 0;
	const targets = removing ? contacts : toTag;
	try {
		await Promise.all(targets.map((c) => update('contacts', c.id, { tags: removing ? c.tags.filter((id: number) => id !== tagId) : [...(c.tags ?? []), tagId] })));
		notify(removing ? 'resources.contacts.bulk_tag.removed' : 'resources.contacts.bulk_tag.success', { messageArgs: { smart_count: targets.length }, type: 'success' });
	} catch {
		notify('resources.contacts.bulk_tag.error', { type: 'error' });
	}
}

export async function createTag(name: string, color: string): Promise<number> {
	const tag = await create('tags', { name, color });
	return tag.id as number;
}
