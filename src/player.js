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

  const tracks = [
    { name: 'Deep Orbit', root: 55 },
    { name: 'Earthlight', root: 65.41 },
    { name: 'Quiet Terminal', root: 73.42 },
  ];
  const durationSeconds = 460;
  let trackIndex = 0;
  let elapsed = 0;
  let playing = false;
  let timer = null;
  let context = null;
  let master = null;
  let nodes = [];
  let output = null;
  let previousVolume = 35;

  const format = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

  function render() {
    title.textContent = tracks[trackIndex].name;
    seek.max = String(durationSeconds);
    seek.value = String(elapsed);
    time.textContent = format(elapsed);
    duration.textContent = format(durationSeconds);
  }

  function stopSound() {
    nodes.forEach((node) => {
      try { node.stop(); } catch {}
    });
    nodes = [];
  }

  function startSound() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    context ||= new AudioContextClass();
    if (context.state === 'suspended') context.resume();

    master ||= context.createGain();
    master.gain.setTargetAtTime((Number(volume.value) / 100) * 0.55, context.currentTime, 0.08);
    master.disconnect();
    master.connect(context.destination);
    stopSound();

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1500;
    filter.Q.value = 1.2;
    filter.connect(master);

    [tracks[trackIndex].root * 4, tracks[trackIndex].root * 6, tracks[trackIndex].root * 8].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 0 ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = index === 1 ? -7 : index === 2 ? 7 : 0;
      gain.gain.value = index === 0 ? 0.22 : 0.10;
      oscillator.connect(gain).connect(filter);
      oscillator.start();
      nodes.push(oscillator);
    });

    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    nodes.push(lfo);
  }

  function startTimer() {
    clearInterval(timer);
    timer = setInterval(() => {
      elapsed += 1;
      if (elapsed >= durationSeconds) {
        if (repeat.getAttribute('aria-pressed') === 'true') elapsed = 0;
        else nextTrack();
      }
      render();
    }, 1000);
  }

  function setPlaying(nextPlaying) {
    playing = nextPlaying;
    play.textContent = nextPlaying ? 'Ⅱ' : '▶';
    play.setAttribute('aria-label', nextPlaying ? 'Pause ambient track' : 'Play ambient track');
    toggle.setAttribute('aria-pressed', String(nextPlaying));
    if (nextPlaying) {
      startSound();
      startTimer();
    } else {
      clearInterval(timer);
      stopSound();
    }
  }

  function nextTrack() {
    if (shuffle.getAttribute('aria-pressed') === 'true') {
      let candidate = trackIndex;
      if (tracks.length > 1) {
        while (candidate === trackIndex) candidate = Math.floor(Math.random() * tracks.length);
      }
      trackIndex = candidate;
    } else {
      trackIndex = (trackIndex + 1) % tracks.length;
    }
    elapsed = 0;
    render();
    if (playing) startSound();
  }

  function previousTrack() {
    if (elapsed > 5) {
      elapsed = 0;
      render();
      return;
    }
    trackIndex = (trackIndex - 1 + tracks.length) % tracks.length;
    elapsed = 0;
    render();
    if (playing) startSound();
  }

  toggle.addEventListener('click', () => {
    const open = player.hidden;
    player.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  close.addEventListener('click', () => {
    player.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  });
  play.addEventListener('click', () => setPlaying(!playing));
  next.addEventListener('click', nextTrack);
  prev.addEventListener('click', previousTrack);
  shuffle.addEventListener('click', () => shuffle.setAttribute('aria-pressed', String(shuffle.getAttribute('aria-pressed') !== 'true')));
  repeat.addEventListener('click', () => repeat.setAttribute('aria-pressed', String(repeat.getAttribute('aria-pressed') !== 'true')));
  mute.addEventListener('click', () => {
    const isMuted = mute.getAttribute('aria-pressed') !== 'true';
    mute.setAttribute('aria-pressed', String(isMuted));
    if (isMuted) {
      previousVolume = Number(volume.value);
      volume.value = '0';
    } else {
      volume.value = String(previousVolume || 35);
    }
    volume.dispatchEvent(new Event('input'));
  });
  seek.addEventListener('input', () => {
    elapsed = Number(seek.value);
    render();
  });
  volume.addEventListener('input', () => {
    volumeValue.textContent = `${volume.value}%`;
    if (master && context) master.gain.setTargetAtTime((Number(volume.value) / 100) * 0.55, context.currentTime, 0.08);
  });

  render();
})();
