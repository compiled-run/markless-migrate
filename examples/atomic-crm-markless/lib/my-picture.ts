// The signed-in user's picture, saved as soon as it is changed (ProfilePage.tsx, SettingsPageMobile.tsx:
// `handleAvatarUpdate`).
import { identity, salesUpdate, type Row } from './data.ts';
import type { Picture } from './image-editor.ts';
import { notify } from './notify.ts';
import { pictureAhead, storePicture } from './picture.ts';

/** An administrator's update sets both; left out, the server clears them (server/functions.ts, as the edge function). */
export const roleOf = (sale: Row) => ({ administrator: Boolean(sale.administrator), disabled: Boolean(sale.disabled) });

/** For the page's `picturechange` event, with the user as the page has them, or asked for. As on the original, deleting leaves the stored picture (its edge function
 * writes an avatar only when there is one). */
export async function saveMyPicture(event: Event, sale?: Row): Promise<void> {
	const picture = (event as CustomEvent<Picture | null>).detail;
	try {
		// At the same time: the picture's way to the store is as long as the question who this is, where it has to be asked.
		const [me, avatar] = await Promise.all([sale ?? identity().then((mine) => mine!), picture ? storePicture(picture) : null]);
		await Promise.all([salesUpdate(me.id, { ...roleOf(me), first_name: me.first_name, last_name: me.last_name, email: me.email, avatar }), avatar && pictureAhead(avatar.src)]);
		notify('crm.profile.updated');
	} catch {
		notify('crm.profile.update_error', { type: 'error' });
	}
}
