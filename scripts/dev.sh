#!/bin/sh
# Local development: renders index.html from .env (or .env.example) and serves the app
# on port 5174, the origin registered with Keycloak and the gateway for development.
set -eu
cd "$(dirname "$0")/.."

env_file=.env
[ -f "$env_file" ] || env_file=.env.example
set -a
. "./$env_file"
set +a

sh scripts/render-config.sh index.html.template index.html
exec python3 -m http.server 5174
