import type { LensBounds } from './hero-lens';

const DURATION_MS = 840;
const ease = (x: number) => x * x * x * (10 + x * (6 * x - 15));

export interface ScreenFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  corner: number;
  expansion: number;
}

/** The dialog owns focus and controls. The original video stays in the glass scene. */
export class ReelScreen {
  readonly #dialog = document.createElement('dialog');
  readonly #bar = document.createElement('div');
  readonly #opener: HTMLButtonElement;
  readonly #transport: HTMLElement;
  readonly #timeline: HTMLElement;
  readonly #home: Comment;
  readonly #section: HTMLElement;
  #closing = false;
  #phase = 0;
  #lastTime = 0;
  #initialAnchor = 0;
  #initialScroll = 0;
  #frame?: ScreenFrame;

  constructor(section: HTMLElement, opener: HTMLButtonElement, timeline: HTMLElement, play: HTMLButtonElement) {
    this.#section = section;
    this.#opener = opener;
    this.#transport = opener.parentElement!;
    this.#timeline = timeline;
    this.#home = document.createComment('Inline reel controls');
    this.#transport.before(this.#home);
    this.#dialog.className = 'reel-screen';
    this.#dialog.setAttribute('aria-label', 'Expanded project video');
    this.#bar.className = 'reel-bar';
    this.#dialog.append(this.#bar);
    document.body.append(this.#dialog);
    this.#dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.#closing = true;
    });
    this.#dialog.addEventListener('click', event => {
      if (event.target !== this.#dialog || !this.#frame) return;
      const { x, y, width, height } = this.#frame;
      if (Math.abs(event.clientX - x) <= width / 2 && Math.abs(event.clientY - y) <= height / 2) {
        play.click();
      } else {
        this.#closing = true;
      }
    });
    this.#dialog.addEventListener('keydown', event => {
      if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) play.click();
      }
    });
  }

  get active() { return this.#dialog.open; }

  toggle() {
    if (this.active) {
      this.#closing = !this.#closing;
      return;
    }
    this.#closing = false;
    this.#initialAnchor = this.#section.offsetTop;
    this.#initialScroll = window.scrollY;
    this.#lastTime = performance.now();
    this.#bar.append(this.#transport, this.#timeline);
    this.#opener.setAttribute('aria-label', 'Return to sphere');
    this.#dialog.showModal();
  }

  update(time: number, reduced: boolean, lens: LensBounds, aspect: number, width: number, height: number) {
    if (!this.active) return;
    const step = reduced ? 1 : Math.max(0, time - this.#lastTime) / DURATION_MS;
    this.#lastTime = time;
    this.#phase = Math.min(1, Math.max(0, this.#phase + (this.#closing ? -step : step)));
    if (this.#phase === 0 && this.#closing) {
      this.#restore();
      return;
    }

    const t = ease(this.#phase);
    const mix = (start: number, end: number) => start + (end - start) * t;
    const wide = Math.min(width * 0.94, Math.max(height - 112, 1) * aspect);
    const tall = wide / aspect;
    const centerY = height / 2 - 24;
    const w = mix(lens.rx * 2, wide);
    const h = mix(lens.ry * 2, tall);
    const corner = Math.min(w, h) * 0.5;
    // Let the sides stretch first, then release the curvature at the corners.
    this.#frame = {
      x: mix(lens.x, width / 2), y: mix(lens.y, centerY),
      width: w, height: h,
      corner: corner + (Math.min(32, tall * 0.075) - corner) * t * t,
      expansion: t,
    };
    this.#bar.style.width = `${wide}px`;
    this.#bar.style.top = `${centerY + tall / 2 + 6}px`;
    this.#bar.style.opacity = String(Math.max(0, (t - 0.78) / 0.22));
    return this.#frame;
  }

  #restore() {
    this.#dialog.close();
    // Rotation can clamp scrollY even if the device returns to the original orientation.
    const anchor = this.#section.offsetTop;
    const top = anchor === this.#initialAnchor ? this.#initialScroll : anchor;
    window.scrollTo({ top, behavior: 'instant' });
    this.#home.after(this.#transport, this.#timeline);
    this.#opener.setAttribute('aria-label', 'Expand project video');
    this.#opener.focus({ preventScroll: true });
    this.#frame = undefined;
    this.#phase = 0;
  }

  dispose() {
    if (this.active) this.#restore();
    this.#home.remove();
    this.#dialog.remove();
  }
}
