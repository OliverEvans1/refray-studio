import './styles/refray-hero.css';
import './styles/refray-sections.css';
import { RefrayScene } from './refray/scene';
import { mountStudioSections } from './refray/sections';
import { ScrollTimeline } from './refray/scroll-timeline';

mountStudioSections();

const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas');
const stage = document.querySelector<HTMLElement>('.story-stage');
const story = document.querySelector<HTMLElement>('#refray-page');
const status = document.querySelector<HTMLElement>('#scene-status');
const menu = document.querySelector<HTMLButtonElement>('.menu-toggle');
const nav = document.querySelector<HTMLElement>('.site-nav');
const chapters = [...document.querySelectorAll<HTMLElement>('#refray-page > .chapter')];

if (!canvas || !stage || !status || !story || chapters.length !== 8) throw new Error('REFRAY section experience markup is incomplete.');

nav?.classList.remove('is-open', 'is-collapsed');
menu?.setAttribute('aria-expanded', 'false');
menu?.setAttribute('aria-label', 'Open navigation');

let refrayScene: RefrayScene | undefined;
let frame = 0;
let lastFrame = 0;
let inViewport = true;

function renderLoop(time: number) {
  if (!refrayScene || document.hidden || !inViewport) {
    frame = 0;
    return;
  }
  frame = requestAnimationFrame(renderLoop);
  // Let mobile devices use the display's normal 60 Hz cadence. Render quality
  // is scaled independently in RefrayScene.resize instead of throttling input.
  const interval = 1000 / 60;
  const elapsed = time - lastFrame;
  if (elapsed < interval - 0.5) return;
  lastFrame = elapsed > interval * 2 ? time : lastFrame + interval;
  if (window.__refrayPerfBegin) window.__refrayPerfBegin(time, refrayScene.getPerformanceSnapshot());
  try {
    if (!refrayScene.performancePaused) refrayScene.render(time);
  } finally {
    window.__refrayPerfEnd?.(time);
  }
}

function startRenderLoop() {
  if (!frame && refrayScene && !document.hidden && inViewport) frame = requestAnimationFrame(renderLoop);
}

function stopRenderLoop() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

try {
  if (new URLSearchParams(location.search).get('perf') === '1') {
    const { startPerformanceDiagnostics } = await import('./refray/performance-diagnostics');
    startPerformanceDiagnostics();
  }
  refrayScene = new RefrayScene(canvas, stage);
  if (new URLSearchParams(location.search).get('perf') === '1') {
    window.__refrayPerfRegisterRenderer?.(refrayScene.renderer);
    window.__refrayPerfApplyVariant = variant => refrayScene?.setPerformanceVariant(variant);
  }
  const timeline = new ScrollTimeline();
  timeline.measure(chapters);
  const resizeObserver = new ResizeObserver(() => {
    timeline.measure(chapters);
    refrayScene?.resize();
    syncScroll();
  });
  resizeObserver.observe(stage);
  resizeObserver.observe(story);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    inViewport = entry.isIntersecting;
    if (inViewport) startRenderLoop();
    else stopRenderLoop();
  }, { threshold: 0 });
  visibilityObserver.observe(story);

  let manualProgress: number | null = null;
  const computeScrollProgress = () => timeline.progress(window.scrollY);
  const syncScroll = () => {
    if (manualProgress !== null) return;
    refrayScene?.setScrollProgress(computeScrollProgress());
    startRenderLoop();
  };
  window.addEventListener('scroll', syncScroll, { passive: true });
  window.addEventListener('resize', syncScroll, { passive: true });
  window.addEventListener('pointermove', (event) => refrayScene?.pointerMove(event.clientX, event.clientY), { passive: true });
  window.addEventListener('pointerdown', (event) => refrayScene?.pointerDown(event.clientX, event.clientY), { passive: true });
  const releaseTouch = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') refrayScene?.pointerLeave();
  };
  window.addEventListener('pointerup', releaseTouch, { passive: true });
  window.addEventListener('pointercancel', releaseTouch, { passive: true });
  document.addEventListener('pointerleave', () => refrayScene?.pointerLeave(), { passive: true });

  window.addEventListener('pagehide', () => {
    stopRenderLoop();
    window.removeEventListener('scroll', syncScroll);
    window.removeEventListener('resize', syncScroll);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    refrayScene?.dispose();
  }, { once: true });

  const scene = refrayScene;
  await scene.load();
  story.dataset.cinematic = 'ready';
  status.classList.add('is-hidden');
  timeline.measure(chapters);
  syncScroll();
  refrayScene.setScrollProgress(computeScrollProgress(), true);
  (window as Window & {
    __refrayInspect?: () => ReturnType<RefrayScene['inspect']>;
    __refraySetProgress?: (p: number | null) => void;
  }).__refrayInspect = () => scene.inspect();
  if (new URLSearchParams(location.search).get('perf') === '1') {
    const initialVariant = new URLSearchParams(location.search).get('variant');
    if (initialVariant && initialVariant !== 'A') await scene.setPerformanceVariant(initialVariant);
  }
  (window as Window & {
    __refraySetProgress?: (p: number | null) => void;
  }).__refraySetProgress = (p: number | null) => {
    manualProgress = p;
    if (p !== null) refrayScene?.setScrollProgress(p, true);
    else syncScroll();
  };
  if (import.meta.env.DEV) {
    (window as Window & {
      __refraySetSection06Trajectory?: (variant: 'straight' | 'arc' | 'flyby') => void;
      __refraySetSection07Trajectory?: (variant: 'linear' | 'cinematic-arc' | 'wide-reveal') => void;
    }).__refraySetSection06Trajectory = (variant) => refrayScene?.setSection06Trajectory(variant);
    (window as Window & {
      __refraySetSection07Trajectory?: (variant: 'linear' | 'cinematic-arc' | 'wide-reveal') => void;
    }).__refraySetSection07Trajectory = (variant) => refrayScene?.setSection07Trajectory(variant);
  }
  startRenderLoop();
} catch (error) {
  delete story.dataset.cinematic;
  console.error('REFRAY section scene could not start:', error);
  status.textContent = 'The glass models could not load. The studio story remains available below.';
  status.classList.add('is-error');
  refrayScene?.dispose();
}

menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  nav?.classList.toggle('is-open', open);
  nav?.classList.toggle('is-collapsed', !open);
});

nav?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    menu?.setAttribute('aria-expanded', 'false');
    menu?.setAttribute('aria-label', 'Open navigation');
    nav.classList.remove('is-open');
    nav.classList.add('is-collapsed');
  });
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopRenderLoop();
  else startRenderLoop();
});

