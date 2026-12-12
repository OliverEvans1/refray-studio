import { createMeadow } from './fernhollow/meadow';

const canvas = document.querySelector<HTMLCanvasElement>('#meadow');
const sections = Array.from(document.querySelectorAll<HTMLElement>('section[data-station]'));
const indicator = document.querySelector<HTMLElement>('#journey-progress');
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-stop]'));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const max = sections.length - 1;
let meadow: ReturnType<typeof createMeadow> | undefined;
let active = -1;
let progress = 0;
let target = 0;
let lastFrame = 0;
let raf = 0;
let offsets: number[] = [];

function setStation(index: number) {
  if (index === active) return;
  active = index;
  root.dataset.station = String(index);
  for (const [i, link] of links.entries()) {
    if (i === index) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

function readScroll() {
  const y = window.scrollY;
  let i = 0;
  while (i < max - 1 && y >= offsets[i + 1]) i++;
  const fraction = Math.min(1, Math.max(0, (y - offsets[i]) / Math.max(1, offsets[i + 1] - offsets[i])));
  target = i + fraction;
  setStation(Math.round(target));
  indicator?.style.setProperty('--progress', String(target / max));
  if (reduce || !lastFrame) requestFrame();
}

function measure() {
  offsets = sections.map((section) => section.getBoundingClientRect().top + scrollY);
  readScroll();
}

function requestFrame() {
  if (meadow && !document.hidden && !raf) raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  raf = 0;
  const dt = lastFrame ? Math.min(0.08, (now - lastFrame) / 1000) : 1;
  lastFrame = now;
  const destination = reduce ? Math.round(target) : target;
  progress += (destination - progress) * (reduce ? 1 : 1 - Math.exp(-dt * 10));
  const stop = Math.round(progress);
  const gap = progress - stop;
  const distance = Math.min(1, Math.max(0, (Math.abs(gap) - 0.055) / 0.445));
  const eased = stop + Math.sign(gap) * (distance * distance * (3 - 2 * distance)) * 0.5;
  if (canvas) canvas.dataset.routePosition = eased.toFixed(3);
  meadow?.render(eased, now);
  if (!reduce) requestFrame();
}

measure();
window.addEventListener('scroll', readScroll, { passive: true });
window.addEventListener('resize', measure, { passive: true });
document.addEventListener('visibilitychange', () => {
  lastFrame = 0;
  if (document.hidden && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  requestFrame();
});

if (canvas) {
  try {
    meadow = createMeadow(canvas, reduce);
    progress = target;
    meadow.render(progress, 0);
    root.classList.add('meadow-ready');
    requestFrame();
    canvas.addEventListener('webglcontextlost', () => root.classList.remove('meadow-ready'));
    canvas.addEventListener('webglcontextrestored', () => root.classList.add('meadow-ready'));
  } catch (error) {
    console.warn('Fernhollow 3D viewport could not start.', error);
  }
}

const sound = document.querySelector<HTMLButtonElement>('#sound');
let ambient: { context: AudioContext; gain: GainNode } | undefined;

function makeWind() {
  const context = new AudioContext();
  const length = context.sampleRate * 6;
  const texture = context.createBuffer(1, length, context.sampleRate);
  const samples = texture.getChannelData(0);
  let breeze = 0;
  for (let i = 0; i < length; i++) {
    breeze = (breeze + (Math.random() * 2 - 1) * 0.023) / 1.024;
    const seam = Math.min(1, i / 2400, (length - i - 1) / 2400);
    const rhythm = 0.52 + Math.sin(i / length * Math.PI * 4) * 0.21;
    samples[i] = breeze * seam * rhythm;
  }
  const stream = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  stream.buffer = texture;
  stream.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = 860;
  gain.gain.value = 0;
  stream.connect(filter).connect(gain).connect(context.destination);
  stream.start();
  return { context, gain };
}

sound?.addEventListener('click', async () => {
  try {
    ambient ??= makeWind();
    await ambient.context.resume();
    const enabled = sound.getAttribute('aria-pressed') !== 'true';
    ambient.gain.gain.setTargetAtTime(enabled ? 0.65 : 0, ambient.context.currentTime, 0.25);
    sound.setAttribute('aria-pressed', String(enabled));
  } catch (error) {
    sound.disabled = true;
    console.warn('Fernhollow ambient audio is unavailable.', error);
  }
});
