#!/bin/bash
# Makes the function's zip: the two source files and the Anthropic SDK (the AWS SDK is in the runtime).
#   bash lektier-api/build-zip.sh        prints the zip's path
set -euo pipefail
SDK_VERSION=1.25.0
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(mktemp -d)
cp "$HERE/lambda/index.mjs" "$HERE/lambda/check.mjs" "$OUT/"
npm install --prefix "$OUT" --no-save --no-package-lock --omit=dev --no-audit --no-fund --ignore-scripts "@anthropic-ai/sdk@${SDK_VERSION}" >&2
rm -f "$OUT/package.json"
(cd "$OUT" && zip -qr pd3-lektier.zip index.mjs check.mjs node_modules)
echo "$OUT/pd3-lektier.zip"
