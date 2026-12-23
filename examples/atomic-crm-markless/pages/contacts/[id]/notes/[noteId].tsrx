// /contacts/:id/notes/:noteId: acrm/notes/NoteShowPage.tsx, a route of the mobile admin only: the header (back to the
// contact, "Note for <contact>"), who wrote the note ("Me" for oneself), its status and date, then its text. The
// desktop admin has no such route and shows the contact's form (middleware/request.ts); NotFound (admin/not-found.tsx) is left
// for a window that has just become wide.
import { computed, state } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { Layout } from '../../../../components/layout.tsrx';
import { ChevronLeftIcon } from '../../../../components/icons/chevron-left.tsrx';
import { HistoryIcon } from '../../../../components/icons/history.tsrx';
import { PencilIcon } from '../../../../components/icons/pencil.tsrx';
import { SearchXIcon } from '../../../../components/icons/search-x.tsrx';
import { NoteEditDrawer } from '../../../../components/mobile/edit-drawer.tsrx';
import { MobileHeader } from '../../../../components/mobile/header.tsrx';
import { MobileLayout } from '../../../../components/mobile/layout.tsrx';
import { NOTE_STATUSES } from '../../../../lib/config.ts';
import { NoteBlocks } from '../../../../components/note-blocks.tsrx';
import { noteBlocks } from '../../../../lib/note-blocks.ts';
import { paragraphs, richText } from '../../../../lib/markdown.ts';
import { hexToRgb } from '../../../../lib/contacts.ts';
import { getOne, identity, isMobile } from '../../../../lib/data.ts';
import { formatRelativeDate } from '../../../../lib/dates.ts';
import { MARKDOWN } from '../../../../lib/notes-ui.ts';
import { activeSales } from '../../../../lib/sales.ts';
import { button, cn } from '../../../../lib/ui.ts';

const TEXT = cn(MARKDOWN, 'text-sm');

async function notePage(contactId: number, noteId: number, meId: number) {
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

export default function NoteShow({ url, params }: PageProps<{ id: string; noteId: string }>) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		if (!mobile) return { me: me!, mobile, sales: [], contactId: Number(params.id), note: null, edit: { id: 0, text: '', title: '' } };
		const [note, sales] = await Promise.all([notePage(Number(params.id), Number(params.noteId), me!.id), activeSales()]);
		return { me: me!, mobile, sales, contactId: Number(params.id), note, edit: { id: note.id, text: note.text, title: note.editTitle } };
	});

	let editing = state(false);

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={page.contactId} contactName="">
				<MobileHeader>
					<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'rounded-full size-5 pr-2')} onClick={() => void navigate(`/contacts/${page.contactId}/show`)}>
						<ChevronLeftIcon cls="size-6" />
						<span class="sr-only">Back</span>
					</button>
					<div class="flex flex-1 min-w-0">
						<a class="flex-1 min-w-0" href={`/contacts/${page.contactId}/show`}>
							<h1 class="truncate text-xl font-semibold">{page.note!.title}</h1>
						</a>
					</div>
					<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'rounded-full')} onClick={() => (editing = true)}>
						<PencilIcon cls="size-5" />
						<span class="sr-only">Edit note</span>
					</button>
				</MobileHeader>
				<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
					<div class="mb-4">
						<div class="flex items-center space-x-2 w-full text-sm text-muted-foreground">
							<span>{page.note!.who}{' '}</span>
							<div class="group relative inline-block mr-2" hidden={!page.note!.hasStatus}>
								<span class="inline-block w-2.5 h-2.5 rounded-full" style={page.note!.statusColor}></span>
								<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{page.note!.statusLabel}</div>
							</div>
							<div class="flex-1"></div>
							<span>{page.note!.date}</span>
						</div>
					</div>
					<div data-markdown={page.note!.rich}>
						<div class={TEXT}>
							@for (const p of page.note!.paragraphs; key p.key) {
								<p>{p.text}</p>
							}
						</div>
						<div class={TEXT}></div>
						<NoteBlocks blocks={page.note!.blocks} cls={TEXT} />
					</div>
					<div onEditorclose={() => (editing = false)}>
						@if (editing) {
							<NoteEditDrawer noteId={page.edit.id} contactId={page.contactId} text={page.edit.text} title={page.edit.title} />
						}
					</div>
				</main>
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 text-center">
					<SearchXIcon cls="h-16 w-16 text-muted-foreground" />
					<h1 class="text-2xl font-semibold">Not Found</h1>
					<p class="max-w-xl text-muted-foreground">Either you typed a wrong URL, or you followed a bad link.</p>
					<button type="button" tabindex="0" data-slot="button" class={button('default', 'default', 'mt-3 cursor-pointer')} onClick={() => history.go(-1)}>
						<HistoryIcon />
						Go Back
					</button>
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
