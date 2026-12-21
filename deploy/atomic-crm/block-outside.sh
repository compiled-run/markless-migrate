#!/usr/bin/env bash
# Keeps the original's Supabase containers off the internet: Postgres' http extension would otherwise ask Gravatar and
# each website for avatars and favicons when a contact or company is saved (handle_contact_saved, handle_company_saved),
# and the port does no such lookups in checks. Rejects every packet from the Supabase network to a non-private address,
# inside the colima VM (the rules go when colima restarts; local.sh old-db runs this again).
set -euo pipefail
NET=supabase_network_atomic-crm-demo
SUB=$(docker network inspect "$NET" -f '{{(index .IPAM.Config 0).Subnet}}')
rule() { colima ssh -- sudo iptables -C DOCKER-USER "$@" 2>/dev/null || colima ssh -- sudo iptables -I DOCKER-USER "$@"; }
rule -s "$SUB" ! -d 10.0.0.0/8 -m conntrack --ctstate NEW -j REJECT
# Inserted after, so they sit above the reject: private ranges stay reachable.
for private in 192.168.0.0/16 172.16.0.0/12; do rule -s "$SUB" -d "$private" -j RETURN; done
colima ssh -- sudo iptables -L DOCKER-USER -n
