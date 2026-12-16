(function () {
  'use strict';

  const dialog = document.getElementById('strings');
  const voice = document.getElementById('voice');
  const error = document.getElementById('strings-error');
  const keys = new Map();
  let audio, output;

  // Each partial gives the frequency ratio, peak gain and decay in seconds.
  const instruments = {
    violin: {
      attack: 0.085, bow: 0.45,
      partials: [[1, .075, 1.5], [2, .052, 1.3], [3, .035, 1.2], [4, .024, 1], [6, .012, .9]]
    },
    guitar: {
      attack: 0.006,
      partials: [[1, .135, 2.8], [2, .055, 1.4], [3, .028, .95], [5, .012, .28]]
    },
    lute: {
      // Slightly detuned pairs suggest the lute's double courses.
      attack: 0.003,
      partials: [[1, .07, 1.8], [1.004, .05, 1.6], [2, .05, 1], [3, .035, .8], [5, .022, .45], [7, .015, .18]]
    },
    bass: {
      attack: 0.018, pitch: 0.25,
      partials: [[1, .15, 3.3], [2, .08, 2.4], [3, .035, 1.4], [4, .02, .8], [6, .014, .32]]
    }
  };

  function sound(frequency) {
    const { attack, bow, pitch = 1, partials } = instruments[voice.value];
    const now = audio.currentTime;
    for (const [ratio, level, duration] of partials) {
      const tone = audio.createOscillator();
      const envelope = audio.createGain();
      tone.frequency.value = frequency * pitch * ratio;
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(level, now + attack);
      if (bow) {
        // Sustain the bow stroke with a light vibrato in cents.
        envelope.gain.linearRampToValueAtTime(level * 0.85, now + bow);
        for (let t = attack; t < duration; t += 0.2) {
          tone.detune.linearRampToValueAtTime(8, now + t);
          tone.detune.linearRampToValueAtTime(-8, now + t + 0.1);
        }
      }
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      tone.connect(envelope).connect(output);
      tone.start(now);
      tone.stop(now + duration);
    }
  }

  for (const button of dialog.querySelectorAll('button[data-key]')) {
    const key = button.dataset.key;
    const semitone = 'awsedftgyhujk'.indexOf(key);
    const frequency = 440 * 2 ** ((semitone - 9) / 12);
    let release;

    async function strike() {
      try {
        if (!audio) {
          audio = new (window.AudioContext || window.webkitAudioContext)();
          output = audio.createGain();
          output.connect(audio.destination);
        }
        const current = audio;
        if (current.state !== 'running') await current.resume();
        if (!dialog.open || current !== audio) return;
        sound(frequency);
        error.hidden = true;
        button.classList.add('is-playing');
        clearTimeout(release);
        release = setTimeout(() => button.classList.remove('is-playing'), 180);
      } catch {
        error.hidden = false;
      }
    }

    keys.set(key, strike);
    button.addEventListener('pointerdown', event => {
      if (event.button === 0) strike();
    });
    button.addEventListener('click', event => {
      // Keyboard and assistive activation have no preceding pointer strike.
      if (event.detail === 0) strike();
      else if (audio?.state === 'suspended') audio.resume().catch(() => { error.hidden = false; });
    });
  }

  dialog.addEventListener('keydown', event => {
    if (!dialog.open || event.target === voice || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    keys.get(event.key.toLowerCase())?.();
  });

  dialog.addEventListener('close', () => {
    if (!audio) return;
    const previous = audio;
    output.gain.setTargetAtTime(0, previous.currentTime, 0.01);
    setTimeout(() => previous.close(), 80);
    audio = output = null;
  });
})();
