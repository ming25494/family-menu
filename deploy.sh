#!/bin/zsh
set -e
cd "$(dirname "$0")"
mode="${1:-tunnel}"
case "$mode" in
  tunnel)
    port="${PORT:-18770}"
    data_dir="${DATA_DIR:-$PWD/data}"
    code="${ACCESS_CODE:-}"
    if ! curl -fsS "http://127.0.0.1:$port/" >/dev/null 2>&1; then
      if [ -n "$code" ]; then
        python3 server.py --host 127.0.0.1 --port "$port" --data-dir "$data_dir" --code "$code" &
      else
        python3 server.py --host 127.0.0.1 --port "$port" --data-dir "$data_dir" &
      fi
      sleep 1
    fi
    echo "本地服务：http://127.0.0.1:$port"
    exec cloudflared tunnel --url "http://127.0.0.1:$port" --no-autoupdate
    ;;
  docker)
    docker build -t family-menu .
    exec docker run -d --name family-menu --restart unless-stopped -p "${PORT:-8765}:8765" \
      -v "$PWD/data:/data" -e "ACCESS_CODE=${ACCESS_CODE:-}" family-menu
    ;;
  *)
    echo "用法：$0 [tunnel|docker]（可设 PORT、DATA_DIR、ACCESS_CODE）" >&2
    exit 2
    ;;
esac
