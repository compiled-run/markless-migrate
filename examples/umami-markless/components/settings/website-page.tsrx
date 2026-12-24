import { lucide } from '@markless/ui';
import type { WebsiteSettingsView } from '../../server/pages/website-settings.ts';
import { t } from '../../lib/i18n.ts';
import { WebsiteSettings } from './website.tsrx';

/** A site's settings under its name, as the site's own menu and the administrator's list open them. */
export function WebsiteSettingsBody({ site }: { site: WebsiteSettingsView }) @{
	<div class="site-settings flex flex-col" style="margin:8px auto;max-width:800px">
		<div class="flex flex-row" style="margin-top:24px"><a href={site.home} class="text-sm flex flex-row items-center gap-2"><lucide.arrowleft class="w-4 h-4" /><span class="text-sm">{t('label.website')}</span></a></div>
		<div class="border-b border-edge py-6 mb-6 flex flex-col gap-2">
			<div class="flex flex-row items-center gap-3"><lucide.globe class="w-5 h-5 text-fg-muted" /><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{site.name}</h2></div>
			<span class="text-sm text-fg-muted truncate" style="max-width:600px" title={site.shownDomain}>{site.shownDomain}</span>
		</div>
		<WebsiteSettings site={site} />
	</div>
}
