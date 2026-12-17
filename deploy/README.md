# Deploying Podium on a server

Podium is one Next.js process with an embedded database (PGlite) on disk. It needs no other service. This guide sets it up on a Linux server with systemd and nginx, behind HTTPS.

Requirements: Node 22, pnpm 10 (through corepack), nginx, certbot, and a domain pointing at the server. Building needs about 2 GB of memory; on a smaller server, add swap first.

## 1. Code and build

```bash
sudo useradd --system --create-home --home-dir /var/lib/podium podium
```

```bash
sudo git clone https://github.com/Investorquab/podium /opt/podium
```

```bash
sudo chown -R podium:podium /opt/podium
```

```bash
cd /opt/podium && sudo -u podium corepack pnpm install --frozen-lockfile
```

```bash
cd /opt/podium && sudo -u podium corepack pnpm --filter @podium/web build
```

## 2. Settings

Copy [`podium.env.example`](podium.env.example) to `/etc/podium/podium.env`, readable by root only, and fill it in:

```bash
sudo install -d -m 700 /etc/podium
```

```bash
sudo install -m 600 /opt/podium/deploy/podium.env.example /etc/podium/podium.env
```

| Variable                | Value                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`            | The site's HTTPS address. It is used in claim links and SEP-7 callbacks.                                               |
| `PGLITE_DIR`            | `/var/lib/podium/pglite`. Set `DATABASE_URL` instead to use Postgres.                                                  |
| `OPERATOR_SECRET`       | A new testnet secret key. Friendbot funds it on first use.                                                             |
| `KEY_ENCRYPTION_SECRET` | 64 random hex characters (`openssl rand -hex 32`). It encrypts payout keys and claim links; losing it locks open runs. |
| `DEMO_SIGNER_SECRETS`   | Three new testnet secret keys, comma separated, for the demo organisation's CEO, Admin and Finance.                    |
| `GAIAN_*`               | The Gaian sandbox key and secret. `GAIAN_WEBHOOK_SECRET` is optional (see step 5).                                     |

Use testnet keys only, never keys that hold real funds.

## 3. Service

```bash
sudo cp /opt/podium/deploy/podium.service /etc/systemd/system/podium.service
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now podium
```

The service listens on `127.0.0.1:3000` only. Check it with:

```bash
curl -sI http://127.0.0.1:3000/ | head -1
```

## 4. nginx and HTTPS

Copy [`nginx-podium.conf`](nginx-podium.conf) to `/etc/nginx/sites-available/podium`, replace `podium.example.com` with the domain, then:

```bash
sudo ln -s /etc/nginx/sites-available/podium /etc/nginx/sites-enabled/podium
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

```bash
sudo certbot --nginx -d podium.example.com
```

nginx must append the client's address to `X-Forwarded-For` (`$proxy_add_x_forwarded_for`), because Podium's rate limits use the last entry. If the site sits behind Cloudflare's proxy, first make nginx see the real visitor with `set_real_ip_from` (Cloudflare's ranges) and `real_ip_header CF-Connecting-IP`. Otherwise every visitor shares one rate limit.

### Caddy instead of nginx

If the server already runs Caddy, skip nginx and certbot. Copy [`podium.caddy`](podium.caddy) into a folder your Caddyfile imports, replace `podium.example.com` with the domain, then:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

## 5. Gaian webhook (optional)

Podium asks Gaian for each payout's status while the run page is open, so webhooks only make updates faster. To add one, register `https://<domain>/api/gaian/webhook` in Gaian's client portal. Then put its secret in `GAIAN_WEBHOOK_SECRET` and restart the service.

## Updating

```bash
cd /opt/podium && sudo -u podium git pull && sudo -u podium corepack pnpm install --frozen-lockfile && sudo -u podium corepack pnpm --filter @podium/web build && sudo systemctl restart podium
```

Database migrations run on start.

## Backups

Back up `/var/lib/podium` and `/etc/podium/podium.env` together. The database holds payout keys and claim links encrypted with `KEY_ENCRYPTION_SECRET`, so neither file is useful without the other.
