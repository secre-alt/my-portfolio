(() => {
  const $ = (selector) => document.querySelector(selector);
  const player = $('#music-player');
  const toggle = $('#ambient-toggle');
  if (!player || !toggle) return;

  const close = $('#music-close');
  const play = $('#music-play');
  const prev = $('#music-prev');
  const next = $('#music-next');
  const shuffle = $('#music-shuffle');
  const repeat = $('#music-repeat');
  const mute = $('#music-mute');
  const seek = $('#music-seek');
  const volume = $('#music-volume');
  const volumeValue = $('#music-volume-value');
  const title = $('#music-title');
  const time = $('#music-time');
  const duration = $('#music-duration');

  // Original instrumentals by Eldren (see tools/music/compose.py)
  const tracks = [
    { name: 'Deep Orbit', src: 'music/deep-orbit.mp3' },
    { name: 'Earthlight', src: 'music/earthlight.mp3' },
    { name: 'Quiet Terminal', src: 'music/quiet-terminal.mp3' },
  ];

  const audio = new Audio();
  audio.preload = 'metadata';
  let trackIndex = 0;
  let playing = false;
  let previousVolume = Number(volume.value) || 60;

  const format = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  };

  function renderTime() {
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.max = String(Math.floor(total) || 0);
    seek.value = String(Math.floor(audio.currentTime) || 0);
    time.textContent = format(audio.currentTime);
    duration.textContent = total ? format(total) : '--:--';
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: tracks[trackIndex].name,
      artist: 'Eldren Dela Cruz',
      album: 'secre.alt',
    });
  }

  function load(index) {
    trackIndex = (index + tracks.length) % tracks.length;
    audio.src = tracks[trackIndex].src;
    title.textContent = tracks[trackIndex].name;
    player.removeAttribute('aria-busy');
    renderTime();
    updateMediaSession();
  }

  function start() {
    const attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(() => setUi(false));
    }
  }

  function setUi(isPlaying) {
    playing = isPlaying;
    play.textContent = isPlaying ? 'Ⅱ' : '▶';
    play.setAttribute('aria-label', isPlaying ? 'Pause music' : 'Play music');
    toggle.setAttribute('aria-pressed', String(isPlaying));
  }

  function pickNext() {
    if (shuffle.getAttribute('aria-pressed') === 'true' && tracks.length > 1) {
      let candidate = trackIndex;
      while (candidate === trackIndex) candidate = Math.floor(Math.random() * tracks.length);
      return candidate;
    }
    return trackIndex + 1;
  }

  function nextTrack() {
    const wasPlaying = playing;
    load(pickNext());
    if (wasPlaying) start();
  }

  function previousTrack() {
    if (audio.currentTime > 5) {
      audio.currentTime = 0;
      return;
    }
    const wasPlaying = playing;
    load(trackIndex - 1);
    if (wasPlaying) start();
  }

  audio.addEventListener('play', () => setUi(true));
  audio.addEventListener('pause', () => setUi(false));
  audio.addEventListener('timeupdate', renderTime);
  audio.addEventListener('loadedmetadata', renderTime);
  audio.addEventListener('durationchange', renderTime);
  audio.addEventListener('waiting', () => player.setAttribute('aria-busy', 'true'));
  audio.addEventListener('playing', () => player.removeAttribute('aria-busy'));
  audio.addEventListener('error', () => {
    setUi(false);
    title.textContent = 'Could not load track';
  });
  audio.addEventListener('ended', () => {
    // Repeat uses audio.loop, so "ended" only fires when moving on.
    load(pickNext());
    start();
  });

  toggle.addEventListener('click', () => {
    const open = player.hidden;
    player.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  close.addEventListener('click', () => {
    player.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  });
  play.addEventListener('click', () => {
    if (audio.paused) start();
    else audio.pause();
  });
  next.addEventListener('click', nextTrack);
  prev.addEventListener('click', previousTrack);
  shuffle.addEventListener('click', () => shuffle.setAttribute('aria-pressed', String(shuffle.getAttribute('aria-pressed') !== 'true')));
  repeat.addEventListener('click', () => {
    const on = repeat.getAttribute('aria-pressed') !== 'true';
    repeat.setAttribute('aria-pressed', String(on));
    audio.loop = on;
  });
  mute.addEventListener('click', () => {
    const isMuted = mute.getAttribute('aria-pressed') !== 'true';
    mute.setAttribute('aria-pressed', String(isMuted));
    if (isMuted) {
      previousVolume = Number(volume.value) || previousVolume;
      volume.value = '0';
    } else {
      volume.value = String(previousVolume || 60);
    }
    volume.dispatchEvent(new Event('input'));
  });
  seek.addEventListener('input', () => {
    audio.currentTime = Number(seek.value);
    renderTime();
  });
  volume.addEventListener('input', () => {
    const v = Number(volume.value);
    volumeValue.textContent = `${v}%`;
    audio.volume = Math.min(1, Math.max(0, v / 100));
    mute.setAttribute('aria-pressed', String(v === 0));
  });

  if ('mediaSession' in navigator) {
    const handlers = {
      play: () => start(),
      pause: () => audio.pause(),
      nexttrack: nextTrack,
      previoustrack: previousTrack,
    };
    Object.entries(handlers).forEach(([action, handler]) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    });
  }

  audio.volume = Math.min(1, Math.max(0, Number(volume.value) / 100));
  load(0);
})();
