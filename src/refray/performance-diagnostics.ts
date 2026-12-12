import { Vector2 } from 'three';

type PerfVariant = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I20' | 'I10' | 'I5' | 'J' | 'K' | 'L' | 'M' | 'N';
type FrameSample = { interval: number; renderMs: number; calls: number; triangles: number; section: number };
type TargetSample = { width: number; height: number; samples: number; depth: boolean; format: number; type: number };
type Inspect = { scene: number; progress: number; targetProgress: number; ready: boolean; triangles?: number };
type FrameState = { scene: number; progress: number; ready: boolean; environmentMap?: { width: number | null; height: number | null } | null; videoTexture?: { width: number | null; height: number | null } | null };
type RendererLike = {
  getContext(): WebGLRenderingContext | WebGL2RenderingContext;
  getDrawingBufferSize(target: { x: number; y: number }): { x: number; y: number };
  getPixelRatio(): number;
  transmissionResolutionScale: number;
  setRenderTarget(target: any, ...args: any[]): unknown;
};

declare global {
  interface Window {
    __refrayInspect?: () => Inspect;
    __refrayPerfBegin?: (time: number, scene: FrameState) => void;
    __refrayPerfEnd?: (time: number) => void;
    __refrayPerfRegisterRenderer?: (renderer: RendererLike) => void;
    __refrayPerfApplyVariant?: (variant: PerfVariant) => Promise<void> | void;
    __refrayPerfRendererReady?: () => void;
  }
}

const MAX_SAMPLES = 36_000;
const PANEL_INTERVAL_MS = 1_000;
const GAP_LIMIT_MS = 1_000;
const labels: Record<PerfVariant, string> = {
  A: 'A · Baseline', B: 'B · Lean optical material', C: 'C · Transmission off', D: 'D · Transmission 0.30×',
  E: 'E · Dispersion off', F: 'F · Deformation off', G: 'G · Floor lighting off', H: 'H · Video off',
  I20: 'I · Geometry ~20k', I10: 'I · Geometry ~10k', I5: 'I · Geometry ~5k',
  J: 'J · Secondary lens pass off', K: 'K · Panel hidden', L: 'L · Experimental bundle',
  M: 'M · WebGL paused / DOM baseline', N: 'N · CSS compositor effects off',
};

const triangleCount = (gl: WebGLRenderingContext | WebGL2RenderingContext, mode: number, count: number) => {
  if (mode === gl.TRIANGLES) return Math.floor(count / 3);
  if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN) return Math.max(0, count - 2);
  return 0;
};
const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};
const stats = (samples: FrameSample[]) => {
  const durations = samples.map(sample => sample.interval).filter(value => value > 0 && value <= GAP_LIMIT_MS);
  const avgMs = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0;
  const tail = durations.length ? durations.slice().sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(durations.length * .01))) : [];
  const lowMs = tail.length ? tail.reduce((sum, value) => sum + value, 0) / tail.length : 0;
  return {
    frames: durations.length,
    averageFps: avgMs ? 1_000 / avgMs : null,
    onePercentLowFps: lowMs ? 1_000 / lowMs : null,
    p95FrameMs: percentile(durations, .95),
    p99FrameMs: percentile(durations, .99),
  };
};
const chapterId = (index: number) => document.querySelectorAll<HTMLElement>('#refray-page > .chapter')[index]?.id ?? `section-${index + 1}`;

