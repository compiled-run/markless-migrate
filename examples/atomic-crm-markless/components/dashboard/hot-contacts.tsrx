// acrm/dashboard/HotContacts.tsx: my hot contacts, last seen first, ten.
import { computed } from '@markless/core';
import { Avatar } from '../avatar.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { UsersIcon } from '../icons/users.tsrx';
import { getList, type Row } from '../../lib/data.ts';
import { button, card } from '../../lib/ui.ts';

const position = (c: Row) => (c.title && c.company_name ? `${c.title} at ${c.company_name}` : c.title || c.company_name || '');

export function HotContacts({ saleId }: { saleId: number }) @{
	const contacts = computed(async () => getList('contacts', { pagination: { page: 1, perPage: 10 }, sort: { field: 'last_seen', order: 'DESC' }, filter: { status: 'hot', sales_id: saleId } }));

	<div class="flex flex-col gap-2">
		<div class="flex items-center">
			<div class="mr-3 flex">
				<UsersIcon cls="text-muted-foreground w-6 h-6" />
			</div>
			<h2 class="text-xl font-semibold text-muted-foreground">Hot Contacts</h2>
			<a aria-label="Create contact" class={button('ghost', 'sm', 'ml-auto text-muted-foreground')} id="base-ui-_r_h_" data-base-ui-tooltip-trigger="" data-slot="tooltip-trigger" href="/contacts/create">
				<PlusIcon cls="w-4 h-4 text-primary" />
			</a>
		</div>
		<div data-slot="card" data-size="default" class={card('py-0')}>
			@try {
				<>
					<ul hidden={!contacts.data.length} class="[&>li:first-child>a]:rounded-t-xl [&>li:last-child>a]:rounded-b-xl">
						@for (const c of contacts.data; key c.id) {
							<li class="w-full">
								<a class="block w-full hover:bg-muted focus:bg-muted focus:outline-none" href={`/contacts/${c.id}/show`}>
									<div class="flex items-center space-x-3 p-3">
										<div class="flex-shrink-0">
											<div class="w-10 h-10 rounded-full flex items-center justify-center text-sm">
												<Avatar src={c.avatar?.src} first={c.first_name?.charAt(0).toUpperCase()} second={c.last_name?.charAt(0).toUpperCase()} cls="w-10 h-10" fallbackCls="text-sm" />
											</div>
										</div>
										<div class="flex-1 min-w-0">
											<div class="flex items-center justify-between">
												<div class="text-sm font-medium truncate">{`${c.first_name} ${c.last_name}`}</div>
											</div>
											<div class="text-sm text-muted-foreground truncate">{position(c)}</div>
										</div>
									</div>
								</a>
							</li>
						}
					</ul>
					@if (contacts.data.length <= 0) {
						<div class="p-4">
							<p class="text-sm mb-4">Contacts with a "hot" status will appear here.</p>
							<p class="text-sm">Change the status of a contact by adding a note to that contact and clicking on "show options".</p>
						</div>
					}
				</>
			} @pending {
				<ul class="[&>li:first-child>a]:rounded-t-xl [&>li:last-child>a]:rounded-b-xl"></ul>
			}
		</div>
	</div>
}
