# 毛子个人博客 · MAOZI PHOTOGRAPHY

**一套暗房电影感的摄影个人博客，配一个给不懂代码的摄影创作者使用的桌面内容管理软件。**

从换图、改字、把内容裁剪到正确规格，到本地预览、SSH 一键发布、备份恢复与线上回滚，全部在软件里完成，不需要碰代码、反代或命令行。

![毛子个人博客首页](previews/web-desktop-hero.webp)

> ⚠️ **演示内容提示**
> 项目内置的作品、印相、手记、示例照片，以及邮箱 `hello@maozi.photo`、微信 `MAOZI_STUDIO`、城市「杭州 · 上海」等全部为虚构示例。正式使用前请替换为真实内容；软件会在首次启动和发布前主动提醒，避免误发布示例内容。

> **1.1.1 更新 · 手机端重做**
> 手机端改为「暗房画报」双列版式：作品与手记两列并排，单数内容的最后一组自动变成横排特写；各段留白、标题与次要信息收紧。默认示例内容在 390px 宽度下整页高度从 **12658px 降到 6805px**（少滑约 46%），桌面与平板版式保持原样。照片、标题、完整正文、表单和联系信息都没有删减——摘要等次要信息只是收进点开后的阅读层。

---

## 预览

### 桌面管理软件

| 首页首屏 · 示例内容提醒 | 图片裁剪 · 规格标注与文字安全区 |
| --- | --- |
| ![软件首页](previews/app-home.webp) | ![图片裁剪](previews/app-crop.webp) |

| 发布部署 · 逐项检查与透明发布 | 备份与回滚 |
| --- | --- |
| ![发布部署](previews/app-deploy.webp) | ![备份与回滚](previews/app-history.webp) |

### 摄影博客 · 桌面端与手机端

| 桌面首页 | 作品阅读 | 暗房印相灯箱 |
| --- | --- | --- |
| ![首页](previews/web-desktop-hero.webp) | ![作品阅读](previews/web-desktop-story.webp) | ![印相灯箱](previews/web-desktop-lightbox.webp) |

| 手机首屏（390px） | 手机作品墙 · 双列画报 | 手机影像手记 · 双列 |
| --- | --- | --- |
| ![手机首屏](previews/web-mobile-hero.webp) | ![手机作品墙](previews/web-mobile-stories.webp) | ![手机影像手记](previews/web-mobile-journal.webp) |

| 手机关于我 · 小肖像并置 | 手机作品阅读 | 软件里的手机预览窗口 |
| --- | --- | --- |
| ![手机关于我](previews/web-mobile-about.webp) | ![手机作品阅读](previews/web-mobile-story.webp) | ![手机预览窗口](previews/app-mobile-preview.webp) |

更多截图见 [`previews/`](previews/)，产品灰测记录与修复状态见 [`docs/GRAYBOX_REPORT.md`](docs/GRAYBOX_REPORT.md)。

---

## 亮点

