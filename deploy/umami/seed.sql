-- Made-up traffic for Umami's own schema (Postgres). Nothing here is a real visitor, site or person.
--   psql "$DATABASE_URL" -v sessions=1000000 -v ON_ERROR_STOP=1 -f seed.sql
-- About five events a session, spread over the 365 days before the moment it runs. Ids are made from
-- names, and the random numbers start from one seed, so a run with the same clock gives the same rows.
\set QUIET on
\timing off
set client_min_messages = warning;
set synchronous_commit = off;
set max_parallel_maintenance_workers = 6;
set max_parallel_workers_per_gather = 6;
set maintenance_work_mem = '2GB';
select setseed(0.42);

-- A version 4 uuid made from a name: the app refuses ids whose version and variant digits are not valid.
create function pg_temp.uid(name text) returns uuid language sql immutable parallel safe as
$$ select overlay(overlay(md5(name) placing '4' from 13) placing '8' from 17)::uuid $$;

truncate website_event, session, event_data, session_data, session_link, revenue, session_replay,
  session_replay_saved, heatmap_event, annotation, segment, share, board, report, link, pixel, team_user,
  team, website, api_key, error_event, error_issue, error_rate_limit;
delete from "user" where username <> 'admin';

-- umami-admin / ada-password / grace-password / linus-password
update "user" set password = '$2b$10$2k6xWVvg9fdtaJlHi5AgZ.3MxdIt6LRF0/8MU6tYrm58pppbbaJQe' where username = 'admin';
insert into "user" (user_id, username, password, role, display_name, created_at) values
  (pg_temp.uid('user:ada'), 'ada', '$2b$10$vOpR9zAxgwuZa06vEA9deuwFixWpTdxqKve7KQYTZBCEagijnb3dK', 'user', 'Ada', now() - interval '360 days'),
  (pg_temp.uid('user:grace'), 'grace', '$2b$10$5r6ClPGRJtWxib4yK5I5eeHH4DHYiIg36M7BMlN8JaHizEpdsuZSW', 'user', 'Grace', now() - interval '300 days'),
  (pg_temp.uid('user:linus'), 'linus', '$2b$10$t5tzY2PrX6Z9H7lJ2n5WwecSjfIH./XMqRNVyf2IPv2uIfbBSD20m', 'view-only', 'Linus', now() - interval '200 days');

insert into team (team_id, name, access_code, created_at) values
  (pg_temp.uid('team:product'), 'Product', 'team_product0000001', now() - interval '350 days'),
  (pg_temp.uid('team:marketing'), 'Marketing', 'team_marketing00001', now() - interval '250 days');
insert into team_user (team_user_id, team_id, user_id, role, created_at) values
  (pg_temp.uid('tu1'), pg_temp.uid('team:product'), pg_temp.uid('user:ada'), 'team-owner', now() - interval '350 days'),
  (pg_temp.uid('tu2'), pg_temp.uid('team:product'), pg_temp.uid('user:grace'), 'team-manager', now() - interval '299 days'),
  (pg_temp.uid('tu3'), pg_temp.uid('team:product'), pg_temp.uid('user:linus'), 'team-view-only', now() - interval '199 days'),
  (pg_temp.uid('tu4'), pg_temp.uid('team:marketing'), pg_temp.uid('user:grace'), 'team-owner', now() - interval '250 days'),
  (pg_temp.uid('tu5'), pg_temp.uid('team:marketing'), pg_temp.uid('user:ada'), 'team-member', now() - interval '249 days');

