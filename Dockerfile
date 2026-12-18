# Static hosting for Studio Rack Planner (e.g. on Coolify).
# index.html is rendered from the template at container start, so the gateway and
# Keycloak URLs come from runtime environment variables and one image works anywhere.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html.template /etc/rack-planner/index.html.template
COPY scripts/render-config.sh /etc/rack-planner/render-config.sh
COPY app.js session.js storage.js theme.js styles.css silent-check-sso.html /usr/share/nginx/html/

# The nginx image runs every executable /docker-entrypoint.d/*.sh before starting nginx.
RUN printf '#!/bin/sh\nset -e\nsh /etc/rack-planner/render-config.sh /etc/rack-planner/index.html.template /usr/share/nginx/html/index.html\n' \
      > /docker-entrypoint.d/40-rack-planner-config.sh \
 && chmod +x /docker-entrypoint.d/40-rack-planner-config.sh

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1/ || exit 1
