import { computed, state } from '@markless/core';
import { lucide, modal } from '@markless/ui';
import { getReplayViewport } from '@/lib/replay';
import type { ReplayView } from '../server/pages/replays.ts';
import { go } from '../lib/address.ts';
import { api, errorText } from '../lib/api.ts';
import { follow } from '../lib/behaviors.ts';
import { cleanWhen, formValues } from '../lib/form.ts';
import { t } from '../lib/i18n.ts';
import { forgetParts, loadPart } from '../lib/parts.ts';
import { onArrows, replayPlayer } from '../lib/replay-player.ts';
import { button, dialog, popup } from '../lib/ui.ts';
import { Held } from './dialog.tsrx';
import { FormError, SubmitButton, TextField } from './fields.tsrx';
import { Spinner } from './loading.tsrx';
import { SessionFacts } from './session-facts.tsrx';

const BOX = `${dialog} replay-box`;
const NOTHING: ReplayView = { id: '', session: '', actions: '', saved: false, events: [], facts: [] };

/** A recording over the page, named by the address (`?replay=`); the arrows go through those `listed`, by their ids and a comma. */
export function ReplayDialog({ replay, website, listed }: { replay: string; website: string; listed: string }) @{
	// Asked for by the browser, as in the original: a page opened at `?replay=` shows it once it is awake
	let id = state('');
	const open = computed(() => id !== '');
	const asked = computed(() => replay);
	const close = () => {
		id = '';
		go({ replay: undefined });
	};
	<div attach={follow(asked)} onFollowed={(event: CustomEvent<string>) => (id = event.detail)}>
		<modal.root open={open} onChange={(next: boolean) => next || close()}>
			<modal.backdrop class="dialog-back">
				<modal.content class={BOX} aria-label={t('label.replay')}>
					<Held open={open}>
						<Replay id={id} website={website} listed={listed} onClose={close} />
					</Held>
				</modal.content>
			</modal.backdrop>
		</modal.root>
	</div>
}

/** A recording on a page of its own, asked for like the one in the dialog. */
export function ReplayAlone({ replay, website }: { replay: string; website: string }) @{
	let id = state('');
	// Not `asked` once more: a behaviour can be given the value of that name from the other component of this file (umami-LOG.md, 65)
	const played = computed(() => replay);
	<div attach={follow(played)} onFollowed={(event: CustomEvent<string>) => (id = event.detail)}><Replay id={id} website={website} listed="" alone /></div>
}

/** One recording: who it is of, the player, and what is known of them. `alone`: on a page of its own. */
export function Replay({ id, website, listed, alone = false, onClose }: { id: string; website: string; listed: string; alone?: boolean; onClose?: () => void }) @{
	// What a press on the bookmark made of it, until the recording is asked for again
	let kept = state({ id: '', saved: false });
	const recording = computed(async () => (id ? loadPart('replay', { website, query: '' }, { id }) : NOTHING));
	const ids = computed(() => listed.split(','));
	const at = computed(() => ids.indexOf(id));
	const before = computed(() => (at > 0 ? (ids.at(at - 1) ?? '') : ''));
	const after = computed(() => (at < 0 ? '' : (ids.at(at + 1) ?? '')));
	const keep = async (saved: boolean, name?: string) => {
		forgetParts('replays');
		await api.post(`/websites/${website}/replays/saved/${id}`, { isSaved: saved, name });
		kept = { id, saved };
	};
	const word = t('label.replay').toLowerCase();
	<div style="position:relative;min-height:400px" attach={onArrows} onStepped={(event: CustomEvent<number>) => {
		const next = event.detail < 0 ? before : after;
		if (!next) return;
		event.preventDefault();
		void go({ replay: next });
	}}>
		@try {
			<div>
				<div class="flex justify-center items-center" style="min-height:400px" hidden={recording.id === id}><Spinner /></div>
				<div class="flex flex-col gap-6" style="width:100%;min-width:0" hidden={recording.id !== id} data-portrait={upright(recording.events) ? '' : undefined}>
					<div class="flex flex-row flex-wrap lg:flex-nowrap justify-between items-start gap-3" hidden={!recording.session}>
						<div class="flex flex-row items-center gap-4" style="min-width:0;flex:1 1 240px">
							<img src={recording.session ? `/api/view/avatar/${recording.session}` : undefined} alt="Avatar" width="48" height="48" style="border-radius:100%;width:48px;height:48px" />
							<div class="flex flex-col" style="min-width:0"><span class="text-sm font-bold">{t('label.replay')}</span><span class="text-sm text-fg-muted">{recording.actions}</span></div>
						</div>
						<div class="flex flex-row gap-2" style="flex:0 0 auto">
							<button type="button" class={button('quiet')} aria-label={`${t('label.previous')} ${word}`} disabled={!before} onClick={() => go({ replay: before })}><lucide.chevronleft class="w-4 h-4" /></button>
							<button type="button" class={button('quiet')} aria-label={`${t('label.continue')} ${word}`} disabled={!after} onClick={() => go({ replay: after })}><lucide.chevronright class="w-4 h-4" /></button>
							<Bookmark saved={kept.id === id ? kept.saved : recording.saved} onKeep={(name: string) => keep(true, name)} onDrop={() => keep(false)} />
							<button type="button" class={button('quiet')} aria-label={t('label.close')} hidden={alone} onClick={() => onClose?.()}><lucide.x class="w-4 h-4" /></button>
						</div>
					</div>
					<Player events={recording.events} />
					<SessionFacts facts={recording.facts} />
				</div>
			</div>
		} @pending {
			<div class="flex justify-center items-center" style="min-height:400px"><Spinner /></div>
		} @catch {
			<div class="flex flex-col gap-4"><div class="flex flex-row justify-end" hidden={alone}><button type="button" class={button('quiet')} aria-label={t('label.close')} onClick={() => onClose?.()}><lucide.x class="w-4 h-4" /></button></div><p role="alert">{t('message.error')}</p></div>
		}
	</div>
}

