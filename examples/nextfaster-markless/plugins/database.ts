import { definePlugin } from 'nitro';
import { database } from '../server/db.ts';

export default definePlugin((nitroApp) => {
	nitroApp.hooks.hook('close', async () => (await database()).close());
});
