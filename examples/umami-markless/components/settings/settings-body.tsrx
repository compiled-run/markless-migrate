import type { Children } from '@markless/core';
import { PageBody } from '../page.tsrx';

/** The settings pages stand a little further in than the others. `inset`: a CSS length on both sides. */
export function SettingsBody({ inset, children }: { inset: string; children?: Children }) @{
	<div style="margin-top:8px;width:100%"><PageBody><div class="flex flex-col gap-6" style={`padding-inline:${inset}`}>{children}</div></PageBody></div>
}
