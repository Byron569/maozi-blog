/* 页屿 · 桌面内容管理软件 — 预加载脚本（最小权限桥） */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 只暴露固定通道。统一限定参数数量，避免页面给主进程附加任意参数。
const queries = {
  loadContent:'content:load', resetContent:'content:reset', snapshotContent:'content:snapshot',
  loadConfig:'config:load', clearSecrets:'config:clear-secrets', chooseKeyFile:'dialog:choose-key',
  aiConfig:'ai:config', aiClear:'ai:clear', aiCancel:'ai:cancel', listReleases:'deploy:list-releases',
  designer:'app:designer', checkSite:'app:check-site', preview:'app:preview', previewMobile:'app:preview-mobile',
  exportZip:'app:export-zip', exportProject:'project:export', importProject:'project:import',
  openDataFolder:'app:open-data-folder', getAppInfo:'app:info',
};
const commands = {
  saveContent:'content:save', recoverContent:'content:recover', restoreBackup:'content:restore-backup',
  readImage:'image:read', saveImage:'image:save', convertHeic:'image:convert-heic',
  saveConfig:'config:save', aiSave:'ai:save', aiRecommend:'ai:recommend',
  testConnection:'ssh:test', deploy:'ssh:deploy', rollbackRelease:'deploy:rollback', openExternal:'app:open-external',
};
function listen(channel, callback) {
  const listener = (_event, ...args) => {
    try { callback(...args); } catch { /* 渲染端异常不影响主进程 */ }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}
const api = {
  switchProject: (theme, initial) => ipcRenderer.invoke('content:project', theme, initial),
  listBackups: (includeDrafts = false) => ipcRenderer.invoke('content:list-backups', includeDrafts),
  onDeployProgress: callback => listen('deploy:progress', callback),
  onPrepareClose: callback => { listen('app:prepare-close', callback); },
  closeReady: reason => ipcRenderer.send('app:close-ready', reason),
};
for (const [name, channel] of Object.entries(queries)) api[name] = () => ipcRenderer.invoke(channel);
for (const [name, channel] of Object.entries(commands)) api[name] = value => ipcRenderer.invoke(channel, value);
contextBridge.exposeInMainWorld('maozi', Object.freeze(api));
