#!/usr/bin/env bash
# Every page as the administrator, in one pass: status, bytes, time, its calls to D1 and the rows they read (cloudflare-local.sh start [n]).
B="${1:-http://127.0.0.1:47380}"
S=$(curl -s -u x:local -D- -o /dev/null -H 'content-type: application/json' -d '{"email":"janedoe@atomic.dev","password":"atomic-crm-demo"}' "$B/api/auth/login" | grep -io 'atomic_session=[^;]*')
for p in / /contacts '/contacts?perPage=100' /contacts/319/show /contacts/319 /contacts/create /companies /companies/52/show /companies/52 /companies/create /deals /deals/30/show /deals/30 /deals/create /sales /sales/2 /sales/create /settings /profile /changelog /nope MOBILE/ MOBILE/contacts MOBILE/contacts/319/show MOBILE/contacts/319/notes/189 MOBILE/companies/52/show MOBILE/tasks MOBILE/settings; do
	m=0; [[ "$p" == MOBILE* ]] && m=1
	curl -s -m 10 -u x:local -b "$S; atomic_mobile=$m; atomic_zone=UTC" -o /dev/null -w "%{http_code} %{size_download} %{time_total} d1=%header{x-d1-calls} trips=%header{x-d1-trips} rows=%header{x-d1-rows} $p\n" "$B${p#MOBILE}"
done
