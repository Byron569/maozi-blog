# 页屿 · 服务器一次性准备说明

> 给服务器管理员 / 主机服务商看。客户拿到软件后，只需要填 SSH 信息、测试连接、点「一键发布」。
> 适用系统：Linux 服务器（Ubuntu 22.04/24.04、Debian 12 等）。不支持 Windows/IIS 或只有 SFTP、没有终端命令的共享主机。
> 目标：Nginx 的网站根目录指向 `/var/www/yeyu-blog/current`，发布用户对 `/var/www/yeyu-blog` 有写入权限。

**已在使用旧版的站点** 请沿用服务器上的实际目录和对应的 Nginx 配置。下文的 `/var/www/yeyu-blog` 供新建站点使用。旧版的目录可能是 `/var/www/maozi-blog`，升级软件不会移动服务器文件。点「发布部署 → 使用自己的服务器」展开配置。

---

## 1. 需要准备的东西

- 一台能通过 SSH 登录的 Linux 服务器（VPS/云服务器），有公网 IP 或已解析的域名。
- 一个 SSH 账号，既能执行 shell 命令（mkdir、ln、chmod、rm、readlink、grep 及支持 `-T` 的 mv 等），也能使用 SFTP。
  - 可以用现有的有权限账号（例如 Ubuntu 默认的 `ubuntu` 或云服务商给的 `root`）；更推荐新建专用发布用户 `deploy`。
- Nginx（或其他能正确跟随符号链接的静态 Web 服务器）。
- 可选：已解析到服务器的域名 + HTTPS 证书（certbot）。

**一次发布的流程**

1. 桌面端在发送认证信息前核对 SSH 主机指纹。登录后检查目录与 `current` 的状态。
2. 通过 SFTP 将公开站点上传到 `releases/.upload-<随机编号>/`，最多同时传输四个文件。上传完成后执行 `chmod -R u+rwX,go+rX`。
3. 创建临时目录锁 `.maozi-lock`，核对 `current` 自上传开始以来是否改变。如遇锁冲突或版本改变，本次发布会停止。
4. 把暂存目录改名为 `releases/<时间戳>`，同秒发布自动追加序号。使用 `ln -s` 创建临时链接，再用 Linux 的 `mv -Tf` 替换 `current`。
5. 校验链接指向及 `current/index.html`。若链接仍指向本次版本而首页不可用，尝试恢复发布前状态。
6. 保留新版本及最近四个符合清理条件的旧版本，释放目录锁。回滚不触发清理。
7. 如果填写了网站访问地址，客户端还会从本机发起 HTTP 请求并显示状态。域名检查失败不撤销已完成的切换。

软件不会修改 Nginx 配置，也不会执行 sudo；它只在 `/var/www/yeyu-blog`（或你指定的网站目录）里操作。

---

## 2. 创建发布用户并准备目录（以 Ubuntu 为例）

最简单的做法是直接用云服务商提供的默认 SSH 用户（如 `ubuntu`），然后执行：

```bash
# 以有 sudo 权限的用户登录服务器
sudo mkdir -p /var/www/yeyu-blog
sudo chown -R "$USER":"$USER" /var/www/yeyu-blog
chmod 755 /var/www/yeyu-blog
```

如果希望使用独立的发布账号 `deploy`：

```bash
# 1) 创建账号（不设密码或只用密钥登录都可以，取决于你的安全策略）
sudo adduser --disabled-password --gecos "" deploy
# 2) 创建网站目录并授予 deploy 属主
sudo mkdir -p /var/www/yeyu-blog
sudo chown -R deploy:deploy /var/www/yeyu-blog
chmod 755 /var/www/yeyu-blog
# 3) 可选：给 deploy 一个可登录的 shell；如果你只想用密钥登录，请在 /home/deploy/.ssh/authorized_keys 加入客户公钥
```

把客户的 SSH 公钥加入该账号（推荐），或者使用服务商提供的密码登录（确认 `/etc/ssh/sshd_config` 中 `PasswordAuthentication yes` 且防火墙放行 SSH；按需重启 sshd）。

> 不要手工创建 `/var/www/yeyu-blog/current` 为普通目录！如果它已经是普通目录，客户端会拒绝发布以避免破坏原有文件。你的旧站点如果是普通目录，请先备份并移走，让软件在首次发布时创建 `current` 符号链接。

需要的权限：

- 发布用户对 `/var/www/yeyu-blog`（创建 `releases` 与 `current` 符号链接）可写；
- 对 `/var/www/yeyu-blog/releases` 下文件可写；
- Nginx 运行用户（通常是 `www-data`）对 `current` 指向的文件可读（软件会自动给文件 `u+rwX,go+rX`，父目录保持可遍历即可）。

---

## 3. 安装 Nginx 并配置站点

Ubuntu/Debian：

