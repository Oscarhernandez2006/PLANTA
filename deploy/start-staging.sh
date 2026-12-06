#!/bin/sh
set -eu

node /app/deploy/staging.mjs check
exec node /app/apps/api/dist/main.js
