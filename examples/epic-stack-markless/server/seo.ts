// robots.txt and sitemap.xml, byte for byte as the original's @nasa-gcn/remix-seo builds them from its route list
// (the same nine pages, in the same order, including the routes it lists that are out of this port's scope).
export function robotsTxt(siteUrl: string) {
	const text = `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`;
	return new Response(text, {
		headers: { 'Content-Type': 'text/plain', 'Content-Length': String(new TextEncoder().encode(text).byteLength) },
	});
}

export function sitemapXml(siteUrl: string) {
	const xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n  <urlset\n    xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"\n    xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"\n    xsi:schemaLocation=\"http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd\"\n  >\n    <url>\n    <loc>" + siteUrl + "/*</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/users</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/settings/profile/passkeys</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/about</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/privacy</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/support</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/tos</loc>\n    \n    \n    <priority>0.7</priority>\n  </url><url>\n    <loc>" + siteUrl + "/onboarding</loc>\n    \n    \n    <priority>0.7</priority>\n  </url>\n  </urlset>";
	return new Response(xml, {
		headers: {
			'Cache-Control': 'public, max-age=300',
			'Content-Type': 'application/xml',
			'Content-Length': String(new TextEncoder().encode(xml).byteLength),
		},
	});
}
