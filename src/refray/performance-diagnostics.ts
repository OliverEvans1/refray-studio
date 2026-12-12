type DrawFrame = {
  time: number;
  duration: number;
  calls: number;
  triangles: number;
  section: number;
};

type SectionStats = {
  frames: number;
  time: number;
  calls: number;
  triangles: number;
  durations: number[];
};

declare global {
  interface Window {
    __refrayInspect?: () => { scene: number; progress: number; drawCalls: number; triangles: number; ready: boolean };
  }
}

const MAX_SAMPLES = 36_000;
const FRAME_GAP_LIMIT = 1_000;
const FRAME_GROUP_GAP = 5;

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

const describeSection = (index: number) => {
  const chapters = [...document.querySelectorAll<HTMLElement>('#refray-page > .chapter')];
  return chapters[index]?.id || `section-${String(index + 1).padStart(2, '0')}`;
};

export function startPerformanceDiagnostics() {
  const chapters = [...document.querySelectorAll<HTMLElement>('#refray-page > .chapter')];
  const sectionStats = new Map<number, SectionStats>();
  const recentFrames: DrawFrame[] = [];
  const scrollResponses: number[] = [];
  let activeSection = 0;
  let firstDrawAt = 0;
  let latestFrame: DrawFrame | undefined;
  let pendingScrollAt = 0;
  let pendingScrollProgress = 0;
  let latestScrollResponse: number | undefined;
  let totalActiveFrameTime = 0;
  let totalActiveFrameCount = 0;

  const panel = document.createElement('aside');
  panel.className = 'refray-perf-panel';
  panel.setAttribute('aria-label', 'REFRAY performance diagnostics');
  panel.innerHTML = `
    <header class="refray-perf-header">
      <strong>PERF · LIVE</strong>
      <button type="button" class="refray-perf-copy" aria-label="Copy all performance results">Copy</button>
      <button type="button" class="refray-perf-collapse" aria-label="Collapse diagnostics">−</button>
    </header>
    <div class="refray-perf-values" aria-live="off"></div>
    <p class="refray-perf-foot">Scroll through the sections, then copy the session report.</p>`;

  const style = document.createElement('style');
  style.textContent = `
    .refray-perf-panel{position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top,0px) + 72px);right:9px;width:min(254px,calc(100vw - 18px));padding:10px 11px;border:1px solid #91b6ff55;border-radius:12px;background:#070a11dc;color:#f1f5ff;box-shadow:0 12px 38px #0008;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);font:10px/1.35 ui-monospace,SFMono-Regular,Consolas,monospace;pointer-events:none}
    .refray-perf-header{display:flex;align-items:center;gap:6px;margin-bottom:7px}.refray-perf-header strong{flex:1;color:#b8d0ff;font-size:10px;letter-spacing:.1em}
    .refray-perf-panel button{min-height:28px;padding:4px 8px;border:1px solid #9dbcfb66;border-radius:7px;background:#111a2acc;color:#f4f7ff;font:inherit;pointer-events:auto;touch-action:manipulation}
    .refray-perf-values{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px}.refray-perf-value{min-width:0}.refray-perf-label{display:block;color:#9daac0}.refray-perf-number{display:block;overflow-wrap:anywhere;color:#f6f8ff;font-size:11px;font-variant-numeric:tabular-nums}
    .refray-perf-foot{margin:7px 0 0;color:#9daac0;font-size:9px}.refray-perf-panel.is-collapsed .refray-perf-values,.refray-perf-panel.is-collapsed .refray-perf-foot{display:none}
    @media(max-width:600px){.refray-perf-panel{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);right:8px;width:min(224px,calc(100vw - 16px));padding:8px 9px}.refray-perf-values{gap:4px 8px}}
  `;
  document.head.append(style);
  document.body.append(panel);

  const values = panel.querySelector<HTMLElement>('.refray-perf-values');
  const copyButton = panel.querySelector<HTMLButtonElement>('.refray-perf-copy');
  const collapseButton = panel.querySelector<HTMLButtonElement>('.refray-perf-collapse');

  const saveFrame = (duration: number) => {
    if (!latestFrame || duration <= 0) return;
    latestFrame.duration = duration;
    recentFrames.push(latestFrame);
    if (recentFrames.length > MAX_SAMPLES) recentFrames.shift();

    const stats = sectionStats.get(latestFrame.section) ?? {
      frames: 0, time: 0, calls: 0, triangles: 0, durations: [],
    };
    stats.frames++;
    stats.time += duration;
    stats.calls += latestFrame.calls;
    stats.triangles += latestFrame.triangles;
    stats.durations.push(duration);
    if (stats.durations.length > MAX_SAMPLES) stats.durations.shift();
    sectionStats.set(latestFrame.section, stats);

    if (duration <= FRAME_GAP_LIMIT) {
      totalActiveFrameCount++;
      totalActiveFrameTime += duration;
    }
  };

  const recordDraw = (gl: WebGLRenderingContext | WebGL2RenderingContext, method: string, args: number[]) => {
    const now = performance.now();
    if (firstDrawAt && now - firstDrawAt > FRAME_GROUP_GAP) {
      saveFrame(now - firstDrawAt);
      latestFrame = {
        time: now,
        duration: 0,
        calls: 0,
        triangles: 0,
        section: activeSection,
      };
      firstDrawAt = now;
    } else if (!firstDrawAt) {
      firstDrawAt = now;
      latestFrame = { time: now, duration: 0, calls: 0, triangles: 0, section: activeSection };
    }

    const frame = latestFrame;
    if (!frame) return;
    const elementDraw = method.includes('Elements');
    const countIndex = method === 'drawRangeElements' ? 3 : elementDraw ? 1 : 2;
    const count = args[countIndex] ?? 0;
    const instances = method.includes('Instanced') ? args[3] ?? 1 : 1;
    frame.calls++;
    frame.triangles += triangleCount(gl, args[0] ?? 0, count) * instances;

    if (pendingScrollAt) {
      const currentProgress = window.__refrayInspect?.().progress;
      if (typeof currentProgress === 'number' && Number.isFinite(currentProgress)
        && Math.abs(currentProgress - pendingScrollProgress) >= 0.01) {
        latestScrollResponse = now - pendingScrollAt;
        if (latestScrollResponse <= FRAME_GAP_LIMIT) {
          scrollResponses.push(latestScrollResponse);
          if (scrollResponses.length > 2_000) scrollResponses.shift();
        }
        pendingScrollAt = 0;
      } else if (now - pendingScrollAt > FRAME_GAP_LIMIT) {
        pendingScrollAt = 0;
      }
    }
  };

  const drawMethods = ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!Context) continue;
    for (const method of drawMethods) {
      const prototype = Context.prototype;
      const original = prototype[method as keyof typeof prototype] as unknown as ((...args: number[]) => void) | undefined;
      if (typeof original !== 'function' || (original as typeof original & { __refrayPerf?: boolean }).__refrayPerf) continue;
      const wrapped = function (this: WebGLRenderingContext | WebGL2RenderingContext, ...args: number[]) {
        recordDraw(this, method, args);
        return original.apply(this, args);
      };
      Object.defineProperty(wrapped, '__refrayPerf', { value: true });
      Object.defineProperty(prototype, method, { ...Object.getOwnPropertyDescriptor(prototype, method), value: wrapped });
    }
  }

  const markScrollInput = () => {
    if (!pendingScrollAt) {
      pendingScrollAt = performance.now();
      pendingScrollProgress = window.__refrayInspect?.().progress ?? 0;
    }
  };
  window.addEventListener('wheel', markScrollInput, { passive: true });
  window.addEventListener('touchmove', markScrollInput, { passive: true });
  window.addEventListener('scroll', markScrollInput, { passive: true });

  const sectionName = (scene: number) => describeSection(Math.max(0, Math.min(chapters.length - 1, scene - 1)));
  const summary = (durations: number[]) => {
    const valid = durations.filter((duration) => duration > 0 && duration <= FRAME_GAP_LIMIT);
    const average = valid.length ? 1_000 / (valid.reduce((sum, duration) => sum + duration, 0) / valid.length) : 0;
    const slowCount = valid.length ? Math.max(1, Math.ceil(valid.length * 0.01)) : 0;
    const slowest = [...valid].sort((a, b) => b - a).slice(0, slowCount);
    const low = slowest.length ? 1_000 / (slowest.reduce((sum, duration) => sum + duration, 0) / slowest.length) : 0;
    return { average, low, p95: percentile(valid, 0.95), p99: percentile(valid, 0.99) };
  };

  const updatePanel = () => {
    const inspection = window.__refrayInspect?.();
    if (inspection && Number.isFinite(inspection.scene)) activeSection = Math.round(inspection.scene) - 1;
    const frames = recentFrames.slice(-300);
    const durations = frames.map((frame) => frame.duration).filter((duration) => duration <= FRAME_GAP_LIMIT);
    const recent = summary(durations);
    const currentFrame = latestFrame;
    const lastSample = recentFrames[recentFrames.length - 1];
    const liveFps = lastSample?.duration && performance.now() - lastSample.time < 1_500
      ? 1_000 / lastSample.duration
      : 0;
    const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas');
    const dpr = window.devicePixelRatio || 1;
    const responseAverage = scrollResponses.length
      ? scrollResponses.reduce((sum, duration) => sum + duration, 0) / scrollResponses.length
      : undefined;
    const data: Array<[string, string]> = [
      ['Current FPS', liveFps.toFixed(1)],
      ['Average FPS', totalActiveFrameCount ? (1_000 * totalActiveFrameCount / totalActiveFrameTime).toFixed(1) : '—'],
      ['1% low FPS', recent.low.toFixed(1)],
      ['P95 / P99 frame', `${recent.p95.toFixed(1)} / ${recent.p99.toFixed(1)} ms`],
      ['DPR', dpr.toFixed(2)],
      ['WebGL resolution', canvas ? `${canvas.width} × ${canvas.height}` : '—'],
      ['Draw calls / triangles', currentFrame ? `${currentFrame.calls} / ${Math.round(currentFrame.triangles).toLocaleString()}` : '—'],
      ['Section', sectionName(activeSection + 1)],
      ['Scroll response', latestScrollResponse === undefined
        ? 'scroll to measure'
        : `${latestScrollResponse.toFixed(0)} ms last / ${responseAverage?.toFixed(0) ?? '—'} ms avg`],
    ];
    if (values) {
      values.innerHTML = data.map(([label, value]) => `<div class="refray-perf-value"><span class="refray-perf-label">${label}</span><strong class="refray-perf-number">${value}</strong></div>`).join('');
    }
  };

  const buildReport = () => {
    const report = {
      title: 'REFRAY performance session',
      capturedAt: new Date().toISOString(),
      browser: navigator.userAgent,
      viewport: `${window.innerWidth} × ${window.innerHeight}`,
      dpr: window.devicePixelRatio || 1,
      webglResolution: (() => {
        const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas');
        return canvas ? `${canvas.width} × ${canvas.height}` : 'unavailable';
      })(),
      session: {
        averageFps: totalActiveFrameCount ? Number((1_000 * totalActiveFrameCount / totalActiveFrameTime).toFixed(2)) : null,
        ...summary(recentFrames.map((frame) => frame.duration)),
        scrollResponseLastMs: latestScrollResponse ?? null,
        scrollResponseAverageMs: scrollResponses.length
          ? Number((scrollResponses.reduce((sum, duration) => sum + duration, 0) / scrollResponses.length).toFixed(2))
          : null,
        scrollSamples: scrollResponses.length,
      },
      sections: [...sectionStats.entries()].sort(([a], [b]) => a - b).map(([scene, stats]) => ({
        section: sectionName(scene + 1),
        frames: stats.frames,
        averageFps: stats.time ? Number((1_000 * stats.frames / stats.time).toFixed(2)) : null,
        ...summary(stats.durations),
        averageDrawCalls: stats.frames ? Number((stats.calls / stats.frames).toFixed(2)) : null,
        averageTriangles: stats.frames ? Math.round(stats.triangles / stats.frames) : null,
      })),
      note: 'Frame intervals over 1,000 ms (tab suspension/background pauses) are excluded from FPS and percentile statistics.',
    };
    return JSON.stringify(report, null, 2);
  };

  copyButton?.addEventListener('click', async () => {
    const text = buildReport();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement('textarea');
      field.value = text;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    if (copyButton) {
      copyButton.textContent = 'Copied';
      window.setTimeout(() => { if (copyButton) copyButton.textContent = 'Copy'; }, 1_500);
    }
  });
  collapseButton?.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('is-collapsed');
    if (collapseButton) {
      collapseButton.textContent = collapsed ? '+' : '−';
      collapseButton.setAttribute('aria-label', collapsed ? 'Expand diagnostics' : 'Collapse diagnostics');
    }
  });

  window.setInterval(updatePanel, 500);
  updatePanel();
}
