# 小家厨房 · 家庭菜单

轻量中文手机网页：Python 标准库 HTTP 服务 + 原生 HTML/CSS/JavaScript，无需安装依赖。菜品、日历安排、家庭成员、具名点菜和勾选状态保存在 `data/` 的 JSON 文件与 `data/images/`，服务重启后保留。

## 本机 / 局域网启动

1. 终端进入本目录：`cd /Users/a11/.orca/bots/bot/family-menu`
2. 启动：`python3 server.py`（默认端口 8765，首次运行创建 `data/`）
3. Mac 打开 `http://127.0.0.1:8765`；同一 Wi-Fi 的手机打开终端打印的局域网地址。
4. 自动检测失败时用 `python3 server.py --host <本机IPv4>` 指定；macOS 防火墙需允许入站连接。
5. 按 Control-C 停止，再次启动数据仍在 `data/`。

## 公网免登录部署（默认方式，无需账号密码）

固定入口：`https://ming25494.github.io/family-menu/`，打开即用，成员之间实时共享同一份菜单、月历、点评与买菜清单。

- 公开仓库 `ming25494/family-menu` 的 `main` 分支自动发布到 GitHub Pages；页面启动时读取同目录 `backend.json` 获取当前公网后端地址。
- 本机已注册 launchd 常驻任务 `com.familymenu.backend`（`~/Library/LaunchAgents/com.familymenu.backend.plist`），开机自启并守护 `python3 tunnel_sync.py`：自动拉起 `server.py` 与 `cloudflared tunnel`，把新隧道地址写回仓库 `backend.json`，断线自动重连并更新。因此 Pages 入口地址永久不变，家人不用填任何账号或口令。
- 数据保存在本机 `demo-data/`（可改 `DATA_DIR`），服务端支持 `rev` 版本号、409 冲突检测与 CORS 跨域同步；客户端 3 秒轮询并自动重放冲突修改。
- 页面底部「☁ 云端连接」保留为可选的纯 GitHub 仓库模式（需自备 PAT），默认完全不用。

## 公网多人同时在线（自托管）

服务端用 `rev` 版本号做冲突检测（`/api/save`、`/api/rev`，旧版本写入返回 409），客户端每 3 秒检查版本并自动同步他人改动，冲突时拉取最新数据重放本次操作，多人同时点菜不会互相覆盖。

方式一：Cloudflare 快速隧道（无需服务器和域名，本机常开即可）

```bash
./deploy.sh tunnel
# 或手动：
python3 server.py --host 127.0.0.1 --port 18770 --data-dir data
cloudflared tunnel --url http://127.0.0.1:18770 --no-autoupdate
```

终端会输出 `https://xxxx.trycloudflare.com`，发给家人即可同时访问。此方式地址随进程重启变化；要固定域名可改用 `cloudflared tunnel create` + `route dns` 的命名隧道。

方式二：Docker 部署到任意云服务器（数据挂载到宿主机）

```bash
ACCESS_CODE=你的口令 ./deploy.sh docker
# 等价于：
docker build -t family-menu .
docker run -d --name family-menu --restart unless-stopped -p 8765:8765 \
  -v "$PWD/data:/data" -e ACCESS_CODE=你的口令 family-menu
```

方式三：VPS + systemd + Caddy 自动 HTTPS

```bash
sudo tee /etc/systemd/system/family-menu.service >/dev/null <<'EOF'
[Unit]
Description=Family Menu
After=network.target
[Service]
WorkingDirectory=/opt/family-menu
ExecStart=/usr/bin/python3 /opt/family-menu/server.py --host 127.0.0.1 --port 8765 --data-dir /opt/family-menu/data --code 你的口令
Restart=always
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now family-menu
caddy reverse-proxy --from menu.example.com --to 127.0.0.1:8765
```

设置 `--code` 或环境变量 `ACCESS_CODE` 后，所有 `/api/*` 请求必须带 `X-Access-Code` 请求头；页面首次打开会弹出访问口令输入框，输入一次后保存在浏览器本地。静态页面本身可正常加载。

## 功能

- 手机画布单主标题：顶部只保留「小家厨房」主标题与「＋」添加菜品按钮；成员切换与增删统一在底部「设置」里完成；中餐/晚餐切换、餐段时间、推荐菜横卡、左分类右菜品列表。
- 真实月历：可切换上/下月与回到今天，有安排的日期显示 ★（同一天多道菜显示多颗星，最多 3 颗），点击日期查看该日中餐/晚餐安排；顶部显示当月有安排天数与菜数。
- 家庭成员增删：点击 👥 或底部「设置」，可添加/删除成员、改名；至少保留 1 人，历史点菜与日历记录保留原姓名。
- 添加、编辑、删除菜品；可选上传 JPG、PNG、WebP、GIF 图片（单张最多 8 MB）。
- 每道菜下方有点评板块：以当前成员身份写一句点评（最多 120 字），显示 10px 鲜艳彩色小字（按点评人固定配色，8 色调色板），可删除自己的点评；编辑菜品不会丢失点评，点评随多人同步保存。
- 菜品先在待安排菜单，确认日期、中餐/晚餐和开餐时间后写入日历；计划可删除。
- 「生成今日买菜清单」只汇总今天已排入日历餐次的食材；可勾选、清除勾选，状态多人共享。
- 多人实时同步：版本号冲突检测 + 3 秒轮询 + 切回页面立即同步。

## 验证

运行 `python3 verify.py`：Python 编译、JavaScript 语法、页面/API、月历星标日期、成员增删、版本冲突 409、原子保存、访问口令、图片落盘与重启恢复。输出记录在 `verification.txt`。
