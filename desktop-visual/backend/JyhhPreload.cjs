const { contextBridge: jyhhContextBridge, ipcRenderer: jyhhIpcRenderer } = require('electron');

let jyhhFlushHandler = null;

jyhhIpcRenderer.on('db:flush-request', async (_event, jyhhMessage) => {
  const jyhhRequestId = jyhhMessage && typeof jyhhMessage.requestId === 'string' ? jyhhMessage.requestId : null;
  if (!jyhhRequestId) return;
  let jyhhResult = { ok: true, pending: 0 };
  try {
    if (jyhhFlushHandler) jyhhResult = await jyhhFlushHandler();
  } catch (jyhhErr) {
    jyhhResult = { ok: false, pending: -1, message: String((jyhhErr && jyhhErr.message) || jyhhErr) };
  }
  jyhhIpcRenderer.send('db:flush-result', {
    requestId: jyhhRequestId,
    ok: Boolean(jyhhResult && jyhhResult.ok),
    pending: Number((jyhhResult && jyhhResult.pending) || 0),
    message: jyhhResult && typeof jyhhResult.message === 'string' ? jyhhResult.message : undefined,
  });
});

let jyhhAuthEventHandler = null;
let jyhhLockHandler = null;
jyhhIpcRenderer.on('auth:event', async (_event, jyhhMessage) => {
  const jyhhType = jyhhMessage && typeof jyhhMessage.type === 'string' ? jyhhMessage.type : null;
  if (!jyhhType) return;
  if (jyhhType === 'locked') {
    let jyhhEntries = [];
    try {
      if (jyhhLockHandler) jyhhEntries = await jyhhLockHandler();
    } catch {
      jyhhEntries = [];
    }
    try {
      await jyhhIpcRenderer.invoke('auth:park', Array.isArray(jyhhEntries) ? jyhhEntries : []);
    } catch {
    }
  }
  try {
    if (jyhhAuthEventHandler) jyhhAuthEventHandler({ type: jyhhType, state: jyhhMessage.state });
  } catch {
  }
});

jyhhContextBridge.exposeInMainWorld('punoDesktop', {
  isElectron: true,
  platform: process.platform,
  windowControls: {
    minimize: () => jyhhIpcRenderer.invoke('window:minimize'),
    toggleMaximize: () => jyhhIpcRenderer.invoke('window:toggle-maximize'),
    close: () => jyhhIpcRenderer.invoke('window:close'),
  },
  sqlite: {
    getStatus: () => jyhhIpcRenderer.invoke('sqlite:status'),
  },
  db: {
    bootstrap: (jyhhRequest) => jyhhIpcRenderer.invoke('db:bootstrap', jyhhRequest),
    applyChanges: (jyhhBatch) => jyhhIpcRenderer.invoke('db:apply-changes', jyhhBatch),
    command: (jyhhEnvelope) => jyhhIpcRenderer.invoke('db:command', jyhhEnvelope),
    journal: (jyhhEntry) => jyhhIpcRenderer.invoke('db:journal', jyhhEntry),
    resetDemo: () => jyhhIpcRenderer.invoke('db:reset-demo'),
    validateRestore: (jyhhPartial) => jyhhIpcRenderer.invoke('db:validate-restore', jyhhPartial),
    status: () => jyhhIpcRenderer.invoke('db:status'),
    setFlushHandler: (jyhhHandler) => {
      jyhhFlushHandler = typeof jyhhHandler === 'function' ? jyhhHandler : null;
    },
  },
  auth: {
    state: () => jyhhIpcRenderer.invoke('auth:state'),
    setup: (jyhhReq) => jyhhIpcRenderer.invoke('auth:setup', jyhhReq),
    login: (jyhhReq) => jyhhIpcRenderer.invoke('auth:login', jyhhReq),
    recover: (jyhhReq) => jyhhIpcRenderer.invoke('auth:recover', jyhhReq),
    unlock: (jyhhReq) => jyhhIpcRenderer.invoke('auth:unlock', jyhhReq),
    changePassword: (jyhhReq) => jyhhIpcRenderer.invoke('auth:changePassword', jyhhReq),
    logout: () => jyhhIpcRenderer.invoke('auth:logout'),
    park: (jyhhEntries) => jyhhIpcRenderer.invoke('auth:park', jyhhEntries),
    onEvent: (jyhhHandler) => {
      jyhhAuthEventHandler = typeof jyhhHandler === 'function' ? jyhhHandler : null;
    },
    setLockHandler: (jyhhHandler) => {
      jyhhLockHandler = typeof jyhhHandler === 'function' ? jyhhHandler : null;
    },
  },
  admin: {
    listUsers: () => jyhhIpcRenderer.invoke('admin:users:list'),
    createUser: (jyhhInput) => jyhhIpcRenderer.invoke('admin:users:create', jyhhInput),
    updateUser: (jyhhInput) => jyhhIpcRenderer.invoke('admin:users:update', jyhhInput),
    setUserStatus: (jyhhInput) => jyhhIpcRenderer.invoke('admin:users:status', jyhhInput),
    resetPassword: (jyhhInput) => jyhhIpcRenderer.invoke('admin:users:reset-password', jyhhInput),
    unlockUser: (jyhhInput) => jyhhIpcRenderer.invoke('admin:users:unlock', jyhhInput),
    getRoles: () => jyhhIpcRenderer.invoke('admin:roles:get'),
    setPermission: (jyhhInput) => jyhhIpcRenderer.invoke('admin:roles:set', jyhhInput),
    getSecurity: () => jyhhIpcRenderer.invoke('admin:security:get'),
    setSecurity: (jyhhInput) => jyhhIpcRenderer.invoke('admin:security:set', jyhhInput),
    regenerateRecoveryCodes: (jyhhInput) => jyhhIpcRenderer.invoke('admin:codes:regenerate', jyhhInput),
    listAudit: (jyhhQuery) => jyhhIpcRenderer.invoke('admin:audit:list', jyhhQuery),
    verifyAudit: () => jyhhIpcRenderer.invoke('admin:audit:verify'),
    heldOperations: () => jyhhIpcRenderer.invoke('admin:audit:held'),
  },
  export: {
    save: (jyhhRequest) => jyhhIpcRenderer.invoke('export:save', jyhhRequest),
  },
});
