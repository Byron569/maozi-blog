#!/bin/zsh
set -eu
cd "${0:A:h}/app"
unset ELECTRON_RUN_AS_NODE
electron="./node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
if [[ ! -x "$electron" ]]; then
  echo "未找到编辑器需要的 Electron。请在 app 目录中运行 npm ci 安装依赖后重试。"
  exit 1
fi
exec "$electron" .
