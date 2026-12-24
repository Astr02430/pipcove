const episodes = [
  {
    name: 'Snake River Overlook',
    file: 'tetons',
    captions: [
      [0, 'A river winds through the valley below the Tetons.'],
      [6, 'The bend disappears into the trees.'],
      [12, 'The view follows the river a little farther.']
    ]
  },
  {
    name: 'Crater Lake',
    file: 'crater-lake',
    captions: [
      [0, 'A quiet lake fills the caldera.'],
      [6, 'Snow dusts the trees above the shore.'],
      [12, 'Clouds hang over Wizard Island.']
    ]
  }
];

const byId = id => document.getElementById(id);
const player = byId('pipcove-window');
const clip = byId('clip');
const play = byId('stage-play');
const launcher = byId('start-demo');
const seek = byId('seek');
const captions = byId('netflix-pip-captions');
const volume = byId('volume');
const mute = byId('mute');
let lastAudibleVolume = 1;
const captionButton = byId('captions-toggle');
const next = byId('next');
const announcement = byId('announcement');
let currentEpisode = 0;
let captionsEnabled = true;

// Use the default and hover artwork from the extension, with text for failed loads.
function setIcons(button, name, hover = name + '-hover') {
  if (button.dataset.icons === hover) return;
  button.dataset.icons = hover;
  const fallback = document.createElement('span');
  fallback.className = 'pip-icon-fallback';
  fallback.textContent = button === mute ? (name === 'mute' ? 'Off' : 'On') : button.textContent;
  button.replaceChildren(fallback);
  for (const [state, asset] of [['default', name], ['hover', hover]]) {
    const image = new Image();
    image.className = 'pip-icon pip-icon-' + state;
    image.alt = '';
    image.onload = () => image.toggleAttribute('data-loaded', true);
    image.src = 'extension/controls/' + asset + '.svg';
    button.append(image);
  }
}
setIcons(byId('rewind'), 'rewind');
setIcons(play, 'play');
setIcons(byId('forward'), 'forward');

function syncVolume() {
  if (clip.volume > 0) lastAudibleVolume = clip.volume;
  const quiet = clip.muted || clip.volume === 0;
  mute.title = quiet ? 'Unmute' : 'Mute';
  mute.setAttribute('aria-label', mute.title);
  setIcons(mute, quiet ? 'mute' : 'sound', quiet ? 'mute-hover' : clip.volume <= 2/3 ? 'volume-middle' : 'sound-hover');
  volume.value = quiet ? 0 : Math.round(clip.volume * 100);
  volume.style.setProperty('--pip-volume-level', volume.value + '%');
  volume.setAttribute('aria-valuetext', volume.value + '%');
}
volume.addEventListener('input', () => {
  clip.volume = volume.valueAsNumber / 100;
  clip.muted = clip.volume === 0;
  syncVolume();
});
mute.addEventListener('click', () => {
  if (!clip.volume) {
    clip.volume = lastAudibleVolume;
    clip.muted = false;
  } else clip.muted = !clip.muted;
  syncVolume();
});
clip.addEventListener('volumechange', syncVolume);