- **网页是纯静态站点，离线可跑**：本地字体、本地图片、无 CDN、无构建步骤，`file://` 双击或任意静态空间都能运行。
- **内容全部数据驱动**：唯一内容源是 `app/site/content.js`；作品、印相墙、关于、手记、站点信息、联系区都由它渲染。
- **图片槽位标注清楚**：每个位置都写明图片名称、显示在页面哪里、目标尺寸与比例，并带当前缩略图与「更换图片」按钮。
- **自动裁剪与压缩**：选图/拖入后在裁剪框里拖动、缩放、旋转 90°；导出时按目标像素生成 WebP；旧图移入本机归档，可在恢复历史版本时找回。
- **HEIC 支持**：iPhone 的 HEIC/HEIF 照片直接选择或拖入，先自动转码再进入裁剪（纯 JS/WASM，macOS 与 Windows 共用同一实现）。
- **自动保存与多层保护**：500ms 防抖、失焦保存、关闭窗口前保存；每次保存前保留上一份与每日备份，并支持手动备份。
- **防误发布**：首次打开有示例内容横幅；发布前自动检查示例邮箱/微信、示例照片、占位图、未命名作品，必须确认才会继续；点「返回修改」不会上传任何文件。
- **部署透明**：测试连接逐项检查 SSH 登录、终端命令、网站目录可写、线上版本链接；发布结果逐项显示，并对填写的网站地址做 HTTP 可达性检查。
- **原子发布**：新版本先上传到 `releases/<时间戳>/`，全部成功并校验后才原子切换 `current` 符号链接；切换前失败不影响线上；保留最近 5 个版本。
- **可视化回滚**：读取服务器上保留的版本并一键回滚，不修改本地内容，不删除任何版本。
- **密码安全**：测试连接通过后才保存本次密码/口令；输错密码不会覆盖之前可用的已保存密码；优先用系统安全存储（macOS Keychain / Windows 安全存储）。
- **本地字体覆盖广**：中文展示字体按 GB2312 6763 个汉字 + 常用标点子集化（本地 woff2，约 8.3MB），客户新写的中文不会大量回退到系统宋体。
- **手机端「暗房画报」双列排版**：≤760px 专用版式——作品与手记两列并排，单数时最后一组自动跨两列做横排特写；印相墙双列印样，关于我改为小肖像与标题并置、合作与履历紧凑双列，表单输入 16px 防 iOS 自动放大。默认内容 390px 整页高度 **12658px → 6805px（−46%）**；桌面与平板规则不受影响（全部隔离在手机媒体查询内）。软件内另有约 390px 宽的「手机预览」窗口，可直接查看新排版。
- **可访问性与细节**：字段级错误提示、说明文字对比度、键盘可用的裁剪、`prefers-reduced-motion`、图片失败自动回退占位图。

---

## 它是怎么工作的

```text
┌──────────────────────────────┐        ┌──────────────────────────────┐
│      桌面管理软件（Electron） │        │        博客前端              │
│  毛子个人博客.app / .exe     │        │  app/site/ (HTML/CSS/JS)     │
│                              │        │                              │
│  内容表单 · 图片裁剪 · 预览  │        │  content.js 驱动全部内容     │
│  自动保存 · 备份 · 版本回滚  │        │  本地字体 + 本地图片         │
│  SSH 测试 · 一键发布         │        │  手机端双列画报排版          │
└──────────────┬───────────────┘        └──────────────────────────────┘
               │  本地预览          发布（SSH / SFTP，原子切换）
               ▼                               ▼
        用户工作区（本机）               服务器 /var/www/maozi-blog/
        workspace/site                   ├── releases/<版本>/
        workspace/backups                ├── releases/<版本>/
        workspace/image-archive          └── current -> releases/<最新版本>
```

