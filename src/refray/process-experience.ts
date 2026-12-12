import { requiredElement } from './required-element';
import { MathUtils, Vector3 } from 'three';
import { processSteps } from './content/site-content';

const clamp01 = (value: number) => MathUtils.clamp(value, 0, 1);
const smooth = (from: number, to: number, value: number) => MathUtils.smoothstep(value, from, to);
// Align each indentation with the visible lower arc in the Approach shot.
const STEP_DIRECTIONS = [
  new Vector3(-0.88, -0.37, 0.31).normalize(),
  new Vector3(-0.69, -0.64, 0.44).normalize(),
  new Vector3(-0.39, -0.84, 0.38).normalize(),
  new Vector3(-0.08, -0.95, 0.31).normalize(),
  new Vector3(0.22, -0.91, 0.41).normalize(),
];

/** Process editorial UI, five calm step controls, and a low-amplitude glass response. */
export class ProcessExperience {
  readonly #section: HTMLElement;
  readonly #content: HTMLElement;
  readonly #footer: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #footerPlaceholder: Comment;
  readonly #buttons: HTMLButtonElement[];
  readonly #indicator: HTMLElement;
  readonly #direction = STEP_DIRECTIONS[0].clone();
  readonly #targetDirection = STEP_DIRECTIONS[0].clone();
  readonly #events = new AbortController();
  readonly #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  #selectedIndex = 0;
  #enabled = false;
  #overlayActive = false;
  #strength = 0;
  #disposed = false;

  constructor(section: HTMLElement, indicator: HTMLElement, private readonly onOpticalResponse: (direction: Vector3, strength: number) => void) {
    this.#section = section;
    this.#content = requiredElement(section, '.section-content');
    this.#footer = requiredElement(section, '.chapter-foot');
    this.#indicator = indicator;
    this.#buttons = [...section.querySelectorAll<HTMLButtonElement>('[data-process-step]')];

    this.#overlay = document.createElement('section');
    this.#overlay.className = 'chapter chapter--process process-overlay';
    this.#overlay.setAttribute('aria-labelledby', 'process-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Section 04 copy returns to its semantic page position when inactive.');
    this.#footerPlaceholder = document.createComment('Section 04 footer returns with its copy.');
    this.#content.before(this.#contentPlaceholder);
    this.#footer.before(this.#footerPlaceholder);
    this.#overlay.append(this.#content, this.#footer);
    document.body.append(this.#overlay);
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);

    this.#buttons.forEach((button, index) => {
      button.addEventListener('pointerenter', () => this.#select(index), { signal: this.#events.signal });
      button.addEventListener('focus', () => this.#select(index), { signal: this.#events.signal });
      button.addEventListener('click', () => this.#select(index), { signal: this.#events.signal });
      button.addEventListener('keydown', (event) => this.#onKeydown(event, index), { signal: this.#events.signal });
    });
  }

  #select(index: number) {
    if (!this.#enabled || index === this.#selectedIndex) return;
    this.#selectedIndex = index;
    this.#buttons.forEach((button, current) => {
      button.setAttribute('aria-pressed', String(current === index));
      if (current === index) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    this.#targetDirection.copy(STEP_DIRECTIONS[index]);
    this.#indicator.style.setProperty('--process-index', String(index));
  }

  #onKeydown(event: KeyboardEvent, index: number) {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % this.#buttons.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + this.#buttons.length) % this.#buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.#buttons.length - 1;
    else return;
    event.preventDefault();
    this.#buttons[next].focus();
  }

  update(progress: number, dt: number, hit: Vector3 | null) {
    if (this.#disposed) return;
    const activeOverlay = progress >= 2.54 && progress < 4;
    if (activeOverlay !== this.#overlayActive) {
      this.#overlayActive = activeOverlay;
      if (activeOverlay) {
        this.#overlay.hidden = false;
        this.#overlay.removeAttribute('aria-hidden');
        this.#overlay.append(this.#content, this.#footer);
      } else {
        this.#overlay.hidden = true;
        this.#overlay.setAttribute('aria-hidden', 'true');
        this.#contentPlaceholder.before(this.#content);
        this.#footerPlaceholder.before(this.#footer);
      }
    }

    const reveal = smooth(2.56, 2.93, progress) * (1 - smooth(3.16, 3.56, progress));
    const copyReveal = smooth(2.56, 2.88, progress) * (1 - smooth(3.16, 3.56, progress));
    const stepReveal = smooth(2.68, 2.99, progress) * (1 - smooth(3.16, 3.56, progress));
    const interactive = stepReveal > 0.001;
    this.#enabled = interactive;
    this.#overlay.style.setProperty('--process-reveal', String(reveal));
    this.#overlay.style.setProperty('--process-copy-reveal', String(copyReveal));
    this.#overlay.style.setProperty('--process-step-reveal', String(stepReveal));
    this.#section.style.setProperty('--process-reveal', String(reveal));
    this.#section.style.setProperty('--process-copy-reveal', String(copyReveal));
    this.#section.style.setProperty('--process-step-reveal', String(stepReveal));
    this.#buttons.forEach((button, index) => {
      const local = clamp01((stepReveal - index * 0.026) / 0.78);
      button.style.setProperty('--step-reveal', String(local));
      button.disabled = !interactive;
      button.setAttribute('aria-disabled', String(!interactive));
    });

    const accentPresence = smooth(2.62, 2.93, progress) * (1 - smooth(3.16, 3.56, progress));
    const pointer = interactive && !this.#reducedMotion.matches && hit;
    const targetStrength = accentPresence * (pointer ? 1 : 0.48);
    this.#targetDirection.copy(pointer || STEP_DIRECTIONS[this.#selectedIndex]);
    const damping = 1 - Math.exp(-dt / (pointer ? 0.18 : 0.62));
    this.#direction.lerp(this.#targetDirection, damping).normalize();
    this.#strength += (targetStrength - this.#strength) * (1 - Math.exp(-dt / (pointer ? 0.18 : 0.55)));
    this.onOpticalResponse(this.#direction, this.#strength);
  }

  inspect() {
    return {
      activeStep: processSteps[this.#selectedIndex].name,
      interactive: this.#enabled,
      overlayVisible: this.#overlayActive,
      opticalStrength: Number(this.#strength.toFixed(3)),
    };
  }

  dispose() {
    this.#disposed = true;
    this.#events.abort();
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);
    this.#overlay.remove();
    [this.#section, this.#overlay].forEach((element) => {
      ['--process-reveal', '--process-copy-reveal', '--process-step-reveal'].forEach((name) => { element.style.removeProperty(name); });
    });
    this.#buttons.forEach((button) => {
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      button.style.removeProperty('--step-reveal');
      button.setAttribute('aria-pressed', String(button.dataset.processStep === '0'));
      button.removeAttribute('aria-current');
    });
  }
}
