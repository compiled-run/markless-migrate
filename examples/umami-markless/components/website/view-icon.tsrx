import { lucide } from '@markless/ui';
import { LightningIcon } from '../icons.tsrx';

/** The picture beside a kind of list. */
export function ViewIcon({ id }: { id: string }) @{
	<span class="inline-flex items-center justify-center shrink-0">
		@switch (id) {
			@case 'path': { <lucide.squareslash class="w-4 h-4" /> }
			@case 'fullPath': { <lucide.link class="w-4 h-4" /> }
			@case 'entry': { <lucide.login class="w-4 h-4" /> }
			@case 'exit': { <lucide.logout class="w-4 h-4" /> }
			@case 'title': { <lucide.type class="w-4 h-4" /> }
			@case 'query': { <lucide.search class="w-4 h-4" /> }
			@case 'referrer': { <lucide.share2 class="w-4 h-4" /> }
			@case 'channel': { <lucide.megaphone class="w-4 h-4" /> }
			@case 'domain': { <lucide.globe class="w-4 h-4" /> }
			@case 'country': { <lucide.earth class="w-4 h-4" /> }
			@case 'region': { <lucide.mappin class="w-4 h-4" /> }
			@case 'city': { <lucide.landmark class="w-4 h-4" /> }
			@case 'browser': { <lucide.appwindow class="w-4 h-4" /> }
			@case 'os': { <lucide.cpu class="w-4 h-4" /> }
			@case 'device': { <lucide.laptop class="w-4 h-4" /> }
			@case 'language': { <lucide.languages class="w-4 h-4" /> }
			@case 'screen': { <lucide.monitor class="w-4 h-4" /> }
			@case 'utmSource': { <lucide.link2 class="w-4 h-4" /> }
			@case 'utmMedium': { <lucide.send class="w-4 h-4" /> }
			@case 'utmCampaign': { <lucide.target class="w-4 h-4" /> }
			@case 'utmContent': { <lucide.layers class="w-4 h-4" /> }
			@case 'utmTerm': { <lucide.keyround class="w-4 h-4" /> }
			@case 'event': { <LightningIcon /> }
			@case 'hostname': { <lucide.network class="w-4 h-4" /> }
			@case 'distinctId': { <lucide.fingerprint class="w-4 h-4" /> }
			@case 'tag': { <lucide.tag class="w-4 h-4" /> }
			@default: { <lucide.globe class="w-4 h-4" /> }
		}
	</span>
}
