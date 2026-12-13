"""Start the standalone SynTwin service with its environment configuration."""
import uvicorn

from syntwin_demo import DIST, EMAIL_DELIVERY_CONFIGURED, PRODUCTION, database, setting


def run():
    host = setting("SYNTWIN_HOST", "127.0.0.1")
    try:
        port = int(setting("SYNTWIN_PORT", "4175"))
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        raise SystemExit("SYNTWIN_PORT must be a port number between 1 and 65535.") from None

    if PRODUCTION:
        required = (
            "SYNTWIN_GOOGLE_CLIENT_ID",
            "SYNTWIN_TURNSTILE_SITE_KEY",
            "SYNTWIN_TURNSTILE_SECRET",
            "SYNTWIN_TURNSTILE_HOSTNAME",
            "SYNTWIN_SMTP_USERNAME",
            "SYNTWIN_SMTP_PASSWORD",
        )
        missing = [key for key in required if not setting(key).strip()]
        if missing:
            raise SystemExit("Missing SynTwin production settings: " + ", ".join(missing))
        if setting("SYNTWIN_TURNSTILE_HOSTNAME") in {"127.0.0.1", "localhost", "::1"}:
            raise SystemExit("Set SYNTWIN_TURNSTILE_HOSTNAME to the public hostname.")
        if not EMAIL_DELIVERY_CONFIGURED:
            raise SystemExit("Check the SMTP host, port, credentials and ssl/starttls setting.")
        if not (DIST / "index.html").is_file():
            raise SystemExit("Build the SynTwin frontend before starting production.")

    with database() as db:
        db.execute("SELECT 1")

    trusted_proxies = setting("SYNTWIN_TRUSTED_PROXIES", "127.0.0.1,::1")
    if PRODUCTION and any(proxy.strip() == "*" for proxy in trusted_proxies.split(",")):
        raise SystemExit("List the trusted proxy addresses explicitly in production.")
    uvicorn.run(
        "syntwin_demo:app", host=host, port=port, reload=False, workers=1,
        proxy_headers=bool(trusted_proxies), forwarded_allow_ips=trusted_proxies,
    )


if __name__ == "__main__":
    run()
