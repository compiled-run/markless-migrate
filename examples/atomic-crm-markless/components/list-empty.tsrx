// acrm/contacts/ContactEmpty.tsx and companies/CompanyEmpty.tsx: a list that has nothing yet, and nothing filtered out:
// a picture, what it means, and the way to the first one (Import CSV is out of scope, LOG).
import { PlusIcon } from './icons/plus.tsrx';
import { button } from '../lib/ui.ts';

export function ListEmpty({ title, text, label, href, gap }: { title: string; text: string; label: string; href: string; gap: string }) @{
	<div class={`flex flex-col justify-center items-center ${gap}`} style="height: calc(100dvh - 48px);">
		<img src="/img/empty.svg" alt={title} />
		<div class="flex flex-col gap-0 items-center">
			<h6 class="text-lg font-bold">{title}</h6>
			<p class="text-sm text-center text-muted-foreground mb-4">{text}</p>
		</div>
		<div class="flex flex-row gap-2">
			<a class={button('outline')} aria-label={label} href={href}>
				<PlusIcon />
				{label}
			</a>
		</div>
	</div>
}
