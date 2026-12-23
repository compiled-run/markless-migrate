import { computed, state } from '@markless/core';
import { lucide, modal } from '@markless/ui';
import type { SessionView, Step } from '../server/pages/sessions.ts';
import { go } from '../lib/address.ts';
import { api } from '../lib/api.ts';
import { follow, openBeside } from '../lib/behaviors.ts';
import { t } from '../lib/i18n.ts';
import { forgetParts, loadPart } from '../lib/parts.ts';
import { button, dialog } from '../lib/ui.ts';
import { Confirm } from './confirm.tsrx';
import { EventDataPopover } from './event-data.tsrx';
import { CopyField } from './form-fields.tsrx';
import { LightningIcon } from './icons.tsrx';
import { Spinner } from './loading.tsrx';
import { TabRow } from './tabs.tsrx';
import { MetricsBar } from './website/metrics-bar.tsrx';

const BOX = `${dialog} session-box`;
const NOBODY: SessionView = { id: '', canDelete: false, metrics: [], facts: [], steps: [] };

/** One visitor over the page, named by the address (`?session=`). */
export function SessionDialog({ session, website, search }: { session: string; website: string; search: string }) @{
	// Asked for by the browser, as in the original: a page opened at `?session=` shows it once it is awake
	let id = state('');
	let deleting = state(false);
	const open = computed(() => id !== '');
	const asked = computed(() => session);
	const close = () => {
		id = '';
		go({ session: undefined }, true);
	};
	<div attach={follow(asked)} onFollowed={(event: CustomEvent<string>) => (id = event.detail)}>
		<modal.root open={open} onChange={(next: boolean) => next || close()}>
			<modal.backdrop class="dialog-back">
				<modal.content class={BOX} aria-label={t('label.session')}>
					<SessionProfile id={id} website={website} search={search} onDelete={() => (deleting = true)} onClose={close} />
				</modal.content>
			</modal.backdrop>
		</modal.root>
		<Confirm open={deleting} title={t('label.confirm')} message={t('message.confirm-delete', { target: t('label.session') })} label={t('label.delete')} onConfirm={async () => {
			await api.remove(`/websites/${website}/sessions/${id}`);
			forgetParts();
			close();
		}} onClose={() => (deleting = false)} />
	</div>
}

/** All about one visitor. `alone`: on a page of its own, with nothing to close and nothing to delete. */
export function SessionProfile({ id, website, search, alone = false, onDelete, onClose }: { id: string; website: string; search: string; alone?: boolean; onDelete?: () => void; onClose?: () => void }) @{
	let tab = state('activity');
	let event = state('');
	const visitor = computed(async () => (id ? loadPart('session', { website, query: '' }, { id }) : NOBODY));
	const items = [{ id: 'activity', label: t('label.activity') }, { id: 'properties', label: t('label.properties') }];
	<div style="position:relative;min-height:300px;height:100%">
		@try {
			<div style="min-height:inherit">
				<div class="session-wait flex justify-center items-center" hidden={visitor.id === id}><Spinner /></div>
				<div class="flex flex-col gap-6" style="width:100%;min-width:0" hidden={visitor.id !== id}>
					<div class="flex flex-row justify-end gap-1" style="position:absolute;top:0;right:0;z-index:1" hidden={alone}>
						<button type="button" class={button('quiet')} aria-label={t('label.delete')} data-test="button-delete-session" hidden={!visitor.canDelete} onClick={() => onDelete?.()}><lucide.trash class="w-4 h-4" /></button>
						<button type="button" class={button('quiet')} aria-label={t('label.close')} onClick={() => onClose?.()}><lucide.x class="w-4 h-4" /></button>
					</div>
					<div class="session-head flex flex-row justify-center items-center gap-6">
						<img src={visitor.id ? `/api/view/avatar/${visitor.id}` : undefined} alt="Avatar" class="session-face" />
						<div class="session-id"><CopyField label="ID" value={visitor.id} /></div>
					</div>
					<MetricsBar metrics={visitor.metrics} />
					<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:repeat(auto-fit, minmax(200px, 1fr))">
						@for (const fact of visitor.facts; key fact.key) {
							<div class="flex flex-col gap-2" style="min-width:0">
								<span class="text-sm font-bold">{fact.label}</span>
								<div class="flex flex-row items-center gap-[var(--zen-gap)]">
									<span class="inline-flex items-center justify-center shrink-0">
										<img src={fact.icon || undefined} alt="" class={fact.icon.includes('/country/') ? '' : 'grid-icon'} hidden={!fact.icon} />
										<FactGlyph name={fact.glyph} />
									</span>
									<a class="text-sm truncate grid-text" style="overflow-wrap:anywhere" title={fact.title || undefined} href={fact.href || undefined} target={fact.href ? '_blank' : undefined} rel="noreferrer noopener">{fact.text}</a>
								</div>
							</div>
						}
					</div>
					<div class="flex flex-col gap-6">
						<TabRow items={items} value={tab} label={t('label.session')} onChange={(next: string) => (tab = next)} />
						<div hidden={tab !== 'activity'} onClick={(pressed: MouseEvent) => {
							const at = (pressed.target as HTMLElement).closest('button');
							if (!at?.dataset.event) return;
							event = at.dataset.event;
							openBeside('visit-data', at);
						}}><SessionSteps steps={visitor.steps} /></div>
						<div hidden={tab !== 'properties'}><SessionData id={tab === 'properties' ? id : ''} website={website} /></div>
					</div>
				</div>
			</div>
		} @pending {
			<div class="session-wait flex justify-center items-center"><Spinner /></div>
		} @catch {
			<div class="flex flex-col gap-4"><div class="flex flex-row justify-end"><button type="button" class={button('quiet')} aria-label={t('label.close')} onClick={() => onClose?.()}><lucide.x class="w-4 h-4" /></button></div><p role="alert">{t('message.error')}</p></div>
		}
		<EventDataPopover id="visit-data" event={event} website={website} search={search} />
	</div>
}

