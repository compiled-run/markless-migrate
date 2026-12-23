// acrm/activity/ActivityLog.tsx and its items: the latest activity, newest first, `pageSize` at a time with
// "Load more activity". On a company page (`companyId`) the date sits apart at the line's end.
import { computed, state } from '@markless/core';
import { Avatar } from './avatar.tsrx';
import { LoaderIcon } from './icons/loader.tsrx';
import { InfinitePagination } from './infinite-pagination.tsrx';
import { activityPage } from '../lib/activity.ts';
import { separator, skeleton } from '../lib/ui.ts';

export function ActivityLog({ meId, pageSize, companyId, mobile }: { meId: number; pageSize: number; companyId?: number; mobile?: boolean }) @{
	let shown = state(pageSize);
	/** Asked for by a press. Apart from `shown`, whose own change is drawn only once the lines are there. */
	let asked = state(pageSize);
	const page = computed(async () => activityPage(meId, shown, companyId, mobile));
	const inCompany = companyId !== undefined;

	@try {
		<div class="space-y-4">
			@for (const line of page.lines; key line.key) {
				<div class="space-y-4" style={line.last ? undefined : 'margin-bottom: 0px;'}>
					@switch (line.kind) {
						@case 'contactNote': {
							<div class="p-0">
								<div class="flex flex-col space-y-2 w-full">
									<div class="flex flex-row space-x-1 items-center w-full">
										<div class="flex items-start gap-2 w-full">
											<span>
												<a href={`/contacts/${line.contactId}/show`}>
													<Avatar src={line.contactAvatar} first={line.contactFirst.charAt(0).toUpperCase()} second={line.contactLast.charAt(0).toUpperCase()} cls="w-[20px] h-[20px]" fallbackCls="text-[10px]" />
												</a>
											</span>
											<span class="text-muted-foreground text-sm flex-grow">
												{line.lead}{' '}
												<span>
													<a href={`/contacts/${line.contactId}/show`}><span>{line.contactFirst}</span> <span>{line.contactLast}</span></a>
												</span>
												@if (!inCompany) {
													<span>{' '}{line.date}</span>
												}
											</span>
											@if (inCompany) {
												<span class="text-muted-foreground text-sm">{line.date}</span>
											}
										</div>
									</div>
									<div class="md:max-w-150 [&_p]:my-auto">
										<a class="hover:bg-muted rounded transition-colors" href={line.noteHref}>
											<p class="text-sm line-clamp-3 overflow-hidden">{line.text}</p>
										</a>
									</div>
								</div>
							</div>
						}
						@case 'dealNote': {
							<div class="p-0">
								<div class="flex flex-col space-y-2 w-full">
									<div class="flex flex-row space-x-1 items-center w-full">
										<div class="flex flex-row items-start gap-2 flex-grow">
											<Avatar src={line.companyLogo} logoOf={line.companyName} first={line.companyName.charAt(0)} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
											<span class="text-muted-foreground text-sm flex-grow">
												{line.lead}{' '}
												<span>
													@if (line.phone) {
														<span>{line.dealName}</span>
													} @else {
														<a href={`/deals/${line.dealId}/show`}><span>{line.dealName}</span></a>
													}
												</span>
												@if (!inCompany) {
													<span>
														{' at '}
														<span>
															<a href={`/companies/${line.companyId}/show`}><span>{line.companyName}</span></a>
														</span>
														{' '}{line.date}
													</span>
												}
											</span>
											@if (inCompany) {
												<span class="text-muted-foreground text-sm">{line.date}</span>
											}
										</div>
									</div>
									<div class="md:max-w-150 [&_p]:my-auto">
										@if (line.phone) {
											<p class="text-sm line-clamp-3 overflow-hidden">{line.text}</p>
										} @else {
											<a class="hover:bg-muted rounded transition-colors" href={`/deals/${line.dealId}/show`}>
												<p class="text-sm line-clamp-3 overflow-hidden">{line.text}</p>
											</a>
										}
									</div>
								</div>
							</div>
						}
						@case 'company': {
							<div class="p-0">
								<div class="flex flex-row gap-2 items-start w-full">
									<Avatar src={line.companyLogo} logoOf={line.companyName} first={line.companyName.charAt(0)} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
									<span class="text-muted-foreground text-sm flex-grow">
										{line.lead}{' '}
										<a href={`/companies/${line.companyId}/show`}>{line.companyName}</a>
										@if (!inCompany) {
											<span>{' '}{line.date}</span>
										}
									</span>
									@if (inCompany) {
										<span class="text-muted-foreground text-sm">{line.date}</span>
									}
								</div>
							</div>
						}
						@case 'contact': {
							<div class="p-0">
								<div class="flex flex-row gap-2 items-start w-full">
									<Avatar src={line.contactAvatar} first={line.contactFirst.charAt(0).toUpperCase()} second={line.contactLast.charAt(0).toUpperCase()} cls="w-[20px] h-[20px]" fallbackCls="text-[10px]" />
									<span class="text-muted-foreground text-sm flex-grow">
										{line.lead}{' '}
										<a href={`/contacts/${line.contactId}/show`}>{line.contactFirst} {line.contactLast}</a>
										@if (!inCompany) {
											<span>
												@if (line.hasCompany) {
													<span>
														{' to '}
														<span>
															<a href={`/companies/${line.companyId}/show`}><span>{line.companyName}</span></a>
														</span>
													</span>
												}
												{' '}{line.date}
											</span>
										}
									</span>
									@if (inCompany) {
										<span class="text-muted-foreground text-sm">{line.date}</span>
									}
								</div>
							</div>
						}
						@default: {
							<div class="p-0">
								<div class="flex flex-row gap-2 items-start w-full">
									<div class="w-[20px] h-[20px] bg-gray-300 rounded-full shrink-0"></div>
									<span class="text-muted-foreground text-sm flex-grow">
										{line.lead}{' '}
										@if (line.phone) {
											<span>{line.dealName}</span>
										} @else {
											<a href={`/deals/${line.dealId}/show`}>{line.dealName}</a>
										}
										{' '}
										@if (!inCompany) {
											<span>
												{'to '}
												<span>
													<a href={`/companies/${line.companyId}/show`}><span>{line.companyName}</span></a>
												</span>
												{' '}{line.date}
											</span>
										}
									</span>
									@if (inCompany) {
										<span class="text-muted-foreground text-sm">{line.date}</span>
									}
								</div>
							</div>
						}
					}
					@if (!line.last) {
						<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()} style="margin-bottom: 1rem;"></div>
					}
				</div>
			}
			@if (page.phone) {
				<div class="flex justify-center" onLoadmore={() => {
					if (page.total <= page.shown || page.shown !== asked) return;
					asked = page.shown + pageSize;
					setTimeout(() => (shown = asked));
				}}>
					<InfinitePagination more={true} />
				</div>
			} @else {
				@if (page.total > page.shown) {
					<a href="#" class="flex w-full justify-center text-sm underline hover:no-underline" onClick={(event: MouseEvent) => {
						event.preventDefault();
						if (page.shown !== asked) return;
						asked = page.shown + pageSize;
						setTimeout(() => (shown = asked));
					}}>
						@if (page.shown < asked) {
							<span class="flex-col items-center justify-center flex"><LoaderIcon cls="animate-spin text-primary size-8" /></span>
						}
						{page.shown < asked ? '' : 'Load more activity'}
					</a>
				}
			}
		</div>
	} @pending {
		<div class="mt-1">
			@for (const i of [0, 1, 2, 3, 4]; key i) {
				<div class="space-y-2 mt-1">
					<div class="flex flex-row space-x-2 items-center">
						<div data-slot="skeleton" class={skeleton('w-5 h-5 rounded-full')}></div>
						<div data-slot="skeleton" class={skeleton('w-full h-4')}></div>
					</div>
					<div data-slot="skeleton" class={skeleton('w-full h-12')}></div>
					<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
				</div>
			}
		</div>
	}
}
