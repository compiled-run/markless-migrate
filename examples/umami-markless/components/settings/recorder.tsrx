import { computed, state } from '@markless/core';
import type { WebsiteSettingsView } from '../../server/pages/website-settings.ts';
import { api, errorText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { recorderValues } from '../../lib/recorder-form.ts';
import { toast } from '../../lib/toasts.ts';
import { label } from '../../lib/ui.ts';
import { SubmitButton, TextField } from '../fields.tsrx';
import { CopyField, SelectField, Slider, Switch } from '../form-fields.tsrx';

const LEVELS = ['strict', 'moderate'].map((value) => ({ value, label: value }));
const LENGTHS = [5, 10, 15, 20].map((minutes) => ({ value: String(minutes * 60000), label: `${minutes} minutes` }));

/** What a site's recorder does. Its two switches save at once, the rest with the button. */
export function RecorderForm({ websiteId, code, saved }: { websiteId: string; code: string; saved: WebsiteSettingsView['recorder'] }) @{
	let pressed = state<{ replayEnabled?: boolean; heatmapEnabled?: boolean }>({});
	let busy = state(false);
	const replay = computed(() => pressed.replayEnabled ?? saved.replayEnabled);
	const heat = computed(() => pressed.heatmapEnabled ?? saved.heatmapEnabled);
	const codes = computed(() => (replay || heat ? [code] : []));
	const save = async (more: { replayEnabled?: boolean; heatmapEnabled?: boolean }) => {
		const before = pressed;
		pressed = { ...before, ...more };
		busy = true;
		try {
			await api.post(`/websites/${websiteId}`, { replayConfig: { ...recorderValues(websiteId), replayEnabled: replay, heatmapEnabled: heat, ...more } });
			toast(t('message.saved'));
		} catch (error) {
			pressed = before;
			toast(errorText(error));
		} finally {
			busy = false;
		}
	};
	<form id={`recorder-${websiteId}`} class="flex flex-col gap-4" onSubmit={(event: SubmitEvent) => {
		event.preventDefault();
		save({});
	}}>
		<span class={label}>{`${t('label.replays')} & ${t('label.heatmaps')}`}</span>
		<Switch on={replay} label={t('label.replays')} disabled={busy} onChange={(next) => save({ replayEnabled: next })} />
		<Switch on={heat} label={t('label.heatmaps')} disabled={busy} onChange={(next) => save({ heatmapEnabled: next })} />
		<div class="flex flex-col gap-4" hidden={!replay && !heat}>
			<span class={label}>{t('label.recorder-code')}</span>
			<span class="text-fg-muted">{t('message.tracking-code')}</span>
			<div class="contents">
				@for (const text of codes; key text) {
					<CopyField name="recorder-code" value={text} area />
				}
			</div>
			<div hidden={!heat}><Slider name="heatmapSampleRate" label={`Heatmap ${t('label.sample-rate').toLowerCase()}`} value={saved.heatmapSampleRate} min={0.05} max={1} step={0.05} /></div>
			<div class="flex flex-col gap-4" hidden={!replay}>
				<Slider name="sampleRate" label={`Replay ${t('label.sample-rate').toLowerCase()}`} value={saved.sampleRate} min={0.05} max={1} step={0.05} />
				<div style="max-width:360px"><SelectField name="maskLevel" label={t('label.mask-level')} value={saved.maskLevel} options={LEVELS} /></div>
				<div style="max-width:360px"><SelectField name="maxDuration" label={t('label.max-duration')} value={saved.maxDuration} options={LENGTHS} /></div>
				<TextField name="blockSelector" label={t('label.block-selector')} value={saved.blockSelector} />
			</div>
			<div class="flex flex-row justify-end"><SubmitButton text={t('label.save')} busy={busy} /></div>
		</div>
	</form>
}
