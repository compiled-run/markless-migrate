// GET /api/company-contacts?company=52&sort=first_name&order=DESC: a company's contacts sorted anew, as its tab shows them
// (the port's own; the original's browser reads the contacts, then the tags they name).
import type { EndpointHttpContext } from '@markless/router';
import { companyContacts, CONTACT_SORTS } from '../lib/company-show.ts';
import { json, withSale } from '../server/http.ts';

export default function sorted(ctx: EndpointHttpContext) {
	return withSale(ctx, async () => {
		const asked = ctx.url.searchParams;
		const [company, field, order] = [asked.get('company') ?? '', asked.get('sort') ?? '', asked.get('order')];
		if (!/^[1-9]\d{0,8}$/.test(company) || !CONTACT_SORTS.includes(field) || (order !== 'ASC' && order !== 'DESC')) return json({ message: 'company, sort or order is not one there is' }, { status: 400 });
		return json(await companyContacts(Number(company), { field, order }));
	});
}