create temp table site as
select n, pg_temp.uid('site:' || n) as id, name, domain, share, owner, team, sum(share) over (order by n) - share as lo, sum(share) over (order by n) as hi
from (values
  (1, 'Harbour Shop', 'shop.harbour.example', 0.34, 'admin', null),
  (2, 'Harbour Blog', 'blog.harbour.example', 0.16, 'admin', null),
  (3, 'Lumen Docs', 'docs.lumen.example', 0.14, 'ada', null),
  (4, 'Lumen App', 'app.lumen.example', 0.12, null, 'product'),
  (5, 'Lumen Status', 'status.lumen.example', 0.05, null, 'product'),
  (6, 'Orchard Campaigns', 'go.orchard.example', 0.07, null, 'marketing'),
  (7, 'Orchard News', 'news.orchard.example', 0.05, null, 'marketing'),
  (8, 'Tidewater Notes', 'notes.tidewater.example', 0.04, 'grace', null),
  (9, 'Paper Crane Studio', 'papercrane.example', 0.02, 'admin', null),
  (10, 'Quiet Garden', 'quietgarden.example', 0.01, 'admin', null)
) v(n, name, domain, share, owner, team);
insert into website (website_id, name, domain, user_id, team_id, created_by, created_at)
select id, name, domain, (select user_id from "user" where username = owner),
  case when team is not null then pg_temp.uid('team:' || team) end,
  coalesce((select user_id from "user" where username = owner), (select user_id from "user" where username = 'admin')),
  now() - interval '365 days' + n * interval '1 minute'
from site;

-- Indexes other than primary keys are dropped for the load and built once after it.
create temp table saved_index as
select indexname, indexdef from pg_indexes i
where schemaname = 'public' and tablename in ('website_event', 'session', 'event_data', 'session_data', 'revenue')
  and not exists (select 1 from pg_constraint c where c.conname = i.indexname);
select format('drop index %I', indexname) from saved_index \gexec

create function pg_temp.pick(list text[], r float8) returns text language sql immutable as
$$ select list[1 + floor(power(r, 1.8) * array_length(list, 1))::int] $$;

create temp table visit as
select g as n, s.id as website_id, s.domain, s.n as site,
  pg_temp.uid('session:' || g) as session_id, pg_temp.uid('visit:' || g) as visit_id,
  -- A year with slow growth, quiet nights and quieter weekends.
  now() - (power(r_day, 1.15) * 364.9) * interval '1 day' - (case when r_night < 0.35 then interval '9 hours' else interval '0' end) as started,
  least(14, 1 + floor(-ln(1 - r_len * 0.9999) * 3.4))::int as pages,
  r_a, r_b, r_c, r_d, r_e, r_f
from (
  select g, random() r_site, random() r_day, random() r_night, random() r_len, random() r_a, random() r_b,
    random() r_c, random() r_d, random() r_e, random() r_f
  from generate_series(1, :sessions) g
) r join site s on r.r_site >= s.lo and r.r_site < s.hi;

