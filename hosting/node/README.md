# Node VPS enquiry API

Serve the static Next.js `out/` directory with nginx. This small Node 22+ service
runs the existing captcha and enquiry handlers on loopback; it does not serve the
website and needs no production npm dependencies.

From the repository root:

```sh
npm ci
npm run build
npx tsc -p hosting/node/tsconfig.json
node hosting/node/smoke.mjs
```

Install the full `build/node/` tree and `out/` together in a release under
`/var/www/jis-group/`, with `/var/www/jis-group/current` pointing at the active
release. The supplied `jis-group-api.service` reads `/etc/jis-group.env` and runs:

```sh
/usr/bin/node /var/www/jis-group/current/build/node/hosting/node/server.js
```

After installing the unit in `/etc/systemd/system/`, run
`sudo systemctl daemon-reload` and `sudo systemctl enable --now jis-group-api`.
Restart `jis-group-api` when switching releases or changing its environment.

The smoke script starts an isolated service on an ephemeral port and tests only
requests that cannot deliver email or webhooks.

Keep `/etc/jis-group.env` owned by root with mode `0600`; systemd reads it before
starting the service as the unprivileged `jisgroup` account. Set
`CAPTCHA_SECRET` to at least 32 random characters and optionally `PORT` (default
3410). Email configuration is shared with the Cloudflare handlers:

- `BREVO_API_KEY` or `RESEND_API_KEY`, plus `EMAIL_FROM` with a verified sender;
- `ENQUIRY_TO_EMAIL` for the destination;
- `RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY` to use reCAPTCHA instead of math;
- `ENQUIRY_WEBHOOK_URL` for an optional additional delivery destination;
- `FORMSUBMIT_DISABLED=1` to disable the default FormSubmit fallback, which
  otherwise needs one-time inbox activation.

`SMTP_*` variables are not used by these handlers. Configure the canonical origin
with `NEXT_PUBLIC_SITE_URL` for both the static build and the service if needed.
The shared handler accepts origins `https://jisgroup.in` and
`https://www.jisgroup.in`.

Proxy only `/api/captcha` and `/api/enquiry` to this service. Preserve the Origin
header and overwrite forwarded IP headers; for example:

```nginx
location ~ ^/api/(captcha|enquiry)/?$ {
    client_max_body_size 20k;
    proxy_pass http://127.0.0.1:3410;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header CF-Connecting-IP "";
    proxy_connect_timeout 5s;
    proxy_read_timeout 40s;
}
```

The service additionally enforces a 20,000-byte limit for actual request bodies,
including chunked requests. It binds only to `127.0.0.1`, accepts forwarded IPs
only from loopback, and limits each outgoing HTTP request to 10 seconds. Keep
`/healthz` private; it reports process readiness, not delivery-provider status.
Use systemd with a dedicated unprivileged user and `Restart=on-failure`.

Deploy the full `build/node/` tree alongside `out/`. nginx should serve only
`out/`, with clean URL `.html` resolution and a real 404. Do not put source,
environment files, or `build/node/` under the public document root.

For automatic deployment on pushes to `main`, see
[GitHub Actions setup](github-actions.md).