export function startPerformanceDiagnostics() {
  const samples: FrameSample[] = [];
  const bySection = new Map<number, FrameSample[]>();
  const scrollLatency: number[] = [];
  const renderTargets = new Map<string, TargetSample>();
  const rendererInfo: Record<string, unknown> = {};
  let activeSection = 0;
  let previousSection = 0;
  let latest: FrameSample | undefined;
  let pendingCalls = 0;
  let pendingTriangles = 0;
  let collectingFrame = false;
  let previousRenderTime = 0;
  let previousProgress = 0;
  let pendingInputAt = 0;
  let lastScrollResponse: number | null = null;
  let observedScrollY = window.scrollY;
  let scrollDirections = { down: 0, up: 0 };
  let lastTouchY: number | null = null;
  let lastDirectionalInputAt = 0;
  let renderer: RendererLike | undefined;
  let targetGl: WebGLRenderingContext | WebGL2RenderingContext | undefined;
  let activeVariant: PerfVariant = 'A';
  let variantChangedAt = performance.now();
  let renderCpuMs = 0;

  const pushSample = (sample: FrameSample) => {
    samples.push(sample);
    if (samples.length > MAX_SAMPLES) samples.shift();
    const section = bySection.get(sample.section) ?? [];
    section.push(sample);
    if (section.length > MAX_SAMPLES) section.shift();
    bySection.set(sample.section, section);
    latest = sample;
  };

  // Count all WebGL draw calls only between actual RefrayScene.render() boundaries.
  const drawMethods = ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!Context) continue;
    for (const method of drawMethods) {
      const prototype = Context.prototype as unknown as Record<string, (...args: number[]) => void>;
      const original = prototype[method];
      if (typeof original !== 'function' || (original as typeof original & { __refrayPerf?: boolean }).__refrayPerf) continue;
      const wrapped = function (this: WebGLRenderingContext | WebGL2RenderingContext, ...args: number[]) {
        if (collectingFrame && this === targetGl) {
          const elementDraw = method.includes('Elements');
          const countIndex = method === 'drawRangeElements' ? 3 : elementDraw ? 1 : 2;
          const instances = method.includes('Instanced') ? args[3] ?? 1 : 1;
          pendingCalls++;
          pendingTriangles += triangleCount(this, args[0] ?? 0, args[countIndex] ?? 0) * instances;
        }
        return original.apply(this, args);
      };
      Object.defineProperty(wrapped, '__refrayPerf', { value: true });
      prototype[method] = wrapped;
    }
  }

  window.__refrayPerfRegisterRenderer = (next) => {
    renderer = next;
    targetGl = next.getContext();
    const gl = targetGl;
    const debug = gl.getExtension('WEBGL_debug_renderer_info') as (WEBGL_debug_renderer_info & { UNMASKED_VENDOR_WEBGL: number; UNMASKED_RENDERER_WEBGL: number }) | null;
    const extensionNames = gl.getSupportedExtensions() ?? [];
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    rendererInfo.webglVersion = gl.getParameter(gl.VERSION);
    rendererInfo.shadingLanguage = gl.getParameter(gl.SHADING_LANGUAGE_VERSION);
    rendererInfo.vendor = debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    rendererInfo.renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    rendererInfo.maxTextureSize = maxTextureSize;
    rendererInfo.maxRenderbufferSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    rendererInfo.maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    rendererInfo.maxSamples = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
      ? gl.getParameter(gl.MAX_SAMPLES) : null;
    rendererInfo.extensions = extensionNames;
    rendererInfo.halfFloatColorBuffer = extensionNames.includes('EXT_color_buffer_half_float') || extensionNames.includes('EXT_color_buffer_float');
    rendererInfo.floatTexture = extensionNames.includes('OES_texture_float') || extensionNames.includes('EXT_color_buffer_float');
    rendererInfo.halfFloatTexture = extensionNames.includes('OES_texture_half_float') || extensionNames.includes('EXT_color_buffer_half_float');
    rendererInfo.gpuTimerExtension = extensionNames.includes('EXT_disjoint_timer_query_webgl2') || extensionNames.includes('EXT_disjoint_timer_query');
    rendererInfo.transmissionResolutionScale = next.transmissionResolutionScale;
    const originalSetTarget = next.setRenderTarget.bind(next);
    next.setRenderTarget = (target, ...args) => {
      if (collectingFrame && target) {
        const format = target.texture?.format ?? -1;
        const type = target.texture?.type ?? -1;
        const entry = { width: target.width, height: target.height, samples: target.samples ?? 0,
          depth: target.depthBuffer ?? false, format, type };
        renderTargets.set(`${entry.width}x${entry.height}:s${entry.samples}:f${format}:t${type}`, entry);
      }
      return originalSetTarget(target, ...args);
    };
    window.__refrayPerfRendererReady?.();
  };

  window.__refrayPerfBegin = (time, inspection) => {
    if (inspection.environmentMap) rendererInfo.environmentMap = inspection.environmentMap;
    if (inspection.videoTexture) rendererInfo.videoTexture = inspection.videoTexture;
    if (previousRenderTime) {
      const interval = time - previousRenderTime;
      // Discard the first three seconds after a mode switch to exclude shader/LOD warm-up.
      if (interval > 0 && interval <= GAP_LIMIT_MS && performance.now() - variantChangedAt > 3_000) {
        pushSample({ interval, renderMs: renderCpuMs, calls: pendingCalls, triangles: pendingTriangles, section: previousSection });
      }
    }
    previousRenderTime = time;
    activeSection = Math.max(0, Math.round(inspection.scene) - 1);
    previousSection = activeSection;
    const progress = inspection.progress;
    if (pendingInputAt && Math.abs(progress - previousProgress) >= .01) {
      lastScrollResponse = performance.now() - pendingInputAt;
      if (lastScrollResponse <= GAP_LIMIT_MS) scrollLatency.push(lastScrollResponse);
      if (scrollLatency.length > 2_000) scrollLatency.shift();
      pendingInputAt = 0;
    } else if (pendingInputAt && performance.now() - pendingInputAt > GAP_LIMIT_MS) pendingInputAt = 0;
    previousProgress = progress;
    pendingCalls = 0;
    pendingTriangles = 0;
    collectingFrame = true;
    renderCpuMs = -performance.now();
  };
  window.__refrayPerfEnd = () => {
    if (!collectingFrame) return;
    renderCpuMs += performance.now();
    collectingFrame = false;
    if (renderer) rendererInfo.transmissionResolutionScale = renderer.transmissionResolutionScale;
  };

  const markScroll = () => { if (!pendingInputAt) pendingInputAt = performance.now(); };
  const noteDirection = (direction: 'down' | 'up') => {
    scrollDirections[direction]++;
    lastDirectionalInputAt = performance.now();
  };
  const onWheel = (event: WheelEvent) => {
    markScroll();
    if (event.deltaY > 1) noteDirection('down');
    else if (event.deltaY < -1) noteDirection('up');
  };
  const onTouchStart = (event: TouchEvent) => { lastTouchY = event.touches[0]?.clientY ?? null; };
  const onTouchMove = (event: TouchEvent) => {
    markScroll();
    const currentY = event.touches[0]?.clientY;
    if (typeof currentY === 'number' && lastTouchY !== null) {
      if (currentY < lastTouchY - 1) noteDirection('down');
      else if (currentY > lastTouchY + 1) noteDirection('up');
      lastTouchY = currentY;
    }
  };
  const onTouchEnd = () => { lastTouchY = null; };
  const recordScrollDirection = () => {
    const currentY = window.scrollY;
    if (performance.now() - lastDirectionalInputAt > 120) {
      if (currentY > observedScrollY + 1) scrollDirections.down++;
      else if (currentY < observedScrollY - 1) scrollDirections.up++;
    }
    observedScrollY = currentY;
  };
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  window.addEventListener('scroll', markScroll, { passive: true });
  window.addEventListener('scroll', recordScrollDirection, { passive: true });

  const panel = document.createElement('aside');
  panel.className = 'refray-perf-panel';
  panel.setAttribute('aria-label', 'REFRAY local performance diagnostics');
  panel.innerHTML = `<header><b>PERF · LOCAL A/B</b><span class="refray-perf-kpi">— FPS</span><button data-action="collapse" aria-label="Show or hide live details">⌄</button></header>
    <select aria-label="Diagnostic render variant">${Object.entries(labels).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>
    <div class="refray-perf-values"></div><footer><button data-action="reset">Reset sample</button><button data-action="copy">Copy report</button><button data-action="hide">Hide panel</button></footer>
    <small class="refray-perf-scenario">A/B: run both modes down Hero → Contact. After switching, return to Hero, press Reset, then repeat. Copy at Contact.</small><small>Mode changes save the previous run. Wait 3 sec after switching.</small><small class="refray-perf-status" role="status"></small>`;
  const style = document.createElement('style');
  style.textContent = `.refray-perf-panel{position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top,0px) + 72px);right:9px;width:min(292px,calc(100vw - 18px));max-height:70vh;overflow:auto;padding:10px;border:1px solid #91b6ff66;border-radius:12px;background:#070a11ed;color:#f1f5ff;box-shadow:0 12px 38px #0008;font:10px/1.35 ui-monospace,monospace;pointer-events:none;touch-action:pan-y}.refray-perf-panel header,.refray-perf-panel footer{display:flex;align-items:center;gap:5px;margin-bottom:7px}.refray-perf-panel header b{flex:1;color:#b8d0ff;letter-spacing:.08em}.refray-perf-kpi{color:#f5f7ff;font-variant-numeric:tabular-nums}.refray-perf-panel button,.refray-perf-panel select{min-height:32px;padding:5px 7px;border:1px solid #9dbcfb66;border-radius:7px;background:#111a2a;color:#f4f7ff;font:inherit;touch-action:manipulation;pointer-events:auto}.refray-perf-panel select{width:100%;margin-bottom:8px}.refray-perf-values{display:grid;grid-template-columns:1fr 1fr;gap:5px 8px}.refray-perf-value{min-width:0}.refray-perf-value span{display:block;color:#9daac0}.refray-perf-value strong{display:block;overflow-wrap:anywhere;color:#f6f8ff;font-size:11px;font-variant-numeric:tabular-nums}.refray-perf-panel footer{flex-wrap:wrap;margin:8px 0 0}.refray-perf-panel small{color:#aab5c7}.refray-perf-panel.is-compact .refray-perf-values,.refray-perf-panel.is-compact footer,.refray-perf-panel.is-compact small,.refray-perf-panel.is-collapsed select,.refray-perf-panel.is-collapsed .refray-perf-values,.refray-perf-panel.is-collapsed footer,.refray-perf-panel.is-collapsed small{display:none}.refray-perf-reopen{position:fixed;z-index:2147483647;right:9px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);padding:7px 10px;border:1px solid #9dbcfb66;border-radius:10px;background:#070a11ed;color:#fff;font:11px ui-monospace,monospace;touch-action:manipulation;pointer-events:auto}@media(max-width:600px){.refray-perf-panel{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);right:8px;width:min(272px,calc(100vw - 16px));max-height:62vh}.refray-perf-panel.is-compact{width:min(222px,calc(100vw - 16px));padding:6px 8px}.refray-perf-panel.is-compact header{margin:0}.refray-perf-panel.is-compact select{margin:5px 0 0;min-height:28px}}`;
  style.textContent += ':root.refray-perf-no-effects *,:root.refray-perf-no-effects *::before,:root.refray-perf-no-effects *::after{filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;mix-blend-mode:normal!important}';
  style.textContent += '.refray-perf-panel.is-compact .refray-perf-scenario{display:block;margin-top:6px;max-width:210px;font-size:9px;pointer-events:none}';
  document.head.append(style);
  document.body.append(panel);
  const values = panel.querySelector<HTMLElement>('.refray-perf-values')!;
  const variantSelect = panel.querySelector<HTMLSelectElement>('select')!;
  let reopen: HTMLButtonElement | null = null;

  const report = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas');
    const glSize = new Vector2();
    renderer?.getDrawingBufferSize(glSize);
    const helperTargets = [...renderTargets.values()].map(target => ({ ...target, pixelsPerAllocation: target.width * target.height }));
    const mainPixels = glSize.x * glSize.y;
    const helperPixels = helperTargets.reduce((sum, target) => sum + target.pixelsPerAllocation, 0);
    const cpuRenderTimes = samples.map(sample => sample.renderMs);
    const rendererString = String(rendererInfo.renderer ?? '');
    const payload = {
      title: 'REFRAY Android performance A/B session', capturedAt: new Date().toISOString(),
      variant: activeVariant, variantLabel: labels[activeVariant], browser: navigator.userAgent,
      viewport: `${innerWidth}x${innerHeight}`, devicePixelRatio: devicePixelRatio,
      diagnosticGraphicsVariantsSupported: innerWidth <= 700,
      rendererPixelRatio: renderer?.getPixelRatio() ?? null, webglResolution: canvas ? `${canvas.width}x${canvas.height}` : null,
      drawingBuffer: `${glSize.x}x${glSize.y}`, transmissionResolutionScale: renderer?.transmissionResolutionScale ?? null,
      estimatedPixelWork: { mainFramebufferPixels: mainPixels, observedHelperTargetAllocations: helperPixels,
        summedAllocationArea: mainPixels + helperPixels,
        caveat: 'Allocation-area estimate only. It does not equal shaded pixels, shader texture samples, overdraw, resolve or mipmap work.' },
      gpu: { ...rendererInfo, accelerationAssessment: /swiftshader|llvmpipe|softpipe|software/i.test(rendererString)
        ? 'software renderer string detected' : 'hardware acceleration cannot be confirmed from WebGL identifiers alone' },
      renderTargetsObserved: helperTargets,
      methodology: { frameInterval: 'delta between requestAnimationFrame timestamps at actual RefrayScene.render calls; dropped frames included',
        cpuRenderMs: 'JS wall time inside RefrayScene.render; excludes asynchronous GPU execution', drawCalls: 'wrapped WebGL draw calls counted inside each actual scene render, including Three.js transmission and secondary scene passes',
        percentiles: 'nearest-rank over at most the latest 36,000 valid rendered-frame intervals; gaps above 1 second excluded', scrollResponse: 'input event to first rendered scene progress change >= 0.01; app-level response, not photon/display latency',
        warmup: 'first 3 seconds after changing mode excluded from frame statistics', gpuTiming: 'support reported only; GPU timer queries are not run',
        directionCounts: 'counts wheel/touch input directions; position changes are a fallback for keyboard or scrollbar scrolling, and are not frame counts',
        postprocessing: 'no EffectComposer/post-processing pipeline was found; J isolates the visible secondary lens scene render',
        domOnly: 'M pauses RefrayScene.render and keeps the browser scroll/RAF running; scene-driven DOM overlays remain frozen, so this is a WebGL submission control, not a pure DOM-only recreation',
        cssCompositor: 'N disables CSS filter, backdrop-filter and mix-blend-mode rules within this page for comparison; this is an intentionally non-visual diagnostic mode' },
      session: { ...stats(samples), averageCpuRenderMs: cpuRenderTimes.length ? cpuRenderTimes.reduce((s,v)=>s+v,0)/cpuRenderTimes.length : null,
        p95CpuRenderMs: percentile(cpuRenderTimes,.95), p99CpuRenderMs: percentile(cpuRenderTimes,.99) },
      sections: [...bySection.entries()].sort(([a],[b]) => a-b).map(([index, frames]) => ({ section: chapterId(index), ...stats(frames),
        averageCpuRenderMs: frames.length ? frames.reduce((s,f)=>s+f.renderMs,0)/frames.length : null,
        averageDrawCalls: frames.length ? frames.reduce((s,f)=>s+f.calls,0)/frames.length : null, averageTriangles: frames.length ? frames.reduce((s,f)=>s+f.triangles,0)/frames.length : null })),
      scroll: { samples: scrollLatency.length, directionsSeen: { ...scrollDirections }, lastMs: lastScrollResponse, averageMs: scrollLatency.length ? scrollLatency.reduce((s,v)=>s+v,0)/scrollLatency.length : null, p95Ms: percentile(scrollLatency,.95) },
      sampleCount: samples.length, note: 'GPU/device identifiers are read locally and included only when the user explicitly copies this report. Nothing is transmitted by the diagnostic module.'
    };
    return payload;
  };

  const refreshPanel = () => {
    const recent = stats(samples.slice(-600));
    const current = latest;
    const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas');
    const rows: Array<[string,string]> = [
      ['Mode', labels[activeVariant]], ['Frames', String(samples.length)],
      ['Current FPS', current?.interval ? (1000/current.interval).toFixed(1) : '—'],
      ['Average / 1% low · 10s', `${recent.averageFps?.toFixed(1) ?? '—'} / ${recent.onePercentLowFps?.toFixed(1) ?? '—'}`],
      ['P95 / P99 · 10s', `${recent.p95FrameMs.toFixed(1)} / ${recent.p99FrameMs.toFixed(1)} ms`],
      ['Device / render DPR', `${devicePixelRatio.toFixed(2)} / ${renderer?.getPixelRatio().toFixed(2) ?? '—'}`],
      ['WebGL buffer', canvas ? `${canvas.width}×${canvas.height}` : '—'], ['Draws / triangles', current ? `${current.calls} / ${Math.round(current.triangles).toLocaleString()}` : '—'],
      ['Section', chapterId(activeSection)], ['Scroll latency', lastScrollResponse === null ? 'scroll to measure' : `${lastScrollResponse.toFixed(0)} ms last`],
      ['GPU', `${rendererInfo.renderer ?? 'collecting…'}`], ['Transmission target', `${renderer?.transmissionResolutionScale.toFixed(2) ?? '—'}× canvas`],
    ];
    panel.querySelector<HTMLElement>('.refray-perf-kpi')!.textContent = `${current?.interval ? (1000/current.interval).toFixed(0) : '—'} FPS`;
    values.innerHTML = rows.map(([label,value]) => `<div class="refray-perf-value"><span>${label.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))}</span><strong>${value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))}</strong></div>`).join('');
  };

  const saveVariantReport = () => {
    try { const current = report(); localStorage.setItem(`refray-perf:${activeVariant}`, JSON.stringify({ capturedAt: current.capturedAt, variant: current.variant, session: current.session, sections: current.sections, scroll: current.scroll })); } catch { /* local storage can be disabled */ }
  };
  const hidePanel = () => {
    panel.hidden = true;
    if (!reopen) { reopen = document.createElement('button'); reopen.className = 'refray-perf-reopen'; reopen.textContent = 'PERF'; reopen.onclick = () => { panel.hidden = false; reopen?.remove(); reopen = null; }; document.body.append(reopen); }
  };
  variantSelect.addEventListener('change', async () => {
    saveVariantReport();
    const next = variantSelect.value as PerfVariant;
    try { await window.__refrayPerfApplyVariant?.(next); }
    catch (error) {
      variantSelect.value = activeVariant;
      const notice = panel.querySelector<HTMLElement>('.refray-perf-status');
      if (notice) notice.textContent = `Mode ${next} failed: ${error instanceof Error ? error.message : String(error)}`;
      return;
    }
    activeVariant = next;
    variantChangedAt = performance.now();
    samples.length = 0; bySection.clear(); scrollLatency.length = 0; renderTargets.clear(); latest = undefined;
    scrollDirections = { down: 0, up: 0 }; observedScrollY = window.scrollY;
    previousRenderTime = 0; lastScrollResponse = null;
    refreshPanel();
    if (next === 'K') hidePanel();
  });
  panel.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
    saveVariantReport(); samples.length = 0; bySection.clear(); scrollLatency.length = 0; renderTargets.clear(); latest = undefined; previousRenderTime = 0; lastScrollResponse = null;
    scrollDirections = { down: 0, up: 0 }; observedScrollY = window.scrollY; refreshPanel();
  });
  panel.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
    const previousRuns: unknown[] = [];
    try { Object.keys(labels).filter(key => key !== activeVariant).forEach(key => { const saved = localStorage.getItem(`refray-perf:${key}`); if (saved) previousRuns.push(JSON.parse(saved)); }); } catch { /* ignore invalid or unavailable local history */ }
    const output = JSON.stringify({ ...report(), previousRuns }, null, 2);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(output); copied = true; }
    } catch { /* try the legacy browser clipboard, then show selectable text */ }
    if (!copied) {
      const area = document.createElement('textarea');
      area.value = output; area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0';
      document.body.append(area); area.focus(); area.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      area.remove();
    }
    const notice = panel.querySelector<HTMLElement>('.refray-perf-status');
    const button = panel.querySelector<HTMLButtonElement>('[data-action="copy"]');
    if (copied) {
      if (notice) notice.textContent = 'Report copied to clipboard.';
      if (button) { button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy report'; }, 1600); }
      return;
    }
    if (notice) notice.textContent = 'Clipboard blocked. Select and copy the report below.';
    const dialog = document.createElement('dialog');
    dialog.className = 'refray-perf-copy-dialog';
    dialog.setAttribute('aria-label', 'Copy performance report');
    dialog.innerHTML = `<form method="dialog"><strong>Copy performance report</strong><p>Clipboard access was blocked. The report is selected below; long-press it and choose Copy.</p><textarea readonly aria-label="Performance report text"></textarea><div><button type="button" data-action="select">Select all</button><button type="button" data-action="share">Share…</button><button type="submit">Done</button></div></form>`;
    dialog.querySelector<HTMLTextAreaElement>('textarea')!.value = output;
    const shareButton = dialog.querySelector<HTMLButtonElement>('[data-action="share"]')!;
    if (!navigator.share) shareButton.hidden = true;
    shareButton.addEventListener('click', async () => {
      try { await navigator.share?.({ title: 'REFRAY performance report', text: output }); }
      catch { /* user dismissed the share sheet or sharing is unavailable */ }
    });
    dialog.querySelector('[data-action="select"]')?.addEventListener('click', () => {
      const field = dialog.querySelector<HTMLTextAreaElement>('textarea')!;
      field.focus(); field.select();
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    const field = dialog.querySelector<HTMLTextAreaElement>('textarea')!;
    field.focus(); field.select();
  });
  panel.querySelector('[data-action="collapse"]')?.addEventListener('click', () => {
    panel.classList.toggle('is-compact');
    const button = panel.querySelector<HTMLButtonElement>('[data-action="collapse"]');
    if (button) button.textContent = panel.classList.contains('is-compact') ? '⌃' : '⌄';
  });
  panel.querySelector('[data-action="hide"]')?.addEventListener('click', hidePanel);
  const dialogStyle = document.createElement('style');
  dialogStyle.textContent = `.refray-perf-copy-dialog{position:fixed;z-index:2147483647;inset:50% auto auto 50%;transform:translate(-50%,-50%);width:min(92vw,560px);max-height:86dvh;padding:16px;border:1px solid #91b6ff88;border-radius:14px;background:#080b13;color:#f1f5ff;font:14px/1.45 system-ui,sans-serif;pointer-events:auto}.refray-perf-copy-dialog::backdrop{background:#000b}.refray-perf-copy-dialog form{display:grid;gap:10px}.refray-perf-copy-dialog p{margin:0;color:#c1cada}.refray-perf-copy-dialog textarea{width:100%;height:min(44dvh,360px);resize:vertical;padding:10px;border:1px solid #8da7d055;border-radius:8px;background:#05070c;color:#f1f5ff;font:11px/1.4 ui-monospace,monospace;user-select:text;-webkit-user-select:text}.refray-perf-copy-dialog form div{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}.refray-perf-copy-dialog button{min-height:40px;padding:8px 12px;border:1px solid #9dbcfb66;border-radius:8px;background:#111a2a;color:#fff;font:inherit;touch-action:manipulation}`;
  document.head.append(dialogStyle);

  const interval = window.setInterval(refreshPanel, PANEL_INTERVAL_MS);
  window.__refrayPerfRendererReady = refreshPanel;
  if (innerWidth <= 600) panel.classList.add('is-compact');
  const initialVariant = new URLSearchParams(location.search).get('variant');
  if (initialVariant && initialVariant in labels) {
    const key = initialVariant as PerfVariant;
    variantSelect.value = key;
    void (async () => { await window.__refrayPerfApplyVariant?.(key); activeVariant = key; variantChangedAt = performance.now(); })();
  }
  window.addEventListener('pagehide', () => {
    clearInterval(interval); saveVariantReport(); style.remove(); dialogStyle.remove(); panel.remove(); reopen?.remove();
    delete window.__refrayPerfBegin; delete window.__refrayPerfEnd; delete window.__refrayPerfApplyVariant;
  }, { once: true });
  refreshPanel();
}
