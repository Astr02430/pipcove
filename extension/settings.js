const toggle = document.querySelector('#frameless');
const status = document.querySelector('#status');
const permission = { permissions: ['nativeMessaging'] };

function render({ enabled, connection }) {
  toggle.checked = enabled;
  status.textContent = {
    off: 'Requires the PiPCove Windows helper.',
    ready: 'Enabled. Hover over PiP for the Back to Netflix and Close controls.',
    missing: 'Install or reconnect the PiPCove Windows helper, then open these settings again.'
  }[connection];
  toggle.disabled = false;
}

async function readSettings() {
  const { os } = await chrome.runtime.getPlatformInfo();
  if (os !== 'win') {
    status.textContent = 'Frameless windows are available on Windows.';
    return;
  }
  render(await chrome.runtime.sendMessage({ type: 'frameless.settings' }));
}

toggle.addEventListener('change', async () => {
  toggle.disabled = true;
  const enabled = toggle.checked;
  try {
    if (enabled && !await chrome.permissions.request(permission)) {
      toggle.checked = false;
      status.textContent = 'Allow communication with the Windows helper to use this option.';
      return;
    }
    render(await chrome.runtime.sendMessage({ type: 'frameless.settings', enabled }));
  } catch {
    toggle.checked = !enabled;
    status.textContent = 'PiPCove could not update this setting. Try again.';
  } finally {
    toggle.disabled = false;
  }
});

readSettings().catch(() => { status.textContent = 'PiPCove could not load these settings.'; });
