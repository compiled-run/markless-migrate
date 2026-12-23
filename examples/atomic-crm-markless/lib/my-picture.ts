// The signed-in user's picture, saved as soon as it is changed (ProfilePage.tsx, SettingsPageMobile.tsx:
// `handleAvatarUpdate`).
import { identity, salesUpdate, type Row } from './data.ts';
import type { Picture } from './image-editor.ts';
import { notify } from './notify.ts';
import { storePicture } from './picture.ts';
import { detached, refresh } from './refresh.ts';

/** An administrator's update sets both; left out, the server clears them (server/functions.ts, as the edge function). */
export const roleOf = (sale: Row) => ({ administrator: Boolean(sale.administrator), disabled: Boolean(sale.disabled) });

/** For the page's `picturechange` event. As on the original, deleting leaves the stored picture (its edge function
 * writes an avatar only when there is one). */
export function saveMyPicture(event: Event): void {
	const picture = (event as CustomEvent<Picture | null>).detail;
	detached(async () => {
		try {
			// At the same time: the picture's way to the store is as long as the question who this is.
			const [me, avatar] = await Promise.all([identity().then((sale) => sale!), picture ? storePicture(picture) : null]);
			await salesUpdate(me.id, { ...roleOf(me), first_name: me.first_name, last_name: me.last_name, email: me.email, avatar });
			notify('crm.profile.updated');
			await refresh();
		} catch {
			notify('crm.profile.update_error', { type: 'error' });
		}
	});
}
