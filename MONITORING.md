# Awaken monitoring

[Open the dashboard](https://awaken-monitor.vercel.app) to see the latest results. All times in the browser use the viewer's timezone. Refresh reads stored results. **Run checks** performs a live check as the owner. A manual check does not reset the scheduled check timer.

## Owner access

The owner key is a random password stored as the sensitive production environment variable `AWAKEN_OWNER`. Use the owner's locally saved copy. Never put it in a URL or commit it. The site keeps it in tab memory. Use the settings control and **Lock owner access** when finished, or reload the page.

- To add a Supabase project, run [supabase.sql](./supabase.sql) in its SQL Editor. Select **Add project**, then enter a unique short name, the 20-character project reference, and a publishable or matching anon key. Awaken runs a live test before saving. The dashboard accepts up to eight total projects. Never use a secret or service role key.
- Select a project row to view its history or remove a dashboard-managed project. Removal deletes its monitoring data at the next save. It does not modify its database.
- Repository-managed targets such as CampDeliver live in [projects.json](./projects.json) and require a dashboard redeploy when changed. CampDeliver's existing public health check already reads its Postgres schema. No credentials or migration are needed there.
- Project names, check times, outcome categories, duration and attempt counts are public. Keep private names out. Supabase keys, dashboard-managed references and the optional heartbeat URL stay in private storage. Never paste any of these into GitHub issues.

## What triggers alerts

A first failure shows **Degraded**. Two consecutive failed checks cause an assigned GitHub issue on the next alert sync. Recovery closes it. Repeated failures keep the same open issue. Checks older than 12 hours show **Stale**. Missing scheduled reports for 12 hours trigger a separate scheduler issue even if a manual or backup check succeeded. Enable GitHub notifications for this repository and check your email preferences.

GitHub checks the configured endpoints every six hours and posts results to Awaken. The server checks any dashboard-managed projects during that request. A GitHub watchdog checks freshness every three hours. A separate daily Vercel cron at 11:37 UTC checks all targets even when GitHub misses a run. Hobby schedules may run later than their requested time. Runs are deduplicated by GitHub run ID and attempt or by UTC day for the backup. The private store keeps a rolling 32 days or 4,000 observations, whichever is shorter. The response chart plots successful checks in sequence. Success rate is the proportion of recorded checks that passed. Neither metric proves continuous availability.

A GitHub outage or disabled workflows can also stop GitHub issue alerts. To independently catch missed reports, create a [Healthchecks.io](https://healthchecks.io/) check with a six-hour period and a six-hour grace period. Add its private `https://hc-ping.com/<uuid>` URL in **Alerts → Manage** and enable email in Healthchecks. Only scheduled primary runs send heartbeats. Two consecutive failures send the failure signal. The next successful run clears it. Manual and backup checks cannot mask a missing primary heartbeat. No Healthchecks connection is required for GitHub alerts.

## Hosting and testing

1. Use Node 24 and run `npm ci`. Run `npm test`, then `npx playwright install chromium` and `npm run test:ui`. Browser tests use synthetic responses. They create no real alerts.
2. Host this personal project on Vercel Hobby using its static public directory and Node functions. Connect a private Vercel Blob store to production. Keep the generated Blob read/write token server-side. Set three independent production secrets of at least 32 random bytes each, encoded as hex. Use `AWAKEN_OWNER` for dashboard writes, `CRON_SECRET` for Vercel and `AWAKEN_WRITER` for GitHub reports. Run `vercel deploy --prod` from the repository root. Configuration is in [vercel.json](./vercel.json).
3. Set the GitHub Actions secret `AWAKEN_WRITER` to the same writer value. Set the repository variable `AWAKEN_URL` to the deployed HTTPS vercel.app origin without a trailing slash. Run the Awaken workflow and then the freshness workflow. Keep the URL, repository write permissions and default branch restricted to trusted maintainers. The CLI can still check repository-defined targets without a dashboard.
4. To rotate any credential, replace it in production and redeploy. Update the matching GitHub secret when changing the writer key. The owner, backup and reporter credentials cannot be used interchangeably.

The personal setup uses free tiers. Usage limits and provider outages can interrupt reporting. A paused Supabase project needs restoration in the Supabase dashboard.
