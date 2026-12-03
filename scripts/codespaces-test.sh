#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
runtime="$root/.runtime"
backend="$root/backend"
python="$backend/.venv/bin/python"
build="$runtime/codespaces-public-dist"
code_file="$runtime/codespaces-test-code"
port=8780

prepare() {
  mkdir -p "$runtime"
  if [[ ! -x "$python" ]]; then python3 -m venv "$backend/.venv"; fi
  "$python" -m pip install -r "$backend/requirements.txt"
  (
    cd "$root/frontend"
    npm ci --no-audit --no-fund
    VITE_CODE_ALIVE_PUBLIC=1 npm run build -- --outDir "$build" --emptyOutDir
  )
}

start() {
  if [[ ${CODESPACES:-false} != true ]]; then return; fi
  if [[ ! -f "$build/runner.html" || ! -x "$python" ]]; then prepare; fi
  if [[ ! -s "$code_file" ]]; then
    (umask 077; "$python" -c 'import secrets; print(secrets.token_hex(12))' > "$code_file")
  fi
  local domain="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?Codespaces forwarding domain is required}"
  export CODE_ALIVE_PUBLIC_ORIGIN="https://${CODESPACE_NAME:?Codespace name is required}-$port.$domain"
  export CODE_ALIVE_ORIGINS="$CODE_ALIVE_PUBLIC_ORIGIN"
  export CODE_ALIVE_PUBLIC_DIST="$build"
  export CODE_ALIVE_DB="$runtime/codespaces-peer-test.sqlite3"
  export CODE_ALIVE_COOKIE_SECURE=1
  CODE_ALIVE_TEST_ACCESS_CODE="$(< "$code_file")"
  export CODE_ALIVE_TEST_ACCESS_CODE
  cd "$backend"
  if ! curl --fail --silent --max-time 2 "http://127.0.0.1:$port/test-access" >/dev/null; then
    "$python" -m app.manage init
    nohup "$python" -m uvicorn app.public:app --host 127.0.0.1 --port "$port" \
      </dev/null >"$runtime/codespaces-test.log" 2>&1 &
    local child=$!
    for _ in {1..30}; do
      if curl --fail --silent --max-time 2 "http://127.0.0.1:$port/test-access" >/dev/null; then break; fi
      if ! kill -0 "$child" 2>/dev/null; then
        tail -n 15 "$runtime/codespaces-test.log" >&2
        return 1
      fi
      sleep 1
    done
    curl --fail --silent --max-time 2 "http://127.0.0.1:$port/test-access" >/dev/null
  fi
  printf 'Code Alive: %s\n' "$CODE_ALIVE_PUBLIC_ORIGIN"
}

case "${1:-start}" in
  prepare) prepare ;;
  start) start ;;
  code) cat "$code_file" ;;
  *) printf 'Usage: %s [prepare|start|code]\n' "$0" >&2; exit 2 ;;
esac
