# 毛子个人博客

选一款喜欢的博客，填昵称，写下第一篇文章。用鼠标就能挪动标题、换照片、看手机效果。编辑和保存都在自己的电脑上完成，无需安装编程工具。

**[下载 Mac 版 · Apple 芯片](https://github.com/Byron569/maozi-blog/releases/download/v2.1.0-rc.2/maozi-blog-2.1.0-rc.2-macOS-arm64.zip)**　·　**[下载 Windows 版 · x64](https://github.com/Byron569/maozi-blog/releases/download/v2.1.0-rc.2/maozi-blog-2.1.0-rc.2-Windows-x64.zip)**　·　[2.1 RC2 发布说明与校验文件](https://github.com/Byron569/maozi-blog/releases/tag/v2.1.0-rc.2)　·　[上一稳定版 2.0](https://github.com/Byron569/maozi-blog/releases/tag/v2.0.0)

这是供试用的候选版。Mac 版使用临时签名，未经 Apple 公证。Windows 版未签名，已校验包结构，尚未在 Windows 实机运行。旧版升级前请先退出应用，备份完整的 `workspace` 文件夹。[查看验证记录和商用发布清单](docs/RELEASE_2.1.md)

[看实操 · 我的第一篇博客](previews/我的第一篇博客.mp4)　·　[看实操 · 拖动文字和图片](previews/位置微调演示.mp4)　·　[图文使用指南](docs/USER_GUIDE.md)

![按写日常、晒照片、秀作品筛选博客，收藏喜欢的样式，并切换电脑和手机实景预览](previews/挑选喜欢的博客.jpg)

## 做自己的第一份博客

1. **解压并打开。** Apple 芯片 Mac（macOS 13 及以上）打开「毛子个人博客.app」。Windows x64 完整解压后，双击「毛子个人博客.exe」，请保留同目录的其他文件。
2. **挑喜欢的样子。** 第一次打开有 14 款图文博客可试。点「写日常」「晒照片」或「秀作品」缩小范围。点击图片看整页，切换电脑和手机，点爱心收藏，再点「选这款，下一步」。
3. **填昵称，写文章。** 选择「写文章 · 记录日常」，展开「顺便写下第一篇文章」，点「备份并创建」。只填昵称也能开始。之后在「外观与布局 → 模板 → 试换博客风格」可用自己的内容预览不同样式。
4. **决定给谁看。** 新文章和作品默认是草稿。在「谁能看到」选择「随网站公开」，再点「浏览器预览」或「手机预览」，检查读者会看到什么。
5. **分享作品。** 点「导出网站 ZIP」，核对发布前检查结果后保存。解压并打开 `index.html` 就能离线阅读。想让朋友通过网址访问，按[上线指南](docs/USER_GUIDE.md#publish)将 ZIP 上传到静态网站托管平台，也可以发布到自己的服务器。

![示例昵称阿栗，用墨色远山配上第一篇《初春的山路》](previews/我的第一篇博客.jpg)

## 像做 PPT 一样微调位置

打开「外观与布局 → 位置」，选中标题、图片或按钮就能拖动。比如要把标题往右挪 12 像素、往上挪 4 像素，把 X 设为 12、Y 设为 -4。电脑和手机各自保存位置。支持对齐吸附、方向键、撤销、重做和单项恢复。[查看操作和边界](docs/USER_GUIDE.md#position)

![在墨色远山模板中调整首屏标题和配图](previews/位置微调.jpg)

手机上项目、案例、课程、作品、照片和文章采用双列，打开文章后整行阅读。[手机双列效果](previews/手机双列.jpg)　·　[手机改版前后对比](previews/手机改版对比.jpg)

## 同一份内容，十种风格

想看看同一篇介绍放进山水画、唱片封套或独立报刊会是什么样？在「外观与布局 → 模板 → 十款风格」点缩略图即可切换。**文字、图片、栏目顺序和显隐设置都会保留**，强调色会跟随新风格。

![同一份工程师介绍在十款风格中的对照，从墨色远山到柑橘果园](previews/风格选择.jpg)

| 喜欢的视觉元素 | 可以从这些风格开始 |
| --- | --- |
| 山水、海岸、旅行明信片 | 墨色远山 · 海岸假日 · 远方邮局 |
| 唱片、黑白印刷 | 黑胶唱片 · 独立报刊 |
| 建筑光影、月夜 | 静物展厅 · 月下剧场 |
| 花卉、剪纸、手绘植物 | 花样年华 · 剪纸游园 · 柑橘果园 |

新风格的首屏可以用内置插画、自己的图片，或只留文字。上传的照片可旋转、缩放和裁剪，支持 iPhone 的 HEIC 格式。还可以改标题字体、强调色、导航名称、按钮去向和页脚。

**想先试一试？** [下载 2.1 RC2 完整源码](https://github.com/Byron569/maozi-blog/archive/refs/tags/v2.1.0-rc.2.zip)，解压后双击根目录的 `模板预览.html`。用左右箭头换样式，切换电脑和手机宽度。预览只读示例，不会改动你的草稿。请保留完整目录，直接在 GitHub 中点击 HTML 文件只能看到源码。

## 换身份时，原来的内容去了哪里？

每个身份都有自己的草稿。比如你写了一半的课程项目，切换到工作室看看案例排版，再选「大学生」，原稿还在。只想换一套视觉风格时，留在当前身份，切换「页面版式」即可。

| 草稿 | 可以放些什么 |
| --- | --- |
| 大学生 | 课程项目、校园经历、学习计划 |
| 软件工程师 | 项目、技术栈、工作经历 |
| 设计工作室 | 案例、服务、合作流程 |
| 教师与讲师 | 课程、资料库、常见问题 |
| 摄影与图文博客 | 作品集、印相墙、关于我、博客手记 |

前四类各有专属版式，也可以切换「留白专栏」和「山间来信」。图文博客的「暗房电影」「纸上来信」「大幅海报」「微光手帐」共用第五份草稿。十款风格对五类草稿全部开放。

[四种身份主页对照](previews/身份模板.jpg)　·　[同一份工程师简历的三种排版](previews/工程师三种版式.jpg)　·　[手机预览](previews/手机预览.jpg)

## 保存、分享与上线

| 想做的事 | 在哪里操作 |
| --- | --- |
| 先存一份，放心试改 | 「备份与回滚 → 立即备份当前内容」。想撤回时，按站点名与时间选择「恢复此版本」。 |
| 换电脑继续写 | 「备份与回滚 → 备份整个项目」，把 `.maozi` 文件带到新电脑，点「导入项目备份」。文件含私人草稿和归档照片，未加密，请私下保管。 |
| 把网站交给别人 | 用「导出网站 ZIP」生成当前稿的静态网页。网站包含本地字体和图片，可以离线打开，也可以放到静态托管服务。 |
| 发布到自己的服务器 | 按[服务器准备说明](docs/SERVER_SETUP.md)配置支持 SSH 和 SFTP 的 Linux 主机。在「发布部署」测试连接，确认后发布。可在「备份与回滚」切回之前的线上版本。 |

**网站 ZIP 无法恢复全部草稿。** 导出和发布会过滤未公开的文章和作品、其他身份稿、隐藏栏目、隐藏的文章配图及本机备份。仍在可见位置使用的图片和字段会保留。上线前请核对示例资料、联系方式、链接和搜索描述，尤其留意「关于我」里的城市。联系表单会调起访客的邮件应用，由访客确认发送。

桌面安装包沿用旧版桌面应用的工作区。开发版使用单独的「毛子个人博客-设计版」目录，内容不会自动合并。若主文件丢失或损坏，可在启动时点「从备份恢复」，查看其他可用草稿和历史版本。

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
python3 -m venv /tmp/maozi-test-env
/tmp/maozi-test-env/bin/python3 -m pip install asyncssh==2.26.0
MAOZI_PYTHON=/tmp/maozi-test-env/bin/python3 npm --prefix app run test:deploy
```

`tests/placement-matrix.cjs` 单独检查所有身份与模板组合的首屏命中、位移与复原。

2.1 候选版的手机测试覆盖 66 种组合在 320、390、430、760 像素下的常规页面，另测 320、760 像素下的长标题、长链接、图文混排和奇数条目，共 396 组。手机样式只在视口宽度不超过 760 像素时生效。发布与回滚在本机模拟 SSH 服务上验证。正式域名、HTTPS 和服务器权限需在实际环境中验收，详见 [Nginx 配置示例](docs/nginx-maozi.conf.example)。

### 构建桌面版

下面的命令在 macOS 上执行，分别生成 Apple 芯片 Mac 和 Windows x64 版本，输出到 `dist/2.1.0-rc.2/`。如已准备好匹配版本的 Electron ZIP，可设置 `MAOZI_ELECTRON_ZIP_DIR` 指向所在目录。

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
