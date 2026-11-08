# IT requirements
keywords: it, firewall, allow list, proxy, vpn, port, sign-in, discovery

## Hosts to allow {#hosts}
Allow the host named by `DOMAIN` in `deploy/.env.example` and the host named by `APP_URL` (links in e-mail, and the Secure cookie). The template leaves both empty. The same file records the intended name `solvarium.yraveragehub.io`. Local development uses `localhost`. Solvarium does not add any other host of its own. When Google sign-in is turned on, the browser also opens `accounts.google.com`, the address written in `server/index.mjs`.

## Ports {#ports}
The public site uses `HTTP_PORT` 80 and `HTTPS_PORT` 443 from `deploy/.env.example`. Caddy (`deploy/caddy/Caddyfile.on`) proxies to the app on port 33033, the default `PORT` in `deploy/serve.mjs`. That port is not published on its own. A preview instance uses port 8081 (`docs/ops/DEPLOY.md`). PostgreSQL, when the bundled database is on, listens on `127.0.0.1` port 5432 (`POSTGRES_PORT`) and must stay off the office network.

## Live updates {#live}
Solvarium does not open a WebSocket. Live updates use a server-sent events stream, `GET /api/orgs/:org/stream`, through the browser EventSource (`app/src/workspace/logic/collab.js`). If the stream is blocked, the same screen polls. A proxy has to allow a long-lived response of type `text/event-stream` and must not buffer it.

## Proxy and VPN {#proxy}
The browser must reach the site host on port 443. A VPN has to route that host. A proxy that inspects TLS must trust the site certificate. `BUILD_CA_FILE` in `deploy/.env.example` is only for the image build, not for the running site. WebSockets are not required. An idle timeout on the proxy should stay long enough for the event stream, or the screen falls back to polling.

## What leaves the browser {#data}
With no account, the schedule stays in the browser. Signed in, the organisation's records are saved on the server at `APP_URL`. The page may call a model provider on any https host, or on localhost, because `connect-src` in `deploy/serve.mjs` allows it. An organisation model key stays on the server and is not in the data download. Single sign-on sends the browser to the issuer the owner saved. The client secret is write-only and never comes back.
