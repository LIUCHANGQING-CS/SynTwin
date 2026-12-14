# Deploy SynTwin

SynTwin serves the compiled Vue frontend and FastAPI from a single container. The container listens on **4175** and stores SQLite in the `syntwin-data` volume. Container upgrades preserve the volume.

## Coolify

1. Add a Docker Compose application pointing at this repository and select `/compose.yaml`.
2. Enter the values from the root [.env.example](../.env.example) in the application's environment settings. Use the real public hostname for Turnstile. Allow that hostname in Cloudflare, and add the public HTTPS origin to the Google Web OAuth client.
3. Assign the public HTTPS domain to the `syntwin` service on container port **4175**, then deploy. [Coolify Docker Compose domain configuration](https://coolify.io/docs/docs/applications/builds/docker-compose)

## Docker Compose on a Linux server

Copy the root environment template and fill the provider settings. Start the container with the host Nginx override.

```sh
cp .env.example .env
docker compose -f compose.yaml -f compose.prod.yaml up -d --build
curl -fsS http://127.0.0.1:4175/healthz
```

The override publishes container port **4175** only on the host loopback. Set `SYNTWIN_PUBLISHED_PORT` to change the host port and match it in the [Nginx upstream](../backend/deploy/nginx-syntwin.conf.example). The example uses the production domain `syntwin.astlora.com` and assumes its TLS certificate is already installed. Test the Nginx configuration before enabling it.

## Registration email with Gmail

The production Gmail defaults are `SYNTWIN_SMTP_HOST=smtp.gmail.com`, `SYNTWIN_SMTP_PORT=587`, and `SYNTWIN_SMTP_SECURITY=starttls`. Use your complete Gmail or Google Workspace address for `SYNTWIN_SMTP_USERNAME`, and put its [Google App Password](https://support.google.com/accounts/answer/185833) in `SYNTWIN_SMTP_PASSWORD`. App Passwords require 2-Step Verification and may be disabled by a Workspace policy. If you use implicit TLS, set port `465` together with `SYNTWIN_SMTP_SECURITY=ssl`. Save changes and redeploy so the running container picks them up.

Leave `SYNTWIN_SMTP_FROM` empty to send from the login address, or set it to a sender alias already configured in Gmail. `SYNTWIN_SMTP_FROM_NAME` defaults to `SynTwin`. Google OAuth sign-in and SMTP email delivery use separate credentials.

## Existing database and administration

A fresh named volume initializes an empty SynTwin database. To import existing accounts, use SQLite's backup command to create a consistent backup of the source database. Stop the destination container before replacing its database with the backup. Keep the filename `syntwin_accounts.sqlite3` and ensure the copied file and its directory are writable by the container user (UID/GID **10001**). Keep a backup of the destination before restoring. Do not run `docker compose down -v` on a volume you need to keep.

Set `SYNTWIN_ADMIN_EMAILS` to the verified administrator addresses, separated by commas, and redeploy. The [admin route](../backend/README-SYNTWIN.md#shared-bookings-and-staff-review) is `/admin2223`.

The production launcher requires the Google, Turnstile and SMTP settings. The project uses the submission's sample geometry and timetable. Production omits the simulated seat reservations and uses actual booking records for seat holds.
