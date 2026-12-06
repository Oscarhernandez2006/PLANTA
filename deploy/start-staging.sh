#!/bin/sh
set -eu

node /app/deploy/staging.mjs bootstrap
exec node /app/apps/api/dist/main.js
