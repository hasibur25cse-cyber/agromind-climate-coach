#!/usr/bin/env bash
# tunnel-demo.sh — dev-only tunnel helper for AgroMind. See docs/tunneling.md.
#
#   scripts/tunnel-demo.sh serve [port]        throwaway demo HTTP server (NOT AgroMind data)
#   scripts/tunnel-demo.sh cloudflare [port]   Cloudflare quick tunnel to 127.0.0.1:<port>
#   scripts/tunnel-demo.sh ngrok [port]        ngrok tunnel with basic-auth (needs authtoken)
#   scripts/tunnel-demo.sh localtunnel [port]  localtunnel via npx (no account)
#   scripts/tunnel-demo.sh check               list running tunnel processes
#
# A tunnel URL is public: anyone with it can reach the service. Use test data
# only, add edge auth for anything real, and Ctrl+C the tunnel when done.
set -euo pipefail

cmd="${1:-help}"
port="${2:-18080}"

case "$cmd" in
  serve)
    dir="$(mktemp -d)"
    printf '{"service":"agromind-tunnel-demo","status":"ok"}\n' > "$dir/index.json"
    printf 'agromind-tunnel-demo-ok\n' > "$dir/index.html"
    echo "Demo server (throwaway content, not AgroMind) on http://127.0.0.1:${port}/index.json"
    echo "Ctrl+C to stop."
    exec python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dir"
    ;;
  cloudflare)
    bin="$(command -v cloudflared || true)"
    [ -z "$bin" ] && [ -x "$HOME/workspace/tools/cloudflared" ] && bin="$HOME/workspace/tools/cloudflared"
    if [ -z "$bin" ]; then
      echo "cloudflared not found. Install (Linux x86_64, user-space):" >&2
      echo "  mkdir -p ~/workspace/tools && curl -fsSL -o ~/workspace/tools/cloudflared \\" >&2
      echo "    https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64" >&2
      echo "  chmod +x ~/workspace/tools/cloudflared" >&2
      exit 1
    fi
    echo "Quick tunnel to http://127.0.0.1:${port} — NO auth on a quick tunnel; URL is public."
    echo "Ctrl+C kills the tunnel."
    exec "$bin" tunnel --no-autoupdate --url "http://127.0.0.1:${port}"
    ;;
  ngrok)
    if ! command -v ngrok >/dev/null 2>&1; then
      echo "ngrok not found. Install from https://ngrok.com/download, then:" >&2
      echo "  ngrok config add-authtoken <your-token>" >&2
      exit 1
    fi
    read -r -s -p "Basic-auth password for user 'agromind': " pass; echo
    [ -n "$pass" ] || { echo "Password required — refusing to expose without auth." >&2; exit 1; }
    exec ngrok http "$port" --basic-auth "agromind:${pass}"
    ;;
  localtunnel)
    echo "localtunnel to http://127.0.0.1:${port} — URL is public; test data only."
    exec npx -y localtunnel --port "$port"
    ;;
  tailscale)
    command -v tailscale >/dev/null 2>&1 || { echo "tailscale not found. Install from https://tailscale.com/download, then: tailscale up" >&2; exit 1; }
    exec tailscale funnel "$port"
    ;;
  pinggy)
    echo "Pinggy SSH tunnel to 127.0.0.1:${port} — public URL, test data only."
    exec ssh -p 443 -o StrictHostKeyChecking=no -R0:127.0.0.1:"$port" a.pinggy.io
    ;;
  check)
    pgrep -ax 'cloudflared|ngrok' || echo "No tunnel processes running."
    ;;
  *)
    sed -n '2,12p' "$0"
    ;;
esac
