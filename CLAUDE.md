# Studio Rack Planner: rules for future work

This app runs on Bunsen (app name / Keycloak client ID `rack-planner`, dev port 5174).
See README.md for how to run it.

- **Use the Bunsen SDK (`window.bunsen`) for auth, data and theme.** Never call the
  gateway with `fetch`, never read, store or send tokens, and never bundle, vendor
  or npm-install the SDK. It's loaded from the gateway in `index.html.template` as a blocking
  `<script>`.
- **Data is JSON docs (max 1 MB each) through `storage.js`.** It's the only module
  that calls `bunsen.docs`, and its API speaks in layouts. `save()` replaces the
  whole doc, there are no server-side queries, and on `ConflictError` you don't
  retry and don't claim it saved. Don't store app data in localStorage,
  sessionStorage or IndexedDB.
- **Styles use `--bunsen-*` variables** for colours, fonts, radii, frames and
  shadows, mapped once in `:root` of `styles.css`. Themes come from Bunsen. App CSS
  only adds small `:root[data-theme=…]` flourishes, such as the BIOS/DOS/Space
  rack, and never redefines `--bunsen-*` or adds whole themes. The rack hardware
  and faceplate colours are deliberate real-world object colours.
- **The app is static files** with no server code. The only build-like step is
  `scripts/render-config.sh`, which fills `BUNSEN_GATEWAY_URL` and `KEYCLOAK_URL` into
  `index.html.template` to write `index.html` (generated and gitignored). Edit the
  template, never `index.html`, and never hard-code a domain. Any new per-environment
  value becomes a `{{PLACEHOLDER}}` in the template, an entry in `.env.example` and the
  README, and a check in `render-config.sh`. The app deploys on Coolify through
  `Dockerfile` (nginx); run it locally with `scripts/dev.sh`.
- **Keep the CSP** in `index.html.template`. No inline `<script>`, no `on*=` attributes, no
  `style="…"` in generated markup (set styles through `el.style` instead), and
  no third-party scripts or fonts.
