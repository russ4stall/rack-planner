#!/bin/sh
# Writes index.html from index.html.template, filling in the deployment's URLs from
# environment variables. Runs at container start (see Dockerfile) and in scripts/dev.sh.
#
#   BUNSEN_GATEWAY_URL  origin of the Bunsen gateway, e.g. https://bunsen.example.com
#   KEYCLOAK_URL        origin of Keycloak, e.g. https://auth.example.com
#
# Usage: render-config.sh <template> <output>
set -eu

template=${1:?usage: render-config.sh <template> <output>}
output=${2:?usage: render-config.sh <template> <output>}

# An origin only: scheme, host and optional port. No path, quotes or spaces, because the
# value goes into HTML attributes and the Content-Security-Policy.
check_origin() {
  name=$1
  eval "value=\${$name:-}"
  value=${value%/}
  if [ -z "$value" ]; then
    echo "render-config: $name is not set" >&2
    exit 1
  fi
  if ! printf '%s' "$value" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$'; then
    echo "render-config: $name must be an origin like https://host.example.com (got '$value')" >&2
    exit 1
  fi
  printf '%s' "$value"
}

gateway=$(check_origin BUNSEN_GATEWAY_URL)
keycloak=$(check_origin KEYCLOAK_URL)

tmp="$output.tmp.$$"
sed -e "s|{{BUNSEN_GATEWAY_URL}}|$gateway|g" \
    -e "s|{{KEYCLOAK_URL}}|$keycloak|g" \
    "$template" > "$tmp"

if grep -Eq '\{\{[A-Z_]+\}\}' "$tmp"; then
  echo "render-config: unfilled placeholders left in $output:" >&2
  grep -Eo '\{\{[A-Z_]+\}\}' "$tmp" | sort -u >&2
  rm -f "$tmp"
  exit 1
fi
mv "$tmp" "$output"
echo "render-config: wrote $output (gateway $gateway, keycloak $keycloak)"
