// excalidraw-app's LocalData.fileStorage (FileManager over idb-keyval's createStore("files-db", "files-store")): the image files the
// scene's image elements use, saved to IndexedDB after the scene is saved (then those images are marked "saved"), and read back for a
// reloaded scene's images (each read file's lastRetrieved renewed; a missing one marks its images as errored).
import type { FileData } from './images.ts';
import type { Editor, El } from './state.ts';

const DB = 'files-db';
const STORE = 'files-store';

const opened = new Map<string, Promise<IDBDatabase>>();

/** idb-keyval's createStore: one database holding one object store, keys kept beside the values, opened on its first use. */
function keyval(db: string, store: string): Promise<IDBDatabase> {
	let open = opened.get(db);
	if (!open) {
		open = new Promise((resolve, reject) => {
			const request = indexedDB.open(db);
			request.onupgradeneeded = () => request.result.createObjectStore(store);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		opened.set(db, open);
	}
	return open;
}

const store = (): Promise<IDBDatabase> => keyval(DB, STORE);

/** idb-keyval's get(key, createStore(db, store)): the value kept under the key, undefined when there is none. */
export async function keyvalGet(db: string, store: string, key: string): Promise<unknown> {
	const opened = await keyval(db, store);
	return new Promise((resolve, reject) => {
		const request = opened.transaction(store, 'readonly').objectStore(store).get(key);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function transact<T>(mode: IDBTransactionMode, run: (objects: IDBObjectStore) => IDBRequest<T>[] | void): Promise<T[]> {
	const db = await store();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, mode);
		const requests = run(tx.objectStore(STORE)) ?? [];
		tx.oncomplete = () => resolve(requests.map((request) => request.result));
		tx.onabort = tx.onerror = () => reject(tx.error);
	});
}

const version = (file: FileData) => file.version ?? 1;

// FileManager's savedFiles and savingFiles, by file id: the version saved or being saved.
const saved = new Map<string, number>();
const saving = new Map<string, number>();

/** FileManager.saveFiles: the files of initialized image elements not saved (or being saved) at their version yet. */
export async function saveFiles(ed: Editor, elements: readonly El[], files: Readonly<Record<string, FileData>>): Promise<void> {
	const added = new Map<string, FileData>();
	for (const element of elements) {
		const data = ed.e.isInitializedImageElement(element) && files[element.fileId];
		if (data && saved.get(data.id) !== version(data) && saving.get(data.id) !== version(data)) {
			added.set(element.fileId, data);
			saving.set(element.fileId, version(data));
		}
	}
	try {
		await transact('readwrite', (objects) => void [...added].forEach(([id, data]) => objects.put(data, id)));
		for (const [id, data] of added) saved.set(id, version(data));
	} catch (error) {
		console.error(error);
	} finally {
		for (const id of added.keys()) saving.delete(id);
	}
}

/** FileManager.shouldUpdateImageElementStatus: an image whose file is saved, still marked pending. */
export const savedButPending = (ed: Editor, element: El): boolean => ed.e.isInitializedImageElement(element) && saved.has(element.fileId) && element.status === 'pending';

/** LocalData.fileStorage.getFiles: the files held for these ids (lastRetrieved renewed and written back), and the ids missing. */
export async function getFiles(ids: readonly string[]): Promise<{ loadedFiles: FileData[]; erroredFiles: Map<string, true> }> {
	const found = await transact<FileData | undefined>('readonly', (objects) => ids.map((id) => objects.get(id)));
	const loadedFiles: FileData[] = [];
	const erroredFiles = new Map<string, true>();
	found.forEach((data, i) => {
		if (data) loadedFiles.push({ ...data, lastRetrieved: Date.now() });
		else erroredFiles.set(ids[i]!, true);
	});
	void transact('readwrite', (objects) => void loadedFiles.forEach((data) => objects.put(data, data.id))).catch((error) => console.warn(error));
	// Files read back are saved: their images need not be written again.
	for (const data of loadedFiles) saved.set(data.id, version(data));
	return { loadedFiles, erroredFiles };
}