function SessionSteps({ steps }: { steps: readonly Step[] }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		@for (const step of steps; key step.key) {
			<div class="flex flex-col gap-[var(--zen-gap)]">
				<h3 class="font-semibold tracking-tight text-base" hidden={!step.day}>{step.day}</h3>
				<div class="flex flex-row items-center gap-6" style="height:40px;min-width:0">
					<div class="flex flex-row items-center gap-2 text-sm"><span class="flex flex-row justify-center items-center relative w-3 h-3"><span class="rounded-full w-2 h-2" style={`background-color:${step.color}`}></span></span><span class="text-nowrap">{step.time}</span></div>
					<div class="flex flex-row items-center gap-2 text-sm" style="min-width:0">
						<span class="inline-flex" hidden={step.kind !== 'event'}><LightningIcon /></span>
						<span class="inline-flex" hidden={step.kind !== 'view'}><lucide.eye class="w-4 h-4" /></span>
						<span class="text-nowrap">{step.lead}</span>
						<a class="font-bold truncate step-text" title={step.text} href={step.href || undefined} target={step.href ? '_blank' : undefined} rel="noreferrer noopener">{step.text}</a>
						<button type="button" class={button('quiet')} aria-label={t('label.properties')} data-event={step.data} hidden={!step.data}><lucide.filetext class="w-4 h-4" /></button>
					</div>
				</div>
			</div>
		}
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={steps.length > 0}>{t('message.no-data-available')}</div>
	</div>
}

/** What the site said about this visitor; asked for when its tab is opened. */
function SessionData({ id, website }: { id: string; website: string }) @{
	const answer = computed(async () => ({ of: id, rows: id ? await loadPart('session-data', { website, query: '' }, { id }) : [] }));
	<div style="position:relative;min-height:100px">
		@try {
			<div class="flex flex-col gap-6">
				@for (const row of answer.rows; key row.key) {
					<div class="flex flex-col"><span class="flex items-center gap-2 text-sm leading-none font-semibold select-none">{row.key}</span><div class="flex flex-row items-center gap-[var(--zen-gap)]"><span class="text-sm">{row.text}</span><span class="badge" data-dot="off">{row.type}</span></div></div>
				}
				<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={answer.rows.length > 0 || answer.of !== id}>{t('message.no-data-available')}</div>
			</div>
		} @catch {
			<p role="alert">{t('message.error')}</p>
		}
	</div>
}

function FactGlyph({ name }: { name: string }) @{
	<span class="inline-flex" hidden={!name}>
		@switch (name) {
			@case 'key': { <lucide.keyround class="w-4 h-4" /> }
			@case 'calendar': { <lucide.calendar class="w-4 h-4" /> }
			@case 'share': { <lucide.share2 class="w-4 h-4" /> }
			@case 'earth': { <lucide.earth class="w-4 h-4" /> }
			@case 'pin': { <lucide.mappin class="w-4 h-4" /> }
			@case 'landmark': { <lucide.landmark class="w-4 h-4" /> }
			@case 'window': { <lucide.appwindow class="w-4 h-4" /> }
			@case 'cpu': { <lucide.cpu class="w-4 h-4" /> }
			@case 'laptop': { <lucide.laptop class="w-4 h-4" /> }
			@case 'network': { <lucide.network class="w-4 h-4" /> }
			@default: { <span></span> }
		}
	</span>
}
