// /settings: acrm/settings/SettingsPage.tsx with SettingsTags.tsx: the section links, then branding (title, logos),
// company sectors, deals (currency, stages, pipeline statuses, categories), note statuses with their colours, task
// types, tags (edit, delete), and the bottom bar (reset to defaults, cancel, save). Saving writes the configuration
// row (`transformFormValues`); a stage or category a deal still uses cannot be removed.
import { computed, state } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { PencilIcon, RotateCcwIcon, SaveIcon, TrashIcon, XIcon } from '../components/icons.tsrx';
import { ImageEditor } from '../components/image-editor.tsrx';
import { Layout } from '../components/layout.tsrx';
import { MobileLayout } from '../components/mobile/layout.tsrx';
import { MobileSettings } from '../components/mobile/settings.tsrx';
import { activeSales } from '../lib/sales.ts';
import { CurrencyPicker } from '../components/settings/currency-picker.tsrx';
import { ListEditor } from '../components/settings/list-editor.tsrx';
import { PipelineToggle } from '../components/settings/pipeline-toggle.tsrx';
import { getList, identity, isMobile, remove, update, updateConfiguration } from '../lib/data.ts';
import { field } from '../lib/forms.ts';
import { notify } from '../lib/notify.ts';
import { pictureFromForm } from '../lib/picture.ts';
import { refresh } from '../lib/refresh.ts';
import { inUseError, readItems } from '../lib/settings-form.ts';
import { settingsView } from '../lib/settings-view.ts';
import { TAG_COLORS } from '../lib/tags.ts';
import { button, card, cardContent, dialog, formLabel, input, separator } from '../lib/ui.ts';

