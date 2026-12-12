import './styles/main.css';
import gsap from 'gsap';
import Lenis from 'lenis';
import {
  StageDirector,
  type StageStateSnapshot,
  type CinemaFrameTelemetry,
} from './scene/StageDirector';
import { CHAPTERS } from './scene/chapters';
import { LENS_SPECS, type LensId } from './models/lenses';
import { SoundEngine } from './audio/soundEngine';
import { enhanceModalDialog } from './ui/dialogHelper';

const BASE_PRICE = 5490;
const LENS_UPCHARGE: Record<LensId, number> = {
  '35mm': 0,
  '85mm': 1450,
  '120mm': 980,
};
const EVF_UPCHARGE = 490;

function bootstrap(): void {
  const canvas = document.getElementById('stage-canvas') as HTMLCanvasElement | null;
  const shutterCurtain = document.getElementById('shutter-curtain');
  const blackCutCurtain = document.getElementById('cut-curtain-black');
  const whiteCutCurtain = document.getElementById('cut-curtain-white');
  const anamorphicFlare = document.getElementById('anamorphic-flare');
  const letterboxTop = document.getElementById('letterbox-top');
  const letterboxBottom = document.getElementById('letterbox-bottom');
  const cinemaTimelineFill = document.getElementById('cinema-timeline-fill');
  const stageLoader = document.getElementById('stage-loader');
  const loaderFill = document.getElementById('loader-fill');
  const loaderStatus = document.getElementById('loader-status');

  const sceneCounterEl = document.getElementById('scene-counter');
  const railFillEl = document.getElementById('rail-fill');
  const telemetryEl = document.getElementById('telemetry-readout');
  const scrollCueLabel = document.getElementById('scroll-cue-label');
  const orbitHint = document.getElementById('orbit-hint');

  const soundBtn = document.getElementById('btn-sound');
  const soundLabel = document.getElementById('sound-label');
  const lightingBtn = document.getElementById('btn-lighting');
  const lightingLabel = document.getElementById('lighting-label');
  const directorsBtn = document.getElementById('btn-directors-cut');
  const directorsLabel = document.getElementById('directors-cut-label');
  const quickShutterBtn = document.getElementById('btn-quick-shutter');
  const quickExplodeBtn = document.getElementById('btn-quick-explode');
  const quickOrbitBtn = document.getElementById('btn-quick-orbit');

  const labEvfBtn = document.getElementById('lab-btn-evf');
  const labExplodeBtn = document.getElementById('lab-btn-explode');

  const specsDialogEl = document.getElementById('specs-dialog') as HTMLDialogElement | null;
  const openSpecsBtn = document.getElementById('btn-open-specs');
  const finaleCtaBtn = document.getElementById('btn-finale-cta');
  const closeSpecsBtn = document.getElementById('btn-close-specs');
  const replayFilmBtn = document.getElementById('btn-replay-film');
  const configEvfToggle = document.getElementById('config-evf-toggle');
  const dialogPriceEl = document.getElementById('dialog-price');
  const dialogShotEl = document.getElementById('dialog-shot-count');
  const reserveBtn = document.getElementById('btn-reserve-submit');
  const reserveStatus = document.getElementById('reserve-status');

  const sceneLayers = Array.from(document.querySelectorAll<HTMLElement>('[data-scene-layer]'));

  if (!canvas) throw new Error('Missing #stage-canvas element');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = new SoundEngine();

  // --- Silky Weighted Lenis Wheel Inertia synced to a single GSAP ticker ---
  const lenis = new Lenis({
    duration: reducedMotion ? 0.01 : 1.05,
    easing: (t) => 1 - Math.pow(1 - t, 3.6),
    smoothWheel: !reducedMotion,
    wheelMultiplier: 0.92,
    touchMultiplier: 1.35,
  });

  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);

  let activeLayerIndex = 0;

  const updateCinemaFrame = (frame: CinemaFrameTelemetry) => {
    if (blackCutCurtain) blackCutCurtain.style.opacity = frame.blackAlpha.toFixed(3);
    if (whiteCutCurtain) whiteCutCurtain.style.opacity = frame.whiteAlpha.toFixed(3);

    if (anamorphicFlare) {
      anamorphicFlare.style.opacity = frame.flareAlpha.toFixed(3);
      anamorphicFlare.style.transform = `translateY(-50%) scaleX(${(0.92 + frame.flareAlpha * 0.25).toFixed(3)})`;
    }

    const lbScale = frame.letterbox.toFixed(3);
    if (letterboxTop) letterboxTop.style.transform = `scaleY(${lbScale})`;
    if (letterboxBottom) letterboxBottom.style.transform = `scaleY(${lbScale})`;

    if (railFillEl) {
      railFillEl.style.transform = `scaleY(${Math.max(0.08, frame.progress).toFixed(4)})`;
    }
    if (cinemaTimelineFill) {
      cinemaTimelineFill.style.transform = `scaleX(${frame.progress.toFixed(4)})`;
    }

    // Cinema Title-Sequence Cross-Fade: smoothly hide copy during blackout/whiteout cuts
    // and dissolve cleanly into the active chapter layer!
    const cutPeak = Math.max(frame.blackAlpha, frame.whiteAlpha);
    const nearest = Math.max(0, Math.min(sceneLayers.length - 1, Math.round(frame.u)));
    const distFromCenter = Math.abs(frame.u - nearest);
    const showLayer = cutPeak < 0.42 && distFromCenter < 0.44 ? nearest : -1;

    if (showLayer !== activeLayerIndex) {
      activeLayerIndex = showLayer;
      sceneLayers.forEach((layer, idx) => {
        const isOn = idx === showLayer;
        layer.classList.toggle('is-active', isOn);
        layer.setAttribute('aria-hidden', String(!isOn));
      });
    }
  };

  // --- 3D Stage Director (Blender CAD + Bolt-Arm Cinema Engine + Post-Processing) ---
  const director = new StageDirector(canvas, sound, {
    onStateChange: (snapshot) => syncUI(snapshot),
    onShutterPulse: () => {
      if (!shutterCurtain) return;
      shutterCurtain.classList.add('is-firing');
      window.setTimeout(() => shutterCurtain.classList.remove('is-firing'), 95);
    },
    onCinemaFrame: updateCinemaFrame,
    onLoadProgress: (ratio) => {
      if (loaderFill) loaderFill.style.transform = `scaleX(${Math.max(0.08, ratio)})`;
      if (loaderStatus) {
        loaderStatus.textContent =
          ratio >= 1 ? 'OPTICAL SYSTEM READY' : `LOADING OPTICAL CAD ${Math.round(ratio * 100)}%`;
      }
    },
  });

  const getMaxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const getScrollProgress = () => Math.max(0, Math.min(1, window.scrollY / getMaxScroll()));

  const updateScroll = () => {
    director.setScrollProgress(getScrollProgress());
  };

  lenis.on('scroll', updateScroll);
  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('resize', updateScroll, { passive: true });

  // --- Exact Chapter Sweet-Spot Navigation ---
  const jumpToChapter = (chapterIndex: number) => {
    stopDirectorsCut();
    const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, chapterIndex));
    const targetY = (clamped / (CHAPTERS.length - 1)) * getMaxScroll();
    sound.playTick(1 + clamped * 0.04);
    lenis.scrollTo(targetY, {
      duration: reducedMotion ? 0 : 1.55,
      easing: (t) => 1 - Math.pow(1 - t, 4),
    });
  };

  document.querySelectorAll<HTMLElement>('[data-jump]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = Number(el.dataset.jump ?? 0);
      jumpToChapter(idx);
    });
  });

  document.getElementById('btn-scroll-cue')?.addEventListener('click', () => {
    const snap = director.getSnapshot();
    const nextIdx = snap.activeChapter >= CHAPTERS.length - 1 ? 0 : snap.activeChapter + 1;
    jumpToChapter(nextIdx);
  });

  // --- Zero-Stutter Speed-Ramped Director's Cut Cinema Reel ---
  let directorTimeline: gsap.core.Timeline | null = null;
  let isDirectorsCutPlaying = false;

  const updateDirectorsCutButton = () => {
    if (!directorsBtn || !directorsLabel) return;
    directorsBtn.classList.toggle('is-playing', isDirectorsCutPlaying);
    directorsLabel.textContent = isDirectorsCutPlaying ? 'Pause Film' : "Director's Cut";
    directorsBtn.setAttribute(
      'aria-label',
      isDirectorsCutPlaying
        ? "Pause Director's Cut automated film"
        : "Play Director's Cut automated film"
    );
  };

  const stopDirectorsCut = () => {
    if (!isDirectorsCutPlaying) return;
    directorTimeline?.kill();
    directorTimeline = null;
    isDirectorsCutPlaying = false;
    director.setDirectorsCutActive(false);
    lenis.start();
    updateDirectorsCutButton();
  };

  const startDirectorsCut = (fromTop = false) => {
    if (isDirectorsCutPlaying) {
      stopDirectorsCut();
      return;
    }

    const maxScroll = getMaxScroll();
    let startY = window.scrollY;
    if (fromTop || startY > maxScroll * 0.92) {
      startY = 0;
      window.scrollTo(0, 0);
      director.setScrollProgress(0);
    }

    lenis.stop();
    isDirectorsCutPlaying = true;
    director.setDirectorsCutActive(true);
    updateDirectorsCutButton();
    sound.playTick(1.15);

    const scrollProxy = { y: startY };
    const syncY = () => {
      window.scrollTo(0, scrollProxy.y);
      director.setScrollProgress(Math.max(0, Math.min(1, scrollProxy.y / maxScroll)));
    };

    const tl = gsap.timeline({
      onComplete: () => {
        isDirectorsCutPlaying = false;
        directorTimeline = null;
        director.setDirectorsCutActive(false);
        lenis.start();
        updateDirectorsCutButton();
      },
    });

    const beats: Array<{
      chapter: number;
      dur: number;
      ease: string;
      hold?: number;
      onReach?: () => void;
    }> = [
      { chapter: 1, dur: 3.4, ease: 'power2.inOut', hold: 0.6, onReach: () => director.cycleAperture() },
      { chapter: 2, dur: 4.0, ease: 'power2.inOut', hold: 0.6 },
      { chapter: 3, dur: 3.6, ease: 'power1.inOut' },
      { chapter: 4, dur: 3.5, ease: 'none' },
      { chapter: 5, dur: 3.5, ease: 'power2.inOut' },
      {
        chapter: 6,
        dur: 3.6,
        ease: 'power3.out',
        hold: 2.6,
        onReach: () => {
          director.swapLens('85mm');
          window.setTimeout(() => {
            if (isDirectorsCutPlaying) director.toggleEvf(true);
          }, 950);
          window.setTimeout(() => {
            if (isDirectorsCutPlaying) director.fireShutter();
          }, 1900);
        },
      },
      {
        chapter: 7,
        dur: 4.2,
        ease: 'power2.inOut',
        hold: 4.4,
        onReach: () => {
          director.triggerGyroPulse();
          window.setTimeout(() => {
            if (isDirectorsCutPlaying) director.toggleIbisAssembly(true);
          }, 1200);
          window.setTimeout(() => {
            if (isDirectorsCutPlaying) director.toggleIbisAssembly(false);
          }, 3050);
        },
      },
      { chapter: 8, dur: 3.8, ease: 'power3.out' },
    ];

    const durMul = reducedMotion ? 0.35 : 1.0;
    let cursorY = startY;

    for (const beat of beats) {
      const targetY = (beat.chapter / (CHAPTERS.length - 1)) * maxScroll;
      if (targetY <= cursorY + 12) continue;
      const segRatio = Math.min(1, (targetY - cursorY) / (maxScroll / (CHAPTERS.length - 1)));
      tl.to(scrollProxy, {
        y: targetY,
        duration: Math.max(0.9, beat.dur * segRatio * durMul),
        ease: beat.ease,
        onUpdate: syncY,
      });
      if (beat.onReach) tl.call(beat.onReach);
      if (beat.hold) tl.to({}, { duration: beat.hold * durMul });
      cursorY = targetY;
    }

    directorTimeline = tl;
  };

  directorsBtn?.addEventListener('click', () => startDirectorsCut(false));
  replayFilmBtn?.addEventListener('click', () => startDirectorsCut(true));

  const cancelOnUserScroll = () => {
    if (isDirectorsCutPlaying) stopDirectorsCut();
  };
  window.addEventListener('wheel', cancelOnUserScroll, { passive: true });
  window.addEventListener('touchstart', cancelOnUserScroll, { passive: true });

  // --- Wire Mechanical Action Triggers ---
  const triggerAction = (action: string) => {
    switch (action) {
      case 'aperture':
        director.cycleAperture();
        break;
      case 'toggle-lens-explode':
        director.toggleLensAssembly();
        break;
      case 'bayonet-demo':
        director.triggerBayonetDemo();
        break;
      case 'shutter':
        director.fireShutter();
        break;
      case 'toggle-evf':
        director.toggleEvf();
        break;
      case 'toggle-explode':
        director.toggleExplodeChassis();
        break;
      case 'gyro-pulse':
        director.triggerGyroPulse();
        break;
      case 'toggle-ibis-explode':
        director.toggleIbisAssembly();
        break;
      case 'toggle-orbit':
        director.toggleOrbit();
        break;
    }
  };

  document.querySelectorAll<HTMLElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action) triggerAction(action);
    });
  });

  const bindLensButtons = (selector: string, attr: 'lens' | 'configLens') => {
    document.querySelectorAll<HTMLButtonElement>(selector).forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset[attr] as LensId | undefined;
        if (id) director.swapLens(id);
      });
    });
  };
  bindLensButtons('[data-lens]', 'lens');
  bindLensButtons('[data-config-lens]', 'configLens');

  soundBtn?.addEventListener('click', () => {
    const active = sound.toggle();
    soundBtn.classList.toggle('is-active', active);
    if (soundLabel) soundLabel.textContent = active ? 'Sound: On' : 'Sound: Off';
  });

  lightingBtn?.addEventListener('click', () => director.cycleLightingMode());
  quickShutterBtn?.addEventListener('click', () => director.fireShutter());
  quickExplodeBtn?.addEventListener('click', () => {
    const snap = director.getSnapshot();
    if (snap.activeChapter === 1) {
      director.toggleLensAssembly();
    } else if (snap.activeChapter === 7) {
      director.toggleIbisAssembly();
    } else {
      director.toggleExplodeChassis();
    }
  });
  quickOrbitBtn?.addEventListener('click', () => director.toggleOrbit());

  // --- Native Accessible Modal Dialog (#specs-dialog) ---
  if (specsDialogEl) {
    const modal = enhanceModalDialog(specsDialogEl, {
      onOpen: () => {
        stopDirectorsCut();
        lenis.stop();
        sound.playTick(1.1);
        if (reserveStatus) reserveStatus.textContent = '';
      },
      onClose: () => {
        lenis.start();
        sound.playTick(0.85);
      },
    });

    openSpecsBtn?.addEventListener('click', () => modal.open());
    finaleCtaBtn?.addEventListener('click', () => modal.open());
    closeSpecsBtn?.addEventListener('click', () => void modal.close());
    configEvfToggle?.addEventListener('click', () => director.toggleEvf());

    reserveBtn?.addEventListener('click', () => {
      const snap = director.getSnapshot();
      const spec = LENS_SPECS[snap.lensId];
      sound.playShutter();
      if (reserveStatus) {
        reserveStatus.textContent = `Build locked: HELIOS M-09 + ${spec.shortLabel}${
          snap.evfAttached ? ' + EVF-09' : ''
        } · Allocation #M09-${String(1040 + snap.shotCount)}`;
      }
    });
  }

  // --- Synchronize DOM State with StageDirector Snapshot ---
  function syncUI(snap: StageStateSnapshot): void {
    if (snap.ready && stageLoader && !stageLoader.classList.contains('is-ready')) {
      stageLoader.classList.add('is-ready');
    }

    document.body.dataset.theme = snap.effectiveTheme;
    document.body.classList.toggle('is-orbiting', snap.orbitEnabled);
    if (orbitHint) orbitHint.hidden = !snap.orbitEnabled;

    const chapterMeta = CHAPTERS[snap.activeChapter] ?? CHAPTERS[0];
    if (sceneCounterEl) sceneCounterEl.textContent = chapterMeta.code;

    if (telemetryEl) {
      const spec = LENS_SPECS[snap.lensId];
      telemetryEl.textContent = `${spec.shortLabel} · ${snap.apertureLabel} · #${String(
        snap.shotCount
      ).padStart(4, '0')} · ${snap.effectiveTheme.toUpperCase()}`;
    }

    if (scrollCueLabel) {
      scrollCueLabel.textContent =
        snap.activeChapter === CHAPTERS.length - 1
          ? 'Back to Top'
          : snap.activeChapter === 0
            ? 'Scroll'
            : 'Discover';
    }

    document.querySelectorAll<HTMLElement>('.rail-dot').forEach((dot) => {
      dot.classList.toggle('is-active', Number(dot.dataset.jump) === snap.activeChapter);
    });

    const navAnchor =
      snap.activeChapter === 3 || snap.activeChapter === 4 || snap.activeChapter === 5
        ? 3
        : snap.activeChapter;
    document.querySelectorAll<HTMLElement>('.nav-link').forEach((link) => {
      link.classList.toggle('is-active', Number(link.dataset.jump) === navAnchor);
    });

    document.querySelectorAll<HTMLElement>('[data-bind="aperture"]').forEach((el) => {
      el.textContent = snap.apertureLabel;
    });
    document.querySelectorAll<HTMLElement>('[data-bind="lens-explode-label"]').forEach((el) => {
      el.textContent = snap.lensReassembled ? 'Explode optical core' : 'Assemble optical core';
    });
    document.querySelectorAll<HTMLElement>('[data-bind="ibis-explode-label"]').forEach((el) => {
      el.textContent = snap.ibisAssembled ? 'Disassemble sensor core' : 'Assemble sensor core';
    });
    document.querySelectorAll<HTMLElement>('[data-bind="lens-full-name"]').forEach((el) => {
      el.textContent = LENS_SPECS[snap.lensId].name;
    });

    document.querySelectorAll<HTMLElement>('[data-lens]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.lens === snap.lensId);
    });
    document.querySelectorAll<HTMLElement>('[data-config-lens]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.configLens === snap.lensId);
    });

    if (labEvfBtn) {
      labEvfBtn.textContent = snap.evfAttached ? '− Eject EVF Prism' : '+ Attach EVF Prism';
      labEvfBtn.classList.toggle('is-selected', snap.evfAttached);
    }
    if (labExplodeBtn) {
      labExplodeBtn.textContent = snap.explodedChassis ? 'Reassemble Chassis' : 'Explode Chassis';
      labExplodeBtn.classList.toggle('is-selected', snap.explodedChassis);
    }
    if (quickExplodeBtn) {
      const explodeActive =
        snap.activeChapter === 1
          ? !snap.lensReassembled
          : snap.activeChapter === 7
            ? !snap.ibisAssembled
            : snap.explodedChassis;
      quickExplodeBtn.classList.toggle('is-active', explodeActive);
    }
    if (quickOrbitBtn) {
      quickOrbitBtn.classList.toggle('is-active', snap.orbitEnabled);
    }
    if (lightingLabel) {
      const map = { studio: 'Rig: Studio', noir: 'Rig: Noir', xray: 'Rig: X-Ray' };
      lightingLabel.textContent = map[snap.lightingMode];
      lightingBtn?.classList.toggle('is-active', snap.lightingMode !== 'studio');
    }

    if (configEvfToggle) {
      configEvfToggle.textContent = snap.evfAttached ? 'EVF Added' : 'Add EVF';
      configEvfToggle.classList.toggle('is-active', snap.evfAttached);
    }
    if (dialogPriceEl) {
      const total = BASE_PRICE + LENS_UPCHARGE[snap.lensId] + (snap.evfAttached ? EVF_UPCHARGE : 0);
      dialogPriceEl.textContent = `$${total.toLocaleString('en-US')}`;
    }
    if (dialogShotEl) {
      dialogShotEl.textContent = `#${String(snap.shotCount).padStart(4, '0')} Frames Tested`;
    }
  }

  syncUI(director.getSnapshot());
  updateScroll();
}

bootstrap();
