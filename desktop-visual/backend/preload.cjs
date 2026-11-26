// Puno MusicLab · Autor: JYHH · 2026
const { contextBridge, ipcRenderer } = require('electron');

// Manejador que guarda los cambios pendientes antes de cerrar la ventana (lo registra el renderer).
let flushHandler = null;

ipcRenderer.on('db:flush-request', async (_event, message) => {
  const requestId = message && typeof message.requestId === 'string' ? message.requestId : null;
  if (!requestId) return;
  let result = { ok: true, pending: 0 };
  try {
    if (flushHandler) result = await flushHandler();
  } catch (err) {
    result = { ok: false, pending: -1, message: String((err && err.message) || err) };
  }
  ipcRenderer.send('db:flush-result', {
    requestId,
    ok: Boolean(result && result.ok),
    pending: Number((result && result.pending) || 0),
    message: result && typeof result.message === 'string' ? result.message : undefined,
  });
});

// Etapa 3: eventos de sesión del proceso principal (cambio de permisos, bloqueo, fin de sesión).
let authEventHandler = null;
let lockHandler = null;
ipcRenderer.on('auth:event', async (_event, message) => {
  const type = message && typeof message.type === 'string' ? message.type : null;
  if (!type) return;
  if (type === 'locked') {
    // La sesión se bloqueó: se guardan en el diario las operaciones pendientes (una sola vez) y el
    // proceso principal recarga la ventana. Sin manejador, se envía una lista vacía.
    let entries = [];
    try {
      if (lockHandler) entries = await lockHandler();
    } catch {
      entries = [];
    }
    try {
      await ipcRenderer.invoke('auth:park', Array.isArray(entries) ? entries : []);
    } catch {
      /* el proceso principal recargará igualmente */
    }
  }
  try {
    if (authEventHandler) authEventHandler({ type, state: message.state });
  } catch {
    /* ignorar */
  }
});

contextBridge.exposeInMainWorld('punoDesktop', {
  isElectron: true,
  platform: process.platform,
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  sqlite: {
    getStatus: () => ipcRenderer.invoke('sqlite:status'),
  },
  // Base de datos local (etapa 1): métodos fijos; el renderer nunca elige el canal ni ejecuta SQL.
  db: {
    bootstrap: (request) => ipcRenderer.invoke('db:bootstrap', request),
    applyChanges: (batch) => ipcRenderer.invoke('db:apply-changes', batch),
    command: (envelope) => ipcRenderer.invoke('db:command', envelope),
    journal: (entry) => ipcRenderer.invoke('db:journal', entry),
    resetDemo: () => ipcRenderer.invoke('db:reset-demo'),
    validateRestore: (partial) => ipcRenderer.invoke('db:validate-restore', partial),
    status: () => ipcRenderer.invoke('db:status'),
    setFlushHandler: (handler) => {
      flushHandler = typeof handler === 'function' ? handler : null;
    },
  },
  // Etapa 3: autenticación (la interfaz nunca recibe secretos ni tokens)
  auth: {
    state: () => ipcRenderer.invoke('auth:state'),
    setup: (req) => ipcRenderer.invoke('auth:setup', req),
    login: (req) => ipcRenderer.invoke('auth:login', req),
    recover: (req) => ipcRenderer.invoke('auth:recover', req),
    unlock: (req) => ipcRenderer.invoke('auth:unlock', req),
    changePassword: (req) => ipcRenderer.invoke('auth:changePassword', req),
    logout: () => ipcRenderer.invoke('auth:logout'),
    park: (entries) => ipcRenderer.invoke('auth:park', entries),
    onEvent: (handler) => {
      authEventHandler = typeof handler === 'function' ? handler : null;
    },
    setLockHandler: (handler) => {
      lockHandler = typeof handler === 'function' ? handler : null;
    },
  },
  admin: {
    listUsers: () => ipcRenderer.invoke('admin:users:list'),
    createUser: (input) => ipcRenderer.invoke('admin:users:create', input),
    updateUser: (input) => ipcRenderer.invoke('admin:users:update', input),
    setUserStatus: (input) => ipcRenderer.invoke('admin:users:status', input),
    resetPassword: (input) => ipcRenderer.invoke('admin:users:reset-password', input),
    unlockUser: (input) => ipcRenderer.invoke('admin:users:unlock', input),
    getRoles: () => ipcRenderer.invoke('admin:roles:get'),
    setPermission: (input) => ipcRenderer.invoke('admin:roles:set', input),
    getSecurity: () => ipcRenderer.invoke('admin:security:get'),
    setSecurity: (input) => ipcRenderer.invoke('admin:security:set', input),
    regenerateRecoveryCodes: (input) => ipcRenderer.invoke('admin:codes:regenerate', input),
    listAudit: (query) => ipcRenderer.invoke('admin:audit:list', query),
    verifyAudit: () => ipcRenderer.invoke('admin:audit:verify'),
    heldOperations: () => ipcRenderer.invoke('admin:audit:held'),
  },
  export: {
    save: (request) => ipcRenderer.invoke('export:save', request),
  },
});
