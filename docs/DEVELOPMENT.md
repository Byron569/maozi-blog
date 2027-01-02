# 页屿开发指南

[返回首页](../README.md) · [使用指南](USER_GUIDE.md) · [RC8 测试记录](RC8.md)

## 从源码运行

使用 Node.js 22.12 或以上版本和 npm。在仓库根目录执行以下命令。第一次启动可能需要联网下载 Electron。

```sh
cd app
npm ci
npm start
```

首次启动成功后，macOS 也可以双击根目录的 `启动编辑器.command`。环境变量 `MAOZI_USER_DATA` 能指定独立的测试数据目录。

## 代码入口

| 路径 | 用途 |
| --- | --- |
| [app/renderer](../app/renderer) | 桌面编辑器、模板选择、点选编辑和图片裁剪 |
| [app/site](../app/site) | 静态网站、模板定义、插画和本地字体 |
| [app/main.js](../app/main.js) | 本机工作区、草稿保存、恢复、预览和导出 |
| [app/ai-graph.js](../app/ai-graph.js) | 本机 [LangGraph 状态图](https://docs.langchain.com/oss/javascript/langgraph/graph-api)，按当前身份取候选、请求排序、校验三个不同的模板 ID 和理由 |
| [app/ai-client.js](../app/ai-client.js) | 提供商预设、两种请求协议、密钥保存与移除 |
| [app/workspace.js](../app/workspace.js) | 整项目备份、校验与恢复 |
| [app/public-site.js](../app/public-site.js) | ZIP 导出与服务器发布共用的公开内容筛选 |
| [app/deploy.js](../app/deploy.js) | SSH 连接、版本发布和回滚 |
| [tests](../tests) | 网站、编辑器、恢复、部署及成品校验 |

## 验证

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

AI 测试用模拟响应和隔离的密钥存储，运行时无需真实 Key。图只在主进程首次推荐时加载，使用本地清单和一次模型调用，不保存对话或检查点，关闭 LangSmith 追踪。[客户端测试](../tests/ai-client.cjs)覆盖协议和凭据，[图测试](../tests/ai-graph.cjs)覆盖输入与结果校验，[桌面测试](../tests/ai-picker.cjs)验证换款与导出隔离。

RC8 的手机测试覆盖 250 种组合在 320、390、430、760 像素下的常规页面，另测 320、760 像素下的长标题、长链接、图文混排和奇数条目，共 1,500 组。手机样式只在视口宽度不超过 760 像素时生效。发布与回滚在本机模拟 SSH 服务上验证。正式域名、HTTPS 和服务器权限需在实际环境中验收，详见 [Nginx 配置示例](nginx-yeyu.conf.example)。

`tests/studio.cjs` 在真实 Electron 窗口验证创建、收起导航、放大、Esc、窄屏和服务器设置。设置 `YEYU_SHOTS` 为本机输出目录可以保存操作截图。

## 构建桌面版

在项目根目录运行 `node scripts/template-previews.cjs riad library circuit` 可以用 Chrome 离线更新指定缩略图。不传模板名称会重制所有缩略图。

安装依赖时保留开发依赖。构建脚本会将 LangGraph 与所用依赖编译到按需加载的选款模块中。模板站点只保留一份，工作区中的个人内容独立保存。

仓库已包含图标。如修改了 [纸帆标志](../app/renderer/mark.svg)，先在安装好 Chrome 和测试依赖的 Mac 上执行 `node scripts/brand-icons.cjs`，重新生成 PNG、ICNS 和 ICO。

下面的命令在 macOS 上执行，分别生成 Apple 芯片 Mac 和 Windows x64 版本，输出到 `dist/2.1.0-rc.8/`。如已准备好匹配版本的 Electron ZIP，可设置 `MAOZI_ELECTRON_ZIP_DIR` 指向所在目录。

```sh
cd app
npm run package:mac
npm run package:win
cd ..
node tests/package.cjs
```

设置 `MAOZI_TEST_EXECUTABLE` 为打包后主程序的绝对路径，再运行 `npm --prefix app run test:desktop`，即可对该成品检查编辑、微调、恢复与隐私。部分交互与失败场景用 Chrome 模拟。设置 `MAOZI_TEST_HEIC` 为测试照片的绝对路径可额外检查 HEIC 转换、旋转和裁剪。

## 示例素材与许可

[应用清单](../app/package.json)标注代码许可为 MIT。示例摄影图片来自 Unsplash，示例人物与品牌用于演示。发布自己的站点前，请换成有权使用的作品和真实资料。

本地字体子集来自 Google Fonts 的 Bodoni Moda、Manrope、Noto Serif SC、Noto Sans SC 和 Ma Shan Zheng，字体内嵌许可指向 SIL Open Font License。Electron、ssh2、heic-convert 等依赖各自的许可信息见[依赖清单](../app/package-lock.json)及对应软件包。

[运行依赖及素材声明](../THIRD_PARTY_NOTICES.txt)　·　[字体许可](../app/site/fonts/OFL.txt)　·　[商用前需确认的事项](RELEASE_2.1.md)
