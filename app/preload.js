/* 页屿 · 桌面内容管理软件 — 预加载脚本（最小权限桥） */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const api = {
  /* 内容 */
  switchProject: (theme, initial) => ipcRenderer.invoke('content:project', theme, initial),
  loadContent: () => ipcRenderer.invoke('content:load'),
  saveContent: (content) => ipcRenderer.invoke('content:save', content),
  recoverContent: (kind) => ipcRenderer.invoke('content:recover', kind),
  resetContent: () => ipcRenderer.invoke('content:reset'),
  listBackups: (includeDrafts = false) => ipcRenderer.invoke('content:list-backups', includeDrafts),
  snapshotContent: () => ipcRenderer.invoke('content:snapshot'),
  restoreBackup: (name) => ipcRenderer.invoke('content:restore-backup', name),

  /* 图片 */
  readImage: (relPath) => ipcRenderer.invoke('image:read', relPath),
  saveImage: (payload) => ipcRenderer.invoke('image:save', payload),
  convertHeic: (payload) => ipcRenderer.invoke('image:convert-heic', payload),

  /* 配置 */
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (cfg) => ipcRenderer.invoke('config:save', cfg),
  clearSecrets: () => ipcRenderer.invoke('config:clear-secrets'),
  chooseKeyFile: () => ipcRenderer.invoke('dialog:choose-key'),

  /* 模板推荐 */
  aiConfig: () => ipcRenderer.invoke('ai:config'),
  aiSave: settings => ipcRenderer.invoke('ai:save', settings),
  aiClear: () => ipcRenderer.invoke('ai:clear'),
  aiRecommend: preferences => ipcRenderer.invoke('ai:recommend', preferences),
  aiCancel: () => ipcRenderer.invoke('ai:cancel'),

  /* SSH 发布 */
  testConnection: (cfg) => ipcRenderer.invoke('ssh:test', cfg),
  deploy: (cfg) => ipcRenderer.invoke('ssh:deploy', cfg),
  listReleases: () => ipcRenderer.invoke('deploy:list-releases'),
  rollbackRelease: (releaseName) => ipcRenderer.invoke('deploy:rollback', releaseName),
  onDeployProgress: (callback) => {
    const listener = (_event, payload) => {
      try { callback(payload); } catch (_) { /* 渲染端异常不影响主进程 */ }
    };
    ipcRenderer.on('deploy:progress', listener);
    return () => ipcRenderer.removeListener('deploy:progress', listener);
  },

  /* 应用工具 */
  designer: () => ipcRenderer.invoke('app:designer'),
  checkSite: () => ipcRenderer.invoke('app:check-site'),
  preview: () => ipcRenderer.invoke('app:preview'),
  previewMobile: () => ipcRenderer.invoke('app:preview-mobile'),
  exportZip: () => ipcRenderer.invoke('app:export-zip'),
  exportProject: () => ipcRenderer.invoke('project:export'),
  importProject: () => ipcRenderer.invoke('project:import'),
  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  getAppInfo: () => ipcRenderer.invoke('app:info'),

  /* 关闭窗口前保存最后一次输入 */
  onPrepareClose: (callback) => {
    const listener = () => {
      try { callback(); } catch (_) { /* noop */ }
    };
    ipcRenderer.on('app:prepare-close', listener);
  },
  closeReady: (reason) => ipcRenderer.send('app:close-ready', reason),
};

contextBridge.exposeInMainWorld('maozi', Object.freeze(api));