const SECTIONS = [
	{ id: 'branding', label: 'Branding' },
	{ id: 'companies', label: 'Companies' },
	{ id: 'deals', label: 'Deals' },
	{ id: 'notes', label: 'Notes' },
	{ id: 'tasks', label: 'Tasks' },
	{ id: 'tags', label: 'Tags' },
];
const NAV_BUTTON = 'block w-full text-left px-3 py-1 text-sm rounded-md hover:text-foreground hover:bg-muted transition-colors';
const H2 = 'text-xl font-semibold text-muted-foreground';
const H3 = 'text-lg font-medium text-muted-foreground';
const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export default function Settings({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		const [sales, view] = await Promise.all([mobile ? activeSales() : Promise.resolve([]), settingsView(new URLSearchParams(url.search).has('defaults'))]);
		const secondary = ((me!.secondary_emails ?? []) as string[]).map((value, i) => ({ name: `secondary_emails.${i}`, label: `Secondary email ${i + 1}`, value }));
		return { me: me!, mobile, sales, view, secondary };
	});
	let saving = state(false);
	let error = state('');
	let editing = state<{ id: number; name: string; color: string } | null>(null);
	const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const dealStages = readItems(form, 'dealStages');
		const dealCategories = readItems(form, 'dealCategories');
		const deals = (await getList('deals', { pagination: { page: 1, perPage: 1000 } })).data;
		error = inUseError(dealStages, deals, 'stage', 'stages') || inUseError(dealCategories, deals, 'categories', 'categories');
		if (error) return;
		saving = true;
		try {
			const [lightLogo, darkLogo] = await Promise.all([pictureFromForm(form, 'lightModeLogo'), pictureFromForm(form, 'darkModeLogo')]);
			await updateConfiguration({
				title: field(form, 'title'),
				lightModeLogo: lightLogo === undefined ? page.view.config.lightModeLogo : (lightLogo?.src ?? ''),
				darkModeLogo: darkLogo === undefined ? page.view.config.darkModeLogo : (darkLogo?.src ?? ''),
				currency: field(form, 'currency'),
				companySectors: readItems(form, 'companySectors'),
				dealCategories,
				taskTypes: readItems(form, 'taskTypes'),
				dealStages,
				dealPipelineStatuses: [...form.querySelectorAll<HTMLInputElement>('input[name="dealPipelineStatuses"]')].map((i) => i.value),
				noteStatuses: readItems(form, 'noteStatuses', true),
			});
			notify('crm.settings.saved');
			await refresh();
		} catch {
			notify('crm.settings.save_error', { type: 'error' });
		} finally {
			saving = false;
		}
	};
	const deleteTag = (id: number) => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: async () => {
			await remove('tags', id);
			await refresh();
		} });
	};
	const saveTag = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		if (!editing) return;
		await update('tags', editing.id, { name: field(form, 'tag_name'), color: field(form, 'tag_color') });
		editing = null;
		await refresh();
	};

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<MobileSettings avatar={page.me.avatar ? (page.me.avatar.src ?? null) : null} firstName={page.me.first_name} lastName={page.me.last_name} email={page.me.email} secondary={page.secondary} add={`secondary_emails.${page.secondary.length}`} />
			</MobileLayout>
		} @else {
		<Layout path={url.pathname} me={page.me}>
			<form onSubmit={save}>
				<div class="flex gap-8 mt-4 pb-20">
					<nav class="hidden md:block w-48 shrink-0">
						<div class="sticky top-4 space-y-1">
							<h1 class="text-2xl font-semibold px-3 mb-2">Settings</h1>
							@for (const s of SECTIONS; key s.id) {
								<button type="button" class={NAV_BUTTON} onClick={() => scrollTo(s.id)}>{s.label}</button>
							}
						</div>
					</nav>
					<div class="flex-1 min-w-0 max-w-2xl space-y-6">
						<div data-slot="card" data-size="default" class={card()} id="branding">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Branding</h2>
								<div data-slot="form-item" class="grid gap-2" role="group">
									<label data-slot="form-label" class={formLabel()} data-error="false" for="settings-title"><span>App Title</span></label>
									<input id="settings-title" data-slot="form-control" aria-invalid="false" class={input()} name="title" value={page.view.config.title} />
								</div>
								<div class="flex gap-8">
									<div class="flex flex-col items-center gap-1">
										<p class="text-sm text-muted-foreground">Light Mode Logo</p>
										<ImageEditor id="settings-lightModeLogo" name="lightModeLogo" src={page.view.config.lightModeLogo} round={false} first="" second="" size="width: 100px; height: 100px;" link="bottom" linkCls="text-xs underline hover:no-underline text-center" background="#f5f5f5" />
									</div>
									<div class="flex flex-col items-center gap-1">
										<p class="text-sm text-muted-foreground">Dark Mode Logo</p>
										<ImageEditor id="settings-darkModeLogo" name="darkModeLogo" src={page.view.config.darkModeLogo} round={false} first="" second="" size="width: 100px; height: 100px;" link="bottom" linkCls="text-xs underline hover:no-underline text-center" background="#1a1a1a" />
									</div>
								</div>
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()} id="companies">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Companies</h2>
								<h3 class={H3}>Sectors</h3>
								<ListEditor name="companySectors" items={page.view.config.companySectors} reorder={false} color={false} />
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()} id="deals">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Deals</h2>
								<h3 class={H3}>Currency</h3>
								<CurrencyPicker initial={page.view.config.currency} />
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<h3 class={H3}>Stages</h3>
								<ListEditor name="dealStages" items={page.view.config.dealStages} reorder={true} color={false} />
								@if (error) {
									<p class="text-sm text-destructive">{error}</p>
								}
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<h3 class={H3}>Pipeline Statuses</h3>
								<p class="text-sm text-muted-foreground">Select which deal stages should count as pipeline deals.</p>
								<div class="flex flex-wrap gap-2">
									@for (const s of page.view.pipeline; key s.key) {
										<PipelineToggle value={s.value} label={s.label} initial={s.on} />
									}
								</div>
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<h3 class={H3}>Categories</h3>
								<ListEditor name="dealCategories" items={page.view.config.dealCategories} reorder={false} color={false} />
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()} id="notes">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Notes</h2>
								<h3 class={H3}>Statuses</h3>
								<ListEditor name="noteStatuses" items={page.view.config.noteStatuses} reorder={false} color={true} />
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()} id="tasks">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Tasks</h2>
								<h3 class={H3}>Types</h3>
								<ListEditor name="taskTypes" items={page.view.config.taskTypes} reorder={false} color={false} />
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()} id="tags">
							<div data-slot="card-content" class={cardContent('space-y-4')}>
								<h2 class={H2}>Tags</h2>
								<p class="text-sm text-muted-foreground" hidden={page.view.tags.length > 0}>No tags yet</p>
								@for (const tag of page.view.tags; key tag.id) {
									<div class="flex items-center gap-2">
										<span class="text-black px-2 py-1 text-sm rounded-md" style={tag.style}>{tag.name}</span>
										<div class="ml-auto flex gap-2">
											<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm')} onClick={() => (editing = { id: tag.id, name: tag.name, color: tag.color })}>
												<PencilIcon />
												Edit
											</button>
											<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('outline', 'sm', 'cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40')} onClick={() => deleteTag(tag.id)}>
												<TrashIcon />
												Delete
											</button>
										</div>
									</div>
								}
							</div>
						</div>
					</div>
					<div class="fixed bottom-0 left-0 right-0 border-t bg-background p-4">
						<div class="max-w-screen-xl mx-auto flex gap-8 px-4">
							<div class="hidden md:block w-48 shrink-0"></div>
							<div class="flex-1 min-w-0 max-w-2xl flex justify-between">
								<button type="button" tabindex="0" data-slot="button" class={button('ghost')} onClick={() => void navigate('/settings?defaults', { scroll: false })}>
									<RotateCcwIcon cls="h-4 w-4 mr-1" />
									Reset to Defaults
								</button>
								<div class="flex gap-2">
									<button type="button" tabindex="0" data-slot="button" class={button('outline')} onClick={() => history.back()}>Cancel</button>
									<button type="submit" tabindex="0" data-slot="button" class={button('default')} disabled={saving}>
										<SaveIcon cls="h-4 w-4 mr-1" />
										{saving ? 'Saving...' : 'Save'}
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
			</form>
			@if (editing) {
				<div data-base-ui-portal="" data-slot="dialog-portal">
					<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={() => (editing = null)}></div>
					<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content()}>
						<form class="flex flex-col gap-4" onSubmit={saveTag}>
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error="false" for="tag-edit-name"><span>Tag name</span></label>
								<input id="tag-edit-name" data-slot="form-control" class={input()} name="tag_name" value={editing ? editing.name : ''} />
							</div>
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error="false" for="tag-edit-color"><span>Color</span></label>
								<select id="tag-edit-color" class={input()} name="tag_color">
									@for (const c of TAG_COLORS; key c) {
										<option value={c} selected={editing ? editing.color === c : false}>{c}</option>
									}
								</select>
							</div>
							<div data-slot="dialog-footer" class={dialog.footer}>
								<button type="submit" tabindex="0" data-slot="button" class={button('default')}>
									<SaveIcon />
									Save
								</button>
							</div>
						</form>
						<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => (editing = null)}>
							<XIcon />
							<span class="sr-only">Close</span>
						</button>
					</div>
				</div>
			}
		</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
