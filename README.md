# Studio Rack Planner

Plan which studio gear goes in which rack: drag faceplates between racks and an
"unracked" bench, see how many rack units are free, and keep several layouts.

The app runs on **Bunsen**. Bunsen provides sign-in, storage, sharing and themes.
The app itself is plain static files (`styles.css`, `*.js`, and `index.html` rendered
from a template) with no server code and no database of its own.

- **Bunsen app name:** `rack-planner`. This is also the Keycloak client ID, set in
  `session.js`. It's the same in every environment, so it isn't an env variable.
- **Gateway and Keycloak URLs** come from environment variables (below). They're
  filled into `index.html.template` (SDK tags and Content-Security-Policy) by
  `scripts/render-config.sh`, which writes `index.html`. `index.html` is generated, so
  don't edit it or commit it.

## Environment variables

| Variable | Example | Used for |
| --- | --- | --- |
| `BUNSEN_GATEWAY_URL` | `https://bunsen.example.com` | Loading the SDK (`/sdk/v1.js`, `/sdk/v1.css`), and the CSP's `script-src`, `style-src`, `font-src` and `connect-src` |
| `KEYCLOAK_URL` | `https://auth.example.com` | The CSP's `connect-src`, `frame-src` and `form-action` (sign-in redirects and the token endpoint) |

Both are required, and both must be bare origins: scheme, host and optional port,
with no path. A trailing `/` is stripped. The container won't start if either is
missing or malformed. Defaults for local development are in `.env.example`.
Copy it to `.env` to override them.

There are no secrets. The SDK gets the Keycloak realm and the shared theme-cookie
domain from the gateway.

## How it's put together

| File | What it does |
| --- | --- |
| `index.html.template` | Markup, CSP, and loading of the Bunsen SDK (`v1.css`, `v1.js`) from the gateway, with `{{…}}` placeholders for the URLs |
| `scripts/render-config.sh` | Writes `index.html` from the template and the environment variables |
| `scripts/dev.sh` | Local development: renders from `.env` / `.env.example` and serves on port 5174 |
| `Dockerfile`, `nginx.conf` | Production image: nginx serving the static files. `index.html` is rendered when the container starts |
| `app.js` | The UI: racks, drag and drop, dialogs, autosave, layout switcher, sharing, theme picker |
| `storage.js` | The only code that calls `bunsen.docs`. Each layout is one document |
| `session.js` | Sign-in through `bunsen.init` and `bunsen.auth` |
| `theme.js` | Theme options and the user's choice, through `bunsen.theme` |
| `styles.css` | App styles, built on Bunsen's `--bunsen-*` tokens |
| `silent-check-sso.html` | Used by the SDK to check the session without a redirect. It must stay at the site root |

Each layout is stored as one document:
`{ kind: 'layout', name, example, units, pool, racks }`. Layouts are a few KB, well
under Bunsen's 1 MB limit. Owners can share a layout by email with view or edit
access. A view-only layout opens read-only.

## Run it locally

1. Start Bunsen (`docker compose up` in the Bunsen repo). The gateway runs on
   `http://localhost:8000` and Keycloak on `http://localhost:8080`, realm `bunsen`.
2. Make sure the Manual follow-ups below for `localhost:5174` are done.
3. Render `index.html` and serve this folder on port **5174**:

   ```sh
   ./scripts/dev.sh
   ```

4. Open <http://localhost:5174> and sign in as `alice` / `alice-password` or
   `bob` / `bob-password`.

The port has to be 5174, because Keycloak and the gateway only accept registered
origins.

## Deploy with Coolify

1. Create an application from this repository with build pack **Dockerfile**
   (`./Dockerfile`), and set the exposed port to **80**.
2. Set the environment variables `BUNSEN_GATEWAY_URL` and `KEYCLOAK_URL` to the
   production origins. They're read when the container starts, not at build time,
   so changing them only needs a restart.
3. Give the application its domain, e.g. `https://racks.example.com`, and do the
   production follow-ups below for that origin.

The image is `nginx:alpine` with the static files. It has a health check on `/`.

## Manual follow-ups

These are for a person to do. The app can't do them itself.

- **Keycloak client for development:** in realm `bunsen`, create client
  `rack-planner`: public client, standard flow, PKCE `S256`, redirect URI
  `http://localhost:5174/*`, web origin `http://localhost:5174`. (Not done yet
  as of this migration: Keycloak rejected the client.)
- **Gateway:** add `http://localhost:5174` to `ALLOWED_ORIGINS`. (Not done yet either.)
- **Production (Coolify):** for the app's production origin (e.g. `https://racks.example.com`):
  - add `https://racks.example.com/*` to the `rack-planner` client's redirect URIs in
    the production Keycloak, and `https://racks.example.com` to its web origins;
  - add `https://racks.example.com` to the production gateway's `ALLOWED_ORIGINS`;
  - set `BUNSEN_GATEWAY_URL` and `KEYCLOAK_URL` in Coolify.
- **Shared theme across apps:** the theme choice only follows the user between Bunsen
  apps on the same parent domain (e.g. `*.example.com`). That's the gateway's
  theme-cookie domain setting, not this app's.
- **Old data:** none on a server. A layout saved by the old version of this app in a
  browser's `localStorage` is imported as "My studio" the first time someone signs in
  from that browser, but only if they have no layouts yet.
