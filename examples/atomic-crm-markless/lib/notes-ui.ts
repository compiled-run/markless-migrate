// Class lists of the notes area (acrm/notes/NoteCreate.tsx, NoteInputs.tsx, Note.tsx) shared by contacts and deals.
import { closestHome } from './popups.ts';

export const SEP = 'shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch';
/** acrm/misc/Markdown.tsx's classes. */
export const MARKDOWN = '[&_p]:leading-5 [&_p]:my-4 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:mt-6 [&_h1]:mb-4 [&_h1:first-child]:mt-0 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-3 [&_h2:first-child]:mt-0 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3:first-child]:mt-0 [&_h4]:text-lg [&_h4]:font-semibold [&_h4]:mt-3 [&_h4]:mb-2 [&_h4:first-child]:mt-0 [&_h5]:text-base [&_h5]:font-semibold [&_h5]:mt-3 [&_h5]:mb-2 [&_h5:first-child]:mt-0 [&_h6]:text-sm [&_h6]:font-semibold [&_h6]:mt-3 [&_h6]:mb-2 [&_h6:first-child]:mt-0 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:my-2 [&_blockquote]:text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a:hover]:no-underline [&_ul]:list-disc [&_ul]:ml-6 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ml-6 [&_ol]:my-2 [&_li]:my-1 [&_ul_ul]:my-0 [&_ol_ol]:my-0 [&_ul_ol]:my-0 [&_ol_ul]:my-0 [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:font-mono [&_pre]:bg-muted [&_pre]:p-4 [&_pre]:rounded [&_pre]:overflow-x-auto [&_pre]:my-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-4 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_td]:border [&_td]:border-border [&_td]:px-4 [&_td]:py-2 [&_tr:nth-child(even)]:bg-muted/50 [&_hr]:border-t [&_hr]:border-border [&_hr]:my-4';
export const NOTE_TEXTAREA = 'transition-[min-height] duration-300 ease-in-out';
export const DATE = 'ra-input ra-input-date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';

/** On a note: tells it, with `notecut`, whether its text is cut off (Note.tsx: scrollHeight over clientHeight), then
 * again as the text changes. While expanded nothing is cut, and what it was before stays. */
export const noteCut = (el: HTMLElement) => {
	let last = false;
	const measure = () => {
		const text = el.querySelector<HTMLElement>('[data-note-text]');
		if (!text || text.dataset.noteText === 'expanded') return;
		const cut = text.scrollHeight > text.clientHeight;
		if (cut === last) return;
		last = cut;
		el.dispatchEvent(new CustomEvent('notecut', { detail: cut }));
	};
	measure();
	const observer = new MutationObserver(measure);
	observer.observe(el, { subtree: true, childList: true, characterData: true });
	return () => observer.disconnect();
};

/** The pointer has left a note: not while it is over a popup opened in it (a select of its form), which is of the note in the original. */
export const leftNote = (event: MouseEvent, away: () => void) => {
	const note = (event.target as Element).closest('[data-note]');
	const within = (to: EventTarget | null) => to instanceof Element && closestHome(to, '[data-note]') === note;
	if (!within(event.relatedTarget)) return away();
	const over = ({ target }: MouseEvent) => {
		if (within(target)) return;
		document.removeEventListener('mouseover', over);
		away();
	};
	document.addEventListener('mouseover', over);
};

/** On the text of a new note: tall from when it takes the focus, and while it holds anything (NoteInputs.tsx's isExpanded). */
export const growNote = (field: HTMLTextAreaElement) => {
	const tall = (on: boolean) => field.classList.toggle('min-h-[20rem]', on);
	const filled = () => tall(field.value !== '');
	const reset = () => setTimeout(filled);
	field.addEventListener('focus', () => tall(true));
	for (const type of ['blur', 'input']) field.addEventListener(type, filled);
	field.form?.addEventListener('reset', reset);
	if (field.value || document.activeElement === field) tall(true);
	return () => field.form?.removeEventListener('reset', reset);
};
