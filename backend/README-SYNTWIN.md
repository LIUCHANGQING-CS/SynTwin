# SynTwin local demo

Build the Vue app from the frontend directory with `npm run build`. From this backend directory, install `fastapi uvicorn google-auth requests python-dotenv` in your Python environment, then run:

```sh
python3 -m uvicorn syntwin_demo:app --host 127.0.0.1 --port 4175
```

Open http://127.0.0.1:4175/. Accounts and sessions are stored in SQLite at `syntwin_accounts.sqlite3`. Set `SYNTWIN_DB` to use a different database file.

To enable Google sign-in, create a Google OAuth **Web application** client, add the exact site origin under **Authorized JavaScript origins** (for the local URL, add `http://127.0.0.1:4175`), and set `SYNTWIN_GOOGLE_CLIENT_ID` in the process environment before starting Uvicorn. If the consent screen uses testing status, allow the test accounts. Google and password accounts use separate identities even when the email matches.

Email registration requires a verification code and a password.

## Cloudflare Turnstile

Allow the site's hostname in the Cloudflare widget settings. Set `SYNTWIN_TURNSTILE_SECRET` in the backend process environment using your secret manager, or in a private dotenv file passed to Uvicorn via `--env-file`. Never put it in frontend config or commit the file. The project site key is the default; override it with `SYNTWIN_TURNSTILE_SITE_KEY` when using a different widget. Set `SYNTWIN_TURNSTILE_HOSTNAME` to the exact browser hostname if it differs from `127.0.0.1`. Restart Uvicorn to apply changes. Registration, password login, and Google login all require server-side verification.

Email/password registration requires a six-digit email code. Set `SYNTWIN_SMTP_PASSWORD` in the backend environment. Development defaults to the existing QQ SMTP host and account. Production defaults to Gmail SMTP and requires `SYNTWIN_SMTP_USERNAME`. See the [email configuration](../docs/SYNTWIN-DEPLOYMENT.md#registration-email-with-gmail). The send-code endpoint requires Turnstile. Codes expire after ten minutes, have a one-minute resend interval, and allow five failed guesses.

## Shared bookings and staff review

Bookings are stored in the same SQLite database as accounts. Run all clients against the same backend and database. The base classroom timetable is sample data and is defined in the backend; pending and approved bookings hold availability, while declining releases it. Existing browser-only demo bookings are not imported.

Set `SYNTWIN_ADMIN_EMAILS` in the backend `.env` to a comma-separated list of administrator email addresses and restart the backend. An empty list grants no access. Administrators must verify their address through email-code registration or sign in with an authoritative Google email, then complete the profile and agreement. Open `/admin2223` directly to manage approvals. Students can view only their own requests. The workspace refreshes visible records periodically, on return to the tab, and after changes.

## Production startup

Use the SynTwin-specific [environment template](.env.syntwin.production.example).
Copy it to `.env.production` and fill the Google, Cloudflare Turnstile, and SMTP settings. Match the public HTTPS origin in Google and the exact public hostname in Turnstile. Set the administrator allowlist when an independently verified staff account is ready.

After building the frontend and installing the dependencies, run this from the backend directory:

```sh
SYNTWIN_ENV=production SYNTWIN_ENV_FILE=.env.production .venv/bin/python -m syntwin_server
```

The launcher reads `SYNTWIN_HOST` and `SYNTWIN_PORT`, defaults to `127.0.0.1:4175`, and runs one Uvicorn worker. It trusts forwarded headers only from the addresses listed in `SYNTWIN_TRUSTED_PROXIES`. If the port changes, update the Nginx upstream to match. [Uvicorn settings](https://uvicorn.dev/settings/)

The [systemd example](deploy/syntwin.service.example) assumes a `syntwin` service account and an application installed at `/opt/syntwin`. It provides `/var/lib/syntwin` for the SQLite database. Copy existing SQLite data with a SQLite backup before changing the database path, and give the service account access to the database directory. The `.env.production` file must be readable by the service account.

The [Nginx example](deploy/nginx-syntwin.conf.example) uses `syntwin.astlora.com` and assumes a TLS certificate already exists at the example paths. Change both the host and certificate paths for a different domain. Test the Nginx configuration before enabling it.

Production sets the session cookie's Secure flag and omits simulated seat reservations. Classroom geometry and the underlying timetable in this course project are still sample data.
