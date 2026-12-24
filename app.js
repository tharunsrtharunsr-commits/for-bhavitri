(function () {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let config = null;
  let currentChapter = 0;
  let candlesLit = [];
  let wishUnlocked = false;
  let currentNoteIndex = -1;
  let openedNotesSet = new Set();

  // DOM References
  const lockStage = document.getElementById("lock-stage");
  const lockCard = document.getElementById("lock-card");
  const unlockForm = document.getElementById("unlock-form");
  const passcodeInput = document.getElementById("passcode-input");
  const togglePasscodeBtn = document.getElementById("toggle-passcode-btn");
  const unlockSubmitBtn = document.getElementById("unlock-submit-btn");
  const unlockBtnText = document.getElementById("unlock-btn-text");
  const lockError = document.getElementById("lock-error");
  const siteFooter = document.getElementById("site-footer");

  const introStage = document.getElementById("intro-stage");
  const envelopeWrapper = document.getElementById("envelope-wrapper");
  const envelopeTrigger = document.getElementById("envelope-trigger");
  const openSurpriseBtn = document.getElementById("open-surprise-btn");
  const topBar = document.getElementById("top-bar");
  const storybookStage = document.getElementById("storybook-stage");
  const chapterBtns = Array.from(document.querySelectorAll("[data-chapter-btn]"));
  const chapterPanels = Array.from(document.querySelectorAll("[data-chapter-panel]"));
  const toastBanner = document.getElementById("toast-banner");

  let toastTimer = null;
  function showToast(message) {
    toastBanner.textContent = message;
    toastBanner.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastBanner.classList.remove("is-visible");
    }, 3200);
  }

  // =========================================================
  // WEB CRYPTO PASSCODE DECRYPTION (PBKDF2 + AES-256-GCM)
  // =========================================================
  function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function decryptPayload(passcode) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Secure Web Crypto requires HTTPS to unlock.");
    }
    const res = await fetch("encrypted-payload.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error("Could not load encrypted gift data.");
    }
    const payload = await res.json();
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(passcode),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const key = await window.crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: base64ToBytes(payload.salt),
        iterations: payload.iterations || 250000,
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const plainBuffer = await window.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: base64ToBytes(payload.iv),
      },
      key,
      base64ToBytes(payload.ciphertext)
    );
    const jsonText = new TextDecoder().decode(plainBuffer);
    return JSON.parse(jsonText);
  }

  togglePasscodeBtn.addEventListener("click", () => {
    const showing = passcodeInput.type === "text";
    passcodeInput.type = showing ? "password" : "text";
    togglePasscodeBtn.setAttribute("aria-pressed", String(!showing));
    togglePasscodeBtn.setAttribute("aria-label", showing ? "Show passcode" : "Hide passcode");
  });

  unlockForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = passcodeInput.value.trim();
    if (!code) return;

    lockError.textContent = "";
    unlockSubmitBtn.disabled = true;
    unlockBtnText.textContent = "Unlocking...";

    try {
      const decrypted = await decryptPayload(code);
      config = decrypted;
      window.BIRTHDAY_CONFIG = decrypted;
      renderAll();
      syncMusicUi();

      lockStage.classList.add("is-hidden");
      introStage.classList.remove("is-hidden");
      siteFooter.classList.remove("is-hidden");
      launchConfetti(42);
    } catch (err) {
      lockCard.classList.remove("is-shaking");
      void lockCard.offsetWidth;
      lockCard.classList.add("is-shaking");
      lockError.textContent =
        err && err.message && err.message.includes("HTTPS")
          ? err.message
          : "That code didn't match — please try again.";
      passcodeInput.select();
    } finally {
      unlockSubmitBtn.disabled = false;
      unlockBtnText.textContent = "Unlock Surprise";
    }
  });

  // =========================================================
  // CONFETTI ENGINE
  // =========================================================
  const confettiCanvas = document.getElementById("confetti-canvas");
  const ctx = confettiCanvas.getContext("2d");
  let particles = [];
  let confettiRaf = null;

  function resizeCanvas() {
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  function launchConfetti(count) {
    if (reducedMotion) return;
    const palette = ["#F06292", "#C4A7E7", "#FAD0C4", "#FFE082", "#FF8FB1", "#A8DFD8"];
    const total = count || 65;
    for (let i = 0; i < total; i++) {
      particles.push({
        x: window.innerWidth * (0.2 + Math.random() * 0.6),
        y: window.innerHeight * 0.35 + (Math.random() * 40 - 20),
        vx: (Math.random() - 0.5) * 8.5,
        vy: -Math.random() * 9 - 2.5,
        size: Math.random() * 7 + 4,
        color: palette[Math.floor(Math.random() * palette.length)],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
        shape: Math.random() > 0.35 ? "rect" : "circle",
        alpha: 1,
      });
    }
    if (!confettiRaf) {
      confettiRaf = requestAnimationFrame(stepConfetti);
    }
  }

  function stepConfetti() {
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    particles = particles.filter((p) => p.alpha > 0.03 && p.y < confettiCanvas.height + 30);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.vx *= 0.99;
      p.rotation += p.vr;
      p.alpha -= 0.0085;

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === "circle") {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      }
      ctx.restore();
    }

    if (particles.length > 0) {
      confettiRaf = requestAnimationFrame(stepConfetti);
    } else {
      confettiRaf = null;
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }

  // =========================================================
  // BUILT-IN FELT PIANO ENGINE — "JANAM JANAM" (B minor)
  // =========================================================
  let audioCtx = null;
  let masterGain = null;
  let reverbDelay = null;
  let isMusicPlaying = false;
  let musicTimers = [];
  let loopTimeout = null;

  const musicToggleBtn = document.getElementById("music-toggle-btn");
  const musicToggleLabel = document.getElementById("music-toggle-label");
  const nowPlayingPill = document.getElementById("now-playing-pill");
  const nowPlayingText = document.getElementById("now-playing-text");

  const NOTE_FREQ = {
    E2: 82.41, "F#2": 92.5, G2: 98.0, A2: 110.0, B2: 123.47,
    C3: 130.81, "C#3": 138.59, D3: 146.83, E3: 164.81, "F#3": 185.0, G3: 196.0, A3: 220.0, "A#3": 233.08, B3: 246.94,
    "C#4": 277.18, C4: 261.63, D4: 293.66, E4: 329.63, "F#4": 369.99, G4: 392.0, "G#4": 415.3, A4: 440.0, "A#4": 466.16, B4: 493.88,
    "C#5": 554.37, D5: 587.33, E5: 659.25, "F#5": 739.99,
  };

  const JANAM_JANAM_SCORE = [
    [0, "B2", 3.8, 0.35], [0.5, "F#3", 3.2, 0.24], [1.0, "B3", 2.8, 0.24], [1.5, "D4", 2.3, 0.24], [2.0, "F#4", 1.8, 0.30],

    [4.0, "B2", 3.8, 0.34], [4.5, "F#3", 3.2, 0.22], [5.0, "D4", 2.8, 0.22], [6.0, "F#3", 2.0, 0.22], [6.5, "B3", 1.5, 0.22],
    [3.5, "F#4", 0.55, 0.58], [4.0, "D5", 0.85, 0.72], [4.75, "D5", 0.45, 0.62], [5.25, "C#5", 0.85, 0.68], [6.0, "C#5", 0.45, 0.60], [6.5, "B4", 0.85, 0.68], [7.25, "B4", 0.55, 0.58],

    [8.0, "E2", 3.8, 0.34], [8.5, "B2", 3.2, 0.22], [9.0, "G3", 2.8, 0.24], [10.0, "B2", 1.8, 0.22], [10.5, "E3", 1.4, 0.22],
    [8.0, "A4", 0.55, 0.64], [8.5, "G4", 0.85, 0.68], [9.25, "G4", 0.48, 0.58], [9.75, "G4", 0.48, 0.58], [10.25, "A4", 0.48, 0.65], [10.75, "F#4", 0.48, 0.60], [11.25, "G4", 1.3, 0.66],

    [12.0, "A2", 3.8, 0.34], [12.5, "E3", 3.2, 0.22], [13.0, "C#4", 2.8, 0.22], [14.0, "E3", 2.0, 0.22], [14.5, "A3", 1.5, 0.22],
    [12.0, "E4", 0.55, 0.56], [12.5, "C#5", 0.85, 0.70], [13.25, "C#5", 0.45, 0.60], [13.75, "B4", 0.85, 0.66], [14.5, "B4", 0.45, 0.58], [15.0, "A4", 0.85, 0.64], [15.75, "A4", 0.45, 0.56],

    [16.0, "D3", 3.8, 0.34], [16.5, "A3", 3.2, 0.22], [17.0, "F#4", 2.8, 0.22], [18.0, "A3", 1.8, 0.22], [18.5, "D4", 1.4, 0.22],
    [16.25, "G4", 0.55, 0.62], [16.75, "F#4", 0.78, 0.66], [17.5, "E4", 0.48, 0.58], [18.0, "F#4", 0.45, 0.60], [18.5, "F#4", 0.45, 0.60], [19.0, "G4", 0.45, 0.64], [19.5, "E4", 0.45, 0.58], [20.0, "F#4", 1.3, 0.66],

    [21.0, "G2", 3.8, 0.34], [21.5, "D3", 3.2, 0.22], [22.0, "B3", 2.8, 0.24], [23.0, "D3", 1.8, 0.22], [23.5, "G3", 1.4, 0.22],
    [21.25, "F#4", 0.45, 0.62], [21.75, "E4", 0.45, 0.60], [22.25, "D4", 0.48, 0.58], [22.75, "B4", 1.2, 0.72], [23.75, "A4", 0.45, 0.64], [24.25, "A4", 0.45, 0.62], [24.75, "G4", 0.58, 0.60],

    [25.0, "C3", 3.8, 0.34], [25.5, "G3", 3.2, 0.22], [26.0, "E4", 2.8, 0.22], [27.0, "G3", 1.8, 0.22], [27.5, "C4", 1.4, 0.22],
    [25.25, "G4", 0.45, 0.60], [25.75, "F#4", 0.45, 0.60], [26.25, "E4", 0.88, 0.66], [27.0, "E4", 0.45, 0.58], [27.5, "F#4", 0.45, 0.62], [28.0, "D4", 0.45, 0.58], [28.5, "E4", 1.3, 0.66],

    [29.0, "F#2", 3.8, 0.34], [29.5, "C#3", 3.2, 0.22], [30.0, "A#3", 2.8, 0.22], [31.0, "E2", 2.0, 0.30], [31.5, "B2", 1.5, 0.20], [32.0, "F#2", 2.0, 0.32], [32.5, "C#3", 1.5, 0.22], [33.5, "B2", 2.8, 0.36], [34.0, "F#3", 2.3, 0.24], [34.5, "D4", 1.8, 0.24],
    [29.5, "A#3", 0.42, 0.54], [30.0, "B3", 0.42, 0.56], [30.5, "C#4", 0.42, 0.58], [31.0, "F#4", 0.45, 0.64], [31.5, "F#4", 0.45, 0.64], [32.0, "G#4", 0.45, 0.66], [32.5, "A#4", 0.82, 0.70], [33.25, "B4", 0.45, 0.68], [33.75, "C#5", 0.45, 0.70], [34.25, "D5", 0.48, 0.74], [34.75, "C#5", 0.45, 0.66], [35.25, "B4", 1.8, 0.72],

    [37.0, "B2", 2.0, 0.34], [37.5, "F#3", 1.8, 0.22], [38.0, "D4", 1.4, 0.22], [39.0, "E2", 2.2, 0.34], [39.5, "B2", 1.8, 0.22], [40.0, "G3", 1.4, 0.22],
    [37.0, "B4", 0.45, 0.65], [37.5, "C#5", 0.45, 0.68], [38.0, "B4", 0.45, 0.66], [38.5, "D5", 0.75, 0.72], [39.25, "C#5", 0.45, 0.66], [39.75, "B4", 0.85, 0.68], [40.5, "A4", 0.45, 0.62], [41.0, "G4", 0.70, 0.64], [41.75, "A4", 0.45, 0.64], [42.25, "F#4", 1.0, 0.66],

    [43.0, "A2", 2.2, 0.34], [43.5, "E3", 1.8, 0.22], [44.0, "C#4", 1.4, 0.22], [45.0, "D3", 2.2, 0.34], [45.5, "A3", 1.8, 0.22], [46.0, "F#4", 1.4, 0.22], [47.0, "B2", 3.4, 0.36], [47.5, "F#3", 2.8, 0.24], [48.0, "B3", 2.4, 0.24], [48.5, "D4", 1.8, 0.22],
    [43.25, "C#5", 0.45, 0.68], [43.75, "B4", 0.45, 0.64], [44.25, "C#5", 0.45, 0.68], [44.75, "B4", 0.75, 0.66], [45.5, "A4", 0.45, 0.64], [46.0, "G4", 0.45, 0.60], [46.5, "F#4", 0.90, 0.66], [47.25, "G4", 0.45, 0.62], [47.75, "E4", 0.45, 0.58], [48.25, "F#4", 2.2, 0.70],
  ];

  function ensurePianoBus() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      audioCtx = new Ctx();

      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 3.5;

      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.72;

      reverbDelay = audioCtx.createDelay(1.0);
      reverbDelay.delayTime.value = 0.22;
      const fb = audioCtx.createGain();
      fb.gain.value = 0.24;
      const wetFilter = audioCtx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 1350;
      const wetGain = audioCtx.createGain();
      wetGain.gain.value = 0.26;

      masterGain.connect(compressor);
      masterGain.connect(reverbDelay);
      reverbDelay.connect(wetFilter);
      wetFilter.connect(fb);
      fb.connect(reverbDelay);
      wetFilter.connect(wetGain);
      wetGain.connect(compressor);
      compressor.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return true;
  }

  function playPianoNote(freq, durationSec, velocity) {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;
    const sustain = Math.max(0.45, durationSec + 0.65);

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(2600, freq * 5.2), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.6), now + sustain * 0.85);

    const noteGain = audioCtx.createGain();
    const peak = 0.16 * (velocity || 0.6);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(peak, now + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(peak * 0.45, now + 0.25);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + sustain);

    const oscBody = audioCtx.createOscillator();
    oscBody.type = "triangle";
    oscBody.frequency.setValueAtTime(freq, now);

    const oscWarm = audioCtx.createOscillator();
    oscWarm.type = "sine";
    oscWarm.frequency.setValueAtTime(freq, now);
    oscWarm.detune.setValueAtTime(3.5, now);

    const oscHammer = audioCtx.createOscillator();
    const hammerGain = audioCtx.createGain();
    oscHammer.type = "sine";
    oscHammer.frequency.setValueAtTime(freq * 2, now);
    hammerGain.gain.setValueAtTime(0.045 * (velocity || 0.6), now);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    oscBody.connect(filter);
    oscWarm.connect(filter);
    oscHammer.connect(hammerGain);
    hammerGain.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(masterGain);

    oscBody.start(now);
    oscWarm.start(now);
    oscHammer.start(now);
    oscBody.stop(now + sustain + 0.05);
    oscWarm.stop(now + sustain + 0.05);
    oscHammer.stop(now + 0.18);
  }

  function clearPianoTimers() {
    musicTimers.forEach((id) => clearTimeout(id));
    musicTimers = [];
    clearTimeout(loopTimeout);
    loopTimeout = null;
  }

  function scheduleJanamJanamLoop() {
    if (!isMusicPlaying) return;
    const beatSec = 0.68;
    const loopBeats = 52;
    for (const [startBeat, noteName, durBeats, vel] of JANAM_JANAM_SCORE) {
      const freq = NOTE_FREQ[noteName];
      if (!freq) continue;
      const tId = setTimeout(() => {
        if (isMusicPlaying) {
          playPianoNote(freq, durBeats * beatSec, vel);
        }
      }, Math.round(startBeat * beatSec * 1000));
      musicTimers.push(tId);
    }
    loopTimeout = setTimeout(() => {
      clearPianoTimers();
      scheduleJanamJanamLoop();
    }, Math.round(loopBeats * beatSec * 1000));
  }

  function syncMusicUi() {
    musicToggleBtn.setAttribute("aria-pressed", String(isMusicPlaying));
    musicToggleLabel.textContent = isMusicPlaying ? "Playing ♪" : "Janam Janam";
    if (nowPlayingPill) {
      nowPlayingPill.classList.toggle("is-playing", isMusicPlaying);
    }
    if (nowPlayingText) {
      nowPlayingText.textContent = isMusicPlaying
        ? "Now Playing: Janam Janam · Piano"
        : "Janam Janam · Piano · Tap Music above to play";
    }
  }

  function startMusic() {
    if (isMusicPlaying) return;
    if (!ensurePianoBus()) {
      showToast("Audio playback is not supported in this browser.");
      return;
    }
    isMusicPlaying = true;
    clearPianoTimers();
    scheduleJanamJanamLoop();
    syncMusicUi();
  }

  function stopMusic() {
    isMusicPlaying = false;
    clearPianoTimers();
    syncMusicUi();
  }

  function toggleMusic() {
    if (isMusicPlaying) {
      stopMusic();
      showToast("Paused piano music");
    } else {
      startMusic();
      showToast("Playing Janam Janam (Piano) ♪");
    }
  }

  musicToggleBtn.addEventListener("click", toggleMusic);

  // =========================================================
  // RENDER TEXT & CHAPTER CONTENT
  // =========================================================
  function renderIntro() {
    document.getElementById("intro-eyebrow").textContent = config.intro.eyebrow;
    document.getElementById("intro-title-start").textContent = config.intro.titleStart;
    document.getElementById("intro-title-second").textContent = config.intro.titleSecondLine;
    document.getElementById("intro-title-highlight").textContent = config.intro.titleHighlight;
    document.getElementById("intro-subtitle").textContent = config.intro.subtitle;
    document.getElementById("intro-button-text").textContent = config.intro.buttonText;
    const peekText = document.getElementById("envelope-peek-text");
    if (peekText) {
      peekText.textContent = `Happy Birthday, ${config.bestieName}`;
    }
    document.title = `Happy Birthday, ${config.bestieName}!`;
  }

  function renderCakeSection() {
    document.getElementById("birthday-date-pill").textContent = config.birthdayDateLabel || "";
    document.getElementById("cake-title-prefix").textContent = config.cake.titlePrefix;
    document.getElementById("cake-bestie-name").textContent = config.bestieName;
    const suffixEl = document.getElementById("cake-title-suffix");
    if (suffixEl) suffixEl.textContent = config.cake.titleSuffix || "";
    document.getElementById("cake-subtitle").textContent = config.cake.subtitle;

    const cameoImg = document.getElementById("featured-cameo-img");
    const cameoSrc = config.featuredPhotoUrl || (config.memories.items[0] && config.memories.items[0].imageUrl) || "";
    if (cameoImg && cameoSrc) {
      cameoImg.src = cameoSrc;
      cameoImg.alt = `Portrait of ${config.bestieName}`;
    }

    const count = Math.max(1, Math.min(7, Number(config.cake.candleCount) || 5));
    candlesLit = new Array(count).fill(true);
    wishUnlocked = false;
    buildCandlesSvg(count);
    updateCakeStatus();
  }

  function buildCandlesSvg(count) {
    const layer = document.getElementById("cake-candles-layer");
    layer.innerHTML = "";

    const minX = 128;
    const maxX = 232;
    const step = count === 1 ? 0 : (maxX - minX) / (count - 1);
    const colors = ["#F597B7", "#C6ADE8", "#F9C68D", "#9ED6C3", "#F6A6C1"];

    for (let i = 0; i < count; i++) {
      const cx = count === 1 ? 180 : minX + step * i;
      const color = colors[i % colors.length];
      const svgNS = "http://www.w3.org/2000/svg";

      const group = document.createElementNS(svgNS, "g");
      group.setAttribute("class", "candle-hitbox");
      group.setAttribute("role", "button");
      group.setAttribute("tabindex", "0");
      group.setAttribute("data-candle-index", String(i));
      group.setAttribute("data-lit", "true");
      group.setAttribute("aria-label", "Blow out candle " + (i + 1));

      const hitArea = document.createElementNS(svgNS, "rect");
      hitArea.setAttribute("x", String(cx - 18));
      hitArea.setAttribute("y", "26");
      hitArea.setAttribute("width", "36");
      hitArea.setAttribute("height", "74");
      hitArea.setAttribute("fill", "transparent");

      const body = document.createElementNS(svgNS, "rect");
      body.setAttribute("class", "candle-body");
      body.setAttribute("x", String(cx - 5));
      body.setAttribute("y", "56");
      body.setAttribute("width", "10");
      body.setAttribute("height", "42");
      body.setAttribute("rx", "4");
      body.setAttribute("fill", color);
      body.setAttribute("stroke", "#FFFFFF");
      body.setAttribute("stroke-width", "1.2");

      const wick = document.createElementNS(svgNS, "line");
      wick.setAttribute("x1", String(cx));
      wick.setAttribute("y1", "56");
      wick.setAttribute("x2", String(cx));
      wick.setAttribute("y2", "49");
      wick.setAttribute("stroke", "#4D3741");
      wick.setAttribute("stroke-width", "1.8");
      wick.setAttribute("stroke-linecap", "round");

      const flameGroup = document.createElementNS(svgNS, "g");
      flameGroup.setAttribute("class", "candle-flame");

      const halo = document.createElementNS(svgNS, "circle");
      halo.setAttribute("cx", String(cx));
      halo.setAttribute("cy", "40");
      halo.setAttribute("r", "12");
      halo.setAttribute("fill", "url(#flameGlowGrad)");

      const outerFlame = document.createElementNS(svgNS, "path");
      outerFlame.setAttribute(
        "d",
        `M${cx} 28 C${cx + 5.5} 35 ${cx + 6} 44 ${cx} 49 C${cx - 6} 44 ${cx - 5.5} 35 ${cx} 28 Z`
      );
      outerFlame.setAttribute("fill", "#FFA726");

      const innerFlame = document.createElementNS(svgNS, "path");
      innerFlame.setAttribute(
        "d",
        `M${cx} 35 C${cx + 2.8} 39 ${cx + 3} 44 ${cx} 47 C${cx - 3} 44 ${cx - 2.8} 39 ${cx} 35 Z`
      );
      innerFlame.setAttribute("fill", "#FFF8D2");

      flameGroup.appendChild(halo);
      flameGroup.appendChild(outerFlame);
      flameGroup.appendChild(innerFlame);

      const smoke = document.createElementNS(svgNS, "path");
      smoke.setAttribute("class", "candle-smoke");
      smoke.setAttribute("d", `M${cx} 48 C${cx - 4} 42 ${cx + 5} 36 ${cx - 2} 28`);
      smoke.setAttribute("stroke", "#B8A9B2");
      smoke.setAttribute("stroke-width", "2");
      smoke.setAttribute("stroke-linecap", "round");
      smoke.setAttribute("fill", "none");

      group.appendChild(hitArea);
      group.appendChild(body);
      group.appendChild(wick);
      group.appendChild(flameGroup);
      group.appendChild(smoke);

      group.addEventListener("click", () => extinguishCandle(i));
      group.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          extinguishCandle(i);
        }
      });

      layer.appendChild(group);
    }
  }

  function extinguishCandle(idx) {
    if (!candlesLit[idx]) return;
    candlesLit[idx] = false;
    const el = document.querySelector(`[data-candle-index="${idx}"]`);
    if (el) el.setAttribute("data-lit", "false");
    updateCakeStatus();
  }

  function blowAllCandles() {
    candlesLit = candlesLit.map(() => false);
    document.querySelectorAll("[data-candle-index]").forEach((el) => {
      el.setAttribute("data-lit", "false");
    });
    updateCakeStatus();
  }

  function relightCandles() {
    candlesLit = candlesLit.map(() => true);
    wishUnlocked = false;
    document.querySelectorAll("[data-candle-index]").forEach((el) => {
      el.setAttribute("data-lit", "true");
    });
    updateCakeStatus();
  }

  function updateCakeStatus() {
    const remaining = candlesLit.filter(Boolean).length;
    const banner = document.getElementById("cake-status-banner");
    const statusText = document.getElementById("cake-status-text");

    if (remaining === 0) {
      banner.classList.add("is-wished");
      statusText.textContent = config.cake.wishUnlockedMessage;
      if (!wishUnlocked) {
        wishUnlocked = true;
        launchConfetti(85);
      }
    } else {
      banner.classList.remove("is-wished");
      statusText.textContent =
        remaining === 1
          ? "1 lit candle left — blow it out to seal your wish!"
          : `${remaining} lit candles left — tap any candle or blow them all out!`;
    }
  }

  document.getElementById("blow-candles-btn").addEventListener("click", blowAllCandles);
  document.getElementById("relight-candles-btn").addEventListener("click", relightCandles);

  // =========================================================
  // POLAROID MEMORY SCRAPBOOK
  // =========================================================
  function getMemoryIllustrationSvg(kind) {
    const scenes = {
      sunset: `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E7D8FA"/><stop offset="58%" stop-color="#FAD4E0"/><stop offset="100%" stop-color="#FDE8C8"/></linearGradient></defs>
        <rect width="280" height="280" fill="url(#skyGrad)"/>
        <circle cx="140" cy="144" r="46" fill="#FFD199"/>
        <path d="M0 184 Q70 160 140 180 T280 174 V280 H0 Z" fill="#D59CB7" opacity="0.55"/>
        <path d="M0 210 Q85 190 165 210 T280 204 V280 H0 Z" fill="#A67C9B" opacity="0.65"/>
      </svg>`,
      stars: `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg">
        <rect width="280" height="280" fill="#2E2339"/>
        <circle cx="140" cy="135" r="88" fill="#463458" opacity="0.5"/>
        <path d="M174 66 C152 72 140 94 146 116 C152 138 174 150 196 144 C178 162 142 156 126 132 C110 108 122 72 154 62 C161 60 168 62 174 66 Z" fill="#FFE8A8"/>
        <path d="M74 86 L78 96 L88 100 L78 104 L74 114 L70 104 L60 100 L70 96 Z" fill="#F9B8CB"/>
        <path d="M214 166 L217 174 L225 177 L217 180 L214 188 L211 180 L203 177 L211 174 Z" fill="#D5B8F6"/>
        <rect x="64" y="190" width="128" height="36" rx="18" fill="#F9D0DF"/>
        <path d="M88 208 H168" stroke="#C82E61" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="2 9"/>
      </svg>`,
      bouquet: `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg">
        <rect width="280" height="280" fill="#F9EFF6"/>
        <path d="M104 146 L140 242 L176 146 Z" fill="#F5DEC5" stroke="#DFC09F" stroke-width="2"/>
        <circle cx="112" cy="120" r="26" fill="#F7A7C0"/>
        <circle cx="142" cy="102" r="28" fill="#C7ADEA"/>
        <circle cx="170" cy="122" r="25" fill="#F9C98E"/>
        <circle cx="140" cy="136" r="24" fill="#F484A8"/>
        <circle cx="112" cy="120" r="8" fill="#FFE8B0"/>
        <circle cx="142" cy="102" r="8" fill="#FFF3C9"/>
        <circle cx="170" cy="122" r="7.5" fill="#FFF3C9"/>
        <circle cx="140" cy="136" r="8" fill="#FFE8B0"/>
        <path d="M130 184 L150 184" stroke="#DF4979" stroke-width="5.5" stroke-linecap="round"/>
      </svg>`,
    };
    return scenes[kind] || scenes.bouquet;
  }

  function renderMemories() {
    document.getElementById("memories-eyebrow").textContent = config.memories.eyebrow;
    document.getElementById("memories-title").textContent = config.memories.title;
    document.getElementById("memories-subtitle").textContent = config.memories.subtitle;

    const grid = document.getElementById("polaroid-grid");
    grid.innerHTML = "";

    (config.memories.items || []).forEach((item, index) => {
      const cardBtn = document.createElement("button");
      cardBtn.type = "button";
      cardBtn.className = "polaroid-card";
      cardBtn.setAttribute("aria-label", `Memory ${index + 1}: ${item.title}. Tap to flip.`);
      cardBtn.setAttribute("aria-pressed", "false");

      const tape = document.createElement("span");
      tape.className = `washi-tape tape-${item.tapeColor || "blush"}`;
      tape.setAttribute("aria-hidden", "true");

      const inner = document.createElement("div");
      inner.className = "polaroid-inner";

      const front = document.createElement("div");
      front.className = "polaroid-face polaroid-front";

      const frame = document.createElement("div");
      frame.className = "polaroid-frame";
      if (item.imageUrl) {
        const img = document.createElement("img");
        img.src = item.imageUrl;
        img.alt = item.title || "Birthday memory photo";
        frame.appendChild(img);
      } else {
        frame.innerHTML = getMemoryIllustrationSvg(item.illustration || "bouquet");
      }

      const meta = document.createElement("div");
      meta.className = "polaroid-meta";
      const dateSpan = document.createElement("span");
      dateSpan.className = "polaroid-date";
      dateSpan.textContent = item.date || "Memory";
      const hintSpan = document.createElement("span");
      hintSpan.className = "polaroid-flip-hint";
      hintSpan.textContent = "Tap to flip ↻";
      meta.appendChild(dateSpan);
      meta.appendChild(hintSpan);

      const caption = document.createElement("p");
      caption.className = "polaroid-caption";
      caption.textContent = item.caption || item.title;

      front.appendChild(frame);
      front.appendChild(meta);
      front.appendChild(caption);

      const back = document.createElement("div");
      back.className = "polaroid-face polaroid-back";

      const backTitle = document.createElement("h3");
      backTitle.className = "polaroid-back-title";
      backTitle.textContent = item.title || "Sweet Memory";

      const backNote = document.createElement("p");
      backNote.className = "polaroid-back-note";
      backNote.textContent = item.backNote || "";

      const backFooter = document.createElement("span");
      backFooter.className = "polaroid-flip-hint";
      backFooter.textContent = "Tap to flip back ↺";

      back.appendChild(backTitle);
      back.appendChild(backNote);
      back.appendChild(backFooter);

      inner.appendChild(front);
      inner.appendChild(back);
      cardBtn.appendChild(tape);
      cardBtn.appendChild(inner);

      cardBtn.addEventListener("click", () => {
        const flipped = cardBtn.classList.toggle("is-flipped");
        cardBtn.setAttribute("aria-pressed", String(flipped));
      });

      grid.appendChild(cardBtn);
    });
  }

  // =========================================================
  // WISHES & REASONS JAR ("Touch when..." notes)
  // =========================================================
  function normalizeJarNote(entry, idx) {
    if (entry && typeof entry === "object") {
      return {
        prompt: entry.prompt || `Note #${idx + 1}`,
        text: entry.text || "",
      };
    }
    return {
      prompt: `Note #${idx + 1}`,
      text: String(entry || ""),
    };
  }

  function renderJarSection() {
    document.getElementById("jar-eyebrow").textContent = config.jar.eyebrow;
    document.getElementById("jar-title").textContent = config.jar.title;
    document.getElementById("jar-subtitle").textContent = config.jar.subtitle;
    const jarLabel = document.getElementById("jar-label-text");
    if (jarLabel) jarLabel.textContent = `For ${config.bestieName}`;

    currentNoteIndex = -1;
    openedNotesSet = new Set();
    const notes = config.jar.notes || [];
    document.getElementById("jar-note-badge").textContent = "Open When Jar";
    document.getElementById("jar-note-text").textContent =
      "Pick any prompt below or tap the jar to open a note!";
    document.getElementById("jar-note-counter").textContent = `0 of ${notes.length} opened`;

    const grid = document.getElementById("jar-prompt-grid");
    if (grid) {
      grid.innerHTML = "";
      notes.forEach((raw, idx) => {
        const note = normalizeJarNote(raw, idx);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "jar-prompt-btn";
        btn.dataset.jarIndex = String(idx);

        const label = document.createElement("span");
        label.textContent = note.prompt;

        const dot = document.createElement("span");
        dot.className = "jar-prompt-dot";
        dot.setAttribute("aria-hidden", "true");

        btn.appendChild(label);
        btn.appendChild(dot);
        btn.addEventListener("click", () => openJarNote(idx));
        grid.appendChild(btn);
      });
    }
  }

  function openJarNote(index) {
    const notes = config.jar.notes || [];
    if (notes.length === 0) return;

    currentNoteIndex = index;
    openedNotesSet.add(index);
    const note = normalizeJarNote(notes[index], index);

    const jarBtn = document.getElementById("jar-btn");
    jarBtn.classList.remove("is-shaking");
    void jarBtn.offsetWidth;
    jarBtn.classList.add("is-shaking");

    document.getElementById("jar-note-badge").textContent = note.prompt;
    document.getElementById("jar-note-text").textContent = note.text;
    document.getElementById("jar-note-counter").textContent =
      `${openedNotesSet.size} of ${notes.length} opened`;

    document.querySelectorAll(".jar-prompt-btn").forEach((btn) => {
      const idx = Number(btn.dataset.jarIndex);
      btn.classList.toggle("is-selected", idx === index);
      btn.classList.toggle("is-opened", openedNotesSet.has(idx));
      btn.setAttribute("aria-pressed", String(idx === index));
    });
  }

  function pullJarNote() {
    const notes = config.jar.notes || [];
    if (notes.length === 0) return;
    openJarNote((currentNoteIndex + 1) % notes.length);
  }

  document.getElementById("jar-btn").addEventListener("click", pullJarNote);
  document.getElementById("draw-note-btn").addEventListener("click", pullJarNote);

  // =========================================================
  // HEARTFELT BIRTHDAY LETTER
  // =========================================================
  function renderLetterSection() {
    document.getElementById("letter-eyebrow").textContent = config.letter.eyebrow;
    document.getElementById("letter-title").textContent = config.letter.title;
    document.getElementById("letter-salutation").textContent = config.letter.salutation;
    document.getElementById("letter-closing").textContent = config.letter.closing;
    document.getElementById("letter-signature").textContent = config.senderName;
    document.getElementById("hug-btn-label").textContent = config.letter.hugButtonText;
    const letterDate = document.getElementById("letter-date-label");
    if (letterDate) letterDate.textContent = config.birthdayDateLabel || "";
    const letterImg = document.getElementById("letter-cameo-img");
    const letterSrc = config.secondaryPhotoUrl || config.featuredPhotoUrl || "";
    if (letterImg && letterSrc) {
      letterImg.src = letterSrc;
      letterImg.alt = `${config.bestieName} portrait`;
    }

    const body = document.getElementById("letter-body");
    body.innerHTML = "";
    (config.letter.paragraphs || []).forEach((paraText) => {
      const p = document.createElement("p");
      p.textContent = paraText;
      body.appendChild(p);
    });
  }

  function revealLetterParagraphs() {
    const paragraphs = document.querySelectorAll("#letter-body p");
    paragraphs.forEach((p, idx) => {
      if (reducedMotion) {
        p.classList.add("is-shown");
      } else {
        p.classList.remove("is-shown");
        setTimeout(() => p.classList.add("is-shown"), 180 + idx * 240);
      }
    });
  }

  document.getElementById("virtual-hug-btn").addEventListener("click", () => {
    launchConfetti(60);
    showToast(config.letter.hugReplyText || "Virtual hug sent!");
  });

  // =========================================================
  // NAVIGATION & ENVELOPE OPENING CHOREOGRAPHY
  // =========================================================
  function setChapter(index) {
    currentChapter = index;
    chapterBtns.forEach((btn, i) => {
      btn.classList.toggle("is-active", i === index);
      btn.setAttribute("aria-current", i === index ? "step" : "false");
    });
    chapterPanels.forEach((panel, i) => {
      panel.classList.toggle("is-active", i === index);
    });

    if (index === 3) {
      revealLetterParagraphs();
    }
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  }

  let isOpening = false;
  function openEnvelopeSurprise() {
    if (!config || isOpening) return;
    isOpening = true;
    envelopeWrapper.classList.add("is-opening");
    launchConfetti(55);
    startMusic();

    const delay = reducedMotion ? 120 : 880;
    setTimeout(() => {
      introStage.classList.add("is-leaving");
      setTimeout(() => {
        introStage.classList.add("is-hidden");
        introStage.classList.remove("is-leaving");
        storybookStage.classList.add("is-visible");
        topBar.classList.add("is-visible");
        setChapter(0);
        isOpening = false;
      }, reducedMotion ? 50 : 340);
    }, delay);
  }

  function resetToEnvelope() {
    stopMusic();
    envelopeWrapper.classList.remove("is-opening");
    topBar.classList.remove("is-visible");
    storybookStage.classList.remove("is-visible");
    introStage.classList.remove("is-hidden", "is-leaving");
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  }

  envelopeTrigger.addEventListener("click", openEnvelopeSurprise);
  openSurpriseBtn.addEventListener("click", openEnvelopeSurprise);
  document.getElementById("replay-intro-btn").addEventListener("click", resetToEnvelope);
  document.getElementById("replay-all-btn").addEventListener("click", resetToEnvelope);

  chapterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      setChapter(Number(btn.dataset.chapterBtn));
    });
  });

  document.querySelectorAll("[data-next-chapter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setChapter(Number(btn.dataset.nextChapter));
    });
  });

  function renderAll() {
    if (!config) return;
    renderIntro();
    renderCakeSection();
    renderMemories();
    renderJarSection();
    renderLetterSection();
  }
})();
