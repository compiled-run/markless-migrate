// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/settings/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { lucide } from '@markless/ui';
import { WebsiteSettings } from '#components/settings/website.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadWebsiteSettings } from '#server/pages/website-settings.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/settings, and the same under a team. */
export default function WebsiteSettingsPage({ params }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${params.websiteId}/settings`;
	const shell = computed(async () => loadShell(base, ''));
	const view = computed(async () => loadWebsiteSettings(params.websiteId, params.teamId ?? ''));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.settings')} | Umami`}</title>
			<div class="flex flex-col" style="margin:8px auto;width:100%;max-width:800px">
				<div class="flex flex-row" style="margin-top:24px"><a href={view.home} class="flex flex-row items-center gap-2"><lucide.arrowleft class="w-4 h-4" />{t('label.website')}</a></div>
				<div class="border-b border-edge py-6 mb-6 flex flex-col gap-2">
					<div class="flex flex-row items-center gap-3"><lucide.globe class="w-5 h-5 text-fg-muted" /><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{view.name}</h2></div>
					<span class="text-sm text-fg-muted truncate" style="max-width:600px" title={view.shownDomain}>{view.shownDomain}</span>
				</div>
				<WebsiteSettings site={view} />
			</div>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
