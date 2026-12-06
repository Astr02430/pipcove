(() => {
  const playerSelector = '.watch-video--player-view, [data-uia="player"]';
  const mediaSession = navigator.mediaSession;
  const pictureInPicture = window.documentPictureInPicture;
  if (!mediaSession || !pictureInPicture) return;
  let opening = false;
  let registered = false;

  function findWatchVideo() {
    const player = document.querySelector(playerSelector);
    const videos = [...(player ?? document).querySelectorAll('video')]
      .filter(video => video.videoWidth > 0 && !video.ended);
    return videos.find(video => !video.paused) ?? videos[0];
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

  function updateMediaAction() {
    const available = location.pathname.startsWith('/watch/') &&
      Boolean(pictureInPicture.window || findWatchVideo());
    if (available === registered) return;
    try {
      mediaSession.setActionHandler('enterpictureinpicture', available ? enterFromMediaControls : null);
      registered = available;
    } catch (error) {
      console.warn('PiPCove could not register the Chrome media control.', error);
      document.removeEventListener('playing', updateMediaAction, true);
      document.removeEventListener('loadedmetadata', updateMediaAction, true);
      window.navigation?.removeEventListener('currententrychange', updateMediaAction);
    }
  }

  document.addEventListener('playing', updateMediaAction, true);
  document.addEventListener('loadedmetadata', updateMediaAction, true);
  window.navigation?.addEventListener('currententrychange', updateMediaAction);
  updateMediaAction();

  async function openFloatingPlayer(video) {
    const pip = await pictureInPicture.requestWindow({ width: 640, height: 424 });
    if (!video.isConnected || !location.pathname.startsWith('/watch/')) {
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
      body:has(> #netflix-pip-controls) {
        display: grid !important;
        grid-template: minmax(0, 1fr) 68px / minmax(0, 1fr);
        width: 100vw;
        height: 100vh;
        margin: 0;
        background: #000;
      }
      body > [data-netflix-pip-stage] {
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
        grid-area: 1 / 1;
        align-self: end;
        justify-self: center;
        max-width: 92%;
        margin-bottom: clamp(12px, 4vh, 26px);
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
        --pip-track: #808080;
        --pip-buffered: #d2d2d2;
        grid-area: 2 / 1;
        display: grid;
        grid-template: 23px minmax(0, 1fr) / minmax(112px, 1fr) minmax(0, 1fr) minmax(112px, 1fr);
        column-gap: 8px;
        align-items: center;
        padding: 2px 12px 5px;
        box-sizing: border-box;
        background: #15151a;
        color: #f7f5f4;
        border-top: 1px solid #36323b;
        font: 12px system-ui, sans-serif;
        color-scheme: dark;
      }
      #netflix-pip-controls .pip-playback {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      #netflix-pip-controls button {
        position: relative;
        display: grid;
        place-items: center;
        flex: none;
        width: 36px;
        height: 36px;
        padding: 0;
        background: transparent;
        color: inherit;
        border: 1px solid transparent;
        border-radius: 8px;
        font: inherit;
        cursor: pointer;
        white-space: nowrap;
      }
      #netflix-pip-controls button:hover {
        background: #302b35;
        border-color: #413a47;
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
      #netflix-pip-controls .pip-title {
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 550;
      }
      @media (max-width: 440px) {
        #netflix-pip-controls {
          grid-template-columns: max-content minmax(60px, 1fr);
        }
        #netflix-pip-controls .pip-title {
          display: none;
        }
      }
      #netflix-pip-controls .pip-timeline {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        padding-inline-end: 32px;
      }
      #netflix-pip-controls .pip-position {
        font: 12px/1 system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
        min-width: 4ch;
        text-align: end;
        white-space: nowrap;
      }
      #netflix-pip-controls input {
        width: 100%;
        min-width: 0;
        margin: 0;
      }
      #netflix-pip-controls .pip-seek {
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
        background: var(--pip-accent) var(--pip-thumb-image, none) center no-repeat;
      }
      #netflix-pip-controls .pip-seek:disabled {
        opacity: .5;
        cursor: default;
      }
      #netflix-pip-controls :focus-visible {
        outline: 2px solid #ffa49a;
        outline-offset: 2px;
      }
      #netflix-pip-controls .pip-volume {
        position: relative;
        grid-column: -2 / -1;
        justify-self: end;
      }
      #netflix-pip-controls .pip-volume-panel {
        position: absolute;
        z-index: 2;
        left: 50%;
        bottom: calc(100% - 2px);
        transform: translateX(-50%);
        width: 28px;
        padding: 6px 0;
        display: grid;
        place-items: center;
        visibility: hidden;
      }
      #netflix-pip-controls .pip-volume-panel::before {
        content: '';
        position: absolute;
        inset: 0 auto;
        width: 17px;
        border-radius: 2px;
        background: #262626;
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

    const timeline = doc.createElement('div');
    timeline.className = 'pip-timeline';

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
    seekStatus.className = 'pip-position';
    seekStatus.setAttribute('role', 'status');
    seekStatus.hidden = true;
    timeline.append(seek, position, seekStatus);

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
    playback.append(play, rewind, forward);

    const titleLabel = doc.createElement('span');
    titleLabel.className = 'pip-title';
    bar.append(timeline, playback, titleLabel, volumeControls);

    const captions = doc.createElement('div');
    captions.id = 'netflix-pip-captions';
    captions.dir = 'auto';
    captions.setAttribute('aria-hidden', 'true');
    captions.hidden = true;

    const listeners = new pip.AbortController();
    const options = { signal: listeners.signal };
    let seekTimeout;
    let previewingSeek = false;
    let captionFrame;
    let mediaListeners;
    let handoffFrame;
    let lastAudibleVolume = .5;

    function updateTitle() {
      const source = document.querySelector('[data-uia="video-title"]');
      const text = source?.innerText?.replace(/\s+/g, ' ').trim() ?? '';
      if (titleLabel.textContent !== text) titleLabel.textContent = text;
      titleLabel.hidden = !text;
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

      const seconds = Math.floor(value);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds / 60) % 60;
      const remainder = String(seconds % 60).padStart(2, '0');
      position.textContent = hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
      seek.setAttribute('aria-valuetext', position.textContent);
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
          event.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        requestNetflixSeek(event.key, event.key === 'ArrowLeft' ? 37 : 39);
      }
    }, { ...options, capture: true });

    volume.addEventListener('input', () => {
      video.volume = volume.valueAsNumber / 100;
      if (video.volume > 0) video.muted = false;
      updateVolume();
    }, options);

    function bindVideo() {
      mediaListeners?.abort();
      for (const url of controlAssets.values()) URL.revokeObjectURL(url);
      mediaListeners = new pip.AbortController();
      const mediaOptions = { signal: mediaListeners.signal };
      for (const event of ['play', 'pause']) {
        video.addEventListener(event, updatePlayButton, mediaOptions);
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
      doc.body.prepend(video);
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
      listeners.abort();
      mediaListeners?.abort();
      if (returnPoint) {
        restoreVideoStyling();
        if (returnPoint.isConnected) returnPoint.replaceWith(video);
      }
      updateMediaAction();
    }, { once: true });

    doc.body.append(captions, bar);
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
