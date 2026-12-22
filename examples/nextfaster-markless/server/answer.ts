/** A write's answer: JSON for the page's own code, or back to where the form was for a browser without it. */
export function answer(
	request: Request,
	body: object,
	cookies: string[] = [],
	status = 200,
): Response {
	const headers = new Headers({ 'cache-control': 'private, no-store' });
	for (const value of cookies) headers.append('set-cookie', value);
	if (request.headers.get('accept')?.includes('application/json'))
		return Response.json(body, { status, headers });
	const from = request.headers.get('referer');
	const back =
		from && URL.canParse(from) && new URL(from).origin === new URL(request.url).origin
			? new URL(from)
			: undefined;
	headers.set('location', back ? back.pathname + back.search : '/');
	return new Response(null, { status: 303, headers });
}
