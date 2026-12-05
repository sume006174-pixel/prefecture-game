/**
 * 都道府県ゲーム — Web Audio API 効果音・BGMエンジン（外部音声ファイル不要）
 */
(function (global) {
  'use strict';

  const LS_SE = 'prefgame_se_enabled';
  const LS_BGM = 'prefgame_bgm_enabled';

  let ctx = null;
  let seEnabled = localStorage.getItem(LS_SE) !== '0';
  let bgmEnabled = localStorage.getItem(LS_BGM) === '1'; // 初期OFF、ワンタップで快適再生
  let bgmTimer = null;
  let bgmStep = 0;
  let lastLandSoundAt = 0;

  // 明るく親しみやすい和ポップ調ループメロディ（周波数 Hz / 0=休符）
  const BGM_MELODY = [
    523.25, 0, 587.33, 659.25, 783.99, 0, 659.25, 587.33,
    523.25, 659.25, 587.33, 0, 440.00, 0, 523.25, 0,
    587.33, 0, 659.25, 783.99, 880.00, 0, 783.99, 659.25,
    587.33, 659.25, 523.25, 0, 523.25, 0, 0, 0
  ];
  const BGM_BASS = [
    261.63, 0, 0, 0, 196.00, 0, 0, 0,
    220.00, 0, 0, 0, 174.61, 0, 196.00, 0,
    293.66, 0, 0, 0, 220.00, 0, 0, 0,
    196.00, 0, 0, 0, 261.63, 0, 0, 0
  ];

  // 進化レベル別のペンタトニック上昇音階（11段階）
  const EVOLVE_NOTES = [
    392.00, // 0
    440.00, // 1 東京
    493.88, // 2 沖縄
    523.25, // 3 滋賀
    587.33, // 4 京都
    659.25, // 5 愛知
    783.99, // 6 静岡
    880.00, // 7 青森
    987.77, // 8 長野
    1046.50, // 9 岩手
    1174.66 // 10 北海道
  ];

  function ensureContext() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type, volume, delay, slideTo) {
    const ac = ensureContext();
    if (!ac || !freq) return;
    const now = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function unlock() {
    ensureContext();
    if (bgmEnabled && !bgmTimer) {
      startBgm();
    }
  }

  function isSeEnabled() {
    return seEnabled;
  }

  function isBgmEnabled() {
    return bgmEnabled;
  }

  function toggleSe() {
    seEnabled = !seEnabled;
    try { localStorage.setItem(LS_SE, seEnabled ? '1' : '0'); } catch (_) {}
    if (seEnabled) playClick();
    return seEnabled;
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    try { localStorage.setItem(LS_BGM, bgmEnabled ? '1' : '0'); } catch (_) {}
    if (bgmEnabled) {
      ensureContext();
      startBgm();
    } else {
      stopBgm();
    }
    return bgmEnabled;
  }

  function startBgm() {
    if (!bgmEnabled || bgmTimer) return;
    const ac = ensureContext();
    if (!ac) return;
    bgmTimer = setInterval(() => {
      if (!bgmEnabled || document.hidden) return;
      if (!ctx || ctx.state !== 'running') return;
      const m = BGM_MELODY[bgmStep % BGM_MELODY.length];
      const b = BGM_BASS[bgmStep % BGM_BASS.length];
      if (m) playTone(m, 0.19, 'triangle', 0.045, 0);
      if (b) playTone(b, 0.28, 'sine', 0.038, 0);
      bgmStep = (bgmStep + 1) % BGM_MELODY.length;
    }, 210);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function playClick() {
    if (!seEnabled) return;
    playTone(660, 0.06, 'triangle', 0.08, 0, 780);
  }

  function playDrop() {
    if (!seEnabled) return;
    playTone(460, 0.11, 'sine', 0.12, 0, 260);
  }

  function playLand(intensity) {
    if (!seEnabled) return;
    const now = performance.now();
    if (now - lastLandSoundAt < 70) return;
    lastLandSoundAt = now;
    const vol = Math.min(0.11, Math.max(0.02, (intensity || 1) * 0.025));
    playTone(190 + Math.random() * 45, 0.06, 'triangle', vol, 0, 120);
  }

  function playEvolve(newIndex) {
    if (!seEnabled) return;
    const base = EVOLVE_NOTES[Math.min(EVOLVE_NOTES.length - 1, Math.max(0, newIndex))];
    playTone(base, 0.16, 'triangle', 0.14, 0);
    playTone(base * 1.25, 0.18, 'sine', 0.11, 0.055);
    if (newIndex >= 7) {
      playTone(base * 1.5, 0.24, 'triangle', 0.11, 0.11);
    }
  }

  function playHokkaidoVanish() {
    if (!seEnabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      playTone(f, 0.26, 'triangle', 0.13, idx * 0.055);
    });
  }

  function playAttackSend() {
    if (!seEnabled) return;
    playTone(420, 0.14, 'sawtooth', 0.07, 0, 920);
    playTone(880, 0.16, 'triangle', 0.11, 0.08, 1180);
  }

  function playAttackReceive() {
    if (!seEnabled) return;
    playTone(740, 0.10, 'square', 0.06, 0, 520);
    playTone(620, 0.14, 'square', 0.06, 0.11, 440);
  }

  function playWarning() {
    if (!seEnabled) return;
    playTone(880, 0.08, 'sine', 0.06, 0);
  }

  function playGameOver() {
    if (!seEnabled) return;
    const notes = [440, 392, 349.23, 293.66];
    notes.forEach((f, idx) => {
      playTone(f, 0.22, 'triangle', 0.12, idx * 0.11);
    });
  }

  function playVictory() {
    if (!seEnabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      playTone(f, 0.24, 'triangle', 0.13, idx * 0.08);
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && bgmEnabled && ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  });

  global.GameAudio = {
    unlock,
    isSeEnabled,
    isBgmEnabled,
    toggleSe,
    toggleBgm,
    startBgm,
    stopBgm,
    playClick,
    playDrop,
    playLand,
    playEvolve,
    playHokkaidoVanish,
    playAttackSend,
    playAttackReceive,
    playWarning,
    playGameOver,
    playVictory
  };
})(window);
