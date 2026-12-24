const helperName = 'com.pipcove.frameless';
const permission = { permissions: ['nativeMessaging'] };
let helper;
let ready;
let requestQueue = Promise.resolve();
let clipped = false;
const viewers = new Set();

function publishClipState(active) {
  clipped = active;
  for (const viewer of viewers) {
    try { viewer.postMessage({ clipped }); }
    catch { viewers.delete(viewer); }
  }
}

function serialize(operation) {
  const result = requestQueue.then(operation);
  requestQueue = result.catch(() => {});
  return result;
}

function exchange(port, enabled) {
  return new Promise(resolve => {
    function finish(state) {
      clearTimeout(timeout);
      port.onMessage.removeListener(receive);
      port.onDisconnect.removeListener(disconnect);
      resolve(state);
    }
    function receive({ state }) {
      if (state === 'ready' || state === 'off' || state === 'missing') finish(state);
    }
    function disconnect() {
      void chrome.runtime.lastError;
      finish('missing');
    }
    const timeout = setTimeout(() => finish('missing'), 2500);
    port.onMessage.addListener(receive);
    port.onDisconnect.addListener(disconnect);
    try { port.postMessage({ enabled }); } catch { finish('missing'); }
  });
}

async function syncHelper() {
  const { frameless: enabled } = await chrome.storage.local.get({ frameless: false });
  if (!enabled || !await chrome.permissions.contains(permission)) {
    if (helper) {
      const port = helper;
      await exchange(port, false);
      if (helper === port) {
        helper = ready = undefined;
        port.disconnect();
      }
    }
    publishClipState(false);
    return { enabled, connection: enabled ? 'missing' : 'off' };
  }

  if (!helper) {
    try {
      const port = chrome.runtime.connectNative(helperName);
      helper = port;
      port.onMessage.addListener(({ state }) => {
        if (helper === port && (state === 'clipped' || state === 'restored')) publishClipState(state === 'clipped');
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (helper !== port) return;
        helper = ready = undefined;
        publishClipState(false);
      });
      ready = exchange(port, true);
    } catch {
      return { enabled, connection: 'missing' };
    }
  }

  const port = helper;
  const connection = await ready === 'ready' ? 'ready' : 'missing';
  if (connection === 'missing' && helper === port) {
    helper = ready = undefined;
    publishClipState(false);
    port.disconnect();
  }
  return { enabled, connection };
}

chrome.runtime.onStartup.addListener(() => { void serialize(syncHelper); });
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'frameless.player' || port.sender?.frameId !== 0 ||
      !['https://www.netflix.com', 'https://netflix.com'].includes(port.sender.origin)) return;
  viewers.add(port);
  port.onDisconnect.addListener(() => viewers.delete(port));
  port.onMessage.addListener(({ dx, dy }) => {
    if (clipped && Number.isInteger(dx) && Number.isInteger(dy) &&
        Math.abs(dx) <= 8192 && Math.abs(dy) <= 8192) helper?.postMessage({ dx, dy });
  });
  port.postMessage({ clipped });
  void serialize(syncHelper);
});
chrome.permissions.onRemoved.addListener(removed => {
  if (removed.permissions?.includes('nativeMessaging')) void serialize(syncHelper);
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL('settings.html') || message?.type !== 'frameless.settings') return;
  serialize(async () => {
    if (typeof message.enabled === 'boolean') await chrome.storage.local.set({ frameless: message.enabled });
    return syncHelper();
  }).then(respond, () => respond({ enabled: false, connection: 'missing' }));
  return true;
});