function formatTime(seconds) {
  return String(Math.floor(seconds / 60)) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function syncTime() {
  const duration = Number.isFinite(clip.duration) ? clip.duration : 18;
  seek.max = String(duration);
  seek.value = String(clip.currentTime);
  let buffered = clip.currentTime;
  for (let i = 0; i < clip.buffered.length; i++) {
    if (clip.buffered.start(i) <= clip.currentTime) buffered = Math.max(buffered, clip.buffered.end(i));
  }
  seek.style.setProperty('--pip-progress', (clip.currentTime / duration * 100) + '%');
  seek.style.setProperty('--pip-buffer', (buffered / duration * 100) + '%');
  seek.setAttribute('aria-valuetext', formatTime(clip.currentTime) + ' of ' + formatTime(duration));
  byId('time').textContent = formatTime(clip.currentTime) + ' / ' + formatTime(duration);
  const cue = episodes[currentEpisode].captions.findLast(([start]) => clip.currentTime >= start);
  captions.textContent = cue?.[1] ?? '';
  captions.hidden = !captionsEnabled || !cue || clip.ended;
}

function syncPlayback() {
  const playing = !clip.paused && !clip.ended;
  play.toggleAttribute('data-playing', playing);
  play.title = playing ? 'Pause' : 'Play';
  play.setAttribute('aria-label', play.title);
  launcher.textContent = player.hidden ? 'Reopen demo' : playing ? 'Pause demo' : 'Play demo';
}

function startPlayback() {
  clip.play().catch(error => {
    if (error.name !== 'AbortError') announcement.textContent = 'The demo clip could not start. Try Play again.';
  });
}

function togglePlayback() {
  if (player.hidden) {
    player.hidden = false;
    keepInBounds();
  }
  if (!clip.paused && !clip.ended) clip.pause();
  else {
    if (clip.ended) clip.currentTime = 0;
    startPlayback();
  }
}

function nextEpisode() {
  if (currentEpisode >= episodes.length - 1) return;
  const resume = !clip.paused || clip.ended;
  currentEpisode++;
  const episode = episodes[currentEpisode];
  clip.poster = episode.file + '.jpg';
  clip.src = episode.file + '.mp4';
  const label = 'Ep. ' + (currentEpisode + 1) + ' · ' + episode.name;
  byId('episode').textContent = label;
  byId('sequence').textContent = 'Episode ' + (currentEpisode + 1) + ' of ' + episodes.length;
  next.disabled = currentEpisode === episodes.length - 1;
  announcement.textContent = label;
  syncTime();
  if (resume) startPlayback();
}

function jump(delta) {
  if (!Number.isFinite(clip.duration)) return;
  clip.currentTime = Math.max(0, Math.min(clip.duration, clip.currentTime + delta));
  syncTime();
}

function toggleCaptions() {
  captionsEnabled = !captionsEnabled;
  captionButton.setAttribute('aria-pressed', String(captionsEnabled));
  captionButton.textContent = captionsEnabled ? 'Captions on' : 'Captions off';
  syncTime();
}

syncTime();
syncVolume();
// Show the clip's own 16:9 frame as soon as it is decoded.
function showFirstFrame() {
  if (clip.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) clip.removeAttribute('poster');
}
clip.addEventListener('loadeddata', showFirstFrame);
showFirstFrame();
for (const event of ['loadedmetadata', 'progress', 'timeupdate', 'seeked', 'emptied']) clip.addEventListener(event, syncTime);
for (const event of ['play', 'pause', 'emptied']) clip.addEventListener(event, syncPlayback);
clip.addEventListener('ended', () => {
  syncPlayback();
  syncTime();
  nextEpisode();
});
clip.addEventListener('error', () => { announcement.textContent = 'The demo video could not load.'; });
play.addEventListener('click', togglePlayback);
launcher.addEventListener('click', togglePlayback);
function closePlayer(returnToDemo) {
  clip.pause();
  player.hidden = true;
  syncPlayback();
  launcher.focus({ preventScroll: !returnToDemo });
  if (returnToDemo) launcher.scrollIntoView({ block: 'center' });
}
byId('close-player').addEventListener('click', () => closePlayer(false));
byId('return-to-demo').addEventListener('click', () => closePlayer(true));
byId('rewind').addEventListener('click', () => jump(-10));
byId('forward').addEventListener('click', () => jump(10));
seek.addEventListener('input', () => {
  if (!Number.isFinite(clip.duration)) return;
  clip.currentTime = seek.valueAsNumber;
  syncTime();
});
captionButton.addEventListener('click', toggleCaptions);
next.addEventListener('click', nextEpisode);

const margin = 8;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
let placed = false;

function place(x, y, requestedWidth, requestedHeight) {
  const maxWidth = Math.max(1, window.innerWidth - margin * 2);
  const maxHeight = Math.max(1, window.innerHeight - margin * 2);
  const width = clamp(requestedWidth, Math.min(270, maxWidth), maxWidth);
  const height = clamp(requestedHeight, Math.min(200, maxHeight), maxHeight);
  player.style.width = width + 'px';
  player.style.height = height + 'px';
  player.style.left = clamp(x, margin, window.innerWidth - width - margin) + 'px';
  player.style.top = clamp(y, margin, window.innerHeight - height - margin) + 'px';
  player.style.right = 'auto';
  player.style.bottom = 'auto';
  placed = true;
}

function makeHandle(handle) {
  const axis = handle.dataset.axis;
  let drag;
  function apply(rect, dx, dy) {
    if (axis) {
      if (axis === 'x') dy = 0;
      if (axis === 'y') dx = 0;
      place(rect.left, rect.top, Math.min(rect.width + dx, window.innerWidth - rect.left - margin),
        Math.min(rect.height + dy, window.innerHeight - rect.top - margin));
    } else {
      place(rect.left + dx, rect.top + dy, rect.width, rect.height);
    }
  }
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: player.getBoundingClientRect() };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) apply(drag.rect, event.clientX - drag.x, event.clientY - drag.y);
  });
  handle.addEventListener('lostpointercapture', () => { drag = undefined; });
  handle.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
    if (!Object.hasOwn(directions, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    apply(player.getBoundingClientRect(), ...directions[event.key]);
  });
}

makeHandle(byId('move'));
player.querySelectorAll('.pip-resize-edge').forEach(makeHandle);
function keepInBounds() {
  if (placed && !player.hidden) {
    const rect = player.getBoundingClientRect();
    place(rect.left, rect.top, rect.width, rect.height);
  }
}
window.addEventListener('resize', keepInBounds);

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key === 'k' || (event.code === 'Space' && !event.target.closest?.('button, a'))) togglePlayback();
  else if (player.hidden) return;
  else if (key === 'arrowleft') jump(-10);
  else if (key === 'arrowright') jump(10);
  else if (key === 'm') mute.click();
  else if (key === 'arrowup' || key === 'arrowdown') {
    clip.volume = clamp((clip.muted ? 0 : clip.volume) + (key === 'arrowup' ? .1 : -.1), 0, 1);
    clip.muted = clip.volume === 0;
    syncVolume();
  }
  else if (key === 'c') toggleCaptions();
  else if (key === 'n') nextEpisode();
  else return;
  event.preventDefault();
});
