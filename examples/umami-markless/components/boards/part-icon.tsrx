import { lucide } from '@markless/ui';

/** The sign of a part in the designer's list. */
export function PartIcon({ name }: { name: string }) @{
	<span class="inline-flex shrink-0" style="padding-top:2px">
		@switch (name) {
			@case 'panel': { <lucide.paneltop class="w-4 h-4" /> }
			@case 'columns': { <lucide.chartcolumnbig class="w-4 h-4" /> }
			@case 'sheet': { <lucide.sheet class="w-4 h-4" /> }
			@case 'globe': { <lucide.globe class="w-4 h-4" /> }
			@case 'calendar': { <lucide.calendar class="w-4 h-4" /> }
			@case 'pie': { <lucide.chartpie class="w-4 h-4" /> }
			@case 'target': { <lucide.target class="w-4 h-4" /> }
			@case 'branch': { <lucide.gitbranch class="w-4 h-4" /> }
			@case 'activity': { <lucide.activity class="w-4 h-4" /> }
			@case 'users': { <lucide.users class="w-4 h-4" /> }
			@default: { <lucide.filetext class="w-4 h-4" /> }
		}
	</span>
}
