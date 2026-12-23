// The parts of a page read their own data, and a page drawn whole draws them one after another: with a database a network away
// that is one wait each. A page that knows its parts asks for their data as it begins; they find it with the request
// (server/client.ts `list`). On the server only, and only where a read travels; what fails here fails again where it is used.
import { activityPage } from './activity.ts';
import { companyPage } from './company-show.ts';
import { getList } from './data.ts';
import { dealsChart } from './deals.ts';
import { loadTasks } from './tasks-read.ts';

export const hotContacts = (saleId: number) => getList('contacts', { pagination: { page: 1, perPage: 10 }, sort: { field: 'last_seen', order: 'DESC' }, filter: { status: 'hot', sales_id: saleId } });

async function ahead(reads: () => Promise<unknown>[]): Promise<void> {
	if (!import.meta.env.SSR || !(await import('../server/client.ts')).travels()) return;
	for (const one of reads()) one.catch(() => {});
}

export const dashboardAhead = (meId: number, mobile: boolean): Promise<void> => ahead(() => (mobile ? [activityPage(meId, 10, undefined, true)] : [hotContacts(meId), dealsChart(), activityPage(meId, 10), loadTasks(meId, null)]));
export const contactAhead = (contactId: number): Promise<void> => ahead(() => [loadTasks(null, contactId)]);
export const companyAhead = (companyId: number, meId: number): Promise<void> => ahead(() => [companyPage(companyId, meId, 'activity', { field: 'last_name', order: 'ASC' }), activityPage(meId, 20, companyId)]);