- **用户工作区**在 Electron `userData` 下，是用户自己的副本：Mac 为 `~/Library/Application Support/毛子个人博客/`，Windows 为 `%APPDATA%\毛子个人博客\`。升级软件不会覆盖客户内容，页面模板/字体等受管理文件会自动刷新。
- **发布**使用 SSH + SFTP：上传全部站点文件 → 设置权限 → `ln -sfn releases/<版本> current` 原子切换 → 校验 `current/index.html` 与链接目标 → 保留最近 5 个版本。**只有服务器上的 `current` 被切换后，访客才看到新版本。**
- **Nginx 的 root 必须指向 `<网站目录>/current`**。示例配置见 [`docs/nginx-maozi.conf.example`](docs/nginx-maozi.conf.example)，其中 `/content.js` 被设为不缓存，避免访客在发布后继续看到旧内容。

---

## 仓库结构

```text
.
├── app/
│   ├── main.js                 # Electron 主进程：工作区、内容校验与备份、图片、预览、ZIP、IPC
│   ├── preload.js              # contextBridge 白名单 API
│   ├── deploy.js               # SSH 连接检查、原子发布、版本列表、回滚、网站地址检查
│   ├── package.json            # 版本 1.1.1、依赖与打包脚本
│   ├── package-lock.json
│   ├── renderer/               # 管理软件界面（index.html / style.css / renderer.js）
│   ├── scripts/                # package.js 打包、fix-zip-utf8.js ZIP 文件名修复
│   ├── assets/                 # 应用图标（png / icns / ico）
│   └── site/                   # 博客前端（纯静态，详见下方）
│       ├── index.html
│       ├── styles.css
│       ├── main.js
│       ├── content.js          # 唯一内容源 window.MAOZI_CONTENT
│       ├── favicon.svg
│       ├── assets/images/      # 29 张 WebP（27 张示例摄影图 + 2 张占位图）
│       └── fonts/              # 45 个本地 woff2 + fonts.css
├── docs/
│   ├── USER_GUIDE.md           # 客户使用说明（非技术用户向）
│   ├── SERVER_SETUP.md         # 服务器一次性准备与首次上线验收
│   ├── nginx-maozi.conf.example
│   └── GRAYBOX_REPORT.md       # 产品/用户视角灰测报告 + 修复状态
├── previews/                   # 软件与网页截图（README 使用的即来自这里）
├── scripts/
│   ├── build_fonts.py          # 重新生成 GB2312 字体子集（需联网）
│   └── make_icon.py            # 生成图标（Pillow + numpy + iconutil）
├── tests/
│   ├── deploy.integration.js   # SSH 发布集成测试（25 组断言）
│   └── test_ssh_server.py      # 本地 AsyncSSH 测试服务器（仅供测试）
├── README.md
└── .gitignore
```

> 构建产物（`dist/`、`app/node_modules/`）和 `HANDOFF.md` 不纳入代码仓库：Electron 运行时单平台就约 300–400MB，超过 GitHub 单文件限制，也不适合放进 Git。本地交付文件夹中另行附带可直接运行的 macOS `.app`、Windows `.exe` 文件夹和前端源码 zip。

---

## 快速开始

### 只看博客前端

前端是纯静态站点，不需要安装任何依赖：

```bash
cd app/site
python3 -m http.server 8080
# 浏览器打开 http://127.0.0.1:8080/
# 手机同 Wi-Fi 访问：把 --bind 改成 0.0.0.0 或直接使用
python3 -m http.server 8080 --bind 0.0.0.0
```

也可以直接双击 `app/site/index.html`（`content.js` 通过 `<script>` 加载，所以 `file://` 也能正常工作）。

### 运行桌面管理软件

环境：Node.js ≥ 22.12、npm。首次安装依赖后启动：

```bash
cd app
npm install
npm start
```

