document.documentElement.dataset.pipcoveControlAssets = chrome.runtime.getURL('controls/');

let frameConnection;
const root = document.documentElement;

function connectFrameStatus() {
  if (frameConnection) return;
  const port = chrome.runtime.connect({ name: 'frameless.player' });
  frameConnection = port;
  port.onMessage.addListener(({ clipped }) => root.toggleAttribute('data-pipcove-frameless', clipped === true));
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    frameConnection = undefined;
    root.removeAttribute('data-pipcove-frameless');
  });
}

chrome.storage.local.get({ frameless: false }).then(({ frameless }) => {
  if (frameless) connectFrameStatus();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.frameless?.newValue === true) connectFrameStatus();
});

function watchWindowDrag(pip) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let drag;
  pip.document.addEventListener('pointerdown', event => {
    const grip = event.target.closest?.('.pip-drag-handle');
    if (!grip || !event.isTrusted || !event.isPrimary || event.button !== 0 ||
        !root.hasAttribute('data-pipcove-frameless')) return;
    drag = { id: event.pointerId, x: event.screenX, y: event.screenY };
    grip.setPointerCapture(event.pointerId);
  }, options);
  pip.document.addEventListener('pointerup', event => {
    if (!event.isTrusted || drag?.id !== event.pointerId) return;
    const dx = Math.round(event.screenX - drag.x);
    const dy = Math.round(event.screenY - drag.y);
    drag = undefined;
    if ((dx || dy) && root.hasAttribute('data-pipcove-frameless')) frameConnection?.postMessage({ dx, dy });
  }, options);
  pip.document.addEventListener('lostpointercapture', () => { drag = undefined; }, options);
  pip.addEventListener('pagehide', () => listeners.abort(), { once: true });
}

window.documentPictureInPicture?.addEventListener('enter', event => watchWindowDrag(event.window));
if (window.documentPictureInPicture?.window) watchWindowDrag(window.documentPictureInPicture.window);
