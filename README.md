# Awaken

[![Awaken checks](https://github.com/keptbeetle/Awaken/actions/workflows/awaken.yml/badge.svg)](https://github.com/keptbeetle/Awaken/actions/workflows/awaken.yml)

[Live dashboard](https://awaken-monitor.vercel.app) · [Monitoring guide](./MONITORING.md) · [Alerts](https://github.com/keptbeetle/Awaken/issues)

Awaken runs read-only database checks for multiple projects from GitHub Actions. The runner uses Node.js with no npm dependencies. Your laptop and apps can be off.

**CampDeliver is configured.** Its production health route runs a fresh Postgres schema check. Both `ok` and `databaseReady` must be true. The job needs no account, password, API key or changes to the app. No orders or payments are created.

## Schedule and results

- Runs at 02:07, 08:07, 14:07 and 20:07 UTC each day (01:37, 07:37, 13:37 and 19:37 IST). GitHub can delay scheduled runs.
- [Open Actions](https://github.com/keptbeetle/Awaken/actions/workflows/awaken.yml) and select **Run workflow** to check immediately. Open **Check databases** to see each result, attempt count and duration. Any failing project fails the run. Enable GitHub Actions failure notifications in your GitHub settings if desired.
- Requests time out after 15 seconds. Network errors, HTTP 408, 429, server errors and negative health replies get two retries. The runner checks up to four projects concurrently. Redirects, HTML, stale cache hits and permission failures fail the check.
- The first day of each UTC month, a separate job archives the previous month's workflow totals in `reports/YYYY-MM.md`. Only that job can write repository contents. The check and watchdog jobs can manage issues. A gap in run counts can indicate a scheduler issue. This is an estimate of checks, not a continuous measurement of availability.

[Supabase evaluates database activity over seven days](https://supabase.com/docs/guides/platform/free-project-pausing). A few daily requests can help. No keep-alive guarantees uninterrupted service or restores an already paused project. Restore paused projects from the Supabase dashboard first.

[GitHub can disable public schedules after 60 days of repository inactivity](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows). Check the latest run date periodically. If disabled, select **Enable workflow** under Actions.

## Add another project

**For Supabase, use Add project on the dashboard.** See the [owner instructions](./MONITORING.md). For repository-managed endpoints, append one object to [projects.json](./projects.json) on `main` and redeploy the dashboard with the same configuration. Keep names unique. This repository and the Actions logs are public. Keep credentials and private URLs out of both.

### An app with a health endpoint

```json
{
  "name": "MyApp",
  "url": "https://my-app.example/api/health",
  "expect": ["ok"]
}
```

Use an HTTPS GET endpoint that queries the database on every call and returns HTTP 200 with JSON such as `{"ok":true}`. Set the response header `Cache-Control: no-store`. Each field listed in `expect` must be a top-level boolean true. A static page or an authentication status check alone does not verify database access.

### A Supabase project without a backend

1. Run [supabase.sql](./supabase.sql) once in that project's SQL Editor. It creates a small read-only function returning true. It uses the caller's permissions and reads no application tables. The Data API must expose the public schema.
2. Add the project reference from the dashboard to `projects.json`. For example, use `{"name":"MyApp","ref":"abcdefghijklmnopqrst"}`.
3. Under **Settings → Secrets and variables → Actions**, store the project’s publishable key in the repository secret `AWAKEN_KEYS`. Use one JSON object keyed by project name. Keep all existing entries when updating the secret.

```json
{
  "MyApp": "sb_publishable_REPLACE_ME",
  "AnotherApp": "sb_publishable_REPLACE_ME_TOO"
}
```

Prefer [publishable keys](https://supabase.com/docs/guides/getting-started/api-keys). The legacy anon key for the same project is also supported. Never supply a database password, service role or secret key. Keys are sent only to the matching Supabase RPC URL. CampDeliver uses the first method and requires no secret.

4. For repository-managed RPC projects, also set the matching production `AWAKEN_KEYS` variable in Vercel. Run the workflow manually to verify. To stop checking a project, remove its array entry and unused key. To remove the optional function, run `drop function if exists public.awaken_ping();` in that project's SQL Editor.

## Local use

Use Node.js 22.1 or later. From this directory run `node --test` and `node awaken.mjs`. For direct Supabase checks put `AWAKEN_KEYS` in an untracked `.env` and use `node --env-file=.env awaken.mjs`. The same command works from another scheduler. To move the schedule, disable the GitHub workflow to avoid duplicate checks.

To change the interval, edit the UTC cron in [awaken.yml](./.github/workflows/awaken.yml) and adjust the slot calculation in [report.mjs](./report.mjs). Run `node report.mjs` with the GitHub CLI signed in for a read-only preview of the previous month.
