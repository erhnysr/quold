#!/bin/sh
# Fresh chain, fresh contracts, then the whole path. Needs anvil, node and playwright.
set -e; cd "$(dirname "$0")/.."; T=$(mktemp -d); export DIST="$T" SHOTS="${SHOTS:-$T/shots/}"; mkdir -p "$SHOTS"
anvil --port 8599 --chain-id 19480 --block-time 1 --gas-limit 36000000 --code-size-limit 50000 --balance 400 >"$T/anvil.log" 2>&1 & A=$!
trap 'kill $A' EXIT; sleep 2
V=$(node test/deploy.mjs)
VITE_RPC=http://127.0.0.1:8599 VITE_VAULT=$V npx vite build --outDir "$T" --emptyOutDir=false >/dev/null 2>&1
timeout 420 python3 test/e2e.py
timeout 300 python3 test/lock.py
