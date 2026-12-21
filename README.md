# 小家厨房 · 家庭菜单

轻量中文手机网页：Python 标准库 HTTP 服务 + 原生 HTML/CSS/JavaScript，无需安装依赖。菜品、日历安排、家庭成员、具名点菜和勾选状态保存在 `data/` 的 JSON 文件与 `data/images/`，服务重启后保留。

## 本机 / 局域网启动

1. 终端进入本目录：`cd /Users/a11/.orca/bots/bot/family-menu`
2. 启动：`python3 server.py`（默认端口 8765，首次运行创建 `data/`）
3. Mac 打开 `http://127.0.0.1:8765`；同一 Wi-Fi 的手机打开终端打印的局域网地址。
4. 自动检测失败时用 `python3 server.py --host <本机IPv4>` 指定；macOS 防火墙需允许入站连接。
5. 按 Control-C 停止，再次启动数据仍在 `data/`。

## GitHub Pages 公网长期部署（推荐，免服务器）

公开仓库：`https://github.com/ming25494/family-menu`，页面地址：`https://ming25494.github.io/family-menu/`（已开启 Pages，从 `main` 分支自动发布，推送即更新）。
私有数据仓库：`https://github.com/ming25494/family-menu-data`（存放 `state.json`，含菜品、日历、点评、成员与图片）。

每位家庭成员首次打开页面时，点击底部「☁ 云端连接」，填一次：

- GitHub 用户名：`ming25494`
- 私有数据仓库：`family-menu-data`
- Personal Access Token：在 https://github.com/settings/personal-access-tokens/new 创建 fine-grained token，Repository access 只选 `family-menu-data`，Permissions → Contents 选 Read and write；复制 `github_pat_...` 填入。

Token 只保存在各自浏览器的 localStorage，不写入公开仓库。之后运行时：

- 读取 `GET /repos/{owner}/{repo}/contents/state.json`，其 `sha` 作为版本号；
- 保存 `PUT .../contents/state.json` 带 `sha`，冲突时 GitHub 返回 409，页面自动拉取最新数据重放本次修改；
- 菜品图片以内联 data URL 随 `state.json` 保存，私有仓库外部不可见；
- 每 3 秒检查 `sha` 变化并同步，多人同时在线编辑自动合并。

本机 Python 服务（`server.py`）仍保持原样运行；页面检测到本机 `/api/*` 时用本机服务，配置了云端连接后自动走 GitHub API。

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

- 手机画布单主标题：顶部只保留「小家厨房」、当前点菜人切换、家庭成员和添加菜品入口；中餐/晚餐切换、餐段时间、推荐菜横卡、左分类右菜品列表。
- 真实月历：可切换上/下月与回到今天，有安排的日期显示 ★（同一天多道菜显示多颗星，最多 3 颗），点击日期查看该日中餐/晚餐安排；顶部显示当月有安排天数与菜数。
- 家庭成员增删：点击 👥 或底部「设置」，可添加/删除成员、改名；至少保留 1 人，历史点菜与日历记录保留原姓名。
- 添加、编辑、删除菜品；可选上传 JPG、PNG、WebP、GIF 图片（单张最多 8 MB）。
- 每道菜下方有点评板块：以当前成员身份写一句点评（最多 120 字），显示 10px 鲜艳彩色小字（按点评人固定配色，8 色调色板），可删除自己的点评；编辑菜品不会丢失点评，点评随多人同步保存。
- 菜品先在待安排菜单，确认日期、中餐/晚餐和开餐时间后写入日历；计划可删除。
- 「生成今日买菜清单」只汇总今天已排入日历餐次的食材；可勾选、清除勾选，状态多人共享。
- 多人实时同步：版本号冲突检测 + 3 秒轮询 + 切回页面立即同步。

## 验证

运行 `python3 verify.py`：Python 编译、JavaScript 语法、页面/API、月历星标日期、成员增删、版本冲突 409、原子保存、访问口令、图片落盘与重启恢复。输出记录在 `verification.txt`。