如果 Electron 下载较慢，可指定镜像：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install
```

### 打包

```bash
cd app
npm run package:mac     # macOS arm64 → ../dist/毛子个人博客-darwin-arm64/毛子个人博客.app（含 zip）
npm run package:win     # 在 macOS 上交叉打包 Windows x64 → ../dist/毛子个人博客-win32-x64/毛子个人博客.exe（含 zip）
```

- macOS 会自动做 ad-hoc 签名；正式对外分发仍建议使用 Apple Developer ID 签名与公证。
- Windows 包由 macOS 交叉生成，**本仓库的开发环境没有在真实 Windows 上运行验证**。首次启动如遇 SmartScreen，请选择「更多信息 → 仍要运行」。

### 重新生成字体 / 图标

```bash
python3 scripts/build_fonts.py     # 联网访问 Google Fonts；重写 app/site/fonts/（约 8.3MB）
python3 scripts/make_icon.py       # 依赖 Pillow、numpy；macOS 上生成 icon.icns / icon.ico / icon.png
```

字体已经随仓库提交；只有当界面文案新增了 GB2312 之外的新字符时才需要重新生成。

---

## 软件功能说明

左侧 8 个栏目：

| 栏目 | 能做什么 |
| --- | --- |
| 01 首页首屏 | 2400×1500 背景图（可显示电脑端文字区域参考）、眉标、身份行、英文/中文大标题、简介 |
| 02 作品集 | 1–8 个作品；每个 3 张图（封面 1600×1100、内页图 1000×1250 ×2）及标题、分类、地点、年份、摘要、故事、引言、制作信息；新增/删除/上移/下移 |
| 03 印相墙 | 固定 10 格，每格 700×880 + 标题、地点、补充信息 |
| 04 关于我 | 肖像 1000×1250、标题（最后一行自动金色）、导语、正文、中文/英文签名 |
| 05 博客手记 | 1–6 篇；配图 1000×1250 + 分类、标题、meta、摘要、正文、引言 |
| 06 站点与联系 | 站点名、英文名、标语、SEO 标题/描述、邮箱、微信、城市、档期、版权、联系区简介 |
| 07 发布部署 | SSH 配置、逐项测试连接、发布前示例内容确认、一键发布、进度与发布记录 |
| 08 备份与回滚 | 自动备份列表、立即手动备份、一键恢复旧版本；读取服务器版本并回滚 |

**图片规格**（选图后在裁剪器里按这些规格裁切并压缩为 WebP）：

| 槽位 | 目标尺寸 | 比例 |
| --- | --- | --- |
| 首页首屏背景图 | 2400×1500 | 16:10 |
| 作品封面 | 1600×1100 | 16:11 |
| 作品内页图 1/2 | 1000×1250 | 4:5 |
| 印相墙每格 | 700×880 | 约 4:5 |
| 关于我肖像 | 1000×1250 | 4:5 |
| 手记配图 | 1000×1250 | 4:5 |

更详细的操作步骤、常见问题见 **[客户使用说明](docs/USER_GUIDE.md)**。

---

## 发布与服务器准备

1. 服务器管理员按 **[服务器准备说明](docs/SERVER_SETUP.md)** 做一次性配置：创建网站目录并授权、Nginx 的 `root` 指向 `/var/www/maozi-blog/current`、配置域名/HTTPS。
2. 客户在软件里填写主机、端口、SSH 用户、密码/私钥、网站目录；点「测试连接」，四项检查全部通过。
3. 点「一键发布到服务器」；若仍有示例/占位内容，会先弹出清单确认。
4. 发布成功后，用电脑和手机各访问一次正式域名（首次上线必须人工确认一次）。
5. 想反悔：在「备份与回滚」里恢复本地内容或把线上切回保留的旧版本。

要求：目标服务器是 Linux/类 Unix，SSH 账号允许执行终端命令并使用 SFTP；只提供 SFTP 或网页上传的共享主机无法使用一键发布。

Nginx 示例（节选；完整文件见 [`docs/nginx-maozi.conf.example`](docs/nginx-maozi.conf.example)）：

```nginx
server {
    listen 80;
    server_name example.com;

    root /var/www/maozi-blog/current;   # 必须指向 current
    index index.html;

    add_header Cache-Control "no-cache" always;

    location = /content.js {            # 每次发布都会变化，不能长缓存
        add_header Cache-Control "no-cache, must-revalidate" always;
        try_files $uri =404;
    }

    location / { try_files $uri $uri/ =404; }

    location ~* \.(?:css|js|webp|avif|png|jpe?g|gif|svg|ico|woff2?|ttf)$ {
        expires 7d;
        add_header Cache-Control "public" always;
        try_files $uri =404;
    }
}
```

**保留版本与回滚**：`releases/` 下保留最近 5 个版本；回滚只把 `current` 切到某个仍存在且完整（含 `index.html`）的版本。软件不会删除当前版本；回滚不需要重启 Nginx。

---

## 数据、备份与安全

- **内容源**：`workspace/site/content.js`（固定 `window.MAOZI_CONTENT = {...};` 格式）。主进程读取时做严格的结构、长度、图片路径校验；写入采用临时文件 + fsync + rename 原子替换。
- **自动备份**：每次保存前保留 `backups/content.previous.js` 与当日 `content-YYYYMMDD.js`（保留 14 天）；恢复/重置前额外留存；手动备份保留最近 20 个。
- **图片归档**：不再被引用的图片不会直接删除，而是移入 `workspace/image-archive/`，站点目录保持干净；恢复历史版本时自动找回归档图片；确实缺失时给出明确提示。
- **内容损坏恢复**：`content.js` 无法解析时进入恢复页，可恢复上一份备份或重置为初始示例内容。
- **SSH 凭据**：`config.json` 权限 0600；macOS/Windows 优先通过系统安全存储加密；不可用时退化为仅本机可读的配置文件并在界面明确提示。测试连接失败不会覆盖已保存密码。
- **进程隔离**：Electron 开启 `contextIsolation`、关闭 `nodeIntegration`、渲染端沙箱、限制导航与新窗口；所有能力经 preload 白名单 IPC 暴露；`image:read` / IPC 参数做了路径穿越与类型校验。
- **前端安全**：所有动态文本 HTML 转义；`<img>` 失败回退占位图；XSS 注入测试通过。

---

## 测试

### SSH 发布集成测试（项目内提供）

测试使用 [AsyncSSH](https://github.com/ronf/asyncssh) 模拟真实 SSH/SFTP 服务器（本机 2223 端口），并执行真实 shell 命令。运行前需生成测试密钥并启动 `tests/test_ssh_server.py`：

```bash
mkdir -p /tmp/maozi-sshd
ssh-keygen -t ed25519 -f /tmp/maozi-sshd/host_async_ed25519 -N "" -q
ssh-keygen -t ed25519 -f /tmp/maozi-sshd/client_ed25519 -N "" -q
python3 -m venv /tmp/maozi-ssh-venv
/tmp/maozi-ssh-venv/bin/pip install asyncssh
/tmp/maozi-ssh-venv/bin/python tests/test_ssh_server.py 2223 &
node tests/deploy.integration.js
```

覆盖：密码/私钥连接、错误密码/端口提示、目录不可写检查、首次发布逐文件 SHA-256 一致、版本切换与保留 5 版、`current` 为普通目录时拒绝、切换/权限失败不破坏线上、版本列表、线上回滚、非法版本号等。当前 **25 组断言全部通过**。

### 其他验证记录

- Electron 端到端：界面、全规格裁剪、图片替换与清理、导出 ZIP、发布/导出/重启持久化、上限与安全边界、恢复、数据备份/恢复/回滚、HEIC/旋转/拖放/手机预览、旧工作区升级迁移、长英文标题实测等（脚本未纳入本仓库）。
- 前端：1440 / 1024 / 768 / 390 四宽度无横向溢出、无控制台错误；4 组作品弹窗、3 篇手记、10 格灯箱、移动菜单、复制、表单校验、reduced-motion、图片回退、`file://` 直接打开均通过。
- 手机端专项（1.1.1）：320 / 360 / 375 / 390 / 430 / 480 / 600 / 760 八档宽度逐档验证，无横向溢出、无未显示内容、无控制台错误；作品/手记双列、单数内容跨列特写、只有 1 组时占满整行、空内容、8 作品/6 手记、超长中英文标题与关于标题均通过；点击封面与「阅读」按钮、键盘 Enter、手机菜单锚点、填表与复制也全部通过。默认 390px 整页高度 12658px → 6805px。
- 打包版冒烟：最终 1.1.1 `.app` 在隔离用户目录下通过（应用资源、自动保存、HEIC 转码、预览、ZIP、SSH 逐项检查与发布）。
- 具体问题与修复状态见 [`docs/GRAYBOX_REPORT.md`](docs/GRAYBOX_REPORT.md)。