insert into session (session_id, website_id, browser, os, device, screen, language, country, region, city, distinct_id, created_at)
select session_id, website_id,
  pg_temp.pick(array['chrome', 'safari', 'ios', 'firefox', 'edge-chromium', 'crios', 'samsung', 'opera'], r_a),
  pg_temp.pick(array['Windows 10', 'Mac OS', 'iOS', 'Android OS', 'Linux', 'Chrome OS'], r_b),
  pg_temp.pick(array['desktop', 'mobile', 'laptop', 'tablet'], r_b),
  pg_temp.pick(array['1920x1080', '390x844', '1440x900', '2560x1440', '412x915', '1366x768', '820x1180'], r_c),
  pg_temp.pick(array['en-US', 'en-GB', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR', 'ja-JP', 'nl-NL'], r_d),
  p.place[1], p.place[2], p.place[3],
  case when r_f < 0.08 then 'member-' || floor(r_a * 40000)::int end,
  started
from visit, lateral (select string_to_array(pg_temp.pick(array[
  'US|US-CA|San Francisco', 'US|US-NY|New York', 'GB|GB-ENG|London', 'DE|DE-BE|Berlin', 'US|US-TX|Austin',
  'FR|FR-IDF|Paris', 'IN|IN-KA|Bengaluru', 'BR|BR-SP|São Paulo', 'CA|CA-ON|Toronto', 'JP|JP-13|Tokyo',
  'NL|NL-NH|Amsterdam', 'ES|ES-CT|Barcelona', 'AU|AU-NSW|Sydney', 'SE|SE-AB|Stockholm', 'PL|PL-14|Warsaw',
  'MX|MX-CMX|Mexico City', 'KR|KR-11|Seoul', 'ZA|ZA-WC|Cape Town', 'IT|IT-25|Milan', 'NG|NG-LA|Lagos'], r_e), '|') as place) p;

create temp table hit as
select v.*, i, random() as r1, random() as r2, random() as r3,
  started + (i - 1) * interval '38 seconds' + random() * interval '30 seconds' as at
from visit v, generate_series(1, v.pages) i;

insert into website_event (event_id, website_id, session_id, visit_id, created_at, url_path, url_query, utm_source,
  utm_medium, utm_campaign, referrer_path, referrer_domain, page_title, gclid, event_type, hostname, tag)
select pg_temp.uid('pv:' || n || ':' || i), website_id, session_id, visit_id, at, path,
  case when i = 1 and r_c < 0.12 then 'utm_source=' || source || '&utm_medium=' || medium || '&utm_campaign=' || campaign end,
  case when i = 1 and r_c < 0.12 then source end, case when i = 1 and r_c < 0.12 then medium end,
  case when i = 1 and r_c < 0.12 then campaign end,
  case when i = 1 and r_d < 0.62 then '/' end,
  case when i = 1 and r_d < 0.62 then pg_temp.pick(array['google.com', 'news.ycombinator.com', 'github.com', 'bing.com', 'duckduckgo.com', 'reddit.com', 'linkedin.com', 't.co', 'youtube.com', 'chatgpt.com', 'facebook.com', 'lobste.rs'], r_f) end,
  initcap(replace(trim(both '/' from case when path = '/' then 'home' else path end), '/', ' - ')),
  case when i = 1 and r_c < 0.02 then md5('gclid' || n) end,
  1, domain, case when r_a < 0.1 then 'variant-b' when r_a < 0.2 then 'variant-a' end
from (select h.*,
    case when i = 1 and r1 < 0.45 then '/' else pg_temp.pick(array['/', '/pricing', '/products', '/blog', '/docs', '/cart', '/checkout',
      '/about', '/docs/start', '/docs/install', '/products/lamp', '/products/chair', '/products/kettle', '/blog/launch',
      '/blog/slow-mornings', '/blog/release-notes', '/support', '/contact', '/changelog', '/careers', '/legal/privacy'], r1)
      || case when r2 < 0.10 then '/item-' || floor(r3 * 400)::int else '' end end as path,
    pg_temp.pick(array['newsletter', 'google', 'partner', 'podcast'], r_e) as source,
    pg_temp.pick(array['email', 'cpc', 'referral', 'audio'], r_e) as medium,
    pg_temp.pick(array['spring-sale', 'launch', 'autumn', 'evergreen'], r_f) as campaign
  from hit h) x;

create temp table act as
select pg_temp.uid('ev:' || n || ':' || i) as event_id, website_id, session_id, visit_id, domain, n, i, r3, r_b,
  at + interval '6 seconds' as at,
  pg_temp.pick(array['add-to-cart', 'signup', 'download', 'purchase', 'share', 'search', 'video-play'], r2) as name
from hit where r1 > 0.72;
insert into website_event (event_id, website_id, session_id, visit_id, created_at, url_path, page_title, event_type, event_name, hostname)
select event_id, website_id, session_id, visit_id, at, '/products', 'Products', 2, name, domain from act;

insert into event_data (event_data_id, website_id, website_event_id, data_key, string_value, number_value, data_type, created_at)
select pg_temp.uid('ed1:' || event_id), website_id, event_id, 'plan', pg_temp.pick(array['free', 'team', 'pro', 'enterprise'], r_b), null, 1, at
from act where name in ('signup', 'purchase')
union all
select pg_temp.uid('ed2:' || event_id), website_id, event_id, 'revenue', round((9 + r3 * 190)::numeric, 2)::text, round((9 + r3 * 190)::numeric, 2), 2, at
from act where name = 'purchase'
union all
select pg_temp.uid('ed3:' || event_id), website_id, event_id, 'product', pg_temp.pick(array['lamp', 'chair', 'kettle', 'desk', 'mug'], r3), null, 1, at
from act where name in ('add-to-cart', 'purchase');
insert into revenue (revenue_id, website_id, session_id, event_id, event_name, currency, revenue, created_at)
select pg_temp.uid('rev:' || event_id), website_id, session_id, event_id, name, case when r_b < 0.8 then 'USD' else 'EUR' end,
  round((9 + r3 * 190)::numeric, 2), at from act where name = 'purchase';

insert into website_event (event_id, website_id, session_id, visit_id, created_at, url_path, page_title, event_type, hostname, lcp, inp, cls, fcp, ttfb)
select pg_temp.uid('perf:' || n), website_id, session_id, visit_id, started + interval '9 seconds', '/', 'Home', 5, domain,
  round((900 + r_a * 3200)::numeric, 1), round((40 + r_b * 380)::numeric, 1), round((r_c * r_c * 0.3)::numeric, 4),
  round((500 + r_d * 1900)::numeric, 1), round((60 + r_e * 900)::numeric, 1)
from visit where r_f > 0.85;

insert into session_data (session_data_id, website_id, session_id, data_key, string_value, data_type, distinct_id, created_at)
select pg_temp.uid('sd:' || n), website_id, session_id, 'plan', pg_temp.pick(array['free', 'team', 'pro', 'enterprise'], r_b), 1,
  'member-' || floor(r_a * 40000)::int, started from visit where r_f < 0.08;

select indexdef from saved_index \gexec

insert into report (report_id, user_id, website_id, type, name, description, parameters, created_at)
select pg_temp.uid('report:' || r.name || site.n), (select user_id from "user" where username = 'admin'), site.id, r.type, r.name, '', r.parameters::jsonb, now()
from site, (values
  ('goal', 'Reach pricing', '{"type":"path","value":"/pricing"}'),
  ('goal', 'Sign up', '{"type":"event","value":"signup"}'),
  ('funnel', 'Browse to buy', '{"window":60,"steps":[{"type":"path","value":"/products"},{"type":"event","value":"add-to-cart"},{"type":"event","value":"purchase"}]}')
) r(type, name, parameters) where site.n <= 4;
insert into segment (segment_id, website_id, type, name, parameters, created_at)
select pg_temp.uid('segment:' || r.name || site.n), site.id, r.type, r.name, r.parameters::jsonb, now()
from site, (values
  ('segment', 'Phones in Germany', '{"filters":[{"name":"country","operator":"eq","value":"DE"},{"name":"device","operator":"eq","value":"mobile"}]}'),
  ('cohort', 'Signed up lately', '{"dateRange":"30day","action":{"type":"event","value":"signup"},"filters":[]}')
) r(type, name, parameters) where site.n <= 4;
insert into annotation (annotation_id, website_id, user_id, date, all_day, note, created_at)
select pg_temp.uid('note:' || site.n || ':' || d), site.id, (select user_id from "user" where username = 'admin'),
  date_trunc('day', now()) - d * interval '1 day' + interval '12 hours', true, note, now()
from site, (values (3, 'Spring sale starts'), (12, 'New home page'), (45, 'Newsletter 14')) a(d, note) where site.n <= 4;
insert into share (share_id, entity_id, name, share_type, slug, parameters, created_at) values
  (pg_temp.uid('share:open'), pg_temp.uid('site:1'), 'Everything', 1, 'harbour-shop-open', '{"overview":true,"events":true,"sessions":true,"realtime":true,"compare":true,"breakdown":true,"goals":true,"funnels":true,"journeys":true,"retention":true,"utm":true,"revenue":true,"attribution":true,"performance":true}', now()),
  (pg_temp.uid('share:small'), pg_temp.uid('site:1'), 'Overview only', 1, 'harbour-shop-small', '{"overview":true,"allowFilter":false}', now()),
  (pg_temp.uid('share:team'), pg_temp.uid('site:4'), 'Lumen for partners', 1, 'lumen-partners', '{"overview":true,"events":true}', now());
insert into link (link_id, name, url, slug, user_id, created_at) values
  (pg_temp.uid('link:1'), 'Spring poster', 'https://shop.harbour.example/spring', 'spring-poster', (select user_id from "user" where username = 'admin'), now());
insert into pixel (pixel_id, name, slug, user_id, created_at) values
  (pg_temp.uid('pixel:1'), 'Newsletter open', 'newsletter-open', (select user_id from "user" where username = 'admin'), now());

analyze;
select (select count(*) from session) as sessions, (select count(*) from website_event) as events,
  (select count(*) from event_data) as event_data, (select count(*) from revenue) as revenue;
