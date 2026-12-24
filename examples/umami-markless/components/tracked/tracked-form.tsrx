import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { getRandomChars } from '../../src/lib/generate.ts';
import { isValidLinkUrl } from '../../src/lib/url.ts';
import { api, errorText } from '../../lib/api.ts';
import { check, cleanWhen, required, type Errors } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button, label } from '../../lib/ui.ts';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { CopyField } from '../form-fields.tsrx';


/** A link (a name, where it leads, the address given out) or a pixel (a name and its address). */
export function TrackedForm({ kind, host, teamId = '', id = '', name = '', url = '', given = '', open = false, onClose }: { kind: 'links' | 'pixels'; host: string; teamId?: string; id?: string; name?: string; url?: string; given?: string; open?: boolean; onClose?: () => void }) @{
	const isLink = kind === 'links';
	let slug = state(given);
	let errors = state<Errors>({});
	let failed = state('');
	let busy = state(false);
	const address = computed(() => `${host}/${slug}`);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
		const body = { name: values.name ?? '', ...(isLink && { url: values.url ?? '' }), slug };
		const wrong = check(body as Record<string, string>, {
			name: required,
			slug: required,
			...(isLink && { url: (url: string) => required(url) || ((!isValidLinkUrl(url) || url === address) && t('label.invalid-url')) }),
		});
		errors = wrong ?? {};
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			await api.post(id ? `/${kind}/${id}` : `/${kind}`, { ...body, ...(!id && { teamId: teamId || undefined }) });
			toast(t('message.saved'));
			// The button was off while it saved, so the keyboard would be nowhere: the original puts it in the first field
			if (id) form.querySelector<HTMLInputElement>('[autofocus]')?.focus();
			onClose?.();
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	};
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={save} attach={cleanWhen(open)} onReset={() => {
		slug = given || getRandomChars(9);
		errors = {};
		failed = '';
	}} onInput={(event: InputEvent) => {
		const field = event.target as HTMLInputElement;
		if (field.name === 'slug') slug = field.value;
	}}>
		<FormError text={failed} />
		<TextField name="name" label={t('label.name')} value={name} error={errors.name ?? ''} autofocus={isLink} />
		<div class="contents" hidden={!isLink}>
			<TextField name="url" label={t('label.destination-url')} value={url} placeholder="https://example.com" error={errors.url ?? ''} />
			<div class="grid items-end gap-[var(--zen-gap)]" style="grid-template-columns:1fr auto">
				<TextField name="slug" label={t('label.slug')} value={slug} error={errors.slug ?? ''} />
				<button type="button" class={button('quiet')} aria-label={t('label.refresh')} onClick={() => (slug = getRandomChars(9))}><lucide.refreshcw class="w-4 h-4" /></button>
			</div>
			<CopyField name="link" label={t('label.link')} value={address} />
		</div>
		<div class="flex flex-col gap-2" hidden={isLink}>
			<span class={label}>{t('label.link')}</span>
			<div class="flex flex-row items-center gap-[var(--zen-gap)]">
				<CopyField name="pixel-link" value={address} />
				<button type="button" class={button()} aria-label={t('label.refresh')} onClick={() => (slug = getRandomChars(9))}><lucide.refreshcw class="w-4 h-4" /></button>
			</div>
		</div>
		<div class="pt-3 flex flex-row justify-end gap-3">
			<button type="button" class={button()} disabled={busy} hidden={!onClose} onClick={() => onClose?.()}>{t('label.cancel')}</button>
			<SubmitButton text={t('label.save')} busy={busy} />
		</div>
	</form>
}