---

## 前端技术细节

- **无依赖**：原生 HTML/CSS/ES2017+，没有框架、没有构建、没有外部请求。
- **内容源**：`app/site/content.js` 中的 `window.MAOZI_CONTENT`。字体与图片都在 `app/site/` 内。
- **字体**：Bodoni Moda、Manrope、Noto Serif SC、Noto Sans SC、Ma Shan Zheng；按 GB2312 6763 汉字 + 常用标点生成 45 个本地 woff2 子集（约 8.3MB）。
- **动态排版保护**：标题/英文标题/正文使用 `overflow-wrap:anywhere; word-break:break-word; min-width:0`，合法但很长的无空格英文标题也不会撑破桌面/手机版式。
- **手机端版式**：所有手机改动集中在 `styles.css` 末尾的 `@media (max-width: 760px)` 手机版块与一条 `@media (min-width:360px) and (max-width:760px)` 表单两列规则，桌面与平板不受影响。作品标题 2 行截断并做均衡折行避免孤字，手记标题用 `text-wrap: pretty`；分类、摘要与故事信息在手机卡片上收起，点开后仍在阅读弹窗中完整呈现。删除该手机版块即可退回旧版式。
- **首屏标题**：英文大标题最后一个词自动金色斜体；关于我标题最后一行自动金色。
- **交互**：首屏视差、滚动显现、scroll spy、自定义 view 光标（仅精确指针设备）、移动菜单、作品/手记阅读弹窗、10 格印相灯箱（键盘/触摸）、邮箱/微信复制、mailto 联系表单、双城时钟、reduced-motion。
- **联系表单**：没有后端；校验后生成 `mailto:` 邮件草稿。访客也可直接复制邮箱或微信号。
- **占位图**：`placeholder-cover.webp`（1600×1100）与 `placeholder-gallery.webp`（1000×1250）；发布前软件会提醒它们的存在。

