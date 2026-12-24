(() => {
  const playerSelector = '.watch-video--player-view, [data-uia="player"]';
  const mediaSession = navigator.mediaSession;
  const pictureInPicture = window.documentPictureInPicture;
  if (!mediaSession || !pictureInPicture) return;
  const pipAction = 'enterpictureinpicture';
  const playbackEvents = ['loadedmetadata', 'playing', 'pause', 'emptied'];
  let opening = false;
  let registered = false;
  let registrationTimer;
  let actionSupported = true;
  let declaredPlaybackState;

  function findWatchVideo() {
    const videos = [...document.querySelectorAll('video')]
      .filter(video => video.videoWidth > 0 && !video.ended);
    const inPlayer = videos.filter(video => video.closest(playerSelector));
    return inPlayer.find(video => !video.paused) ?? videos.find(video => !video.paused) ?? inPlayer[0] ?? videos[0];
  }

  async function enterFromMediaControls(details) {
    if (details?.reason === 'contentoccluded' || opening || pictureInPicture.window ||
        !location.pathname.startsWith('/watch/')) return;
    const video = findWatchVideo();
    if (!video) return;

    opening = true;
    try {
      await openFloatingPlayer(video);
    } catch (error) {
      console.warn('PiPCove could not open.', error);
    } finally {
      opening = false;
    }
  }

  function updateMediaAction(refresh = false) {
    if (!actionSupported) return;
    const available = location.pathname.startsWith('/watch/');
    if (!available && !registered) return;
    try {
      const video = pictureInPicture.window?.document.querySelector('video') ?? findWatchVideo();
      const playbackState = available && video ? (video.paused ? 'paused' : 'playing') : 'none';
      if (mediaSession.playbackState === 'none' || mediaSession.playbackState === declaredPlaybackState) {
        if (mediaSession.playbackState !== playbackState) mediaSession.playbackState = playbackState;
        declaredPlaybackState = playbackState;
      }
      // A fresh registration resends the action after Chrome routes the new playback session.
      if (refresh && available && registered) mediaSession.setActionHandler(pipAction, null);
      mediaSession.setActionHandler(pipAction, available ? enterFromMediaControls : null);
      registered = available;
    } catch (error) {
      actionSupported = false;
      console.warn('PiPCove could not register the Chrome media control.', error);
    }
  }

  function refreshMediaAction(event) {
    if (!actionSupported || (event.type === 'visibilitychange' && document.hidden)) return;
    if (playbackEvents.includes(event.type) && event.target.localName !== 'video') return;
    updateMediaAction();
    clearTimeout(registrationTimer);
    if (!location.pathname.startsWith('/watch/')) return;
    registrationTimer = setTimeout(() => updateMediaAction(true), 800);
  }

  for (const event of playbackEvents) document.addEventListener(event, refreshMediaAction, true);
  document.addEventListener('visibilitychange', refreshMediaAction);
  window.navigation?.addEventListener('currententrychange', refreshMediaAction);
  refreshMediaAction({ type: 'init' });

  async function openFloatingPlayer(video) {
    const pip = await pictureInPicture.requestWindow({ width: 640, height: 360 });
    if (!video.isConnected) video = findWatchVideo();
    if (!video || !location.pathname.startsWith('/watch/')) {
      pip.close();
      return;
    }
    const doc = pip.document;
    const assetBase = document.documentElement.dataset.pipcoveControlAssets ?? '';
    const controlAssets = new Map();
    const assetNames = ['play', 'rewind', 'forward', 'sound', 'mute']
      .flatMap(name => [name, `${name}-hover`]).concat('seek-thumb', 'volume-middle');
    // Load packaged artwork from the Netflix document, where the extension's asset access applies.
    if (/^chrome-extension:\/\/[a-p]{32}\/controls\/$/.test(assetBase)) {
      void Promise.allSettled(assetNames.map(async name => {
        const response = await fetch(`${assetBase}${name}.svg`);
        if (!response.ok) return;
        const image = await response.blob();
        if (!pip.closed) controlAssets.set(name, URL.createObjectURL(image));
      })).then(() => {
        if (pip.closed) return;
        setControlIcon(play, 'play', '▶');
        setControlIcon(rewind, 'rewind', '−10s');
        setControlIcon(forward, 'forward', '+10s');
        updateVolume();
        const thumb = controlAssets.get('seek-thumb');
        if (thumb) seek.style.setProperty('--pip-thumb-image', `url("${thumb}")`);
      });
    }
    let episodePath = location.pathname;
    let sourcePlayer;
    let returnPoint;
    let originalStyle;

    function findCaptionedStage(media) {
      const body = media.ownerDocument.body;
      for (let ancestor = media.parentElement; ancestor && ancestor !== body; ancestor = ancestor.parentElement) {
        if (ancestor.matches(playerSelector) || ancestor.querySelector('.player-timedtext')) return ancestor;
      }
      return media.parentElement;
    }

    const stylesheet = new pip.CSSStyleSheet();
    stylesheet.replaceSync(`
      body:has(> #pipcove-window) {
        overflow: hidden;
        margin: 0;
        background: #000;
      }
      #pipcove-window {
        --pip-gutter: clamp(10px, 2.4vw, 16px);
        position: fixed;
        inset: 0;
        display: grid;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        overflow: hidden;
        border-radius: 0 0 clamp(10px, 2.2vw, 14px) clamp(10px, 2.2vw, 14px);
        background: #000;
      }
      #pipcove-window[data-frameless] {
        --pip-header-height: 36px;
        border-radius: clamp(10px, 2.2vw, 14px);
      }
      .pip-window-header:not([hidden]) {
        position: absolute;
        inset: 0 0 auto;
        z-index: 2;
        display: flex;
        align-items: center;
        gap: 4px;
        height: var(--pip-header-height);
        padding: 0 var(--pip-gutter);
        color: #fff;
        font: 600 12px system-ui, sans-serif;
        text-shadow: 0 1px 3px #000, 0 0 8px #000;
        pointer-events: none;
      }
      .pip-window-header > span {
        align-self: stretch;
        display: flex;
        align-items: center;
        flex: 1;
        margin-inline-end: auto;
        pointer-events: auto;
        cursor: grab;
        user-select: none;
        touch-action: none;
      }
      .pip-window-header > span:active { cursor: grabbing; }
      .pip-window-header button {
        display: grid;
        place-items: center;
        width: 32px;
        height: 30px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: inherit;
        cursor: pointer;
        opacity: 0;
      }
      .pip-window-header button::before {
        content: '';
        width: 18px;
        height: 18px;
        background: currentColor;
        clip-path: polygon(19% 12%, 50% 43%, 81% 12%, 88% 19%, 57% 50%, 88% 81%,
          81% 88%, 50% 57%, 19% 88%, 12% 81%, 43% 50%, 12% 19%);
      }
      .pip-window-header button[data-return]::before {
        clip-path: polygon(12% 81%, 71% 22%, 43% 22%, 43% 12%, 88% 12%, 88% 57%,
          78% 57%, 78% 29%, 19% 88%);
      }
      #pipcove-window:is(:hover, :has(:focus-visible, input:active)) .pip-window-header button {
        opacity: 1;
        pointer-events: auto;
      }
      .pip-window-header button:is(:hover, :focus-visible) {
        background: rgb(24 28 39 / 22%);
      }
      .pip-window-header button:focus-visible {
        outline: 2px solid #ffadbd;
        outline-offset: 1px;
      }
      .pip-resize-edge {
        display: none;
        position: absolute;
        z-index: 3;
        margin: 0;
        padding: 0;
        border: 0;
        background: transparent;
        touch-action: none;
      }
      #pipcove-window[data-frameless] > .pip-resize-edge {
        display: block;
      }
      .pip-resize-edge[data-axis="x"] {
        inset: 0 4px 24px auto;
        width: 12px;
        cursor: ew-resize;
      }
      .pip-resize-edge[data-axis="y"] {
        inset: auto 24px 4px 0;
        height: 12px;
        cursor: ns-resize;
      }
      .pip-resize-edge[data-axis="both"] {
        inset: auto 4px 4px auto;
        width: 20px;
        height: 20px;
        cursor: nwse-resize;
      }
      .pip-resize-edge:focus-visible {
        outline: 2px solid #ffadbd;
        outline-offset: -2px;
      }
      #pipcove-window > [data-netflix-pip-stage] {
        grid-area: 1 / 1;
        display: block;
        width: 100%;
        height: 100%;
        min-width: 0;
        min-height: 0;
        object-fit: contain;
        background: #000;
      }
      #netflix-pip-captions {
        grid-row: 2;
        justify-self: center;
        max-width: 92%;
        margin-bottom: 8px;
        z-index: 1;
        color: #fff;
        font: 600 clamp(14px, 3.6vw, 28px)/1.22 system-ui, sans-serif;
        text-align: center;
        text-shadow: 0 1px 3px #000, 0 0 5px #000, 0 0 9px #000;
        white-space: pre-line;
        overflow-wrap: anywhere;
        pointer-events: none;
      }
      #netflix-pip-controls {
        --pip-accent: #f50723;
        --pip-track: #454b5b;
        --pip-buffered: #747e93;
        --pip-button: #282d37;
        --pip-play-size: clamp(50px, 17vh, 64px);
        grid-area: 1 / 1;
        z-index: 1;
        display: grid;
        grid-template: minmax(0, 1fr) auto auto / minmax(0, 1fr);
        min-width: 0;
        color: #f4f6fb;
        font: 12px system-ui, sans-serif;
        color-scheme: dark;
        pointer-events: none;
      }
      #netflix-pip-controls::before {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, transparent 10%, #080a1066 48%, #080a10e8 100%);
      }
      #netflix-pip-controls::before,
      #netflix-pip-controls :is(.pip-playback, .pip-footer) {
        opacity: 0;
        transition: opacity 160ms ease;
      }
      #pipcove-window:is(:hover, :has(:focus-visible, input:active)) > #netflix-pip-controls::before,
      #pipcove-window:is(:hover, :has(:focus-visible, input:active)) :is(.pip-playback, .pip-footer) {
        opacity: 1;
      }
      #pipcove-window:is(:hover, :has(:focus-visible, input:active)) :is(.pip-playback, .pip-footer) {
        pointer-events: auto;
      }
      @media (prefers-reduced-motion: reduce) {
        #netflix-pip-controls::before,
        #netflix-pip-controls :is(.pip-playback, .pip-footer) {
          transition: none;
        }
      }
      #netflix-pip-controls .pip-playback-slot {
        grid-row: 1;
        position: relative;
        margin-top: var(--pip-header-height, 0px);
      }
      #netflix-pip-controls .pip-playback {
        position: absolute;
        /* Stay near the video center, with room for the current subtitle. */
        top: clamp(0px, calc(46vh - var(--pip-header-height, 0px) - var(--pip-play-size) / 2), calc(100% - var(--pip-play-size) - 4px));
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: clamp(6px, 2vw, 14px);
      }
      #netflix-pip-controls button {
        position: relative;
        display: grid;
        place-items: center;
        flex: none;
        width: 40px;
        height: 40px;
        padding: 0;
        background: transparent;
        color: inherit;
        border: 1px solid transparent;
        border-radius: 10px;
        font: inherit;
        cursor: pointer;
        white-space: nowrap;
      }
      #netflix-pip-controls button:hover {
        background: var(--pip-button);
        border-color: #3b4558;
      }
      #netflix-pip-controls .pip-play {
        width: var(--pip-play-size);
        height: var(--pip-play-size);
        border-radius: 50%;
        background: var(--pip-button);
      }
      #netflix-pip-controls .pip-play:hover {
        background: #343e50;
      }
      #netflix-pip-controls .pip-icon {
        display: none;
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%) scale(.5);
        pointer-events: none;
      }
      #netflix-pip-controls .pip-icon-default[data-loaded] {
        display: block;
      }
      #netflix-pip-controls button:has(> .pip-icon-default[data-loaded]) .pip-icon-fallback,
      #netflix-pip-controls :is(button:hover, button:focus-visible, .pip-volume:not([data-dismissed]):is(:hover, :focus-within) > button):has(> .pip-icon-hover[data-loaded]) > :is(.pip-icon-default, .pip-icon-fallback) {
        display: none;
      }
      #netflix-pip-controls :is(button:hover, button:focus-visible, .pip-volume:not([data-dismissed]):is(:hover, :focus-within) > button) > .pip-icon-hover[data-loaded] {
        display: block;
      }
      #netflix-pip-controls .pip-play[data-playing] > * {
        display: none !important;
      }
      #netflix-pip-controls .pip-play[data-playing]::before {
        content: '';
        display: block;
        width: 16px;
        height: 20px;
        background: linear-gradient(90deg, currentColor 36%, transparent 36% 64%, currentColor 64%);
      }
      #netflix-pip-controls .pip-play[data-playing]:is(:hover, :focus-visible)::before {
        transform: scale(1.3);
      }
      #netflix-pip-controls .pip-footer {
        position: relative;
        grid-row: 3;
        display: grid;
        grid-template: 22px 36px / auto minmax(0, 1fr) auto;
        gap: 0 12px;
        align-items: center;
        padding: 0 var(--pip-gutter) 6px;
      }
      #netflix-pip-controls .pip-title {
        grid-area: 2 / 2;
        min-width: 0;
        color: #c8ced9;
        overflow: hidden;
        text-overflow: ellipsis;
        text-align: center;
        white-space: nowrap;
      }
      @media (max-width: 350px) {
        #netflix-pip-controls .pip-title {
          display: none;
        }
      }
      #netflix-pip-controls .pip-position {
        grid-area: 2 / 1;
        font: 12px/1 system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      #netflix-pip-controls .pip-status {
        grid-area: 2 / 1 / 3 / 3;
        color: #ffd1d8;
      }
      #netflix-pip-controls .pip-status:not([hidden]) ~ .pip-title {
        visibility: hidden;
      }
      #netflix-pip-controls input {
        width: 100%;
        min-width: 0;
        margin: 0;
      }
      #netflix-pip-controls .pip-seek {
        grid-area: 1 / 1 / 2 / -1;
        --pip-track-height: 4px;
        appearance: none;
        background: transparent;
        height: 22px;
        cursor: pointer;
      }
      #netflix-pip-controls .pip-seek:is(:hover, :focus-visible) {
        --pip-track-height: 8px;
      }
      #netflix-pip-controls .pip-seek::-webkit-slider-runnable-track {
        height: var(--pip-track-height);
        background: linear-gradient(to right,
          var(--pip-accent) 0 var(--pip-progress, 0%),
          var(--pip-buffered) var(--pip-progress, 0%) var(--pip-buffer, 0%),
          var(--pip-track) var(--pip-buffer, 0%) 100%);
      }
      #netflix-pip-controls .pip-seek::-webkit-slider-thumb {
        appearance: none;
        width: 16px;
        height: 16px;
        margin-top: calc((var(--pip-track-height) - 16px) / 2);
        border-radius: 50%;
        background: var(--pip-accent) var(--pip-thumb-image, none) center / contain no-repeat;
      }
      #netflix-pip-controls .pip-seek:disabled {
        opacity: .5;
        cursor: default;
      }
      #netflix-pip-controls :focus-visible {
        outline: 2px solid #ffadbd;
        outline-offset: 2px;
      }
      #netflix-pip-controls .pip-volume {
        position: relative;
        grid-area: 2 / 3;
        justify-self: end;
      }
      #netflix-pip-controls .pip-volume > button {
        width: 36px;
        height: 36px;
      }
      #netflix-pip-controls .pip-volume-panel {
        position: absolute;
        z-index: 2;
        left: 50%;
        bottom: calc(100% - 1px);
        transform: translateX(-50%);
        width: 28px;
        padding: 6px 0 32px;
        display: grid;
        place-items: center;
        visibility: hidden;
      }
      #netflix-pip-controls .pip-volume-panel::before {
        content: '';
        position: absolute;
        /* Keep a hover path to the speaker while clearing the time readout. */
        inset: 0 auto 26px;
        width: 17px;
        border-radius: 5px;
        background: #282d37;
      }
      #netflix-pip-controls .pip-volume:not([data-dismissed]):is(:hover, :focus-within) .pip-volume-panel {
        visibility: visible;
      }
      #netflix-pip-controls .pip-volume-range {
        position: relative;
        appearance: none;
        writing-mode: vertical-lr;
        direction: rtl;
        width: 24px;
        height: 61px;
        cursor: pointer;
        background: linear-gradient(to top, var(--pip-accent) var(--pip-volume-level, 0%),
          var(--pip-track) var(--pip-volume-level, 0%)) center / 6px 49px no-repeat;
      }
      #netflix-pip-controls .pip-volume-range::-webkit-slider-thumb {
        appearance: none;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--pip-accent);
      }
    `);

    const player = doc.createElement('main');
    player.id = 'pipcove-window';
    player.setAttribute('aria-label', 'PiPCove player');

    const bar = doc.createElement('div');
    bar.id = 'netflix-pip-controls';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Playback controls');

    function setControlIcon(button, name, fallback, hover = `${name}-hover`) {
      button.querySelector('.pip-icon-fallback').textContent = fallback;
      for (const [index, image] of [...button.querySelectorAll('img')].entries()) {
        const asset = index === 0 ? name : hover;
        const src = controlAssets.get(asset);
        if (image.getAttribute('src') === (src ?? null)) continue;
        image.removeAttribute('data-loaded');
        if (src) {
          image.dataset.asset = asset;
          image.src = src;
        } else {
          delete image.dataset.asset;
          image.removeAttribute('src');
        }
      }
    }

    function createControlButton(label, name, fallback) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.title = label;
      const text = doc.createElement('span');
      text.className = 'pip-icon-fallback';
      text.setAttribute('aria-hidden', 'true');
      button.append(text);
      for (const state of ['default', 'hover']) {
        const image = doc.createElement('img');
        image.className = `pip-icon pip-icon-${state}`;
        image.alt = '';
        image.addEventListener('load', () => image.setAttribute('data-loaded', ''));
        button.append(image);
      }
      setControlIcon(button, name, fallback);
      return button;
    }

    const play = createControlButton('Play', 'play', '▶');
    play.className = 'pip-play';

    const seek = doc.createElement('input');
    seek.type = 'range';
    seek.className = 'pip-seek';
    seek.min = '0';
    seek.step = '1';
    seek.setAttribute('aria-label', 'Seek');

    const position = doc.createElement('span');
    position.className = 'pip-position';
    position.setAttribute('aria-hidden', 'true');

    const seekStatus = doc.createElement('span');
    seekStatus.className = 'pip-status';
    seekStatus.setAttribute('role', 'status');
    seekStatus.hidden = true;

    const rewind = createControlButton('Rewind 10 seconds', 'rewind', '−10s');
    const forward = createControlButton('Fast forward 10 seconds', 'forward', '+10s');
    const mute = createControlButton('Mute', 'sound', 'On');

    const volume = doc.createElement('input');
    volume.type = 'range';
    volume.className = 'pip-volume-range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '1';
    volume.setAttribute('aria-label', 'Volume');
    volume.setAttribute('aria-orientation', 'vertical');
    const volumePanel = doc.createElement('div');
    volumePanel.className = 'pip-volume-panel';
    volumePanel.append(volume);
    const volumeControls = doc.createElement('div');
    volumeControls.className = 'pip-volume';
    volumeControls.append(mute, volumePanel);

    const playback = doc.createElement('div');
    playback.className = 'pip-playback';
    playback.append(rewind, play, forward);
    const playbackSlot = doc.createElement('div');
    playbackSlot.className = 'pip-playback-slot';
    playbackSlot.append(playback);

    const titleLabel = doc.createElement('span');
    titleLabel.className = 'pip-title';
    const footer = doc.createElement('div');
    footer.className = 'pip-footer';
    footer.append(seek, position, seekStatus, titleLabel, volumeControls);

    const captions = doc.createElement('div');
    captions.id = 'netflix-pip-captions';
    captions.dir = 'auto';
    captions.setAttribute('aria-hidden', 'true');
    captions.hidden = true;

    const listeners = new pip.AbortController();
    const options = { signal: listeners.signal };
    const header = doc.createElement('header');
    header.className = 'pip-window-header';
    const site = doc.createElement('span');
    site.className = 'pip-drag-handle';
    site.title = 'Drag to move PiP';
    site.textContent = location.hostname;
    header.append(site);
    for (const [label, returnToTab] of [
      ['Back to Netflix tab', true], ['Close Picture-in-Picture', false],
    ]) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.toggleAttribute('data-return', returnToTab);
      button.addEventListener('click', () => {
        pip.close();
        if (returnToTab) window.focus();
      }, options);
      header.append(button);
    }
    const frameRoot = document.documentElement;
    function syncWindowHeader() {
      const frameless = frameRoot.hasAttribute('data-pipcove-frameless');
      header.hidden = !frameless;
      player.toggleAttribute('data-frameless', frameless);
    }
    const frameObserver = new pip.MutationObserver(syncWindowHeader);
    frameObserver.observe(frameRoot, { attributeFilter: ['data-pipcove-frameless'] });
    syncWindowHeader();
    const resizeEdges = doc.createDocumentFragment();
    for (const axis of ['x', 'y', 'both']) {
      const corner = axis === 'both';
      const edge = doc.createElement(corner ? 'button' : 'div');
      edge.className = 'pip-resize-edge';
      edge.dataset.axis = axis;
      if (corner) {
        edge.type = 'button';
        edge.setAttribute('aria-label', 'Resize picture-in-picture with the arrow keys');
        const steps = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
        edge.addEventListener('keydown', event => {
          if (!Object.hasOwn(steps, event.key) || event.altKey || event.ctrlKey || event.metaKey ||
              !pip.navigator.userActivation.isActive) return;
          event.preventDefault();
          event.stopPropagation();
          pip.resizeBy(...steps[event.key]);
        }, options);
      }
      let drag;
      edge.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary) return;
        drag = { id: event.pointerId, x: event.screenX, y: event.screenY };
        edge.setPointerCapture(event.pointerId);
      }, options);
      edge.addEventListener('pointerup', event => {
        if (drag?.id !== event.pointerId) return;
        const dx = axis === 'y' ? 0 : event.screenX - drag.x;
        const dy = axis === 'x' ? 0 : event.screenY - drag.y;
        drag = undefined;
        if ((dx || dy) && pip.navigator.userActivation.isActive) pip.resizeBy(dx, dy);
      }, options);
      edge.addEventListener('lostpointercapture', () => { drag = undefined; }, options);
      resizeEdges.append(edge);
    }
    let seekTimeout;
    let previewingSeek = false;
    let captionFrame;
    let mediaListeners;
    let handoffFrame;
    let lastAudibleVolume = .5;

    function updateTitle() {
      const source = document.querySelector('[data-uia="video-title"]');
      const pageTitle = source && [...source.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(' ');
      const title = (pageTitle || mediaSession.metadata?.title || '').replace(/\s+/g, ' ').trim();
      if (titleLabel.textContent !== title) {
        titleLabel.textContent = title;
        titleLabel.title = title;
      }
      titleLabel.hidden = !title;
    }

    function syncCaptions() {
      captionFrame = undefined;
      const source = sourcePlayer?.querySelector('.player-timedtext');
      let captionText = '';
      if (source?.getClientRects().length && window.getComputedStyle(source).visibility === 'visible' &&
          !source.querySelector('img, canvas, svg')) {
        const cues = [...source.querySelectorAll('.player-timedtext-text-container')]
          .filter(cue => cue.getClientRects().length);
        captionText = cues.map(cue => cue.innerText.trim()).filter(Boolean).join('\n') || source.innerText.trim();
      }

      if (captions.textContent !== captionText) captions.textContent = captionText;
      captions.hidden = !captionText;
    }

    function scheduleCaptions() {
      if (captionFrame === undefined) captionFrame = pip.requestAnimationFrame(syncCaptions);
    }

    const captionObserver = new pip.MutationObserver(scheduleCaptions);

    function watchCaptions() {
      captionObserver.disconnect();
      pip.cancelAnimationFrame(captionFrame);
      captionObserver.observe(sourcePlayer, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden']
      });
      syncCaptions();
    }

    function updatePlayButton() {
      const label = video.paused ? 'Play' : 'Pause';
      play.setAttribute('aria-label', label);
      play.title = label;
      play.toggleAttribute('data-playing', !video.paused);
    }

    function updateProgress() {
      if (previewingSeek || seekTimeout !== undefined) return;
      const hasDuration = Number.isFinite(video.duration) && video.duration > 0;
      seek.disabled = !hasDuration || video.ended;
      seek.max = String(hasDuration ? video.duration : 0);
      seek.value = String(hasDuration ? video.currentTime : 0);
      updateSeekLabel();
    }

    function updateSeekLabel() {
      const value = seek.valueAsNumber;
      const duration = Number(seek.max);
      const progress = duration > 0 ? value / duration * 100 : 0;
      let buffered = progress;
      const ranges = video.buffered;
      for (let index = 0; index < ranges.length; index++) {
        if (ranges.start(index) <= value && value <= ranges.end(index) && duration > 0) {
          buffered = Math.min(ranges.end(index) / duration * 100, 100);
          break;
        }
      }
      seek.style.setProperty('--pip-progress', `${progress}%`);
      seek.style.setProperty('--pip-buffer', `${buffered}%`);

      const elapsed = formatTime(value);
      const total = formatTime(duration);
      position.textContent = `${elapsed} / ${total}`;
      seek.setAttribute('aria-valuetext', `${elapsed} of ${total}`);
    }

    function formatTime(value) {
      const seconds = Math.floor(value);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds / 60) % 60;
      const remainder = String(seconds % 60).padStart(2, '0');
      return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
    }

    function updateVolume() {
      if (video.volume > 0) lastAudibleVolume = video.volume;
      const quiet = video.muted || video.volume === 0;
      const action = quiet ? 'Unmute' : 'Mute';
      mute.setAttribute('aria-label', action);
      mute.title = action;
      const hover = quiet ? 'mute-hover' : video.volume <= 2 / 3 ? 'volume-middle' : 'sound-hover';
      setControlIcon(mute, quiet ? 'mute' : 'sound', quiet ? 'Off' : 'On', hover);
      volume.value = String(quiet ? 0 : Math.round(video.volume * 100));
      volume.style.setProperty('--pip-volume-level', `${volume.value}%`);
      volume.setAttribute('aria-valuetext', `${volume.value}%`);
    }

    play.addEventListener('click', async () => {
      if (!video.paused) {
        video.pause();
        return;
      }
      try {
        await video.play();
      } catch (error) {
        console.warn('PiP playback could not resume.', error);
      }
    }, options);

    mute.addEventListener('click', () => {
      volumeControls.removeAttribute('data-dismissed');
      if (video.volume === 0) {
        video.volume = lastAudibleVolume;
        video.muted = false;
      } else {
        video.muted = !video.muted;
      }
      updateVolume();
    }, options);

    volumeControls.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      volumeControls.setAttribute('data-dismissed', '');
      mute.focus();
      event.stopPropagation();
    }, options);
    volumeControls.addEventListener('pointerenter', () => volumeControls.removeAttribute('data-dismissed'), options);
    volumeControls.addEventListener('focusin', event => {
      if (!volumeControls.contains(event.relatedTarget)) volumeControls.removeAttribute('data-dismissed');
    }, options);

    function clearSeekNotice() {
      pip.clearTimeout(seekTimeout);
      seekTimeout = undefined;
      seekStatus.textContent = '';
      seekStatus.hidden = true;
      position.hidden = false;
    }

    function showSeekNotice(message) {
      seekStatus.textContent = message;
      seekStatus.hidden = false;
      position.hidden = true;
    }

    function waitForSeek(message) {
      seekTimeout = pip.setTimeout(() => {
        seekTimeout = undefined;
        updateProgress();
        showSeekNotice(message);
      }, 1500);
    }

    function getNetflixPlayer() {
      const manager = window.netflix?.appContext?.state?.playerApp?.getAPI?.()?.videoPlayer;
      const sessionIds = manager?.getAllPlayerSessionIds?.() ?? [];
      const watchIds = sessionIds.filter(id => String(id).startsWith('watch-'));
      const candidates = watchIds.length ? watchIds : sessionIds;

      if (candidates.length === 1) return manager.getVideoPlayerBySessionId?.(candidates[0]);

      const titleId = /^\/watch\/(\d+)/.exec(location.pathname)?.[1];
      if (!titleId) return undefined;
      const matches = candidates.map(id => manager.getVideoPlayerBySessionId?.(id))
        .filter(player => String(player?.getMovieId?.()) === titleId);
      return matches.length === 1 ? matches[0] : undefined;
    }

    async function seekWithNetflixPlayer(seconds) {
      if (seekTimeout !== undefined || !Number.isFinite(seconds)) return;
      clearSeekNotice();
      const seekingVideo = video;

      try {
        const player = getNetflixPlayer();
        if (typeof player?.seek !== 'function') {
          updateProgress();
          showSeekNotice('Slider unavailable. Use ±10s.');
          return;
        }

        const durationMs = player.getDuration?.();
        const limit = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : video.duration * 1000;
        if (!Number.isFinite(limit) || limit <= 0) {
          updateProgress();
          showSeekNotice('Slider unavailable. Use ±10s.');
          return;
        }
        const destinationMs = Math.round(Math.max(0, Math.min(seconds * 1000, limit)));
        waitForSeek('Seek not confirmed. Try ±10s.');
        await player.seek(destinationMs);
      } catch (error) {
        if (pip.closed || video !== seekingVideo) return;
        clearSeekNotice();
        updateProgress();
        showSeekNotice('Seek failed. Use ±10s.');
        console.warn('Netflix player seek failed.', error);
      }
    }

    function requestNetflixSeek(key, keyCode) {
      if (seekTimeout !== undefined) return;
      clearSeekNotice();

      const target = document.querySelector('.watch-video--player-view') ?? document.body;
      const eventOptions = { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true };

      waitForSeek('No seek detected.');
      target.dispatchEvent(new KeyboardEvent('keydown', eventOptions));
      target.dispatchEvent(new KeyboardEvent('keyup', eventOptions));
    }

    rewind.addEventListener('click', () => requestNetflixSeek('ArrowLeft', 37), options);
    forward.addEventListener('click', () => requestNetflixSeek('ArrowRight', 39), options);
    seek.addEventListener('input', () => {
      previewingSeek = true;
      updateSeekLabel();
    }, options);
    seek.addEventListener('change', () => {
      previewingSeek = false;
      void seekWithNetflixPlayer(seek.valueAsNumber);
    }, options);
    for (const event of ['pointercancel', 'blur']) {
      seek.addEventListener(event, () => {
        previewingSeek = false;
        updateProgress();
      }, options);
    }
    doc.addEventListener('keydown', event => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.closest?.('input, textarea, select, [contenteditable], .pip-resize-edge')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        requestNetflixSeek(event.key, event.key === 'ArrowLeft' ? 37 : 39);
      } else if (event.key.toLowerCase() === 'k' || (event.code === 'Space' && !event.target.closest?.('button'))) {
        event.preventDefault();
        play.click();
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        mute.click();
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const currentVolume = video.muted ? 0 : video.volume;
        video.volume = Math.min(1, Math.max(0, currentVolume + (event.key === 'ArrowUp' ? .1 : -.1)));
        video.muted = video.volume === 0;
      }
    }, { ...options, capture: true });

    volume.addEventListener('input', () => {
      video.volume = volume.valueAsNumber / 100;
      if (video.volume > 0) video.muted = false;
      updateVolume();
    }, options);

    function bindVideo() {
      mediaListeners?.abort();
      mediaListeners = new pip.AbortController();
      const mediaOptions = { signal: mediaListeners.signal };
      for (const event of ['play', 'pause']) {
        video.addEventListener(event, updatePlayButton, mediaOptions);
        video.addEventListener(event, () => updateMediaAction(), mediaOptions);
      }
      video.addEventListener('ended', () => {
        updatePlayButton();
        clearSeekNotice();
        updateProgress();
        showSeekNotice('Waiting for next episode…');
        scheduleHandoff();
      }, mediaOptions);
      for (const event of ['timeupdate', 'durationchange', 'progress', 'seeked']) {
        video.addEventListener(event, updateProgress, mediaOptions);
      }
      video.addEventListener('loadedmetadata', () => {
        clearSeekNotice();
        updateProgress();
        scheduleCaptions();
      }, mediaOptions);
      video.addEventListener('seeking', clearSeekNotice, mediaOptions);
      video.addEventListener('seeked', scheduleCaptions, mediaOptions);
      video.addEventListener('volumechange', updateVolume, mediaOptions);

      previewingSeek = false;
      clearSeekNotice();
      updatePlayButton();
      updateProgress();
      updateVolume();
    }

    function followPlayback() {
      handoffFrame = undefined;
      updateTitle();
      if (!location.pathname.startsWith('/watch/')) return;
      if (episodePath === location.pathname && !video.ended && !video.paused &&
          video.isConnected && returnPoint.isConnected) return;

      const watchPlayer = document.querySelector(playerSelector);
      const nextVideo = (watchPlayer && findPlayingVideo(watchPlayer)) || findPlayingVideo(document);
      if (!nextVideo) return;

      mediaListeners.abort();
      if (!video.paused && !video.ended) video.pause();
      captionObserver.disconnect();
      restoreVideoStyling();
      video.remove();
      returnPoint.remove();
      attachVideo(nextVideo);
    }

    function findPlayingVideo(source) {
      return [...source.querySelectorAll('video')]
        .find(candidate => candidate !== video && !candidate.paused && !candidate.ended && candidate.videoWidth > 0);
    }

    function scheduleHandoff() {
      if (handoffFrame === undefined) handoffFrame = pip.requestAnimationFrame(followPlayback);
    }

    function onPlaying(event) {
      if (event.target.localName === 'video' && event.target !== video) scheduleHandoff();
    }

    const episodeObserver = new pip.MutationObserver(scheduleHandoff);

    function attachVideo(nextVideo) {
      video = nextVideo;
      episodePath = location.pathname;
      sourcePlayer = findCaptionedStage(video);
      returnPoint = document.createComment('Return Netflix video here');
      originalStyle = video.getAttribute('style');
      video.before(returnPoint);
      video.removeAttribute('style');
      video.setAttribute('data-netflix-pip-stage', '');
      player.prepend(video);
      bindVideo();
      watchCaptions();
      updateTitle();
    }

    function restoreVideoStyling() {
      video.removeAttribute('data-netflix-pip-stage');
      if (originalStyle === null) video.removeAttribute('style');
      else video.setAttribute('style', originalStyle);
    }

    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, stylesheet];
    pip.addEventListener('pagehide', () => {
      pip.clearTimeout(seekTimeout);
      pip.cancelAnimationFrame(captionFrame);
      pip.cancelAnimationFrame(handoffFrame);
      captionObserver.disconnect();
      episodeObserver.disconnect();
      frameObserver.disconnect();
      listeners.abort();
      mediaListeners?.abort();
      for (const url of controlAssets.values()) URL.revokeObjectURL(url);
      if (returnPoint) {
        restoreVideoStyling();
        if (returnPoint.isConnected) returnPoint.replaceWith(video);
      }
      updateMediaAction();
    }, { once: true });

    bar.append(playbackSlot, captions, footer);
    player.append(header, bar, resizeEdges);
    doc.body.append(player);
    document.addEventListener('playing', onPlaying, { ...options, capture: true });
    episodeObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    try {
      attachVideo(video);
    } catch (error) {
      pip.close();
      throw error;
    }
  }
})();
