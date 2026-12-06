(() => {
  const entryId = 'floating-player-netflix-entry';
  const playerSelector = '.watch-video--player-view, [data-uia="player"]';
  if (document.getElementById(entryId)) return;

  const entry = document.createElement('div');
  entry.id = entryId;
  entry.hidden = true;

  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  const icon = document.createElement('span');
  icon.className = 'floating-player-icon';
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  button.append(icon, label);

  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.hidden = true;
  entry.append(button, status);

  let opening = false;
  let entryFrame;
  let watchPath;

  function findWatchVideo() {
    const player = document.querySelector(playerSelector);
    const videos = [...(player ?? document).querySelectorAll('video')]
      .filter(video => video.videoWidth > 0 && !video.ended);
    return videos.find(video => !video.paused) ?? videos[0];
  }

  function updateEntry() {
    entryFrame = undefined;
    const path = location.pathname;
    if (watchPath !== path) {
      watchPath = path;
      status.hidden = true;
    }

    const pipOpen = Boolean(window.documentPictureInPicture?.window);
    entry.hidden = !path.startsWith('/watch/') && !pipOpen;
    if (entry.hidden) return;

    const host = document.fullscreenElement ?? document.body;
    if (entry.parentElement !== host) host.append(entry);

    const text = pipOpen ? 'Close PiP' : 'PiP';
    if (label.textContent !== text) label.textContent = text;
    button.setAttribute('aria-pressed', String(pipOpen));
    button.setAttribute('aria-label', pipOpen ? 'Close Picture-in-Picture' : 'Open Picture-in-Picture');
    button.disabled = opening || (!pipOpen && !findWatchVideo());
    button.title = button.disabled && !opening ? 'Waiting for the Netflix player' : button.getAttribute('aria-label');
  }

  function scheduleEntry() {
    if (entryFrame === undefined) entryFrame = requestAnimationFrame(updateEntry);
  }

  button.addEventListener('click', async () => {
    const currentWindow = window.documentPictureInPicture?.window;
    if (currentWindow) {
      currentWindow.close();
      scheduleEntry();
      return;
    }
    if (opening) return;

    opening = true;
    status.hidden = true;
    button.disabled = true;
    try {
      const pip = await openFloatingPlayer();
      pip.addEventListener('pagehide', scheduleEntry, { once: true });
    } catch (error) {
      if (error.name === 'NotAllowedError') {
        status.textContent = 'Exit fullscreen and click PiP again.';
      } else {
        status.textContent = error.message || 'Picture-in-Picture could not open.';
      }
      status.hidden = false;
      console.warn('PiPCove could not open.', error);
    } finally {
      opening = false;
      scheduleEntry();
    }
  });

  document.addEventListener('fullscreenchange', scheduleEntry);
  document.addEventListener('loadedmetadata', scheduleEntry, true);
  document.addEventListener('playing', scheduleEntry, true);
  window.addEventListener('popstate', scheduleEntry);
  new MutationObserver(scheduleEntry).observe(document.documentElement, { childList: true, subtree: true });
  document.body.append(entry);
  scheduleEntry();

  async function openFloatingPlayer() {
    const pictureInPicture = window.documentPictureInPicture;
    if (!pictureInPicture) throw new Error('This browser does not support Document Picture-in-Picture.');

    let pip = pictureInPicture.window;
    if (pip?.document.getElementById('netflix-pip-controls')) return pip;

    let video = pip
      ? pip.document.querySelector('video')
      : findWatchVideo();
    if (!video) throw new Error('Open a Netflix title and wait for the video to load.');

    let stage = video;
    let returnPoint;
    if (pip) {
      while (stage.parentElement !== pip.document.body) stage = stage.parentElement;
    } else {
      stage = findCaptionedStage(video) ?? video.closest(playerSelector);
      if (!stage) throw new Error('The Netflix player is still loading. Try PiP again in a moment.');

      pip = await pictureInPicture.requestWindow({ width: 640, height: 424 });
      for (const sheet of document.querySelectorAll('style, link[rel="stylesheet"]')) {
        const copy = sheet.cloneNode(true);
        if (sheet.tagName === 'LINK') copy.href = sheet.href;
        pip.document.head.append(copy);
      }
      returnPoint = document.createComment('Return Netflix player here');
    }

    const doc = pip.document;
    let episodePath = location.pathname;

    function findCaptionedStage(media) {
      const body = media.ownerDocument.body;
      for (let ancestor = media.parentElement; ancestor && ancestor !== body; ancestor = ancestor.parentElement) {
        if (ancestor.querySelector('.player-timedtext')) return ancestor;
      }
      return undefined;
    }

    const stylesheet = new pip.CSSStyleSheet();
    stylesheet.replaceSync(`
      body:has(> #netflix-pip-controls) {
        display: grid !important;
        grid-template: minmax(0, 1fr) 64px / minmax(0, 1fr);
        width: 100vw;
        height: 100vh;
        margin: 0;
        background: #000;
      }
      body > [data-netflix-pip-stage] {
        grid-area: 1 / 1;
        position: relative !important;
        inset: auto !important;
        width: 100% !important;
        height: 100% !important;
        min-width: 0;
        min-height: 0;
        margin: 0 !important;
        overflow: hidden;
        box-sizing: border-box;
        isolation: isolate;
      }
      body > [data-netflix-pip-pinned] .player-timedtext {
        opacity: 0 !important;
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
        grid-area: 2 / 1;
        display: grid;
        grid-template: 21px minmax(0, 1fr) / repeat(3, minmax(0, 1fr));
        column-gap: 8px;
        align-items: center;
        padding: 2px 10px 4px;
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
        gap: 4px;
      }
      #netflix-pip-controls button {
        min-height: 32px;
        min-width: 33px;
        padding: 0 6px;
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
      #netflix-pip-controls .pip-play::before {
        content: '';
        display: block;
        width: 13px;
        height: 14px;
        margin: auto;
        background: currentColor;
        clip-path: polygon(8% 0, 100% 50%, 8% 100%);
      }
      #netflix-pip-controls .pip-play[data-playing]::before {
        clip-path: none;
        background: linear-gradient(90deg, currentColor 36%, transparent 36% 64%, currentColor 64%);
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
      }
      #netflix-pip-controls .pip-position {
        font: 11px/1 system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      #netflix-pip-controls input {
        width: 100%;
        min-width: 0;
        margin: 0;
        accent-color: #ff7568;
      }
      #netflix-pip-controls :focus-visible {
        outline: 2px solid #ffa49a;
        outline-offset: 2px;
      }
      #netflix-pip-controls label {
        display: grid;
        grid-column: -2 / -1;
        width: min(100%, 130px);
        justify-self: end;
        font: inherit;
        line-height: 1.1;
      }
    `);

    const bar = doc.createElement('div');
    bar.id = 'netflix-pip-controls';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Playback controls');

    const play = doc.createElement('button');
    play.type = 'button';
    play.className = 'pip-play';

    const timeline = doc.createElement('div');
    timeline.className = 'pip-timeline';

    const seek = doc.createElement('input');
    seek.type = 'range';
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

    const rewind = doc.createElement('button');
    rewind.type = 'button';
    rewind.textContent = '−10s';
    rewind.setAttribute('aria-label', 'Rewind 10 seconds');

    const forward = doc.createElement('button');
    forward.type = 'button';
    forward.textContent = '+10s';
    forward.setAttribute('aria-label', 'Fast forward 10 seconds');

    const volume = doc.createElement('input');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '1';
    const volumeLabel = doc.createElement('label');
    volumeLabel.append('Volume', volume);

    const playback = doc.createElement('div');
    playback.className = 'pip-playback';
    playback.append(play, rewind, forward);

    const titleLabel = doc.createElement('span');
    titleLabel.className = 'pip-title';
    bar.append(timeline, playback, titleLabel, volumeLabel);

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

    function updateTitle() {
      const source = document.querySelector('[data-uia="video-title"]') ?? doc.querySelector('[data-uia="video-title"]');
      const text = source?.innerText?.replace(/\s+/g, ' ').trim() ?? '';
      if (titleLabel.textContent !== text) titleLabel.textContent = text;
      titleLabel.hidden = !text;
    }

    function syncCaptions() {
      captionFrame = undefined;
      const source = stage.querySelector('.player-timedtext');
      let captionText = '';
      if (source?.getClientRects().length && pip.getComputedStyle(source).visibility === 'visible' &&
          !source.querySelector('img, canvas, svg')) {
        const cues = [...source.querySelectorAll('.player-timedtext-text-container')]
          .filter(cue => cue.getClientRects().length);
        captionText = cues.map(cue => cue.innerText.trim()).filter(Boolean).join('\n') || source.innerText.trim();
      }

      if (captions.textContent !== captionText) captions.textContent = captionText;
      captions.hidden = !captionText;
      stage.toggleAttribute('data-netflix-pip-pinned', Boolean(captionText));
    }

    function scheduleCaptions() {
      if (captionFrame === undefined) captionFrame = pip.requestAnimationFrame(syncCaptions);
    }

    const captionObserver = new pip.MutationObserver(scheduleCaptions);

    function watchCaptions() {
      captionObserver.disconnect();
      pip.cancelAnimationFrame(captionFrame);
      captionObserver.observe(stage, {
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
      const seconds = Math.floor(seek.valueAsNumber);
      const minutes = Math.floor(seconds / 60);
      const remainder = String(seconds % 60).padStart(2, '0');
      position.textContent = `${minutes}:${remainder}`;
      seek.setAttribute('aria-valuetext', position.textContent);
    }

    function updateVolume() {
      volume.value = String(video.muted ? 0 : Math.round(video.volume * 100));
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
      for (const event of ['timeupdate', 'durationchange', 'seeked']) {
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

      const inWindow = findPlayingVideo(stage);
      if (inWindow) {
        video = inWindow;
        episodePath = location.pathname;
        bindVideo();
        scheduleCaptions();
        return;
      }

      if (!location.pathname.startsWith('/watch/')) return;
      if (episodePath === location.pathname && !video.ended && !video.paused &&
          video.isConnected && (!returnPoint || returnPoint.isConnected)) return;

      const watchPlayer = document.querySelector(playerSelector);
      const nextVideo = (watchPlayer && findPlayingVideo(watchPlayer)) || findPlayingVideo(document);
      if (!nextVideo) return;
      const nextStage = findCaptionedStage(nextVideo) ?? nextVideo.closest(playerSelector);
      if (!nextStage) return;

      mediaListeners.abort();
      if (!video.paused && !video.ended) video.pause();
      captionObserver.disconnect();
      stage.removeAttribute('data-netflix-pip-stage');
      stage.removeAttribute('data-netflix-pip-pinned');
      stage.remove();
      returnPoint?.remove();

      stage = nextStage;
      video = nextVideo;
      episodePath = location.pathname;
      returnPoint = document.createComment('Return Netflix player here');
      stage.before(returnPoint);
      stage.setAttribute('data-netflix-pip-stage', '');
      doc.body.insertBefore(stage, captions);
      bindVideo();
      watchCaptions();
      updateTitle();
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

    stage.setAttribute('data-netflix-pip-stage', '');
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, stylesheet];
    pip.addEventListener('pagehide', () => {
      pip.clearTimeout(seekTimeout);
      pip.cancelAnimationFrame(captionFrame);
      pip.cancelAnimationFrame(handoffFrame);
      captionObserver.disconnect();
      episodeObserver.disconnect();
      listeners.abort();
      mediaListeners.abort();
      stage.removeAttribute('data-netflix-pip-stage');
      stage.removeAttribute('data-netflix-pip-pinned');
      if (returnPoint?.isConnected) returnPoint.replaceWith(stage);
    }, { once: true });

    if (returnPoint) {
      stage.before(returnPoint);
      doc.body.append(stage);
    }
    doc.body.append(captions, bar);
    bindVideo();
    watchCaptions();
    updateTitle();

    document.addEventListener('playing', onPlaying, { ...options, capture: true });
    doc.addEventListener('playing', onPlaying, { ...options, capture: true });
    episodeObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    episodeObserver.observe(doc.body, { childList: true, subtree: true });
    return pip;
  }
})();