---

## 已知边界与说明

- **Windows 实机验证**：开发与打包环境为 macOS arm64；Windows x64 的 exe 已由同一套代码交叉构建，但未在真实 Windows 上运行过。首次交付前建议在目标 Windows 电脑上完整走一遍（启动、HEIC、裁剪、预览、发布）。
- **真实公网**：发布链路在本地模拟 SSH 上做了集成测试；真实的 Nginx/域名/HTTPS 需按 [`docs/SERVER_SETUP.md`](docs/SERVER_SETUP.md) 首次上线验收清单确认一次。
- **macOS 签名**：构建使用 ad-hoc 签名；跨机器下载首次打开可能需要右键 → 打开。正式分发请配置 Developer ID 与公证。
- **内容版权**：示例摄影图片来自此前项目采集并本地化的 Unsplash 素材，示例文字/人物/品牌为虚构；商用或正式上线前请替换为客户自己的作品与信息，并自行确认素材许可。
- **字体许可**：字体来自 Google Fonts，遵循各自 OFL/Apache 许可；仓库仅包含按字表生成的 WOFF2 子集。
- **第三方依赖**：Electron、ssh2、adm-zip、heic-convert（libheif-js WASM）等，许可见各包与 `app/package-lock.json`。
- **未包含**：自动更新、发布过程中取消按钮、Toast 去重（错误详情同时展示在结果卡片和短暂 toast）等小优化，不在本次范围内。

---

## 文档索引

- [客户使用说明 USER_GUIDE.md](docs/USER_GUIDE.md) — 给完全不看代码的客户：安装、改内容、换图、预览、发布、回滚、常见问题
- [服务器准备说明 SERVER_SETUP.md](docs/SERVER_SETUP.md) — 给服务器管理员：权限、Nginx、HTTPS、上线验收与排错
- [Nginx 示例配置](docs/nginx-maozi.conf.example)
- [灰测报告 GRAYBOX_REPORT.md](docs/GRAYBOX_REPORT.md) — 产品视角发现的问题、证据截图与 1.1.0 修复状态（手机端双列改版见 1.1.1 更新说明）

---

**版本**：1.1.1 · 2026-12-29  
**主站技术栈**：静态 HTML/CSS/JS · Electron 45 · ssh2 · adm-zip · heic-convert
