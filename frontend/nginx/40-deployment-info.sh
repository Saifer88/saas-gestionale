#!/bin/sh
set -eu

tag="${APP_IMAGE_TAG:-}"
case "$tag" in
    *[!a-z0-9.-]*) echo "Invalid characters in APP_IMAGE_TAG" >&2; exit 1 ;;
esac
if [ -n "$tag" ] && ! printf '%s' "$tag" |
    grep -Eq '^(master|sha-[0-9a-f]{7}|run-[1-9][0-9]*-[1-9][0-9]*|(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$'; then
    echo "Invalid APP_IMAGE_TAG: expected a dev build tag or X.Y.Z" >&2
    exit 1
fi
printf 'window.__APP_IMAGE_TAG__ = "%s";\n' "$tag" > /tmp/deployment.js
manifest=/usr/share/nginx/html/manifest.webmanifest
case "$tag" in
    master|sha-*|run-*)
        sed 's/"name":"Gestionale"/"name":"Gestionale Dev"/; s/"short_name":"Gestionale"/"short_name":"Gestionale Dev"/' \
            "$manifest" > /tmp/manifest.webmanifest
        ;;
    *) cp "$manifest" /tmp/manifest.webmanifest ;;
esac
