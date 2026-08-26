#!/bin/bash
set -e
node scripts/build-api-data.mjs
exec vercel dev --yes
