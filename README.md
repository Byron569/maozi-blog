# <img src="app/renderer/mark.svg" width="38" alt="">　页屿 Yeyu

在自己的电脑上做一本网上杂志。挑一款模板，写下名字和第一篇文章。想换个位置就直接拖动，想看手机效果就切换画布。离线也能写，不用安装编程工具。

**当前源码为 2.1 RC8，包含[自由编辑](docs/USER_GUIDE.md#position)和[精简与回归测试记录](docs/RC8.md)。下方公开下载的 RC6 仅支持位置微调。**

每种身份提供 50 款模板。先看 8 款精选，打开模板库按喜好筛选，也可以让 AI 推荐 3 款。[查看 50 款](previews/页屿模板库.jpg) · [版本说明与实测](docs/RC6.md) · [如何选款](docs/USER_GUIDE.md#ai)

**[下载 Mac 版 · Apple 芯片](https://github.com/Byron569/yeyu-blog/releases/download/v2.1.0-rc.6/yeyu-2.1.0-rc.6-macOS-arm64.zip)**　·　**[下载 Windows 版 · x64](https://github.com/Byron569/yeyu-blog/releases/download/v2.1.0-rc.6/yeyu-2.1.0-rc.6-Windows-x64.zip)**　·　[看 29 秒操作演示（RC3）](https://github.com/Byron569/yeyu-blog/releases/download/v2.1.0-rc.3/yeyu-tour.mp4)　·　[图文指南](docs/USER_GUIDE.md)

![页屿的博客工作室，中央是林夏的示例博客《海边散步的人》，右侧可以调整字体、强调色和版式](previews/页屿工作室.jpg)

**[2.1 RC6 候选版](https://github.com/Byron569/yeyu-blog/releases/tag/v2.1.0-rc.6)**　Mac 使用临时签名，未经 Apple 公证。Windows 未签名，已校验包结构，尚未在 Windows 实机运行。[下载校验值](https://github.com/Byron569/yeyu-blog/releases/download/v2.1.0-rc.6/SHA256SUMS.txt)　·　[上一稳定版 2.0](https://github.com/Byron569/yeyu-blog/releases/tag/v2.0.0)

「毛子个人博客」已更名为「页屿」。个人网站仍显示你填写的站名。升级前请先备份并退出旧版。新版会识别原工作区，也可导入旧版的 `.maozi` 备份。[升级与换机说明](docs/USER_GUIDE.md#upgrade)

## 先选喜欢的样式

Apple 芯片 Mac（macOS 13 及以上）解压后打开「页屿.app」。Windows x64 完整解压后双击「页屿.exe」，请保留同目录的其他文件。

第一次打开先看到 8 款精选。点「模板库 50」展开完整列表，输入“蓝色”“读书”或“火星”，也可以筛选「写日常」「晒照片」「秀作品」。点图看整页，用爱心收藏。右侧可在电脑、手机视图之间切换，支持放大和方向键翻页。

![页屿模板库里搜索、分类和预览博客](previews/页屿选款界面.png)

[展开图文博客的 50 款缩略图](previews/页屿模板库.jpg) · [在下载的源码中打开互动预览](模板预览.html)

点「选这款，下一步」，输入昵称。选择「写文章 · 记录日常」，就能顺便写下第一篇。点「备份并创建」后，可以在「外观与布局 → 模板 → 打开模板库」用自己的照片和文字试不同的样式。

## 一句话选模板

在桌面版模板库里点「AI 帮我挑」，选 OpenAI、Anthropic 或 DeepSeek，填入自己的 API Key。试着写「喜欢森林绿，想记录露营的见闻，以照片为主」，点「推荐模板」。右侧会打开首选的实景，左侧还有两款可对比。点「换成这款」或「选这款，下一步」才会确认。

![AI 选款实景，使用模拟回复演示林间营地与另外两款的比较](previews/页屿AI选款.jpg)

AI 只帮选款。每次主动推荐会把你的描述和候选模板说明发给所选服务商，服务商可能收费。草稿和图片留在本机。离线时仍可浏览、收藏和手动换款。[密钥设置、兼容接口和常见问题](docs/USER_GUIDE.md#ai)

## 写文章，随时可以停笔

点「博客手记」或「文章管理」，打开「专注写作」隐藏列表。标题写完按回车进入正文，空一行开始下一段。想配图时点「文章资料与配图」。编辑器会显示字数和预计阅读时间，按 Esc 返回列表。

![页屿的写作界面，文章列表与文稿独立滚动，右侧编辑《沿着海岸，走到灯塔》](previews/页屿写作.jpg)

**新增文章和作品默认是私人草稿。** 准备好后，在「谁能看到」里选择「随网站公开」，确认栏目已开启。点「浏览器预览」或「手机预览」试读。导出和发布前会检查缺图、空白文章、不完整的友情链接和移动后的遮挡风险。

## 像做 PPT 一样自由编辑

在 RC7 或 RC8 中打开「外观与布局 → 自由编辑」。点一下文字、图片或按钮，拖动元素移动，拖四角等比缩放，拖圆点旋转。右侧可改透明度、层级和单个元素的字体、字色及粗细。「复制样式」可以把效果应用到另一项，原位置会保留。

![页屿自由编辑，选中主标题后单独设置字体、字色、大小和角度](previews/页屿自由编辑.jpg)

还可以用「＋ 文字」「＋ 图片」给当前模板加题字和照片。新增图文跟随所在栏目公开，电脑和手机共用内容，各自保存位置和样式。[看操作演示](previews/页屿自由编辑.mp4) · [查看操作和边界](docs/USER_GUIDE.md#position)

## 50 款模板怎么选

想看看同一篇介绍放进山水画、唱片封套或独立报刊会是什么样？在「外观与布局 → 模板 → 风格对照」点缩略图即可切换。**文字、图片、栏目顺序和显隐设置都会保留**，强调色会跟随新风格。

点击「全部类型」可以筛选这次新增的三个系列。旅行自然有 9 款，人文生活有 9 款，科技运动有 8 款。每款都有独立插画，可以保留，也可以换成自己的照片。

| 喜欢的视觉元素 | 可以从这些风格开始 |
| --- | --- |
| 山水、海岸、旅行明信片 | 墨色远山 · 海岸假日 · 远方邮局 |
| 唱片、黑白印刷 | 黑胶唱片 · 独立报刊 |
| 建筑光影、月夜 | 静物展厅 · 月下剧场 |
| 花卉、剪纸、手绘植物 | 花样年华 · 剪纸游园 · 柑橘果园 |
| 建筑与城市 | 城市蓝图 · 地铁漫步 |
| 山野、航海和星空 | 林间营地 · 风帆日记 · 极光之夜 · 行星漫游 |
| 咖啡和茶 | 午后咖啡 · 青瓷茶室 |
| 游戏和古典音乐 | 像素乐园 · 琴键序曲 |

新风格的首屏可以用内置插画、自己的图片，或只留文字。上传的照片可旋转、缩放和裁剪，支持 iPhone 的 HEIC 格式。还可以改标题字体、强调色、导航名称、按钮去向和页脚。

**想先试一试？** 在当前版本的完整源码目录里双击根目录的 `模板预览.html`。用左右箭头换样式，切换电脑和手机宽度。预览只读示例，不会改动你的草稿。请保留完整目录，直接在 GitHub 中点击 HTML 文件只能看到源码。

## 换身份时，原来的内容去了哪里？

每个身份都有自己的草稿。比如你写了一半的课程项目，切换到工作室看看案例排版，再选「大学生」，原稿还在。只想换一套视觉风格时，留在当前身份，切换「页面版式」即可。

| 草稿 | 可以放些什么 |
| --- | --- |
| 大学生 | 课程项目、校园经历、学习计划 |
| 软件工程师 | 项目、技术栈、工作经历 |
| 设计工作室 | 案例、服务、合作流程 |
| 教师与讲师 | 课程、资料库、常见问题 |
| 摄影与图文博客 | 作品集、印相墙、关于我、博客手记 |

图文博客可选 4 款经典版式和 46 款通用风格。四种职业主页各有一款专属版式，可选「留白专栏」「山间来信」「年轮履历」，也可用全部 46 款通用风格。不同身份各自保留一份草稿。

[四种身份主页对照](previews/身份模板.jpg)　·　[同一份工程师简历的三种排版](previews/工程师三种版式.jpg)　·　[手机预览](previews/手机预览.jpg)

## 保存、分享与上线

| 想做的事 | 在哪里操作 |
| --- | --- |
| 先存一份，放心试改 | 「备份与回滚 → 立即备份当前内容」。想撤回时，按站点名与时间选择「恢复此版本」。 |
| 换电脑继续写 | 「备份与回滚 → 备份整个项目」，把 `.yeyu` 文件带到新电脑，点「导入项目备份」。文件含私人草稿和归档照片，未加密，请私下保管。 |
| 把网站交给别人 | 用「导出网站 ZIP」生成当前稿的静态网页。按[无服务器上线指南](docs/USER_GUIDE.md#publish)把 ZIP 上传到自己的托管账号。网站包含本地字体和图片，可以离线打开，也可以放到静态托管服务。 |
| 发布到自己的服务器 | 按[服务器准备说明](docs/SERVER_SETUP.md)配置支持 SSH 和 SFTP 的 Linux 主机。在「发布部署」测试连接，确认后发布。可在「备份与回滚」切回之前的线上版本。 |

**网站 ZIP 无法恢复全部草稿。** 导出和发布会过滤未公开的文章和作品、其他身份稿、隐藏栏目、隐藏的文章配图及本机备份。仍在可见位置使用的图片和字段会保留。上线前请核对示例资料、联系方式、链接和搜索描述，尤其留意「关于我」里的城市。联系表单会调起访客的邮件应用，由访客确认发送。

新旧工作区都有数据时优先使用「页屿」目录，不自动合并。开发版使用单独的「页屿-设计版」目录，内容不会自动合并。若主文件丢失或损坏，可在启动时点「从备份恢复」，查看其他可用草稿和历史版本。

---

<details>
<summary><strong>开发者指南 · 本地运行、测试与打包</strong></summary>

### 从源码运行

使用 Node.js 22.12 或以上版本和 npm。在仓库根目录执行以下命令。第一次启动可能需要联网下载 Electron。

```sh
cd app
npm ci
npm start
```

首次启动成功后，macOS 也可以双击根目录的 `启动编辑器.command`。环境变量 `MAOZI_USER_DATA` 能指定独立的测试数据目录。

### 代码入口

| 路径 | 用途 |
| --- | --- |
| [app/renderer](app/renderer) | 桌面编辑器、模板选择、点选编辑和图片裁剪 |
| [app/site](app/site) | 静态网站、模板定义、插画和本地字体 |
| [app/main.js](app/main.js) | 本机工作区、草稿保存、恢复、预览和导出 |
| [app/ai-graph.js](app/ai-graph.js) | 本机 [LangGraph 状态图](https://docs.langchain.com/oss/javascript/langgraph/graph-api)，按当前身份取候选、请求排序、校验三个不同的模板 ID 和理由 |
| [app/ai-client.js](app/ai-client.js) | 提供商预设、两种请求协议、密钥保存与移除 |
| [app/workspace.js](app/workspace.js) | 整项目备份、校验与恢复 |
| [app/public-site.js](app/public-site.js) | ZIP 导出与服务器发布共用的公开内容筛选 |
| [app/deploy.js](app/deploy.js) | SSH 连接、版本发布和回滚 |
| [tests](tests) | 网站、编辑器、恢复、部署及成品校验 |

### 验证

安装 `app` 的依赖后，回到仓库根目录。浏览器测试默认使用本机 Chrome，也可用 `CHROME_PATH` 指定 Chromium。编辑器测试使用临时工作区。部署测试在本机启动临时 SSH 服务，需要装有 asyncssh 的 Python 环境。

```sh
npm ci --prefix tests
npm --prefix app test
npm --prefix app run test:site
npm --prefix app run test:desktop
python3 -m venv /tmp/yeyu-test-env
/tmp/yeyu-test-env/bin/python3 -m pip install asyncssh==2.26.0
MAOZI_PYTHON=/tmp/yeyu-test-env/bin/python3 npm --prefix app run test:deploy
```

`tests/placement-matrix.cjs` 检查所有身份与模板组合的首屏命中、位移、样式和复原。`tests/canvas-handles.cjs` 测试画布手柄与遮挡提醒，`tests/style-editor.cjs` 在临时工作区中验证实际操作、重启与导出。

AI 测试用模拟响应和隔离的密钥存储，运行时无需真实 Key。图只在主进程首次推荐时加载，使用本地清单和一次模型调用，不保存对话或检查点，关闭 LangSmith 追踪。[客户端测试](tests/ai-client.cjs)覆盖协议和凭据，[图测试](tests/ai-graph.cjs)覆盖输入与结果校验，[桌面测试](tests/ai-picker.cjs)验证换款与导出隔离。

RC8 的手机测试覆盖 250 种组合在 320、390、430、760 像素下的常规页面，另测 320、760 像素下的长标题、长链接、图文混排和奇数条目，共 1,500 组。手机样式只在视口宽度不超过 760 像素时生效。发布与回滚在本机模拟 SSH 服务上验证。正式域名、HTTPS 和服务器权限需在实际环境中验收，详见 [Nginx 配置示例](docs/nginx-yeyu.conf.example)。

`tests/studio.cjs` 在真实 Electron 窗口验证创建、收起导航、放大、Esc、窄屏和服务器设置。设置 `YEYU_SHOTS` 为本机输出目录可以保存操作截图。

### 构建桌面版

在项目根目录运行 `node scripts/template-previews.cjs riad library circuit` 可以用 Chrome 离线更新指定缩略图。不传模板名称会重制所有缩略图。

安装依赖时保留开发依赖。构建脚本会将 LangGraph 与所用依赖编译到按需加载的选款模块中。模板站点只保留一份，工作区中的个人内容独立保存。

仓库已包含图标。如修改了 [纸帆标志](app/renderer/mark.svg)，先在安装好 Chrome 和测试依赖的 Mac 上执行 `node scripts/brand-icons.cjs`，重新生成 PNG、ICNS 和 ICO。

下面的命令在 macOS 上执行，分别生成 Apple 芯片 Mac 和 Windows x64 版本，输出到 `dist/2.1.0-rc.8/`。如已准备好匹配版本的 Electron ZIP，可设置 `MAOZI_ELECTRON_ZIP_DIR` 指向所在目录。

```sh
cd app
npm run package:mac
npm run package:win
cd ..
node tests/package.cjs
```

设置 `MAOZI_TEST_EXECUTABLE` 为打包后主程序的绝对路径，再运行 `npm --prefix app run test:desktop`，即可对该成品检查编辑、微调、恢复与隐私。部分交互与失败场景用 Chrome 模拟。设置 `MAOZI_TEST_HEIC` 为测试照片的绝对路径可额外检查 HEIC 转换、旋转和裁剪。

</details>

## 示例素材与许可

[应用清单](app/package.json)标注代码许可为 MIT。示例摄影图片来自 Unsplash，示例人物与品牌用于演示。发布自己的站点前，请换成有权使用的作品和真实资料。

本地字体子集来自 Google Fonts 的 Bodoni Moda、Manrope、Noto Serif SC、Noto Sans SC 和 Ma Shan Zheng，字体内嵌许可指向 SIL Open Font License。Electron、ssh2、heic-convert 等依赖各自的许可信息见[依赖清单](app/package-lock.json)及对应软件包。

[运行依赖及素材声明](THIRD_PARTY_NOTICES.txt)　·　[字体许可](app/site/fonts/OFL.txt)　·　[商用前需确认的事项](docs/RELEASE_2.1.md)