```bash
sudo apt update
sudo apt install -y nginx
sudo systemctl enable --now nginx
```

使用示例配置 [nginx-yeyu.conf.example](nginx-yeyu.conf.example)：

```bash
sudo cp nginx-yeyu.conf.example /etc/nginx/sites-available/yeyu-blog.conf
# 编辑文件：把 example.com 换成你的域名；如果软件里填的网站目录不是 /var/www/yeyu-blog，也要同步修改 root 和下方内容
sudo ln -sf /etc/nginx/sites-available/yeyu-blog.conf /etc/nginx/sites-enabled/yeyu-blog.conf
sudo nginx -t
sudo systemctl reload nginx
```

示例配置要点：

- `root /var/www/yeyu-blog/current;` —— **必须指向 current，而不是 releases 或别的目录**；
- `/content.js` **不能长缓存**（它是客户每次发布更新的内容文件），示例单独设置了 `Cache-Control "no-cache, must-revalidate"`；
- 其他静态资源（css/js/webp/字体/图标）可缓存 7 天；`css` 与 `main.js` 属于静态程序文件，改动时才需要刷新；
- 不要让 Nginx 配置里出现 `disable_symlinks on;`（否则会找不到 current 指向的文件）；
- 如果前面有 CDN，请对 `/content.js` 和 HTML 页面设置不缓存或短缓存，发布后可以主动刷新 CDN。

HTTPS（可选，但正式站点强烈建议）：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com -d www.example.com
# 自动续期检查
sudo systemctl status certbot.timer
```

客户在软件的「网站访问地址」里填 `https://example.com` 即可。注意 certbot 会自动修改 Nginx 配置的 443 部分；请确认 root 仍然包含 `current`。

防火墙：通常只需要放行 80/443；SSH 端口按你的实际配置（22 或自定义）放行给你的来源 IP。如果使用云防火墙/安全组，也请同步放行。

---

## 4. 发布前验证清单

1. **先取得可信的服务器指纹。** 请管理员通过已验证的云控制台运行以下命令并用独立渠道提供结果。只需共享公钥指纹，切勿发送私钥。

   ```bash
   for key in /etc/ssh/ssh_host_*_key.pub; do
     ssh-keygen -lf "$key" -E sha256
   done
   ```

2. 在客户软件里填好服务器信息：
   - 服务器地址：服务器的 IP 或域名；
   - SSH 端口：通常 22；
   - SSH 用户名：例如 `deploy`（或你给的账号）；
   - 密码或私钥；
   - 网站目录：默认 `/var/www/yeyu-blog`；
   - 网站访问地址：`https://example.com`。
3. 点「测试连接」。首次连接或指纹变化时，桌面端会显示「核对 SSH 服务器身份」，默认选择「取消连接」。请比对主机、端口和完整的 `SHA256:…`。只有独立核实后才能点「已核实，信任并连接」或「已核实更换，更新指纹」。确认记录按主机和端口保存在本机数据目录的 `ssh-hosts.json`，以后相同指纹会直接通过。如果对不上，取消连接并联系管理员。登录成功后确认以下四项都打绿勾。
   - SSH 登录
   - 服务器终端命令
   - 网站目录可写
   - 线上版本链接（首次显示“尚未发布，首次发布会创建 current”）
4. 点「一键发布到服务器」，在发布结果中确认：
   - 站点文件已上传
   - 线上版本已切换
   - 首页文件校验通过
   - 网站地址访问（HTTP 200）
5. 用电脑与手机各打开一次网站，检查图片、字体、手机端菜单与联系信息是否为客户真实内容。**首次上线必须这样人工确认一次**，因为即使 `current` 正常，Nginx 域名/HTTPS/缓存仍可能未生效。
6. 可选：再发布一次小改动，然后在软件「备份与回滚」里读取版本列表并回滚，确认回滚可用。

---

## 5. 回滚说明

- 软件「备份与回滚」里的「读取服务器版本」只读取 `/var/www/yeyu-blog/releases/` 下的时间戳目录和 `current` 链接，不修改任何文件；回滚只是把 `current` 符号链接切换到某个已存在且包含 `index.html` 的版本。
- 回滚后无需重启 Nginx；如果前面有 CDN，访问者可能因缓存短时间看到旧版本，可在 CDN 控制台刷新。
- 自动清理只处理名称符合 `YYYYMMDD-HHmmss` 或带数字后缀、同时包含 `index.html` 与 `content.js` 的真实目录。手工放入且符合这些条件的目录也可能被清理，请将独立备份保存在 `releases` 之外。
- 若 `current` 被人工改成普通目录或指向无效目标，软件会在测试连接阶段提示，发布/回滚会被拒绝；请管理员按本说明修正后再用。

---

## 6. 常见故障

