import './lab.css';
import { DEFAULT_GLASS, DEFAULT_LIGHTING_PRESET, DEFAULT_STUDIO, DEFAULT_VIDEO_OPTICS, GlassScene } from '../glass-engine';
import type {
  GlassContent, GlassMaterialParameters, GlassObject, GlassState, LightingPreset, OpticalModel, Quality, StudioParameters, VideoOpticsParameters,
} from '../glass-engine';
import { element, makeRange, paintRange, setupTabs } from './controls';
import type { RangeSpec } from './controls';

const root = element('lab');
const viewport = element('viewport');
const canvas = element<HTMLCanvasElement>('glass-canvas');
const status = element('renderer-status');
const message = element('viewport-message');
const hide = element<HTMLButtonElement>('hide-interface');
const hint = element('viewport-hint');
const inspector = element('inspector');
const transport = element('transport');
const resetView = element<HTMLButtonElement>('reset-view');
const baseURL = import.meta.env.BASE_URL;

function showStatus(live: boolean, explanation = '') {
  root.dataset.live = String(live);
  viewport.classList.toggle('ready', live);
  viewport.setAttribute('aria-busy', 'false');
  canvas.tabIndex = live ? 0 : -1;
  status.textContent = live ? 'WEBGL 2' : 'STILL PREVIEW';
  message.textContent = explanation;
  message.hidden = !explanation;
  inspector.inert = transport.inert = !live;
  resetView.disabled = !live;
  hint.hidden = !live;
}

function toggleInterface(hidden: boolean) {
  root.classList.toggle('cinema', hidden);
  hide.setAttribute('aria-expanded', String(!hidden));
  hide.querySelector('span')!.textContent = hidden ? 'Show UI' : 'Hide UI';
}

hide.addEventListener('click', () => toggleInterface(!root.classList.contains('cinema')));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && root.classList.contains('cinema')) {
    toggleInterface(false);
    hide.focus();
  }
});
setupTabs();
canvas.tabIndex = -1;
inspector.inert = transport.inert = resetView.disabled = true;
if (matchMedia('(pointer: coarse)').matches) hint.textContent = 'Drag to orbit · Pinch to zoom';

const fixed = (decimals: number) => (value: number) => value.toFixed(decimals);
const multiplier = (value: number) => `${value.toFixed(2)}×`;
const degrees = (value: number) => `${value}°`;
const radians = (value: number) => value * Math.PI / 180;
const percent = (value: number) => `${Math.round(value * 100)}%`;

