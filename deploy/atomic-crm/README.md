# The Atomic CRM port as a private preview on Cloudflare

```sh
deploy/atomic-crm/cloudflare.sh deploy --dry-run   # checks the build and the configuration, calls nobody
RATE=600 deploy/atomic-crm/cloudflare.sh deploy    # needs SPEND_GUARD_API_TOKEN and SPEND_GUARD_ACCOUNT_ID; asks for a password
node deploy/atomic-crm/speed.mjs <address>         # medians of what a person does, half a minute
deploy/atomic-crm/cloudflare.sh down               # deletes the Worker and its database
```

The guard's limit of 100 ms of processor a request (`deploy/spend-guard/wrangler.limits.json`) is below what these pages take on a
new isolate: see "On Cloudflare" in `examples/atomic-crm-LOG.md` before deploying.
