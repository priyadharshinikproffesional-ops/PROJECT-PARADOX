/**
 * PROJECT PARADOX — Cinematic Opening Sequence Engine
 * static/intro.js
 *
 * Implements 4 sequential cinematic scenes:
 * 1. SYSTEM AWAKENING: Center cyan spark, energy rings, network emergence
 * 2. FAILURE: Two concurrent requests racing to node, visual glitch, red fracture, invariant violation
 * 3. TIMELINE FRACTURE: Freeze network, parallel red/cyan branches, counterfactual announcement
 * 4. TITLE REVEAL: Split hourglass nexus convergence, title reveal, "ENTER THE LAB" transition
 *
 * Audio: Synthesized via pure Web Audio API (zero external files, muted by default).
 * Accessibility: Respects prefers-reduced-motion.
 */

(function () {
  'use strict';

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM elements
  const overlay        = document.getElementById('intro-overlay');
  const canvas         = document.getElementById('intro-canvas');
  const skipBtn        = document.getElementById('intro-skip');
  const soundBtn       = document.getElementById('intro-sound');
  const enterBtn       = document.getElementById('intro-enter');
  const titleBlock     = document.getElementById('intro-title-block');
  const elLabel        = document.getElementById('intro-label');
  const elStatus       = document.getElementById('intro-status-text');
  const elViolation    = document.getElementById('intro-violation');
  const elCounterfact  = document.getElementById('intro-counterfact');
  const replayBtn      = document.getElementById('replay-intro-btn');
  const headerReplayBtn= document.getElementById('btn-replay-intro');

  if (!overlay || !canvas) return;

  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, CX = 0, CY = 0;
  let rafId = null;
  let startTime = null;
  let sceneTime = 0;
  let currentScene = 0;
  let isDone = false;

  // Resize canvas
  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
    CX = W / 2;
    CY = H / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  // Futuristic Dreamland Palette
  const CYAN     = '#00F0FF';
  const LAVENDER = '#C4B5FD';
  const VIOLET   = '#A78BFA';
  const AURORA   = '#FB7185';
  const RED      = '#F43F5E';
  const GREEN    = '#34D399';
  const WHITE    = '#FFFFFF';

  function rand(min, max) { return min + Math.random() * (max - min); }
  function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function hex2rgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ── Optional Web Audio API (Muted by default) ─────────────────
  let audioCtx = null;
  let soundEnabled = false;

  function initAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playTone(freq, type = 'sine', duration = 0.3, gainVal = 0.045, attack = 0.04) {
    if (!soundEnabled || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(gainVal, audioCtx.currentTime + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      // Audio context error safe
    }
  }

  function playChord(freqs, type = 'sine', duration = 1.4, gainVal = 0.03) {
    if (!soundEnabled) return;
    freqs.forEach((f, i) => {
      setTimeout(() => playTone(f, type, duration, gainVal, 0.06), i * 40);
    });
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    if (soundEnabled) {
      initAudio();
      soundBtn.innerHTML = '<span>🔊</span> AUDIO: ON';
      soundBtn.style.color = '#38E1FF';
      soundBtn.style.borderColor = 'rgba(0,240,255,0.85)';
      playTone(554.37, 'sine', 0.25, 0.06);
    } else {
      soundBtn.innerHTML = '<span>🔇</span> AUDIO: OFF';
      soundBtn.style.color = '#CBD5E1';
      soundBtn.style.borderColor = 'rgba(255,255,255,0.18)';
    }
  }

  if (soundBtn) soundBtn.addEventListener('click', toggleSound);

  // ── Particles & Network State ─────────────────────────────────
  const PARTICLE_COUNT = prefersReduced ? 0 : 100;
  const particles = [];
  function createParticle(props = {}) {
    const angle = rand(0, Math.PI * 2);
    const speed = rand(0.3, 1.6);
    return {
      x: props.x ?? CX,
      y: props.y ?? CY,
      vx: Math.cos(angle) * speed * (props.speedMult ?? 1),
      vy: Math.sin(angle) * speed * (props.speedMult ?? 1),
      size: rand(1.2, 2.8),
      alpha: rand(0.3, 0.9),
      color: props.color ?? CYAN,
      life: 1,
      decay: rand(0.004, 0.01),
      ...props
    };
  }

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push(createParticle({ life: rand(0, 1), alpha: 0 }));
  }

  // Energy rings
  const rings = [];
  function spawnRing(color = CYAN, maxR = null, speed = 2.2) {
    rings.push({
      r: 6,
      maxR: maxR ?? Math.min(W, H) * 0.65,
      alpha: 0.75,
      color,
      speed
    });
  }

  // Network Nodes for Scene 1
  const NODE_COUNT = prefersReduced ? 0 : 26;
  const networkNodes = [];
  const networkEdges = [];

  function buildNetwork() {
    networkNodes.length = 0;
    networkEdges.length = 0;
    const radius = Math.min(W, H) * 0.32;
    // Central lock node (Seat 12A)
    networkNodes.push({ x: CX, y: CY, r: 6, alpha: 0, color: CYAN, isCenter: true });

    for (let i = 0; i < NODE_COUNT; i++) {
      const angle = (i / NODE_COUNT) * Math.PI * 2 + rand(-0.15, 0.15);
      const dist = radius * rand(0.4, 1.05);
      networkNodes.push({
        x: CX + Math.cos(angle) * dist,
        y: CY + Math.sin(angle) * dist,
        r: rand(2.5, 4.5),
        alpha: 0,
        color: i % 3 === 0 ? VIOLET : CYAN
      });
    }

    for (let i = 1; i < networkNodes.length; i++) {
      networkEdges.push({ a: 0, b: i, alpha: 0 });
      if (i < networkNodes.length - 1 && Math.random() > 0.45) {
        networkEdges.push({ a: i, b: i + 1, alpha: 0 });
      }
    }
  }
  buildNetwork();

  // Scene timing thresholds (seconds)
  const SCENE_TIMES = prefersReduced
    ? [0, 0.001, 0.002, 0.003]
    : [0, 3.2, 6.4, 9.2];

  // ── Draw Loop ────────────────────────────────────────────────
  function draw(ts) {
    if (isDone) return;
    if (!startTime) startTime = ts;
    sceneTime = (ts - startTime) / 1000;

    // Advance scenes
    if (currentScene === 0 && sceneTime >= SCENE_TIMES[1]) enterScene(1);
    if (currentScene === 1 && sceneTime >= SCENE_TIMES[2]) enterScene(2);
    if (currentScene === 2 && sceneTime >= SCENE_TIMES[3]) enterScene(3);

    ctx.clearRect(0, 0, W, H);

    // Deep space backdrop
    const fadeBg = currentScene < 3 ? 1 : lerp(1, 0.4, clamp((sceneTime - SCENE_TIMES[3]) / 1.5, 0, 1));
    ctx.fillStyle = `rgba(2, 4, 8, ${fadeBg})`;
    ctx.fillRect(0, 0, W, H);

    if (currentScene === 0) drawScene0(sceneTime);
    else if (currentScene === 1) drawScene1(sceneTime - SCENE_TIMES[1]);
    else if (currentScene === 2) drawScene2(sceneTime - SCENE_TIMES[2]);
    else if (currentScene === 3) drawScene3(sceneTime - SCENE_TIMES[3]);

    updateParticles();
    drawParticles();

    rafId = requestAnimationFrame(draw);
  }

  // ── SCENE 1: SYSTEM AWAKENING ────────────────────────────────
  function drawScene0(t) {
    const p = clamp(t / 3.2, 0, 1);

    // Draw rings
    drawRings();
    if (Math.random() < 0.04 && rings.length < 5) {
      spawnRing(Math.random() > 0.5 ? CYAN : VIOLET, Math.min(W, H) * 0.6);
    }

    // Network emergence
    const nodePhase = clamp((t - 0.4) / 2.0, 0, 1);
    networkNodes.forEach((n, idx) => {
      const delay = idx / networkNodes.length;
      n.alpha = easeOut(clamp((nodePhase - delay * 0.5) / 0.5, 0, 1));
    });
    networkEdges.forEach((e, idx) => {
      const delay = idx / networkEdges.length;
      e.alpha = clamp((nodePhase - 0.2 - delay * 0.4) / 0.4, 0, 1);
    });
    drawNetwork();

    // Central spark: starts tiny, radiates energy
    const sparkPulse = 0.5 + 0.5 * Math.sin(t * 6);
    const sparkRadius = lerp(2.5, 7, easeOut(p)) + sparkPulse * 2;
    ctx.beginPath();
    ctx.arc(CX, CY, sparkRadius, 0, Math.PI * 2);
    ctx.fillStyle = WHITE;
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = 30 + sparkPulse * 15;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Subtle ambient particles
    if (!prefersReduced && Math.random() < 0.35) {
      const deadIdx = particles.findIndex(pt => pt.life <= 0);
      if (deadIdx >= 0) {
        particles[deadIdx] = createParticle({ speedMult: 0.8 });
      }
    }
  }

  // ── SCENE 2: FAILURE ─────────────────────────────────────────
  let glitchPlayed = false;
  function drawScene1(t) {
    drawRings();
    drawNetwork(0.9);

    // Alice & Bob racing paths
    const raceProgress = easeInOut(clamp(t / 1.7, 0, 1));

    // Alice: top-left -> center
    const ax0 = CX - W * 0.36, ay0 = CY - H * 0.26;
    const ax = lerp(ax0, CX, raceProgress);
    const ay = lerp(ay0, CY, raceProgress);

    // Bob: top-right -> center
    const bx0 = CX + W * 0.36, by0 = CY - H * 0.26;
    const bx = lerp(bx0, CX, raceProgress);
    const by = lerp(by0, CY, raceProgress);

    drawTrail(ax0, ay0, ax, ay, CYAN, raceProgress);
    drawTrail(bx0, by0, bx, by, VIOLET, raceProgress);

    if (raceProgress > 0.15) {
      drawTextTag(ax0 - 15, ay0 - 18, 'ALICE [TXN-A] · SEAT 12A', CYAN, clamp((raceProgress - 0.15) / 0.2, 0, 1), 'right');
      drawTextTag(bx0 + 15, by0 - 18, 'BOB [TXN-B] · SEAT 12A', VIOLET, clamp((raceProgress - 0.15) / 0.2, 0, 1), 'left');
    }

    // Collision & Invariant violation glitch
    if (t > 1.6) {
      const glitchT = t - 1.6;
      if (!glitchPlayed) {
        glitchPlayed = true;
        overlay.classList.add('intro-glitch');
        setTimeout(() => overlay.classList.remove('intro-glitch'), 450);
        playTone(110, 'sawtooth', 0.45, 0.09);
        playTone(116, 'sawtooth', 0.45, 0.08);
      }

      // Red fracture rays radiating from collision node
      const fracPhase = clamp(glitchT / 1.1, 0, 1);
      drawFracture(fracPhase);

      // Central node turns red violation
      ctx.beginPath();
      ctx.arc(CX, CY, 9, 0, Math.PI * 2);
      ctx.fillStyle = RED;
      ctx.shadowColor = RED;
      ctx.shadowBlur = 40;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Red burst particles
      if (!prefersReduced && Math.random() < 0.65) {
        const deadIdx = particles.findIndex(pt => pt.life <= 0);
        if (deadIdx >= 0) {
          particles[deadIdx] = createParticle({ color: RED, speedMult: 2.2, decay: 0.02 });
        }
      }
    }
  }

  // ── SCENE 3: TIMELINE FRACTURE ────────────────────────────────
  let branchPhase = 0;
  function drawScene2(t) {
    // Freeze network in semi-dimmed state
    drawNetwork(0.45);

    // Parallel timeline split
    branchPhase = easeInOut(clamp(t / 1.8, 0, 1));
    drawParallelTimelines(branchPhase);

    if (t > 0.8) {
      const alpha = clamp((t - 0.8) / 0.4, 0, 1);
      drawTextTag(CX - W * 0.18, CY - H * 0.18, 'TIMELINE T-0 (FAULTY: RACE DETECTED)', RED, alpha, 'right');
      drawTextTag(CX + W * 0.08, CY + H * 0.18, 'TIMELINE T-1 (COUNTERFACTUAL: ATOMIC LOCK)', GREEN, alpha, 'left');
    }
  }

  // ── SCENE 4: TITLE REVEAL ────────────────────────────────────
  function drawScene3(t) {
    ctx.fillStyle = 'rgba(2, 4, 8, 0.15)';
    ctx.fillRect(0, 0, W, H);

    drawParallelTimelines(1.0);

    // Convergence glow toward center
    const convAlpha = clamp(t / 1.0, 0, 1);
    ctx.beginPath();
    ctx.arc(CX, CY, 55 + 15 * Math.sin(t * 2.5), 0, Math.PI * 2);
    ctx.strokeStyle = hex2rgba(CYAN, 0.25 * convAlpha);
    ctx.lineWidth = 25;
    ctx.stroke();

    if (!prefersReduced && Math.random() < 0.2) {
      const deadIdx = particles.findIndex(pt => pt.life <= 0);
      if (deadIdx >= 0) {
        particles[deadIdx] = createParticle({
          x: CX + rand(-W * 0.35, W * 0.35),
          y: CY + rand(-H * 0.35, H * 0.35),
          speedMult: 0.4,
          color: Math.random() > 0.5 ? CYAN : VIOLET
        });
      }
    }
  }

  // ── Subsystem Renderers ───────────────────────────────────────
  function drawRings() {
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      rg.r += rg.speed;
      rg.alpha = Math.max(0, rg.alpha - 0.009);
      if (rg.alpha <= 0 || rg.r >= rg.maxR) {
        rings.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(CX, CY, rg.r, 0, Math.PI * 2);
      ctx.strokeStyle = hex2rgba(rg.color, rg.alpha);
      ctx.lineWidth = 1.2;
      ctx.shadowColor = rg.color;
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function drawNetwork(alphaMult = 1.0) {
    // Edges
    networkEdges.forEach(e => {
      const a = networkNodes[e.a];
      const b = networkNodes[e.b];
      if (!a || !b) return;
      const alpha = e.alpha * alphaMult * 0.45;
      if (alpha <= 0) return;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = hex2rgba(CYAN, alpha);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // Nodes
    networkNodes.forEach(n => {
      const alpha = n.alpha * alphaMult;
      if (alpha <= 0) return;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = hex2rgba(n.color, alpha);
      ctx.shadowColor = n.color;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawTrail(x0, y0, x1, y1, color, progress) {
    if (progress <= 0) return;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = hex2rgba(color, progress * 0.65);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Leading spark
    ctx.beginPath();
    ctx.arc(x1, y1, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function drawTextTag(x, y, text, color, alpha, align = 'center') {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 11px JetBrains Mono, monospace';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillText(text, x, y);
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  function drawFracture(phase) {
    if (phase <= 0) return;
    const rays = 14;
    const maxLen = Math.min(W, H) * 0.48 * phase;
    ctx.save();
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + Math.PI / 10;
      const len = maxLen * (0.6 + 0.4 * Math.sin(i * 3.7));
      const endX = CX + Math.cos(angle) * len;
      const endY = CY + Math.sin(angle) * len;
      const alpha = (1 - phase) * 0.85;

      ctx.beginPath();
      ctx.moveTo(CX, CY);
      ctx.lineTo(endX, endY);
      const grad = ctx.createLinearGradient(CX, CY, endX, endY);
      grad.addColorStop(0, hex2rgba(RED, alpha));
      grad.addColorStop(1, hex2rgba(RED, 0));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParallelTimelines(prog) {
    if (prog <= 0) return;
    const forkX = CX - W * 0.08;
    const forkY = CY;

    // Common root trunk
    ctx.beginPath();
    ctx.moveTo(CX - W * 0.35, CY);
    ctx.lineTo(forkX, forkY);
    ctx.strokeStyle = hex2rgba(CYAN, 0.7);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Fork origin point
    ctx.beginPath();
    ctx.arc(forkX, forkY, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = WHITE;
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    // T-0 Branch (Faulty, red dashed)
    const t0TargetX = CX + W * 0.28;
    const t0TargetY = CY - H * 0.18;
    const t0CurX = lerp(forkX, t0TargetX, prog);
    const t0CurY = lerp(forkY, t0TargetY, prog);

    ctx.beginPath();
    ctx.moveTo(forkX, forkY);
    ctx.quadraticCurveTo(forkX + (t0TargetX - forkX) * 0.4, forkY, t0CurX, t0CurY);
    ctx.strokeStyle = hex2rgba(RED, 0.85);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // T-1 Branch (Corrected counterfactual, cyan/emerald solid)
    const t1TargetX = CX + W * 0.28;
    const t1TargetY = CY + H * 0.18;
    const t1CurX = lerp(forkX, t1TargetX, prog);
    const t1CurY = lerp(forkY, t1TargetY, prog);

    ctx.beginPath();
    ctx.moveTo(forkX, forkY);
    ctx.quadraticCurveTo(forkX + (t1TargetX - forkX) * 0.4, forkY, t1CurX, t1CurY);
    ctx.strokeStyle = hex2rgba(CYAN, 0.95);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (prog >= 0.95) {
      // Terminal markers
      ctx.beginPath();
      ctx.arc(t0TargetX, t0TargetY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = RED;
      ctx.shadowColor = RED;
      ctx.shadowBlur = 16;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(t1TargetX, t1TargetY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = GREEN;
      ctx.shadowColor = GREEN;
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function updateParticles() {
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      p.alpha = Math.max(0, p.life);
    });
  }

  function drawParticles() {
    particles.forEach(p => {
      if (p.life <= 0) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = hex2rgba(p.color, p.alpha * 0.75);
      ctx.fill();
    });
  }

  // ── Scene Transitions ────────────────────────────────────────
  function showElem(el, delay = 0) {
    if (!el) return;
    setTimeout(() => el.classList.add('visible'), delay);
  }
  function hideElem(el) {
    if (!el) return;
    el.classList.remove('visible');
  }

  function enterScene(sceneIdx) {
    currentScene = sceneIdx;
    hideElem(elLabel);
    hideElem(elStatus);
    hideElem(elViolation);
    hideElem(elCounterfact);

    if (sceneIdx === 0) {
      // Scene 1: System Awakening
      playChord([220, 329.63, 440], 'sine', 1.6, 0.025);
    } else if (sceneIdx === 1) {
      // Scene 2: Failure / Race Condition
      playTone(280, 'sine', 0.25, 0.05);
      setTimeout(() => playTone(246.94, 'triangle', 0.35, 0.04), 180);
      if (elLabel) elLabel.textContent = 'CONCURRENT ACCESS ANOMALY';
      showElem(elLabel, 200);

      if (elStatus) elStatus.textContent = 'RACING REQUESTS: ALICE & BOB TARGET SEAT 12A (TIME-OF-CHECK VS TIME-OF-USE)';
      showElem(elStatus, 600);

      setTimeout(() => {
        playTone(185, 'sawtooth', 0.4, 0.035, 0.02);
        if (elViolation) elViolation.textContent = 'INVARIANT VIOLATION DETECTED: SINGLE_TICKET_HOLD_INVARIANT FAILED';
        showElem(elViolation, 0);
      }, 1700);
    } else if (sceneIdx === 2) {
      // Scene 3: Timeline Fracture
      playChord([392, 493.88, 587.33, 783.99], 'sine', 1.2, 0.035);

      if (elLabel) elLabel.textContent = 'TIMELINE FRACTURE';
      showElem(elLabel, 200);

      setTimeout(() => {
        if (elCounterfact) elCounterfact.textContent = 'COUNTERFACTUAL TIMELINE AVAILABLE — FORK POINT AT EVT-001';
        showElem(elCounterfact, 0);
      }, 650);
    } else if (sceneIdx === 3) {
      // Scene 4: Title Reveal - Dreamland Celestial Chord
      playChord([220, 277.18, 329.63, 440, 554.37, 659.25], 'sine', 2.2, 0.03);

      setTimeout(() => {
        if (titleBlock) titleBlock.classList.add('visible');
      }, 300);
    }
  }

  // ── Transition Out to Application ────────────────────────────
  function exitIntro() {
    if (isDone) return;
    isDone = true;
    cancelAnimationFrame(rafId);
    playTone(880, 'sine', 0.12, 0.06);

    overlay.classList.add('intro-exit');

    setTimeout(() => {
      overlay.classList.add('intro-hidden');
      const appEl = document.getElementById('app');
      if (appEl) {
        appEl.style.visibility = 'visible';
        appEl.style.opacity = '1';
      }
      if (replayBtn) replayBtn.style.display = 'inline-flex';
      window.dispatchEvent(new CustomEvent('paradox:intro-done'));
    }, 850);
  }

  function replayIntro() {
    isDone = false;
    currentScene = 0;
    sceneTime = 0;
    startTime = null;
    glitchPlayed = false;
    rings.length = 0;
    buildNetwork();
    particles.forEach(p => { p.life = 0; });

    hideElem(elLabel);
    hideElem(elStatus);
    hideElem(elViolation);
    hideElem(elCounterfact);
    if (titleBlock) titleBlock.classList.remove('visible');

    overlay.classList.remove('intro-hidden', 'intro-exit');
    const appEl = document.getElementById('app');
    if (appEl) {
      appEl.style.visibility = 'hidden';
      appEl.style.opacity = '0';
    }

    if (elLabel) elLabel.textContent = 'SYSTEM INITIALIZING';
    showElem(elLabel, 500);

    if (elStatus) elStatus.textContent = 'PARADOX EXPRESS #101 · DISTRIBUTED RESERVATION BUS BOOTING';
    showElem(elStatus, 1000);

    spawnRing(CYAN, Math.min(W, H) * 0.45);
    rafId = requestAnimationFrame(draw);
  }

  // Button actions
  if (skipBtn) {
    skipBtn.addEventListener('click', () => {
      // Immediately and smoothly transition into application
      exitIntro();
    });
  }

  if (enterBtn) {
    enterBtn.addEventListener('click', () => {
      exitIntro();
    });
  }

  if (replayBtn) {
    replayBtn.addEventListener('click', replayIntro);
  }

  if (headerReplayBtn) {
    headerReplayBtn.addEventListener('click', replayIntro);
  }

  // Keyboard shortcut: Escape or Space to skip/enter
  window.addEventListener('keydown', (e) => {
    if (overlay && !overlay.classList.contains('intro-hidden')) {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        exitIntro();
      }
    }
  });

  // ── Initial Boot ─────────────────────────────────────────────
  const appEl = document.getElementById('app');
  if (appEl) {
    appEl.style.visibility = 'hidden';
    appEl.style.opacity = '0';
    appEl.style.transition = 'opacity 0.6s ease';
  }

  if (prefersReduced) {
    // If reduced motion is requested, immediately present the entry card
    if (titleBlock) titleBlock.classList.add('visible');
    currentScene = 3;
  } else {
    // Scene 1 initial prompt
    if (elLabel) elLabel.textContent = 'SYSTEM INITIALIZING';
    showElem(elLabel, 500);

    if (elStatus) elStatus.textContent = 'PARADOX EXPRESS #101 · DISTRIBUTED RESERVATION BUS BOOTING';
    showElem(elStatus, 1100);

    spawnRing(CYAN, Math.min(W, H) * 0.4);
    setTimeout(() => spawnRing(VIOLET, Math.min(W, H) * 0.55), 700);
  }

  rafId = requestAnimationFrame(draw);
})();