function setupControls(scene: GlassScene, glass: GlassObject) {
  const progress = element<HTMLInputElement>('progress');
  const progressValue = element<HTMLOutputElement>('progress-value');
  const quality = element<HTMLSelectElement>('quality');
  const opticalModel = element<HTMLSelectElement>('optical-model');
  const lightingPreset = element<HTMLSelectElement>('lighting-preset');
  const currentState = element('current-state');
  const modes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]'));
  const scroll = element('scroll-test');
  const scrollToggle = element<HTMLButtonElement>('scroll-toggle');
  let programmaticScroll: number | undefined;
  const metrics = Object.fromEntries(
    ['fps', 'objects', 'meshes', 'calls', 'dpr', 'triangles'].map((key) => [key, element(`diag-${key}`)]),
  );
  const resetRanges: (() => void)[] = [];
  const materialRanges: { key: keyof GlassMaterialParameters; setValue: (value: number) => void }[] = [];
  const lensOptions = element<HTMLFieldSetElement>('lens-options');
  const lensControls = (['enabled', 'rear', 'core', 'front'] as const).map((setting) => ({
    setting, input: element<HTMLInputElement>(`lens-${setting}`),
  }));
  for (const { setting, input } of lensControls) {
    input.addEventListener('change', () => {
      glass.setInternalLenses({ [setting]: input.checked });
      sync();
    });
  }

  function material(key: keyof GlassMaterialParameters, label: string, min: number, max: number, step: number, format: RangeSpec['format']) {
    const setValue = makeRange(element('material-ranges'), {
      id: key, label, min, max, step, value: DEFAULT_GLASS[key], format,
      apply: (value) => glass.setMaterial({ [key]: value }),
    });
    materialRanges.push({ key, setValue });
  }
  material('ior', 'Refraction · IOR', 1, 2.4, 0.01, fixed(2));
  material('roughness', 'Roughness', 0, 0.5, 0.005, fixed(3));
  material('transmission', 'Transmission', 0, 1, 0.01, percent);
  material('thickness', 'Wall thickness', 0.025, 0.45, 0.005, fixed(3));
  const wallThickness = element<HTMLInputElement>('thickness');
  material('dispersion', 'Dispersion', 0, 0.4, 0.005, fixed(3));
  material('absorption', 'Absorption', 0, 4, 0.01, fixed(2));

  function studio(key: keyof StudioParameters, label: string, min: number, max: number, step: number, angle = false) {
    resetRanges.push(makeRange(element('studio-ranges'), {
      id: key, label, min, max, step, value: DEFAULT_STUDIO[key], format: angle ? degrees : multiplier,
      apply: (value) => scene.setLighting({ [key]: angle ? radians(value) : value }),
      commit: angle,
    }));
  }
  studio('intensity', 'Light intensity', 0, 2.6, 0.01);
  studio('azimuth', 'Light azimuth', -180, 180, 1, true);
  studio('elevation', 'Light elevation', -60, 60, 1, true);
  studio('exposure', 'Exposure', 0.25, 2.5, 0.01);

  const sceneRanges: RangeSpec[] = [
    { id: 'rotation', label: 'Rotation', min: -180, max: 180, step: 1, value: 0, format: degrees, apply: (v) => glass.setRotation(0, radians(v), 0) },
    { id: 'scale', label: 'Scale', min: 0.62, max: 1.22, step: 0.01, value: 1, format: multiplier, apply: (v) => glass.setScale(v) },
    { id: 'speed', label: 'Motion speed', min: 0.25, max: 2, step: 0.05, value: 1, format: multiplier, apply: (v) => glass.setSpeed(v) },
  ];
  for (const spec of sceneRanges) resetRanges.push(makeRange(element('scene-ranges'), spec));

  const media = setupMedia(glass);
  const videoMode = element<HTMLSelectElement>('video-mode');
  videoMode.addEventListener('change', () => glass.setVideoParameters({ mode: videoMode.value as VideoOpticsParameters['mode'] }));
  const videoRanges: { key: Exclude<keyof VideoOpticsParameters, 'mode'>; setValue: (value: number) => void }[] = [];
  const videoRange = (
    key: Exclude<keyof VideoOpticsParameters, 'mode'>, label: string, parent: string,
    min: number, max: number, step: number, format: RangeSpec['format'],
  ) => {
    const setValue = makeRange(element(parent), {
      id: `video-${key}`, label, min, max, step, value: glass.videoParameters[key], format,
      apply: (value) => glass.setVideoParameters({ [key]: value }),
    });
    videoRanges.push({ key, setValue });
  };
  videoRange('fill', 'Fill', 'video-projection-ranges', 0.35, 1.65, 0.01, multiplier);
  videoRange('contentDepth', 'Content depth', 'video-projection-ranges', 0, 1, 0.01, percent);
  videoRange('curvature', 'Curvature', 'video-projection-ranges', 0, 2.5, 0.01, multiplier);
  videoRange('refractionStrength', 'Refraction strength', 'video-projection-ranges', 0, 2.5, 0.01, multiplier);
  videoRange('edgeDistortion', 'Edge distortion', 'video-projection-ranges', 0, 2, 0.01, multiplier);
  videoRange('parallaxStrength', 'Parallax strength', 'video-projection-ranges', 0, 1.5, 0.01, multiplier);
  videoRange('scale', 'Scale', 'video-projection-ranges', 0.25, 2.5, 0.01, multiplier);
  videoRange('positionX', 'Position X', 'video-projection-ranges', -0.5, 0.5, 0.01, fixed(2));
  videoRange('positionY', 'Position Y', 'video-projection-ranges', -0.5, 0.5, 0.01, fixed(2));
  videoRange('rotation', 'Rotation', 'video-projection-ranges', -180, 180, 1, degrees);
  videoRange('brightness', 'Brightness', 'video-image-ranges', 0, 2, 0.01, multiplier);
  videoRange('contrast', 'Contrast', 'video-image-ranges', 0, 2, 0.01, multiplier);
  videoRange('saturation', 'Saturation', 'video-image-ranges', 0, 2, 0.01, multiplier);
  videoRange('opacity', 'Opacity', 'video-image-ranges', 0, 1, 0.01, percent);
  videoRange('surfaceReflectionStrength', 'Surface reflections', 'video-image-ranges', 0, 1.5, 0.01, multiplier);
  opticalModel.addEventListener('change', () => {
    glass.setOpticalModel(opticalModel.value as OpticalModel);
    sync();
  });
  lightingPreset.addEventListener('change', () => {
    scene.setLightingPreset(lightingPreset.value as LightingPreset);
    sync();
  });
  quality.addEventListener('change', () => scene.setQuality(quality.value as Quality));
  resetView.addEventListener('click', () => scene.resetView());
  for (const mode of modes) {
    mode.addEventListener('click', () => {
      glass.transitionTo(mode.dataset.mode as GlassState, { duration: mode.dataset.mode === 'reveal' ? 1.25 : 1.8 });
      sync();
    });
  }
  const play = element<HTMLButtonElement>('play');
  const reverse = element<HTMLButtonElement>('reverse');
  const pause = element<HTMLButtonElement>('pause');
  const go = (state: GlassState) => {
    glass.transitionTo(state);
    sync();
  };
  play.addEventListener('click', () => go('hover'));
  reverse.addEventListener('click', () => go('idle'));
  pause.addEventListener('click', () => { glass.pause(); sync(); });
  element('reset-all').addEventListener('click', () => {
    glass.reset();
    scene.setLighting(DEFAULT_STUDIO);
    scene.setLightingPreset(DEFAULT_LIGHTING_PRESET);
    scene.setQuality('auto');
    scene.setInteraction({ hover: true, orbit: true, ambientMotion: true });
    scene.resetView();
    media.reset();
    quality.value = 'auto';
    syncScrollPosition(0);
    for (const reset of resetRanges) reset();
    sync();
  });

  function seek(value: number) {
    scene.setInteraction({ hover: false });
    glass.setProgress(value);
    sync();
  }
  function syncScrollPosition(value: number) {
    const distance = scroll.scrollHeight - scroll.clientHeight;
    if (distance <= 0) return;
    const position = Math.round(distance * value);
    if (Math.abs(scroll.scrollTop - position) < 0.5) return;
    programmaticScroll = position;
    scroll.scrollTop = position;
  }
  progress.addEventListener('input', () => seek(progress.valueAsNumber));
  scrollToggle.addEventListener('click', () => {
    scroll.hidden = !scroll.hidden;
    scrollToggle.setAttribute('aria-expanded', String(!scroll.hidden));
    if (!scroll.hidden) {
      syncScrollPosition(glass.progress);
      scroll.focus({ preventScroll: true });
      if (matchMedia('(pointer: coarse)').matches) scroll.scrollIntoView({ block: 'nearest' });
    }
  });
  scroll.addEventListener('scroll', () => {
    const expected = programmaticScroll;
    programmaticScroll = undefined;
    if (expected !== undefined && Math.abs(scroll.scrollTop - expected) < 1) return;
    const distance = scroll.scrollHeight - scroll.clientHeight;
    if (!scroll.hidden && distance > 0) seek(scroll.scrollTop / distance);
  }, { passive: true });

  function sync() {
    opticalModel.value = glass.opticalModel;
    wallThickness.disabled = glass.opticalModel === 'solid';
    lightingPreset.value = scene.lightingPreset;
    const material = glass.materialParameters;
    for (const { key, setValue } of materialRanges) setValue(material[key]);
    const lensSettings = glass.internalLenses;
    lensOptions.disabled = !lensSettings.enabled;
    for (const { setting, input } of lensControls) input.checked = lensSettings[setting];
    const amount = glass.progress;
    videoMode.value = glass.videoParameters.mode;
    for (const { key, setValue } of videoRanges) setValue(glass.videoParameters[key]);
    if (Math.abs(progress.valueAsNumber - amount) > 0.0005) progress.value = String(amount);
    paintRange(progress);
    progressValue.value = `${String(Math.round(amount * 100)).padStart(3, '0')}%`;
    play.disabled = amount === 1;
    reverse.disabled = amount === 0;
    pause.disabled = glass.timeline.direction === 0;
    const visibleProgress = glass.hoverWeight;
    const state: GlassState = visibleProgress >= 0.88 ? 'active' : visibleProgress >= 0.06 ? 'reveal' : 'idle';
    currentState.textContent = state[0].toUpperCase() + state.slice(1);
    root.dataset.hover = String(state !== 'idle');
    for (const mode of modes) mode.setAttribute('aria-pressed', String(mode.dataset.mode === state));
    const diag = scene.diagnostics;
    metrics.fps.textContent = diag.fps ? String(diag.fps) : '—';
    metrics.objects.textContent = String(diag.objects);
    metrics.meshes.textContent = String(diag.meshes);
    metrics.calls.textContent = String(diag.calls);
    metrics.dpr.textContent = diag.dpr.toFixed(2);
    metrics.triangles.textContent = Intl.NumberFormat('en', { notation: 'compact' }).format(diag.triangles);
    quality.title = `Active profile: ${diag.quality}`;
    media.sync();
  }
  sync();
  const timer = window.setInterval(sync, 115);
  return () => { window.clearInterval(timer); media.dispose(); };
}