| 现象 | 排查 |
|---|---|
| 测试连接提示“服务器拒绝了用户名或密码” | 核对 SSH 用户名/密码/私钥；确认 sshd 允许该账号登录；私钥是否有口令；云主机安全组是否允许你的出口 IP 连 SSH |
| 提示“服务器终端命令”失败 | 账号可能被限制为 SFTP-only；换一个有 shell 权限的账号 |
| 目录检查失败“无法创建或写入” | 检查 `/var/www/yeyu-blog` 的属主与权限；父目录是否可写；是否填错目录；SELinux（RHEL 系）可能需要 `chcon`/策略配置 |
| 提示 current 不是软件管理的版本链接 | 把原 `/var/www/yeyu-blog/current` 备份并移走后重试；不要手工创建普通目录 current |
| 发布成功但公网打不开或还是旧内容 | 核对 Nginx root 是否 `/var/www/yeyu-blog/current`；`nginx -t && systemctl reload nginx`；查看 `/var/log/nginx/error.log`；检查 HTTPS/域名解析；确认没有 CDN 长缓存 `/content.js` |
| 网站地址检查返回 404/502/403 | 服务器文件已发布成功；问题在 Nginx/HTTPS/防火墙/域名层面。检查 Nginx 站点配置是否被默认站点覆盖、server_name 是否匹配、证书是否有效 |
| 字体或图片 404 | 确认 Nginx root 指向 `current` 且版本是从 `releases` 完整上传的；重新发布一次 |
| 提示目录锁冲突或其他操作改变了版本 | 先读取线上版本，检查是否有其他客户端正在发布或回滚。意外断线时，管理员须先确认没有任务运行，再检查并移走遗留的 `.maozi-lock` 或 `releases/.upload-*`。不要直接删除 `current` 或时间戳目录 |
| 未收到切换结果 | 重新读取版本列表，并在服务器核对 `readlink current`、`current/index.html` 及线上显示。确认实际状态后再决定是否重试 |
| 提示服务器没有版本可回滚 | 至少成功发布过一次；服务器 `releases` 目录被清空或命名不符合时间戳规则 |

---

## 7. 安全建议

- 优先使用 SSH 密钥，禁止密码登录或限制来源 IP；不要使用 root 日常登录。
- 发布账号只授予 `/var/www/yeyu-blog` 的权限即可，不需要 sudo。
- 定期备份：软件本地有内容备份，服务器有最近 5 个版本；也建议给 `/var/www/yeyu-blog` 和服务器配置做系统级备份。
- 应用优先使用系统加密服务保存凭据。若加密服务不可用，新密码和私钥口令仅在本次运行有效。升级后如曾使用旧版明文配置，可清除并重新填写凭据。更换主机、端口或账号时需重新输入密码。
- 软件不回传任何客户数据到第三方；它只在客户主动测试/发布/回滚时直连客户的 SSH 服务器，并在填写了网站地址时访问该地址检查状态。

---

## 8. 附：软件端检查项含义

| 检查项 | 说明 |
|---|---|
| SSH 登录 | 使用填写的主机、端口、用户名和密码/私钥成功建立 SSH 连接 |
| 服务器终端命令 | 服务器允许执行命令（一键发布需要 mkdir/ln/chmod/readlink 等） |
| 网站目录可写 | 网站目录及其 releases 子目录可创建、可写入；测试连接会在服务器上创建这两个目录 |
| 线上版本链接 | 首次发布显示“尚未发布”；已有发布显示 current 指向的版本；若 current 是普通目录或不可检查会红叉 |
| 站点文件已上传 | 本次所有文件上传完成（数量见结果） |
| 线上版本已切换 | `current` 已指向新版本 `releases/<版本>`，且 `current/index.html` 存在、readlink 一致 |
| 网站地址访问 | 仅当客户端填写了网站访问地址时，从客户电脑以 HTTP GET 访问一次；返回 2xx/3xx 视为可访问；404/5xx 或无法连接会提示检查域名、HTTPS 与 Nginx（这不会推翻“文件已发布成功”的结论） |

## 9. 开发者本机集成测试

在 macOS 或 Linux 的普通用户会话中运行，权限失败用例需要非 root 用户。请在项目根目录执行以下命令，已安装应用依赖时可跳过第一行。

```sh
(cd app && npm ci)
python3 -m venv /tmp/maozi-test-venv
/tmp/maozi-test-venv/bin/python -m pip install asyncssh
MAOZI_PYTHON=/tmp/maozi-test-venv/bin/python node tests/deploy.integration.js
```

默认使用 `127.0.0.1` 随机端口、一次性口令与密钥、临时目录和本地 HTTP 服务。请保持 `MAOZI_TEST_PORT` 未设置，以便自动创建服务。测试覆盖主机指纹确认回调、认证、逐文件校验、旧版本保留、切换失败、取消、并发冲突与回滚。桌面端弹窗、Linux 服务器实际权限、Nginx、域名和 HTTPS 仍需按第 4 节验收。
