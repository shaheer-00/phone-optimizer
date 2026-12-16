const { contextBridge, ipcRenderer } = require('electron');

const channels = [
  'app:info',
  'app:openExternal',
  'app:getPrefs',
  'app:setReapply',
  'app:dataInfo',
  'app:clearLog',
  'db:info',
  'db:importExternal',
  'db:checkUpdate',
  'db:rollback',
  'db:importUadFile',
  'devices:list',
  'device:info',
  'device:packages',
  'device:metrics',
  'device:wirelessPair',
  'device:wirelessConnect',
  'device:uninstall',
  'device:disable',
  'device:restore',
  'device:setSetting',
  'device:getSetting',
  'device:killBackground',
  'device:forceStop',
  'device:trimCaches',
  'backup:create',
  'backup:list',
  'backup:restore',
  'logs:read',
  'plan:build',
  'plan:run',
  'grandma:preview',
  'grandma:run',
  'grandma:verify',
  'slow:preview',
  'slow:run',
  'slow:diagnose',
  'analyse:run',
  'window:minimize',
  'window:maximize',
  'window:close',
];

const api = {};
for (const ch of channels) {
  api[ch] = (...args) => ipcRenderer.invoke(ch, ...args);
}

contextBridge.exposeInMainWorld('phoneApi', {
  ...api,
  channels,
  on: (event, cb) => {
    if (event !== 'uad:updated' && event !== 'devices:changed') return () => {};
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
});