function setupMedia(glass: GlassObject) {
  const source = element<HTMLSelectElement>('content-source');
  const file = element<HTMLInputElement>('media-file');
  const picker = element('file-picker');
  const play = element<HTMLButtonElement>('media-play');
  const note = element('media-status');
  const timeline = element<HTMLInputElement>('video-timeline');
  const timeReadout = element<HTMLOutputElement>('video-time');
  const loop = element<HTMLInputElement>('video-loop');
  const speed = element<HTMLSelectElement>('video-speed');
  const videoControlRows = ['video-loop-row', 'video-speed-row', 'video-scrub-row'].map((id) => element(id));
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activeUrl: string | undefined;
  let revision = 0;
  let loadedMessage = '';
  let disposed = false;

  async function load(content: GlassContent, name = '', url?: string) {
    const version = ++revision;
    note.textContent = content.kind !== 'none' ? 'Loading media…' : '';
    try {
      await glass.setContent(content);
      if (disposed || version !== revision) return;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
      activeUrl = url;
      loadedMessage = name;
      play.hidden = content.kind !== 'video';
      glass.playContent(content.kind === 'video' && playing);
      play.textContent = playing ? 'Pause video' : 'Play video';
      note.textContent = loadedMessage;
    } catch (error) {
      if (!disposed && version === revision) {
        note.textContent = error instanceof Error ? error.message : 'Media could not be loaded.';
      }
    } finally {
      if (url && url !== activeUrl) URL.revokeObjectURL(url);
    }
  }

  source.addEventListener('change', () => {
    picker.hidden = source.value !== 'file';
    file.value = '';
    if (source.value === 'demo') {
      void load({ kind: 'video', url: `${baseURL}glass/optical-demo.mp4` }, 'Demo reel · muted loop');
    } else {
      void load({ kind: 'none' }, source.value === 'file' ? 'Choose a file from this device.' : '');
    }
  });
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    if (!selected) return;
    const kind = selected.type.startsWith('video/') ? 'video' : selected.type.startsWith('image/') ? 'image' : null;
    if (!kind) {
      note.textContent = 'Choose a browser-supported image or video.';
      return;
    }
    const url = URL.createObjectURL(selected);
    void load({ kind, url }, selected.name, url);
  });
  play.addEventListener('click', () => {
    playing = !playing || Boolean(glass.content.playbackError);
    glass.playContent(playing);
    play.textContent = playing ? 'Pause video' : 'Play video';
    note.textContent = loadedMessage;
  });
  loop.addEventListener('change', () => glass.setVideoLoop(loop.checked));
  speed.addEventListener('change', () => glass.setVideoSpeed(Number(speed.value)));
  timeline.addEventListener('input', () => {
    const duration = glass.content.videoDuration;
    if (duration > 0) glass.seekVideo(duration * timeline.valueAsNumber / 1000);
  });
  element<HTMLButtonElement>('video-reset').addEventListener('click', () => {
    glass.seekVideo(0);
    glass.setVideoSpeed(1);
    glass.setVideoLoop(true);
    speed.value = '1';
    loop.checked = true;
    glass.setVideoParameters(DEFAULT_VIDEO_OPTICS);
  });

  return {
    sync() {
      const duration = glass.content.videoDuration;
      const current = glass.content.videoTime ?? 0;
      const hasVideo = glass.content.videoTime !== null;
      videoControlRows.forEach((row) => { row.hidden = !hasVideo; });
      element<HTMLButtonElement>('video-reset').hidden = !hasVideo;
      if (hasVideo && document.activeElement !== timeline) {
        timeline.value = String(duration > 0 ? Math.round(current / duration * 1000) : 0);
      }
      timeReadout.value = `${formatTime(current)} / ${formatTime(duration)}`;
      if (play.hidden || !glass.content.playbackError) return;
      play.textContent = 'Play video';
      note.textContent = 'Video is paused by the browser. Select Play video to continue.';
    },
    reset() {
      source.value = 'none';
      picker.hidden = true;
      file.value = '';
      playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      timeline.value = '0';
      loop.checked = true;
      speed.value = '1';
      glass.setVideoParameters(DEFAULT_VIDEO_OPTICS);
      void load({ kind: 'none' });
    },
    dispose() {
      disposed = true;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    },
  };
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainder}`;
}

let dispose: (() => void) | undefined;
let scene: GlassScene | undefined;

async function start() {
  try {
    scene = new GlassScene(canvas, (lost) => {
      showStatus(!lost, lost ? 'The WebGL context was interrupted. The still preview is shown while the browser restores it.' : '');
    });
    const model = innerWidth < 720 ? 'optical-assembly-low.glb' : 'optical-assembly.glb';
    const glass = await scene.add('optical-sphere', `${baseURL}models/glass/${model}`);
    dispose = setupControls(scene, glass);
    if (import.meta.env.DEV) Object.assign(window, { glassLab: { scene, glass } });
    requestAnimationFrame(() => { if (scene) showStatus(true); });
  } catch (error) {
    scene?.dispose();
    scene = undefined;
    const reason = error instanceof Error && error.message === 'WebGL 2 is unavailable.'
      ? 'This browser could not start WebGL 2. The Cycles still is available for inspection.'
      : 'The 3D assembly could not load. Reload the page to try again.';
    showStatus(false, reason);
  }
}

void start();
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  dispose?.();
  scene?.dispose();
  scene = undefined;
});
