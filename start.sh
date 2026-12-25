#!/usr/bin/env bash
# Starts everything the app needs with one command:  ./start.sh
#   1. MongoDB (data kept in backend/.mongo-data)
#   2. The app itself (http://127.0.0.1:5000), opened in Chrome
# Press Ctrl+C once to stop both. NO_OPEN=1 ./start.sh skips opening Chrome.

set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOGS="$ROOT/.logs"
mkdir -p "$LOGS" "$ROOT/backend/.mongo-data"

# ---- Node 20.19 or newer (nvm installs it outside the normal PATH)
node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 19) ? 0 : 1)'; }
if ! node_ok; then
  NVM_NODE="$(ls -d "$HOME"/.nvm/versions/node/v2* 2>/dev/null | sort -V | tail -1)"
  if [[ -n "$NVM_NODE" ]]; then export PATH="$NVM_NODE/bin:$PATH"; fi
fi
if ! node_ok; then
  echo "Node.js 20.19 or newer is needed. Install it (for example with nvm) and run this again."
  exit 1
fi

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

PIDS=()
cleanup() {
  echo
  echo "Stopping…"
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do kill "$pid" 2>/dev/null; done
  wait 2>/dev/null
  echo "Stopped."
}
trap cleanup EXIT
trap 'exit 0' INT TERM

# ---- MongoDB: an installed mongod first, else the copy downloaded for the tests
MONGOD="$(command -v mongod || true)"
if [[ -z "$MONGOD" ]]; then
  MONGOD="$(ls "$HOME"/.cache/mongodb-binaries/mongod-* 2>/dev/null | sort -V | tail -1)"
fi

if grep -qE '^ONLINE_DATA=true' "$ROOT/backend/.env" 2>/dev/null; then
  echo "Using your data online."
elif port_busy 27017; then
  echo "MongoDB is already running on port 27017, using it."
elif [[ -n "$MONGOD" ]]; then
  "$MONGOD" --dbpath "$ROOT/backend/.mongo-data" --bind_ip 127.0.0.1 --port 27017 --quiet >"$LOGS/mongod.log" 2>&1 &
  PIDS+=($!)
  for _ in $(seq 1 30); do port_busy 27017 && break; sleep 0.5; done
  if ! port_busy 27017; then
    echo "MongoDB did not start. See $LOGS/mongod.log"
    exit 1
  fi
  echo "MongoDB started."
else
  echo "MongoDB was not found. Install it with:  brew tap mongodb/brew && brew install mongodb-community"
  exit 1
fi

# ---- Install packages: on the first run, and again when the list of packages changed
for dir in backend frontend; do
  if [[ ! -e "$ROOT/$dir/node_modules/.package-lock.json" || "$ROOT/$dir/package-lock.json" -nt "$ROOT/$dir/node_modules/.package-lock.json" ]]; then
    echo "Installing $dir packages…"
    (cd "$ROOT/$dir" && npm install && touch node_modules/.package-lock.json) || exit 1
  fi
done

# ---- The app
PORT="${PORT:-$(sed -n 's/^PORT=\([0-9][0-9]*\).*/\1/p' "$ROOT/backend/.env" 2>/dev/null | tail -1)}"
export PORT="${PORT:-5000}"
if port_busy "$PORT"; then
  echo "Port $PORT is already in use. Is the app already running in another window?"
  exit 1
fi

echo "Preparing the pages…"
if ! (cd "$ROOT/frontend" && npm run build) >"$LOGS/frontend.log" 2>&1; then
  echo "The pages could not be prepared. See $LOGS/frontend.log"
  exit 1
fi

(cd "$ROOT/backend" && exec npm start) >"$LOGS/backend.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 60); do port_busy "$PORT" && break; sleep 0.5; done
if ! port_busy "$PORT"; then echo "The app did not start. See $LOGS/backend.log"; exit 1; fi

URL="http://127.0.0.1:$PORT"
echo
echo "Job Assistant is running:  $URL"
echo "Logs are in $LOGS"
echo "Press Ctrl+C to stop."
if [[ "${NO_OPEN:-}" != 1 ]]; then open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"; fi

wait