function Player({ events }: { events: readonly unknown[] }) @{
	<div class="flex justify-center" style="width:100%" attach={replayPlayer(events)}>
		<div class="replay-frame"><div></div><div class="text-sm text-fg-muted justify-center items-center" style="width:100%;height:100%">Replay unavailable.</div></div>
	</div>
}

function upright(events: readonly unknown[]): boolean {
	const viewport = getReplayViewport(events as any[]);
	return !!viewport && viewport.height > viewport.width;
}

/** Keeps a recording under a name, or no longer. */
function Bookmark({ saved, onKeep, onDrop }: { saved: boolean; onKeep: (name: string) => Promise<void>; onDrop: () => void }) @{
	let wrong = state('');
	let failed = state('');
	let busy = state(false);
	let naming = state(false);
	<div>
		<button type="button" class={button('quiet')} aria-label={t('label.saved')} aria-pressed="true" hidden={!saved} onClick={() => onDrop()}><lucide.bookmark class="w-4 h-4" fill="currentColor" /></button>
		<button type="button" class={button('quiet', 'md', 'save-replay')} aria-label={t('label.save-replay')} aria-pressed="false" popovertarget="save-replay" hidden={saved}><lucide.bookmark class="w-4 h-4" /></button>
		<div id="save-replay" popover="auto" class={`${popup} save-box`} aria-label={t('label.save-replay')} onToggle={(event: ToggleEvent) => {
			naming = event.newState === 'open';
			wrong = '';
			failed = '';
		}}>
			<form class="flex flex-col relative text-sm gap-3" novalidate attach={cleanWhen(naming)} onSubmit={async (event: SubmitEvent) => {
				event.preventDefault();
				const box = (event.currentTarget as HTMLElement).parentElement!;
				const { name = '' } = formValues(event);
				wrong = name ? '' : t('label.required');
				if (!name) return;
				busy = true;
				failed = '';
				try {
					await onKeep(name);
					box.hidePopover();
				} catch (error) {
					failed = errorText(error);
				} finally {
					busy = false;
				}
			}}>
				<h2 class="font-semibold tracking-tight text-xl">{t('label.save-replay')}</h2>
				<FormError text={failed} />
				<TextField name="name" label={t('label.name')} error={wrong} autofocus={true} />
				<div class="pt-3 flex flex-row justify-end gap-3">
					<button type="button" class={button()} disabled={busy} popovertarget="save-replay" popovertargetaction="hide">{t('label.cancel')}</button>
					<SubmitButton text={t('label.save')} busy={busy} />
				</div>
			</form>
		</div>
	</div>
}
