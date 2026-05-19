# lozrealtors-site

Lake of the Ozarks property seller lead-capture site.

**Stack:** Static HTML + Tailwind CDN on Cloudflare Workers Static Assets. No build step.
**Deploy:** `wrangler deploy` from a Rebel Base shell with `CLOUDFLARE_API_TOKEN` set.
**Staging:** `https://lozrealtors-site.<account>.workers.dev`
**Production:** `lozrealtors.com` (DNS cutover at GoDaddy pending).

## Structure
- `public/index.html` — home (seller lead form)
- `public/realtors/index.html` — realtor directory
- `wrangler.toml` — Workers Static Assets config

## Images
Hosted on the `lozrealtors` Cloudflare R2 bucket. Static page references R2 URLs directly. No binaries in this repo.

## Form destination
TriggerPortal CRM. Endpoint wiring is pending (see ops task #5).

## Local dev
```bash
npx wrangler dev
```