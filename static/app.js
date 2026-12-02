/**
 * PROJECT PARADOX — Counterfactual Debugging Laboratory
 * Frontend Client v2.0
 *
 * Architecture:
 *  - State object is the single source of truth
 *  - All data comes from the Python backend APIs (no invented results)
 *  - Visual subsystems: Stage, DAG, AlgoPanel, Investigator, Comparison, Timeline
 *  - Playback engine: play/pause/step-forward/step-backward/speed
 *  - Presentation mode: guided 16-step walkthrough via /api/presentation
 */

(function () {
  'use strict';

  /* ══════════════════════════════════════════════════════════════
     STATE
  ═══════════════════════════════════════════════════════════════ */
  const state = {
    mode: 'faulty',
    branchId: 'T-0',
    passenger1: 'Alice',
    passenger2: 'Bob',
    events: [],
    revealedCount: 0,
    graph: { nodes: [], edges: [] },
    violations: [],
    finalState: null,
    selectedEventId: null,
    isPlaying: false,
    playIntervalId: null,
    playSpeed: 1,                // multiplier
    activeAlgo: 'bfs',
    presMode: false,
    presSteps: [],
    presIndex: 0,
    // DSA step-by-step playback
    bfsSteps: [],
    dfsSteps: [],
    topoSteps: [],
    heapData: [],
    algoStepIndex: 0,
    algoAutoId: null,
    algoTraversedEdges: new Set(),
    // Investigation
    invPhase: 0,
    invTotal: 0,
    invRunning: false
  };

  /* ══════════════════════════════════════════════════════════════
     DOM REFS
  ═══════════════════════════════════════════════════════════════ */
  const $ = id => document.getElementById(id);
  const $$ = sel => document.querySelectorAll(sel);

  const dom = {
    // Header
    chipBranchText: $('chip-branch-text'),
    branchDot: $('branch-dot'),
    chipTime: $('chip-time'),
    chipInvText: $('chip-inv-text'),

    // Mode buttons
    btnModeLab: $('btn-mode-lab'),
    btnModePresent: $('btn-mode-present'),

    // Presentation
    presBar: $('presentation-bar'),
    presStepNum: $('pres-step-num'),
    presTitle: $('pres-title'),
    presDesc: $('pres-desc'),
    presPrev: $('pres-prev'),
    presNext: $('pres-next'),
    presExit: $('pres-exit'),

    // Controls
    tlBadge: $('tl-badge'),
    tlMode: $('tl-mode'),
    ctrlRewind: $('ctrl-rewind'),
    ctrlPrev: $('ctrl-prev'),
    ctrlPlay: $('ctrl-play'),
    ctrlNext: $('ctrl-next'),
    ctrlEnd: $('ctrl-end'),
    speedSlider: $('speed-slider'),
    speedVal: $('speed-val'),
    progressFill: $('progress-fill'),
    progressLabel: $('progress-label'),
    btnT0: $('btn-t0'),
    btnT1: $('btn-t1'),
    btnFork: $('btn-fork'),

    // Passenger controls
    inputPassenger1: $('input-passenger-1'),
    inputPassenger2: $('input-passenger-2'),
    btnApplyPassengers: $('btn-apply-passengers'),
    nameAlice: $('name-alice'),
    avatarAlice: $('avatar-alice'),
    nameBob: $('name-bob'),
    avatarBob: $('avatar-bob'),
    ticketAliceId: $('ticket-alice-id'),
    ticketBobId: $('ticket-bob-id'),

    // Event log
    eventLog: $('event-log'),

    // Stage
    seatStateLabel: $('seat-state'),
    seatBody: $('seat-body'),
    seatRing: $('seat-ring'),
    seatLockBadge: $('seat-lock-badge'),
    lockIconText: $('lock-icon-text'),
    aliceStatus: $('alice-status'),
    bobStatus: $('bob-status'),
    aliceTicket: $('alice-ticket'),
    bobTicket: $('bob-ticket'),
    particlesCanvas: $('particles-canvas'),
    outcomeOverlay: $('outcome-overlay'),
    outcomeIcon: $('outcome-icon'),
    outcomeHeadline: $('outcome-headline'),
    outcomeDetail: $('outcome-detail'),
    spotlightId: $('spotlight-id'),
    spotlightAction: $('spotlight-action'),
    spotlightDetail: $('spotlight-detail'),

    // DAG
    dagSvg: $('dag-svg'),
    algoTabs: $$('.algo-tab'),
    btnRunAlgo: $('btn-run-algo'),
    algoOutputTitle: $('algo-output-title'),
    algoOutputBody: $('algo-output-body'),

    // Comparison
    diEvents: $('di-events'),
    diDetail: $('di-detail'),

    // Investigator
    invPipeline: $$('.inv-phase'),
    termBody: $('term-body'),
    btnInvStart: $('btn-inv-start'),
    btnInvStep: $('btn-inv-step'),
    btnInvAuto: $('btn-inv-auto'),
    evidenceCard: $('evidence-card'),
    evPhaseTitle: $('ev-phase-title'),
    evEvidence: $('ev-evidence'),
    evConclusion: $('ev-conclusion'),

    // Toast
    errorToast: $('error-toast'),
    toastMsg: $('toast-msg'),
    toastClose: $('toast-close'),

    // Shortcuts modal
    btnShortcuts: $('btn-shortcuts'),
    shortcutsModal: $('shortcuts-modal'),
    shortcutsClose: $('shortcuts-close')
  };

  /* ══════════════════════════════════════════════════════════════
     API LAYER
  ═══════════════════════════════════════════════════════════════ */
  async function api(method, path, body = null) {
    try {
      const opts = {
        method,
        headers: { 'Content-Type': 'application/json' }
      };
      if (body !== null) opts.body = JSON.stringify(body);
      const res = await fetch(path, opts);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      showError(`API Error [${path}]: ${err.message}`);
      return null;
    }
  }
  const GET = path => api('GET', path);
  const POST = (path, b) => api('POST', path, b || {});

  /* ══════════════════════════════════════════════════════════════
     ERROR TOAST
  ═══════════════════════════════════════════════════════════════ */
  let toastTimer = null;
  function showError(msg) {
    dom.toastMsg.textContent = msg;
    dom.errorToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.errorToast.classList.add('hidden'), 5000);
  }
  dom.toastClose.addEventListener('click', () => dom.errorToast.classList.add('hidden'));

  /* ══════════════════════════════════════════════════════════════
     SPEED
  ═══════════════════════════════════════════════════════════════ */
  const SPEEDS = [2000, 1200, 700, 400, 180]; // ms per step for speeds 1-5
  dom.speedSlider.addEventListener('input', () => {
    const v = +dom.speedSlider.value;
    state.playSpeed = v;
    dom.speedVal.textContent = `${v}×`;
    if (state.isPlaying) restartPlayback();
  });

  /* ══════════════════════════════════════════════════════════════
     INITIALISATION
  ═══════════════════════════════════════════════════════════════ */
  async function init() {
    setupEventListeners();
    await loadAndReset('faulty');
    await refreshComparison();
    loadPresentationSteps();
  }

  function setupEventListeners() {
    // Playback controls
    dom.ctrlRewind.addEventListener('click', () => doReset());
    dom.ctrlPrev.addEventListener('click', () => doStepPrev());
    dom.ctrlPlay.addEventListener('click', () => togglePlay());
    dom.ctrlNext.addEventListener('click', () => doStepNext());
    dom.ctrlEnd.addEventListener('click', () => jumpToEnd());

    // Branch switch
    dom.btnT0.addEventListener('click', () => switchBranch('T-0'));
    dom.btnT1.addEventListener('click', () => switchBranch('T-1'));
    dom.btnFork.addEventListener('click', () => doFork());

    // Algo tabs — clicking a tab selects it and immediately executes traversal
    dom.algoTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        dom.algoTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        state.activeAlgo = tab.dataset.algo;
        runAlgorithm();
      });
    });
    dom.btnRunAlgo.addEventListener('click', () => runAlgorithm());

    // Passenger configuration apply button
    if (dom.btnApplyPassengers) {
      dom.btnApplyPassengers.addEventListener('click', async () => {
        const p1 = (dom.inputPassenger1 && dom.inputPassenger1.value.trim()) || 'Alice';
        const p2 = (dom.inputPassenger2 && dom.inputPassenger2.value.trim()) || 'Bob';
        await loadAndReset(state.mode, p1, p2);
      });
    }

    // Investigator
    dom.btnInvStart.addEventListener('click', () => startInvestigation());
    dom.btnInvStep.addEventListener('click', () => stepInvestigation());
    dom.btnInvAuto.addEventListener('click', () => autoRunInvestigation());

    // Presentation mode
    dom.btnModeLab.addEventListener('click', () => exitPresentationMode());
    dom.btnModePresent.addEventListener('click', () => enterPresentationMode());
    dom.presPrev.addEventListener('click', () => presStep(-1));
    dom.presNext.addEventListener('click', () => presStep(+1));
    dom.presExit.addEventListener('click', () => exitPresentationMode());

    // Outcome overlay dismiss
    dom.outcomeOverlay.addEventListener('click', e => {
      if (e.target === dom.outcomeOverlay || e.target.classList.contains('outcome-dismiss')) {
        dom.outcomeOverlay.classList.add('hidden');
      }
    });

    // Shortcuts modal listeners
    if (dom.btnShortcuts && dom.shortcutsModal) {
      dom.btnShortcuts.addEventListener('click', () => {
        dom.shortcutsModal.classList.remove('hidden');
      });
    }
    if (dom.shortcutsClose && dom.shortcutsModal) {
      dom.shortcutsClose.addEventListener('click', () => {
        dom.shortcutsModal.classList.add('hidden');
      });
    }
    if (dom.shortcutsModal) {
      dom.shortcutsModal.addEventListener('click', e => {
        if (e.target === dom.shortcutsModal) {
          dom.shortcutsModal.classList.add('hidden');
        }
      });
    }

    // Global laboratory keyboard shortcuts (active after entering the lab)
    window.addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const intro = document.getElementById('intro-overlay');
      if (intro && !intro.classList.contains('intro-hidden')) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        doStepNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        doStepPrev();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        doReset();
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        if (dom.btnInvStep && !dom.btnInvStep.disabled) {
          stepInvestigation();
        } else {
          startInvestigation();
        }
      } else if (e.key === '1') {
        e.preventDefault();
        switchBranch('T-0');
      } else if (e.key === '2') {
        e.preventDefault();
        switchBranch('T-1');
      } else if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        if (dom.shortcutsModal) dom.shortcutsModal.classList.toggle('hidden');
      } else if (e.key === 'Escape') {
        if (dom.shortcutsModal && !dom.shortcutsModal.classList.contains('hidden')) {
          dom.shortcutsModal.classList.add('hidden');
        } else {
          if (dom.outcomeOverlay) dom.outcomeOverlay.classList.add('hidden');
          if (dom.errorToast) dom.errorToast.classList.add('hidden');
        }
      }
    });
  }

  /* ══════════════════════════════════════════════════════════════
     SIMULATION CONTROL
  ═══════════════════════════════════════════════════════════════ */
  function updatePassengerUI(p1, p2) {
    if (dom.nameAlice) dom.nameAlice.textContent = p1;
    if (dom.avatarAlice) dom.avatarAlice.textContent = (p1[0] || 'A').toUpperCase();
    if (dom.nameBob) dom.nameBob.textContent = p2;
    if (dom.avatarBob) dom.avatarBob.textContent = (p2[0] || 'B').toUpperCase();
    if (dom.ticketAliceId) dom.ticketAliceId.textContent = `TKT-${p1.toUpperCase().replace(/[^A-Z0-9]/g, '')}-12A`;
    if (dom.ticketBobId) dom.ticketBobId.textContent = `TKT-${p2.toUpperCase().replace(/[^A-Z0-9]/g, '')}-12A`;
  }

  async function loadAndReset(mode, p1 = null, p2 = null) {
    stopPlayback();
    const pass1 = p1 || state.passenger1 || (dom.inputPassenger1 && dom.inputPassenger1.value.trim()) || 'Alice';
    const pass2 = p2 || state.passenger2 || (dom.inputPassenger2 && dom.inputPassenger2.value.trim()) || 'Bob';
    state.passenger1 = pass1;
    state.passenger2 = pass2;
    updatePassengerUI(pass1, pass2);

    const data = await POST('/api/reset', { mode, passenger_1: pass1, passenger_2: pass2 });
    if (!data) return;

    // Load full data
    const simData = await POST('/api/simulate', { mode, passenger_1: pass1, passenger_2: pass2 });
    if (!simData || !simData.simulation) return;

    state.mode = mode;
    state.branchId = simData.active_branch_id;
    state.events = simData.simulation.events || [];
    state.graph = simData.simulation.graph || { nodes: [], edges: [] };
    state.violations = simData.simulation.violations || [];
    state.finalState = simData.simulation.final_state || null;
    state.revealedCount = 0;
    state.selectedEventId = null;

    updateHeaderBadges();
    updateProgress();
    renderEventLog();
    renderDAG([]);
    resetStage();
    dom.outcomeOverlay.classList.add('hidden');

    // Reset investigation
    resetInvestigationUI();
  }

  async function doReset() {
    await loadAndReset(state.mode);
  }

  async function doStepNext() {
    if (state.revealedCount >= state.events.length) return;
    const data = await POST('/api/step');
    if (!data) return;
    applyStepResult(data);
  }

  async function doStepPrev() {
    if (state.revealedCount <= 0) return;
    const data = await POST('/api/step/prev');
    if (!data) return;
    state.revealedCount = data.step_index;
    dom.outcomeOverlay.classList.add('hidden');
    updateProgress();
    renderEventLog();
    renderDAG([]);
    updateStage(data.current_event);
    if (data.current_event) updateSpotlight(data.current_event);
  }

  function applyStepResult(data) {
    state.revealedCount = data.step_index;
    updateProgress();
    renderEventLog();

    const evt = data.current_event;
    if (evt) {
      updateStage(evt);
      updateSpotlight(evt);
      fireParticle(evt);
    }

    if (data.is_finished) {
      state.violations = data.violations || state.violations;
      state.finalState = data.final_state || state.finalState;
      stopPlayback();
      setTimeout(() => showOutcome(), 600);
    }
    renderDAG([], evt ? evt.id : null);
  }

  async function jumpToEnd() {
    stopPlayback();
    // Drain all steps
    while (state.revealedCount < state.events.length) {
      const data = await POST('/api/step');
      if (!data) break;
      state.revealedCount = data.step_index;
      if (data.is_finished) {
        state.violations = data.violations || state.violations;
        state.finalState = data.final_state || state.finalState;
        break;
      }
    }
    updateProgress();
    renderEventLog();
    renderDAG([]);
    showOutcome();
  }

  /* ── Playback ────────────────────────────────────────────────── */
  function togglePlay() {
    if (state.isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  }

  function startPlayback() {
    if (state.revealedCount >= state.events.length) {
      doReset().then(() => schedulePlayTick());
      return;
    }
    state.isPlaying = true;
    dom.ctrlPlay.textContent = '⏸';
    dom.ctrlPlay.classList.add('paused');
    schedulePlayTick();
  }

  function schedulePlayTick() {
    const delay = SPEEDS[state.playSpeed - 1] || 800;
    state.playIntervalId = setTimeout(async () => {
      if (!state.isPlaying) return;
      await doStepNext();
      if (state.revealedCount < state.events.length) {
        schedulePlayTick();
      } else {
        stopPlayback();
      }
    }, delay);
  }

  function stopPlayback() {
    state.isPlaying = false;
    clearTimeout(state.playIntervalId);
    dom.ctrlPlay.textContent = '▶';
    dom.ctrlPlay.classList.remove('paused');
  }

  function restartPlayback() {
    stopPlayback();
    startPlayback();
  }

  /* ── Branch & Fork ───────────────────────────────────────────── */
  async function switchBranch(branchId) {
    const mode = branchId === 'T-1' ? 'corrected' : 'faulty';
    dom.btnT0.classList.toggle('active', branchId === 'T-0');
    dom.btnT1.classList.toggle('active', branchId === 'T-1');
    await loadAndReset(mode);
    await refreshComparison();
  }

  async function doFork() {
    const currentStep = state.revealedCount;
    const data = await POST('/api/fork', {
      fork_step: currentStep,
      target_branch: 'T-1',
      description: `Forked at step ${currentStep}: inject atomic mutex`
    });
    if (!data || !data.success) return;

    termLog(`⑂ FORKED from step ${currentStep} into Branch T-1`, 'header-line');
    termLog(`  Fork event: ${data.fork_event ? data.fork_event.id : 'root'}`, 'dim');
    termLog(`  New branch: ${data.new_branch_id} — Atomic Mutex Remediation`, 'success-line');

    // Load corrected branch
    state.mode = 'corrected';
    state.branchId = data.new_branch_id;
    state.events = data.simulation.events || [];
    state.graph = data.simulation.graph || { nodes: [], edges: [] };
    state.violations = data.simulation.violations || [];
    state.finalState = data.simulation.final_state || null;
    state.revealedCount = 0;
    state.selectedEventId = null;

    dom.btnT0.classList.remove('active');
    dom.btnT1.classList.add('active');
    updateHeaderBadges();
    updateProgress();
    renderEventLog();
    renderDAG([]);
    resetStage();
    dom.outcomeOverlay.classList.add('hidden');
  }

  /* ══════════════════════════════════════════════════════════════
     STAGE
  ═══════════════════════════════════════════════════════════════ */
  function resetStage() {
    dom.aliceStatus.textContent = 'Standby';
    dom.bobStatus.textContent = 'Standby';
    dom.aliceTicket.classList.add('hidden');
    dom.bobTicket.classList.add('hidden');
    setSeatState('AVAILABLE', 'available');
    dom.seatLockBadge.style.display = 'none';
    dom.lockIconText.textContent = '🔓';
    dom.spotlightId.textContent = '—';
    dom.spotlightAction.textContent = 'Waiting…';
    dom.spotlightDetail.textContent = '';
    clearServiceHighlights();
  }

  function setSeatState(label, mode) {
    dom.seatStateLabel.textContent = label;
    dom.seatRing.className = 'seat-glow-ring';
    dom.seatBody.classList.remove('state-available', 'state-contended', 'state-violation', 'state-locked');
    dom.seatBody.style.borderColor = '';
    switch (mode) {
      case 'available':
        dom.seatStateLabel.style.color = 'var(--mint-teal, #10B981)';
        dom.seatRing.classList.add('seat-ring-available');
        dom.seatBody.classList.add('state-available');
        break;
      case 'contended':
        dom.seatStateLabel.style.color = 'var(--aurora-pink, #FB7185)';
        dom.seatRing.classList.add('seat-ring-danger');
        dom.seatBody.classList.add('state-contended');
        break;
      case 'danger':
        dom.seatStateLabel.style.color = 'var(--aurora-pink, #FB7185)';
        dom.seatRing.classList.add('seat-ring-danger');
        dom.seatBody.classList.add('state-violation');
        dom.seatBody.style.borderColor = 'var(--aurora-pink, #FB7185)';
        break;
      case 'locked':
        dom.seatStateLabel.style.color = 'var(--soft-lavender, #C4B5FD)';
        dom.seatRing.classList.add('seat-ring-locked');
        dom.seatBody.classList.add('state-locked');
        break;
      case 'safe':
        dom.seatStateLabel.style.color = 'var(--luminous-cyan, #00F0FF)';
        dom.seatRing.classList.add('seat-ring-safe');
        dom.seatBody.classList.add('state-available');
        dom.seatBody.style.borderColor = 'var(--luminous-cyan, #00F0FF)';
        break;
    }
  }

  const SVC_MAP = {
    'Inventory DB': 'svc-db',
    'Lock Manager': 'svc-lock',
    'API Gateway': 'svc-api',
    'Payment Gateway': 'svc-pay',
    'Reservation Service': 'svc-res',
    'Invariant Verifier': 'svc-watch'
  };

  function clearServiceHighlights() {
    Object.values(SVC_MAP).forEach(id => {
      const el = document.getElementById(id);
      if (el) el.className = 'svc-node';
    });
  }

  function highlightService(serviceName, isError = false) {
    clearServiceHighlights();
    const id = SVC_MAP[serviceName];
    if (!id) return;
    const el = document.getElementById(id);
    if (el) {
      el.className = 'svc-node ' + (isError ? 'svc-error' : (serviceName === 'Lock Manager' ? 'svc-lock' : 'svc-active'));
    }
  }

  function updateStage(evt) {
    if (!evt) return;
    const isError = evt.status === 'VIOLATION' || evt.status === 'FAILED';
    const isHazard = evt.status === 'RACE_HAZARD';
    const p1 = state.passenger1 || 'Alice';
    const p2 = state.passenger2 || 'Bob';

    highlightService(evt.service, isError || isHazard);

    // Actor status
    if (evt.actor.includes(p1) || evt.actor.startsWith('Alice')) dom.aliceStatus.textContent = evt.action.replace(/_/g, ' ');
    if (evt.actor.includes(p2) || evt.actor.startsWith('Bob')) dom.bobStatus.textContent = evt.action.replace(/_/g, ' ');

    // Service-specific stage logic
    switch (evt.action) {
      case 'SYSTEM_INIT':
        setSeatState('AVAILABLE', 'available');
        break;

      case 'ACQUIRE_ATOMIC_LOCK':
        if (evt.status === 'SUCCESS') {
          setSeatState('LOCKED', 'locked');
          dom.seatLockBadge.style.display = 'block';
          dom.lockIconText.textContent = '🔒';
        }
        break;

      case 'RELEASE_ATOMIC_LOCK':
        dom.seatLockBadge.style.display = 'none';
        dom.lockIconText.textContent = '🔓';
        break;

      case 'CHECK_SEAT_AVAILABILITY':
        if (evt.status === 'RACE_HAZARD') {
          setSeatState('CONTENDED', 'contended');
          dom.bobStatus.textContent = '⚠ Unsynchronised read!';
        }
        if (evt.status === 'FAILED') {
          setSeatState('SOLD OUT', 'danger');
          dom.bobStatus.textContent = 'Seat sold out';
        }
        break;

      case 'COMMIT_RESERVATION':
        if (evt.status === 'SUCCESS' && (evt.actor.includes(p1) || evt.actor.startsWith('Alice'))) {
          setSeatState('BOOKED', 'safe');
          dom.aliceTicket.classList.remove('hidden');
          dom.aliceTicket.className = 'actor-ticket ticket-ok';
          if (dom.ticketAliceId) dom.ticketAliceId.textContent = (evt.metadata && evt.metadata.ticket_id) || `TKT-${p1.toUpperCase()}-12A`;
        }
        if (evt.status === 'VIOLATION') {
          setSeatState('DOUBLE BOOKED!', 'danger');
          dom.bobTicket.classList.remove('hidden');
          dom.bobTicket.className = 'actor-ticket ticket-bad';
          if (dom.ticketBobId) dom.ticketBobId.textContent = (evt.metadata && evt.metadata.ticket_id) || `TKT-${p2.toUpperCase()}-12A`;
        }
        break;

      case 'NOTIFY_UNAVAILABLE':
        dom.bobTicket.classList.remove('hidden');
        dom.bobTicket.className = 'actor-ticket';
        if (dom.ticketBobId) dom.ticketBobId.textContent = 'NOT CHARGED';
        dom.bobStatus.textContent = 'Gracefully rejected';
        break;

      case 'ASSERT_SEAT_INVARIANTS':
        if (evt.status === 'SUCCESS') setSeatState('VERIFIED', 'safe');
        break;
    }
  }

  function updateSpotlight(evt) {
    dom.spotlightId.textContent = evt.id;
    dom.spotlightAction.textContent = evt.action.replace(/_/g, ' ');
    const detail = evt.status + ' · ' + evt.actor + ' · ' + evt.service + ' · T+' + evt.timestamp + 'ms';
    dom.spotlightDetail.textContent = detail;
    dom.chipTime.textContent = evt.timestamp + 'ms';
  }

  /* ── Outcome Overlay ──────────────────────────────────────────── */
  function showOutcome() {
    const isViolation = state.violations && state.violations.length > 0;
    const p1 = state.passenger1 || 'Alice';
    const p2 = state.passenger2 || 'Bob';

    dom.outcomeIcon.textContent = isViolation ? '💥' : '✅';
    dom.outcomeHeadline.textContent = isViolation ? 'DOUBLE BOOKING DETECTED' : 'INVARIANTS VERIFIED SOUND';
    dom.outcomeHeadline.className = 'outcome-headline ' + (isViolation ? 'danger' : 'success');
    dom.outcomeDetail.textContent = isViolation
      ? `SINGLE_TICKET_HOLD_INVARIANT violated. Seat 12A allocated to both ${p1} and ${p2} simultaneously. $150 charged for 1 seat.`
      : `Atomic mutex correctly serialised access. Seat 12A booked by ${p1}. ${p2} gracefully rejected. Zero violations.`;

    // Add dismiss button if not present
    if (!dom.outcomeOverlay.querySelector('.outcome-dismiss')) {
      const btn = document.createElement('button');
      btn.className = 'outcome-dismiss';
      btn.textContent = 'DISMISS';
      dom.outcomeOverlay.querySelector('.outcome-content').appendChild(btn);
    }

    dom.outcomeOverlay.classList.remove('hidden');
  }

  /* ── Directional Request Particles ────────────────────────────── */
  function fireParticle(evt) {
    const canvas = dom.particlesCanvas;
    if (!canvas) return;
    const isViolation = evt.status === 'VIOLATION';
    const isHazard = evt.status === 'RACE_HAZARD';
    const count = isViolation ? 8 : (isHazard ? 5 : 3);
    const colorMap = {
      'SUCCESS': 'var(--c-cyan)',
      'RACE_HAZARD': 'var(--c-amber)',
      'VIOLATION': 'var(--c-red)',
      'FAILED': 'var(--c-red)',
      'PENDING': 'var(--c-violet)'
    };
    const color = colorMap[evt.status] || 'var(--c-cyan)';
    const w = canvas.clientWidth || 500;
    const h = canvas.clientHeight || 120;
    const p1 = state.passenger1 || 'Alice';
    const p2 = state.passenger2 || 'Bob';

    const isActorP1 = evt.actor.includes(p1) || evt.actor.startsWith('Alice');
    const isActorP2 = evt.actor.includes(p2) || evt.actor.startsWith('Bob');

    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'particle';

      let x0, dx;
      if (isActorP1) {
        // Emit from Customer 1 pod (left) heading to Seat 12A (center)
        x0 = 40 + Math.random() * 20;
        dx = (w / 2 - x0) + (Math.random() - 0.5) * 30;
      } else if (isActorP2) {
        // Emit from Customer 2 pod (right) heading to Seat 12A (center)
        x0 = w - 40 - Math.random() * 20;
        dx = (w / 2 - x0) + (Math.random() - 0.5) * 30;
      } else {
        // Center ripple
        x0 = w / 2 + (Math.random() - 0.5) * 40;
        dx = (Math.random() - 0.5) * 60;
      }

      const y0 = h / 2 + (Math.random() - 0.5) * 20;
      const dy = (Math.random() - 0.5) * 35;

      p.style.cssText = `
        left: ${x0}px; top: ${y0}px;
        background: ${color}; box-shadow: 0 0 8px ${color};
        --x0: 0; --y0: 0; --x1: ${dx}px; --y1: ${dy}px;
        --dur: ${0.6 + Math.random() * 0.3}s;
      `;
      canvas.appendChild(p);
      setTimeout(() => p.remove(), 1100);
    }
  }

  /* ══════════════════════════════════════════════════════════════
     HEADER & PROGRESS
  ═══════════════════════════════════════════════════════════════ */
  function updateHeaderBadges() {
    const isFaulty = state.mode === 'faulty';
    const branchLabel = isFaulty ? 'T-0 · FAULTY' : 'T-1 · CORRECTED';
    dom.chipBranchText.textContent = branchLabel;
    dom.branchDot.style.background = isFaulty ? 'var(--c-red)' : 'var(--c-green)';
    dom.chipInvText.textContent = isFaulty ? 'INVARIANT VIOLATION' : 'INVARIANTS SOUND';
    document.getElementById('chip-invariant').style.borderColor = isFaulty ? 'rgba(255,51,102,0.3)' : 'rgba(0,229,163,0.3)';

    dom.tlBadge.textContent = `TIMELINE ${state.branchId}`;
    dom.tlBadge.style.color = isFaulty ? 'var(--c-red)' : 'var(--c-green)';
    dom.tlMode.textContent = isFaulty ? 'Unsynchronized TOCTOU' : 'Atomic Mutex Remediation';
  }

  function updateProgress() {
    const total = state.events.length;
    const curr = state.revealedCount;
    const pct = total > 0 ? (curr / total) * 100 : 0;
    dom.progressFill.style.width = pct + '%';
    dom.progressLabel.textContent = `${curr} / ${total}`;
  }

  /* ══════════════════════════════════════════════════════════════
     EVENT LOG
  ═══════════════════════════════════════════════════════════════ */
  function renderEventLog() {
    const container = dom.eventLog;
    const visible = state.events.slice(0, state.revealedCount);

    if (visible.length === 0) {
      container.innerHTML = '<div class="log-placeholder">Reset or play to begin simulation.</div>';
      return;
    }

    // Efficient incremental update
    const existing = container.querySelectorAll('.log-item');
    const existingCount = existing.length;

    // Remove "active" from all
    existing.forEach(el => el.classList.remove('log-active'));

    // Add new items
    for (let i = existingCount; i < visible.length; i++) {
      const evt = visible[i];
      const item = document.createElement('div');
      item.className = 'log-item';
      if (evt.status === 'VIOLATION' || evt.status === 'FAILED') item.classList.add('log-violation');
      if (evt.status === 'RACE_HAZARD') item.classList.add('log-hazard');
      item.dataset.evtId = evt.id;
      item.innerHTML = `
        <span class="log-evt-id">${evt.id}</span>
        <span class="log-detail">
          <span class="log-action">${evt.action.replace(/_/g, ' ')}</span>
          <span class="log-meta">${evt.actor} · +${evt.timestamp}ms</span>
        </span>
        <span class="log-status s-${evt.status}">${evt.status}</span>
      `;
      item.addEventListener('click', () => selectEvent(evt));
      container.appendChild(item);
    }

    // Mark last item active
    const allItems = container.querySelectorAll('.log-item');
    if (allItems.length > 0) {
      allItems[allItems.length - 1].classList.add('log-active');
      allItems[allItems.length - 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function selectEvent(evt) {
    state.selectedEventId = evt.id;
    updateSpotlight(evt);
    highlightDagNode(evt.id);

    // Show payload in algo output if in lookup mode
    if (state.activeAlgo === 'lookup') {
      dom.algoOutputTitle.textContent = `O(1) LOOKUP: ${evt.id}`;
      dom.algoOutputBody.innerHTML = `<pre style="color:var(--text2);white-space:pre-wrap;font-size:0.68rem">${JSON.stringify(evt, null, 2)}</pre>`;
    }
  }

  /* ══════════════════════════════════════════════════════════════
     DAG SVG RENDERER (Default simulation playback mode)
  ═══════════════════════════════════════════════════════════════ */
  function renderDAG(highlightPath = [], activeId = null) {
    const svg = dom.dagSvg;
    svg.innerHTML = '';
    const nodes = state.graph.nodes || [];
    const edges = state.graph.edges || [];
    if (nodes.length === 0) return;

    const W = svg.clientWidth || 600;
    const H = svg.clientHeight || 260;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const visibleIds = new Set(state.events.slice(0, state.revealedCount).map(e => e.id));
    const p1 = state.passenger1 || 'Alice';
    const p2 = state.passenger2 || 'Bob';

    svg.innerHTML = `
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="rgba(148, 180, 220, 0.45)"/>
        </marker>
        <marker id="arr-active" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#00F0FF"/>
        </marker>
      </defs>
    `;

    // Compute positions — 3-lane layout by actor
    const positions = {};
    const total = nodes.length;
    nodes.forEach((n, idx) => {
      let laneY = H * 0.5;
      if (n.actor.includes(p1) || n.actor.includes('Customer 1') || n.actor.startsWith('Alice')) {
        laneY = H * 0.22;
      } else if (n.actor.includes(p2) || n.actor.includes('Customer 2') || n.actor.startsWith('Bob')) {
        laneY = H * 0.78;
      } else {
        laneY = H * 0.5;
      }
      const laneX = 46 + (idx / Math.max(total - 1, 1)) * (W - 92);
      positions[n.id] = { x: laneX, y: laneY };
    });

    // Draw lane guides
    [p1, p2].forEach((name, i) => {
      const y = i === 0 ? H * 0.22 : H * 0.78;
      const guide = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      guide.setAttribute('x1', '14'); guide.setAttribute('y1', y);
      guide.setAttribute('x2', W - 14); guide.setAttribute('y2', y);
      guide.setAttribute('stroke', i === 0 ? 'rgba(0, 240, 255, 0.12)' : 'rgba(196, 181, 253, 0.12)');
      guide.setAttribute('stroke-width', '1');
      guide.setAttribute('stroke-dasharray', '4,6');
      svg.appendChild(guide);

      const tag = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      tag.setAttribute('x', '16'); tag.setAttribute('y', y - 8);
      tag.setAttribute('font-family', 'JetBrains Mono, monospace');
      tag.setAttribute('font-size', '8');
      tag.setAttribute('font-weight', '700');
      tag.setAttribute('fill', i === 0 ? 'rgba(0, 240, 255, 0.7)' : 'rgba(196, 181, 253, 0.7)');
      tag.textContent = name.toUpperCase();
      svg.appendChild(tag);
    });

    // Draw edges
    edges.forEach(edge => {
      const u = positions[edge.from];
      const v = positions[edge.to];
      if (!u || !v) return;

      const isVis = visibleIds.has(edge.from) && visibleIds.has(edge.to);
      const inPath = highlightPath.includes(edge.from) && highlightPath.includes(edge.to);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const cx = u.x + (v.x - u.x) * 0.5;
      path.setAttribute('d', `M${u.x},${u.y} C${cx},${u.y} ${cx},${v.y} ${v.x},${v.y}`);
      path.setAttribute('class', 'dag-edge-path' + (inPath ? ' edge-active' : ''));
      path.setAttribute('marker-end', inPath ? 'url(#arr-active)' : 'url(#arr)');
      path.style.opacity = isVis ? '1' : '0.4';
      if (inPath) {
        path.style.stroke = '#00F0FF';
        path.style.strokeWidth = '2.5';
        path.style.filter = 'drop-shadow(0 0 4px #00F0FF)';
      }
      svg.appendChild(path);
    });

    // Draw nodes
    nodes.forEach(n => {
      const pos = positions[n.id];
      if (!pos) return;
      const isVis = visibleIds.has(n.id);
      const isSelected = n.id === state.selectedEventId;
      const isActive = n.id === activeId;

      let fill = '#0C172E';
      let stroke = 'rgba(148, 180, 220, 0.5)';
      let glowColor = '';

      if (n.status === 'VIOLATION' || n.status === 'FAILED') {
        stroke = 'var(--c-red)'; fill = 'rgba(255, 90, 120, 0.22)'; glowColor = 'rgba(255, 90, 120, 0.8)';
      } else if (n.status === 'RACE_HAZARD') {
        stroke = 'var(--c-amber)'; fill = 'rgba(251, 192, 64, 0.18)'; glowColor = 'rgba(251, 192, 64, 0.8)';
      } else if (n.action.includes('LOCK')) {
        stroke = 'var(--c-violet)'; fill = 'rgba(167, 139, 250, 0.18)'; glowColor = 'rgba(196, 181, 253, 0.8)';
      } else {
        stroke = 'var(--c-cyan)'; fill = 'rgba(0, 240, 255, 0.14)'; glowColor = 'rgba(0, 240, 255, 0.8)';
      }

      if (isActive) {
        stroke = '#00F0FF';
        fill = 'rgba(0, 240, 255, 0.35)';
      }

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.style.opacity = isVis ? '1' : '0.45';
      g.style.cursor = 'pointer';

      const r = isSelected ? 17 : (isActive ? 16 : 14);
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', pos.x); circle.setAttribute('cy', pos.y); circle.setAttribute('r', r);
      circle.setAttribute('fill', fill); circle.setAttribute('stroke', stroke);
      circle.setAttribute('stroke-width', isSelected || isActive ? '3' : '1.5');
      if (isActive || isSelected) {
        circle.style.filter = `drop-shadow(0 0 8px ${glowColor || '#00F0FF'})`;
      }

      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', pos.x); txt.setAttribute('y', pos.y + 4);
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('font-family', 'JetBrains Mono, monospace');
      txt.setAttribute('font-size', '8.5'); txt.setAttribute('font-weight', '700');
      txt.setAttribute('fill', '#FFFFFF'); txt.setAttribute('pointer-events', 'none');
      txt.textContent = n.id.replace('EVT-', '').replace('EVT-C', 'C');

      const lbl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      lbl.setAttribute('x', pos.x); lbl.setAttribute('y', pos.y + 28);
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('font-family', 'JetBrains Mono, monospace');
      lbl.setAttribute('font-size', '7.5');
      lbl.setAttribute('fill', isVis ? '#CBD5E1' : '#94A3B8');
      lbl.setAttribute('pointer-events', 'none');
      lbl.textContent = n.action.substring(0, 11);

      g.appendChild(circle); g.appendChild(txt); g.appendChild(lbl);

      g.addEventListener('click', () => {
        selectEvent(n);
        state.selectedEventId = n.id;
        renderDAG(highlightPath, n.id);
      });

      svg.appendChild(g);
    });
  }

  function highlightDagNode(nodeId) {
    state.selectedEventId = nodeId;
    renderDAG([], nodeId);
  }

  /* ══════════════════════════════════════════════════════════════
     ALGORITHM GRAPH STEP VISUALIZATION
     Supports 4 distinct high-contrast accessible states:
       - Currently Visited (pulsing bright glow)
       - Queued / Discovered (luminous dashed ring / queue badge)
       - Completed (solid high-contrast visited state)
       - Unvisited (visible base structure, clear labels)
     Plus highlighted traversed edges synchronized with real steps.
  ═══════════════════════════════════════════════════════════════ */
  function renderAlgoGraphStep(algoType, stepState, traversedEdgeSet) {
    const svg = dom.dagSvg;
    svg.innerHTML = '';
    const nodes = state.graph.nodes || [];
    const edges = state.graph.edges || [];
    if (nodes.length === 0) return;

    const W = svg.clientWidth || 600;
    const H = svg.clientHeight || 260;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const p1 = state.passenger1 || 'Alice';
    const p2 = state.passenger2 || 'Bob';

    // Compute node coordinates by lanes
    const positions = {};
    nodes.forEach((n, idx) => {
      let laneY = H * 0.5;
      if (n.actor.includes(p1) || n.actor.includes('Customer 1') || n.actor.startsWith('Alice')) {
        laneY = H * 0.22;
      } else if (n.actor.includes(p2) || n.actor.includes('Customer 2') || n.actor.startsWith('Bob')) {
        laneY = H * 0.78;
      }
      const laneX = 46 + (idx / Math.max(nodes.length - 1, 1)) * (W - 92);
      positions[n.id] = { x: laneX, y: laneY };
    });

    // Color palette per algorithm
    const algoThemes = {
      bfs: { main: '#00F0FF', bg: 'rgba(0, 240, 255, 0.26)', edgeCls: 'edge-bfs' },
      dfs: { main: '#C4B5FD', bg: 'rgba(196, 181, 253, 0.28)', edgeCls: 'edge-dfs' },
      topo: { main: '#FBBF24', bg: 'rgba(251, 191, 36, 0.26)', edgeCls: 'edge-topo' }
    };
    const theme = algoThemes[algoType] || algoThemes.bfs;

    svg.innerHTML = `<defs>
      <marker id="arr-base" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" fill="rgba(148, 180, 220, 0.45)"/>
      </marker>
      <marker id="arr-traversed" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" fill="${theme.main}"/>
      </marker>
    </defs>`;

    // Draw lane guides with passenger names
    [p1, p2].forEach((name, i) => {
      const y = i === 0 ? H * 0.22 : H * 0.78;
      const guide = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      guide.setAttribute('x1', '14'); guide.setAttribute('y1', y);
      guide.setAttribute('x2', W - 14); guide.setAttribute('y2', y);
      guide.setAttribute('stroke', i === 0 ? 'rgba(0, 240, 255, 0.12)' : 'rgba(196, 181, 253, 0.12)');
      guide.setAttribute('stroke-width', '1');
      guide.setAttribute('stroke-dasharray', '4,6');
      svg.appendChild(guide);

      const tag = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      tag.setAttribute('x', '16'); tag.setAttribute('y', y - 8);
      tag.setAttribute('font-family', 'JetBrains Mono, monospace');
      tag.setAttribute('font-size', '8');
      tag.setAttribute('font-weight', '700');
      tag.setAttribute('fill', i === 0 ? 'rgba(0, 240, 255, 0.7)' : 'rgba(196, 181, 253, 0.7)');
      tag.textContent = name.toUpperCase();
      svg.appendChild(tag);
    });

    const current = stepState.current;
    const queuedSet = stepState.queued || new Set();
    const discoveredSet = stepState.discovered || new Set();
    const completedSet = stepState.completed || new Set();
    const visiting = stepState.visiting || null;

    // 1. Draw all edges
    edges.forEach(edge => {
      const u = positions[edge.from];
      const v = positions[edge.to];
      if (!u || !v) return;

      const fwd = `${edge.from}->${edge.to}`;
      const rev = `${edge.to}->${edge.from}`;
      const isTraversed = traversedEdgeSet && (traversedEdgeSet.has(fwd) || traversedEdgeSet.has(rev));
      const isActiveEdge = (edge.from === current && edge.to === visiting) ||
        (edge.from === current && discoveredSet.has(edge.to));

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const cx = u.x + (v.x - u.x) * 0.5;
      path.setAttribute('d', `M${u.x},${u.y} C${cx},${u.y} ${cx},${v.y} ${v.x},${v.y}`);

      if (isActiveEdge || isTraversed) {
        path.setAttribute('class', `dag-edge-path ${theme.edgeCls} edge-traversed`);
        path.setAttribute('marker-end', 'url(#arr-traversed)');
        path.style.stroke = theme.main;
        path.style.strokeWidth = isActiveEdge ? '3.5' : '2.5';
        path.style.opacity = '1';
        path.style.filter = `drop-shadow(0 0 5px ${theme.main})`;
      } else {
        path.setAttribute('class', 'dag-edge-path');
        path.setAttribute('marker-end', 'url(#arr-base)');
        path.style.stroke = 'rgba(148, 180, 220, 0.35)';
        path.style.strokeWidth = '1.5';
        path.style.opacity = '0.55';
      }
      svg.appendChild(path);
    });

    // 2. Draw all nodes with 4 distinct states
    nodes.forEach(n => {
      const pos = positions[n.id];
      if (!pos) return;

      const isCurrent = (n.id === current);
      const isQueued = queuedSet.has(n.id) || (n.id === visiting);
      const isDiscovered = discoveredSet.has(n.id);
      const isCompleted = completedSet.has(n.id) && !isCurrent;
      const isSelected = (n.id === state.selectedEventId);

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.style.cursor = 'pointer';

      let r = 14;
      let fill = '#0C172E';
      let stroke = 'rgba(148, 180, 220, 0.5)';
      let strokeWidth = '1.5';
      let strokeDash = '';
      let filterStyle = '';
      let badge = '';

      if (isCurrent) {
        r = 18;
        fill = theme.bg;
        stroke = theme.main;
        strokeWidth = '3.5';
        filterStyle = `drop-shadow(0 0 12px ${theme.main})`;
        badge = 'VISITING';

        // Animated aura ring for active node
        const aura = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        aura.setAttribute('cx', pos.x); aura.setAttribute('cy', pos.y);
        aura.setAttribute('r', '24');
        aura.setAttribute('fill', 'none');
        aura.setAttribute('stroke', theme.main);
        aura.setAttribute('stroke-width', '1.5');
        aura.setAttribute('stroke-dasharray', '4,4');
        aura.style.opacity = '0.8';
        g.appendChild(aura);
      } else if (isDiscovered || isQueued) {
        r = 16;
        fill = 'rgba(56, 189, 248, 0.22)';
        stroke = '#38BDF8';
        strokeWidth = '2.5';
        strokeDash = '3,3';
        filterStyle = 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.6))';
        badge = isDiscovered ? 'FOUND' : 'QUEUE';
      } else if (isCompleted) {
        r = 15;
        fill = '#0F2548';
        stroke = theme.main;
        strokeWidth = '2.2';
        filterStyle = `drop-shadow(0 0 4px ${theme.main})`;
        badge = 'DONE';
      } else {
        // Base / unvisited state — high contrast, never invisible!
        if (n.status === 'VIOLATION' || n.status === 'FAILED') {
          stroke = 'var(--c-red)'; fill = 'rgba(255, 90, 120, 0.22)';
        } else if (n.status === 'RACE_HAZARD') {
          stroke = 'var(--c-amber)'; fill = 'rgba(251, 192, 64, 0.18)';
        } else if (n.action.includes('LOCK')) {
          stroke = 'var(--c-violet)'; fill = 'rgba(167, 139, 250, 0.18)';
        } else {
          stroke = 'rgba(148, 180, 220, 0.55)'; fill = '#0B1528';
        }
      }

      if (isSelected) {
        strokeWidth = '3.5';
        stroke = '#FFFFFF';
      }

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', pos.x); circle.setAttribute('cy', pos.y); circle.setAttribute('r', r);
      circle.setAttribute('fill', fill); circle.setAttribute('stroke', stroke);
      circle.setAttribute('stroke-width', strokeWidth);
      if (strokeDash) circle.setAttribute('stroke-dasharray', strokeDash);
      if (filterStyle) circle.style.filter = filterStyle;

      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', pos.x); txt.setAttribute('y', pos.y + 4);
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('font-family', 'JetBrains Mono, monospace');
      txt.setAttribute('font-size', '9');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('fill', '#FFFFFF');
      txt.setAttribute('pointer-events', 'none');
      txt.textContent = n.id.replace('EVT-', '').replace('EVT-C', 'C');

      const lbl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      lbl.setAttribute('x', pos.x); lbl.setAttribute('y', pos.y + (isCurrent ? 32 : 28));
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('font-family', 'JetBrains Mono, monospace');
      lbl.setAttribute('font-size', '7.5');
      lbl.setAttribute('font-weight', isCurrent ? '700' : '500');
      lbl.setAttribute('fill', isCurrent ? '#FFFFFF' : (isCompleted ? '#CBD5E1' : '#94A3B8'));
      lbl.setAttribute('pointer-events', 'none');
      lbl.textContent = badge ? `[${badge}]` : n.action.substring(0, 10);

      g.appendChild(circle);
      g.appendChild(txt);
      g.appendChild(lbl);

      g.addEventListener('click', () => {
        state.selectedEventId = n.id;
        selectEvent(n);
        renderAlgoGraphStep(algoType, stepState, traversedEdgeSet);
      });

      svg.appendChild(g);
    });
  }

  function stopAlgoAuto() {
    if (state.algoAutoId) {
      clearInterval(state.algoAutoId);
      state.algoAutoId = null;
    }
  }

  /* ══════════════════════════════════════════════════════════════
     DSA ALGORITHM PANEL
  ═══════════════════════════════════════════════════════════════ */
  async function runAlgorithm() {
    const algo = state.activeAlgo;
    stopAlgoAuto();

    switch (algo) {
      case 'bfs': await runBFS(); break;
      case 'dfs': await runDFS(); break;
      case 'topo': await runTopo(); break;
      case 'heap': await runHeap(); break;
      case 'lookup': runLookup(); break;
    }
  }

  /* BFS step-by-step */
  async function runBFS() {
    const startId = state.selectedEventId || (state.events[0] ? state.events[0].id : null);
    if (!startId) { dom.algoOutputTitle.textContent = 'SELECT A NODE FIRST'; return; }

    const data = await POST('/api/dsa/bfs', { start_id: startId });
    if (!data) return;

    state.bfsSteps = data.steps || [];
    state.algoStepIndex = 0;
    dom.algoOutputTitle.textContent = `BFS BLAST RADIUS — Start: ${data.start_id} (${data.total_steps} steps)`;
    dom.algoOutputBody.innerHTML = '';

    stopAlgoAuto();
    const traversedEdges = new Set();
    let idx = 0;

    state.algoAutoId = setInterval(() => {
      if (idx >= state.bfsSteps.length) {
        clearInterval(state.algoAutoId);
        state.algoAutoId = null;
        return;
      }
      const step = state.bfsSteps[idx];
      renderBFSStep(step);

      // Accumulate traversed edges
      (step.neighbors_discovered || []).forEach(nbr => {
        traversedEdges.add(`${step.current_node}->${nbr}`);
      });

      const current = step.current_node;
      const queued = new Set(step.queue_contents || []);
      const discovered = new Set(step.neighbors_discovered || []);
      const completed = new Set((step.visited_order || []).filter(id => id !== current));

      renderAlgoGraphStep('bfs', { current, queued, discovered, completed }, traversedEdges);
      idx++;
    }, 380);
  }

  function renderBFSStep(step) {
    const card = document.createElement('div');
    card.className = 'algo-step-card bfs-step';
    const layerStr = Object.entries(step.layers).map(([d, ns]) => `L${d}:[${ns.join(',')}]`).join(' ');
    card.innerHTML = `
      <span class="algo-step-num">STEP ${step.step_num}</span>
      <strong>Visit: <span class="node-chip">${step.current_node}</span></strong><br>
      Queue: ${step.queue_contents.map(n => `<span class="node-chip">${n}</span>`).join('')}
      ${step.neighbors_discovered.length > 0 ? `<br>Discovered: ${step.neighbors_discovered.map(n => `<span class="node-chip green-chip">${n}</span>`).join('')}` : ''}
      <br><small style="color:var(--text3)">${layerStr}</small>
    `;
    dom.algoOutputBody.appendChild(card);
    dom.algoOutputBody.scrollTop = dom.algoOutputBody.scrollHeight;
  }

  /* DFS step-by-step */
  async function runDFS() {
    const targetId = state.selectedEventId || (state.events[state.events.length - 1] ? state.events[state.events.length - 1].id : null);
    if (!targetId) { dom.algoOutputTitle.textContent = 'SELECT A TARGET NODE FIRST'; return; }

    const data = await POST('/api/dsa/dfs', { target_id: targetId });
    if (!data) return;

    state.dfsSteps = data.dfs_steps || [];
    dom.algoOutputTitle.textContent = `DFS CAUSAL ANCESTORS — Target: ${data.target_id} (${data.total_dfs_steps} steps)`;
    dom.algoOutputBody.innerHTML = '';

    stopAlgoAuto();
    const traversedEdges = new Set();
    let idx = 0;

    state.algoAutoId = setInterval(() => {
      if (idx >= state.dfsSteps.length) {
        clearInterval(state.algoAutoId);
        state.algoAutoId = null;
        return;
      }
      const step = state.dfsSteps[idx];
      renderDFSStep(step);

      if (step.visiting && step.current_node) {
        traversedEdges.add(`${step.current_node}->${step.visiting}`);
        traversedEdges.add(`${step.visiting}->${step.current_node}`);
      }

      const current = step.current_node;
      const queued = new Set(step.call_stack || []);
      const completed = new Set((step.visited || []).filter(id => id !== current));

      renderAlgoGraphStep('dfs', { current, queued, visiting: step.visiting, completed }, traversedEdges);
      idx++;
    }, 380);
  }

  function renderDFSStep(step) {
    if (step.current_node === 'COMPLETE') {
      const card = document.createElement('div');
      card.className = 'algo-step-card dfs-step';
      card.innerHTML = `<strong style="color:var(--c-green)">✓ DFS COMPLETE</strong><br>
        Full ancestor path: ${step.path_so_far.map(n => `<span class="node-chip violet-chip">${n}</span>`).join(' → ')}`;
      dom.algoOutputBody.appendChild(card);
      return;
    }
    const card = document.createElement('div');
    card.className = 'algo-step-card dfs-step';
    card.innerHTML = `
      <span class="algo-step-num">STEP ${step.step_num}</span>
      <strong>At: <span class="node-chip violet-chip">${step.current_node}</span></strong>
      ${step.visiting ? `→ Visit parent: <span class="node-chip violet-chip">${step.visiting}</span>` : ''}
      <br>Call stack: [${step.call_stack.map(n => `<span class="node-chip violet-chip">${n}</span>`).join(' ')}]
    `;
    dom.algoOutputBody.appendChild(card);
    dom.algoOutputBody.scrollTop = dom.algoOutputBody.scrollHeight;
  }

  /* Topological Sort step-by-step */
  async function runTopo() {
    const data = await POST('/api/dsa/dfs', {});
    if (!data || !data.topo_steps) return;

    state.topoSteps = data.topo_steps || [];
    dom.algoOutputTitle.textContent = `KAHN'S TOPOLOGICAL SORT — ${state.topoSteps.length} steps`;
    dom.algoOutputBody.innerHTML = '';

    stopAlgoAuto();
    const traversedEdges = new Set();
    let idx = 0;

    state.algoAutoId = setInterval(() => {
      if (idx >= state.topoSteps.length) {
        clearInterval(state.algoAutoId);
        state.algoAutoId = null;
        return;
      }
      const step = state.topoSteps[idx];
      renderTopoStep(step);

      if (step.processed_node && step.updated_neighbors) {
        step.updated_neighbors.forEach(un => {
          traversedEdges.add(`${step.processed_node}->${un.node}`);
        });
      }

      const current = step.processed_node;
      const queued = new Set(step.queue || []);
      const completed = new Set((step.sorted_order || []).filter(id => id !== current));

      renderAlgoGraphStep('topo', { current, queued, completed }, traversedEdges);
      idx++;
    }, 400);
  }

  function renderTopoStep(step) {
    const card = document.createElement('div');
    card.className = 'algo-step-card topo-step';
    let html = `<span class="algo-step-num">STEP ${step.step_num}</span> <em>${step.phase}</em><br>`;
    if (step.processed_node) {
      html += `Processed: <span class="node-chip amber-chip">${step.processed_node}</span><br>`;
    }
    if (step.queue) {
      html += `Queue: [${step.queue.map(n => `<span class="node-chip amber-chip">${n}</span>`).join('')}]<br>`;
    }
    if (step.sorted_order) {
      html += `Order so far: ${step.sorted_order.map(n => `<span class="node-chip amber-chip">${n}</span>`).join(' → ')}<br>`;
    }
    if (step.description) html += `<small style="color:var(--text3)">${step.description}</small>`;
    if (step.phase === 'COMPLETE') {
      html += `<br><strong style="color:${step.is_valid_dag ? 'var(--c-green)' : 'var(--c-red)'}">${step.is_valid_dag ? '✓ VALID DAG — no cycles' : '✗ CYCLE DETECTED'}</strong>`;
    }
    card.innerHTML = html;
    dom.algoOutputBody.appendChild(card);
    dom.algoOutputBody.scrollTop = dom.algoOutputBody.scrollHeight;
  }

  /* Min-Heap visualization */
  async function runHeap() {
    const data = await POST('/api/dsa/heap');
    if (!data) return;

    state.heapData = data.heap || [];
    dom.algoOutputTitle.textContent = `MIN-HEAP EVENT SCHEDULER (${state.heapData.length} events by timestamp)`;
    dom.algoOutputBody.innerHTML = '';

    const table = document.createElement('table');
    table.className = 'heap-table';
    table.innerHTML = `<tr><th>#</th><th>Timestamp</th><th>Event ID</th><th>Action</th><th>Status</th></tr>`;
    state.heapData.forEach((item, idx) => {
      const tr = document.createElement('tr');
      if (item.executed) tr.classList.add('executed');
      if (idx === 0) tr.classList.add('heap-root');
      tr.innerHTML = `
        <td>${idx + 1}${idx === 0 ? ' ⬡' : ''}</td>
        <td>${item.timestamp}ms</td>
        <td style="color:var(--c-cyan);font-weight:700">${item.event.id}</td>
        <td style="color:var(--text2);font-size:0.65rem">${item.event.action.replace(/_/g, ' ')}</td>
        <td><span class="log-status s-${item.event.status}" style="font-size:0.58rem">${item.event.status}</span></td>
      `;
      tr.addEventListener('click', () => selectEvent(item.event));
      table.appendChild(tr);
    });
    dom.algoOutputBody.appendChild(table);
  }

  /* Hash-Map O(1) Lookup */
  function runLookup() {
    if (!state.selectedEventId) {
      dom.algoOutputTitle.textContent = 'O(1) HASH MAP LOOKUP';
      dom.algoOutputBody.innerHTML = '<div class="algo-placeholder">Click a node in the DAG or an event in the log to inspect its stored payload.</div>';
      return;
    }
    const evt = state.events.find(e => e.id === state.selectedEventId);
    if (!evt) { dom.algoOutputBody.innerHTML = '<div class="algo-placeholder">Event not found.</div>'; return; }
    dom.algoOutputTitle.textContent = `O(1) LOOKUP: ${evt.id} → EventMap[\"${evt.id}\"]`;
    dom.algoOutputBody.innerHTML = `<pre style="color:var(--text2);white-space:pre-wrap;font-size:0.68rem;line-height:1.6">${JSON.stringify(evt, null, 2)}</pre>`;
  }


  /* ══════════════════════════════════════════════════════════════
     COUNTERFACTUAL COMPARISON
  ═══════════════════════════════════════════════════════════════ */
  async function refreshComparison() {
    const data = await GET('/api/timeline');
    if (!data) return;

    // Build divergence event chips
    const divEvts = ['EVT-002', 'EVT-003', 'EVT-006', 'EVT-007'];
    dom.diEvents.innerHTML = '';
    divEvts.forEach(id => {
      const chip = document.createElement('span');
      chip.className = 'di-event-chip';
      chip.textContent = id;
      chip.addEventListener('click', () => {
        const evt = state.events.find(e => e.id === id);
        if (evt) {
          dom.diDetail.textContent = JSON.stringify(evt.metadata || evt, null, 2);
          dom.diDetail.classList.add('visible');
        }
      });
      dom.diEvents.appendChild(chip);
    });
  }

  /* ══════════════════════════════════════════════════════════════
     AI INVESTIGATION
  ═══════════════════════════════════════════════════════════════ */
  function termLog(msg, cls = '') {
    const line = document.createElement('div');
    line.className = 'term-line ' + cls;
    line.textContent = msg;
    dom.termBody.appendChild(line);
    dom.termBody.scrollTop = dom.termBody.scrollHeight;
  }

  function resetInvestigationUI() {
    dom.termBody.innerHTML = '<div class="term-line dim">▸ Engine ready. Click START INVESTIGATION.</div>';
    dom.evidenceCard.classList.add('hidden');
    dom.btnInvStep.disabled = true;
    dom.invPipeline.forEach(ph => ph.classList.remove('active', 'done'));
  }

  async function startInvestigation() {
    dom.termBody.innerHTML = '';
    termLog('[ PARADOX INVESTIGATION ENGINE v2.0 ]', 'header-line');
    termLog('Engine: LOCAL RULE-BASED HEURISTIC ENGINE (DETERMINISTIC · 100% OFFLINE)', 'dim');
    termLog('API Key: NOT REQUIRED (RUNNING IN LOCAL MODE)', 'dim');
    termLog('Initialising investigation session...', 'dim');

    // Hit /api/investigate to init phases server-side
    const report = await POST('/api/investigate');
    if (!report) return;

    termLog(`Status: ${report.agent_status}`, 'success-line');
    if (report.api_key_status) {
      termLog(`AI Service: ${report.api_key_status}`, 'dim');
    }
    termLog('6 investigation phases prepared. Press NEXT PHASE to advance.', 'dim');

    state.invPhase = 0;
    dom.btnInvStep.disabled = false;
    dom.evidenceCard.classList.add('hidden');
    dom.invPipeline.forEach(ph => ph.classList.remove('active', 'done'));
    if (dom.invPipeline[0]) dom.invPipeline[0].classList.add('active');
  }

  async function stepInvestigation() {
    const data = await POST('/api/investigate/step');
    if (!data || !data.phase) {
      if (data && data.done) {
        termLog('✓ Investigation complete.', 'success-line');
        dom.btnInvStep.disabled = true;
      }
      return;
    }

    const phase = data.phase;
    state.invPhase = data.phase_index;

    // Update pipeline UI
    dom.invPipeline.forEach((ph, i) => {
      ph.classList.remove('active', 'done');
      if (i < data.phase_index) ph.classList.add('done');
      if (i === data.phase_index) ph.classList.add('active');
    });

    // Terminal output
    termLog(``, 'dim');
    termLog(`▶ PHASE ${phase.phase}: ${phase.title}`, 'header-line');
    (phase.evidence || []).forEach(ev => termLog('  ' + ev));
    if (phase.conclusion) termLog('→ ' + phase.conclusion, 'success-line');

    // Evidence card
    dom.evidenceCard.classList.remove('hidden');
    dom.evPhaseTitle.textContent = `PHASE ${phase.phase}: ${phase.title}`;
    dom.evEvidence.innerHTML = (phase.evidence || []).map(e => `<div class="ev-line">${e}</div>`).join('');
    dom.evConclusion.textContent = phase.conclusion || '';

    // Highlight related nodes on DAG
    if (phase.topo_order) renderDAGFull(new Set(phase.topo_order), 'topo', null, null);
    if (phase.bfs_result && phase.bfs_result.visited) renderDAGFull(new Set(phase.bfs_result.visited), 'bfs', null, null);
    if (phase.trace_result && phase.trace_result.common_ancestors) renderDAGFull(new Set(phase.trace_result.common_ancestors), 'dfs', null, null);

    if (data.done) {
      dom.btnInvStep.disabled = true;
      termLog('✓ All 6 phases complete. Counterfactual Branch T-1 verified safe.', 'success-line');
    }
  }

  async function autoRunInvestigation() {
    await startInvestigation();
    let done = false;
    while (!done) {
      await new Promise(r => setTimeout(r, 600));
      const data = await POST('/api/investigate/step');
      if (!data || !data.phase) { done = true; break; }
      const phase = data.phase;
      dom.invPipeline.forEach((ph, i) => {
        ph.classList.remove('active', 'done');
        if (i < data.phase_index) ph.classList.add('done');
        if (i === data.phase_index) ph.classList.add('active');
      });
      termLog(`▶ PHASE ${phase.phase}: ${phase.title}`, 'header-line');
      (phase.evidence || []).forEach(ev => termLog('  ' + ev));
      if (phase.conclusion) termLog('→ ' + phase.conclusion, 'success-line');

      dom.evidenceCard.classList.remove('hidden');
      dom.evPhaseTitle.textContent = `PHASE ${phase.phase}: ${phase.title}`;
      dom.evEvidence.innerHTML = (phase.evidence || []).map(e => `<div class="ev-line">${e}</div>`).join('');
      dom.evConclusion.textContent = phase.conclusion || '';

      if (data.done) done = true;
    }
    dom.btnInvStep.disabled = true;
    termLog('✓ AUTO-RUN complete.', 'success-line');
  }

  /* ══════════════════════════════════════════════════════════════
     PRESENTATION MODE
  ═══════════════════════════════════════════════════════════════ */
  async function loadPresentationSteps() {
    const data = await GET('/api/presentation');
    if (data) state.presSteps = data.steps || [];
  }

  function enterPresentationMode() {
    state.presMode = true;
    state.presIndex = 0;
    dom.presBar.classList.remove('hidden');
    dom.btnModeLab.classList.remove('active');
    dom.btnModePresent.classList.add('active');
    renderPresStep();
    execPresAction();
  }

  function exitPresentationMode() {
    state.presMode = false;
    dom.presBar.classList.add('hidden');
    dom.btnModeLab.classList.add('active');
    dom.btnModePresent.classList.remove('active');
  }

  async function presStep(direction) {
    state.presIndex = Math.max(0, Math.min(state.presSteps.length - 1, state.presIndex + direction));
    renderPresStep();
    await execPresAction();
  }

  function renderPresStep() {
    const step = state.presSteps[state.presIndex];
    if (!step) return;
    dom.presStepNum.textContent = `STEP ${step.step} / ${state.presSteps.length}`;
    dom.presTitle.textContent = step.title;
    dom.presDesc.textContent = step.description;
    dom.presPrev.disabled = state.presIndex === 0;
    dom.presNext.disabled = state.presIndex === state.presSteps.length - 1;
  }

  async function execPresAction() {
    const step = state.presSteps[state.presIndex];
    if (!step) return;
    switch (step.action) {
      case 'reset_faulty':
        await loadAndReset('faulty');
        break;
      case 'reset_corrected':
        await loadAndReset('corrected');
        break;
      case 'step':
        if (state.revealedCount < state.events.length) {
          const data = await POST('/api/step');
          if (data) applyStepResult(data);
        }
        break;
      case 'investigate':
        await startInvestigation();
        await stepInvestigation();
        break;
    }
    if (step.highlight) {
      const evt = state.events.find(e => e.id === step.highlight);
      if (evt) { state.selectedEventId = step.highlight; renderDAG([], step.highlight); updateSpotlight(evt); }
    }
  }

  /* ══════════════════════════════════════════════════════════════
     BOOT
  ═══════════════════════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', init);
})();
