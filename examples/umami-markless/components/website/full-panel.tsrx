import type { Children } from '@markless/core';
import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { t } from '../../lib/i18n.ts';
import { saveCsv } from '../../lib/csv.ts';
import { button, card } from '../../lib/ui.ts';

const WHOLE = 'position:fixed;width:100vw;height:100vh;top:0;left:0;border:none;z-index:9999';

type Sheet = readonly (readonly (string | number)[])[];

/** A panel that can fill the window. With a `file` name, `sheet` can be saved under it. */
export function FullPanel({ height, file, sheet, children }: { height: string; file?: string; sheet?: Sheet; children?: Children }) @{
	let full = state(false);
	<div class={card} style={full ? WHOLE : `height:${height}`}>
		<div class="flex flex-row justify-end items-center gap-[var(--zen-gap)]">
			<button type="button" class={button('quiet')} data-hint={t('label.download')} aria-label={t('label.download')} hidden={!file} disabled={!sheet?.length} onClick={() => sheet && saveCsv(`${file}.csv`, sheet)}><lucide.download class="w-4 h-4" /></button>
			<button type="button" class={button('quiet', 'sm')} data-hint={full ? undefined : t('label.maximize')} aria-label={full ? t('label.close') : t('label.maximize')} onClick={() => (full = !full)}>
				<span class="inline-flex" hidden={!full}><lucide.x class="w-4 h-4" /></span>
				<span class="inline-flex" hidden={full}><lucide.maximize class="w-4 h-4" /></span>
			</button>
		</div>
		{children}
	</div>
}
