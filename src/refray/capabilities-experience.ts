import { requiredElement } from './required-element';
import { Vector3 } from 'three';
import { capabilities } from './content/site-content';

export const CAPABILITY_IDS = ['strategy', 'design', 'development', 'motion'] as const;
export type CapabilityId = (typeof CAPABILITY_IDS)[number];

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
// A selection displaces one region of the shell. The direction is
// interpolated in model space so switching tabs never snaps the surface.
const FOLDS = [
  new Vector3(-.84, .32, .44), new Vector3(-.64, -.58, .48),
  new Vector3(-.21, -.76, .61), new Vector3(.32, .54, .78),
].map(direction => direction.normalize());

export class CapabilitiesExperience {
  readonly #section: HTMLElement;
  readonly #content: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #navigation: HTMLElement;
  readonly #footer: HTMLElement;
  readonly #footerPlaceholder: Comment;
  readonly #buttons: HTMLButtonElement[];
  readonly #panels: HTMLElement[];
  readonly #status: HTMLElement;
  readonly #pointerDirection = new Vector3(0, 0, 1);
  readonly #pointerTarget = new Vector3(0, 0, 1);
  readonly #events = new AbortController();
  #selectedIndex = 0;
  #previousIndex = 0;
  #selectionElapsed = 1;
  #interactionState: 'idle' | 'transitioning' = 'idle';
  #scrollOwnsScene = true;
  #enabled = false;
  #hoverTimer = 0;
  #pointerStrength = 0;
  #copyLayerActive = false;
  #disposed = false;
  readonly #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    section: HTMLElement,
    onSurfaceResponse: (direction: Vector3, strength: number) => void,
  ) {
    this.#section = section;
    this.#content = requiredElement(section, '.section-content');
    this.#footer = requiredElement(section, '.chapter-foot');
    this.#overlay = document.createElement('section');
    this.#overlay.className = 'chapter chapter--capabilities capabilities-overlay';
    this.#overlay.setAttribute('aria-labelledby', 'capabilities-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Section 03 copy returns to its semantic page position when inactive.');
    this.#footerPlaceholder = document.createComment('Section 03 footer position.');
    this.#content.before(this.#contentPlaceholder);
    this.#footer.before(this.#footerPlaceholder);
    document.body.append(this.#overlay);
    this.#contentPlaceholder.before(this.#content);
    const navigation = section.querySelector<HTMLElement>('[data-capability-nav]');
    if (!navigation) throw new Error('The Capabilities tab list is required for its spatial scene.');
    this.#navigation = navigation;
    this.#buttons = [...navigation.querySelectorAll<HTMLButtonElement>('[data-capability]')];
    this.#panels = [...section.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    this.#status = requiredElement(section, '.capability-status');
    this.#onSurfaceResponse = onSurfaceResponse;

    this.#buttons.forEach((button, index) => {
      const id = button.dataset.capability as CapabilityId;
      button.addEventListener('pointerenter', () => {
        window.clearTimeout(this.#hoverTimer);
        this.#hoverTimer = window.setTimeout(() => this.#select(id), 125);
      }, { signal: this.#events.signal });
      button.addEventListener('pointerleave', () => window.clearTimeout(this.#hoverTimer), { signal: this.#events.signal });
      button.addEventListener('focus', () => this.#select(id), { signal: this.#events.signal });
      button.addEventListener('click', () => this.#select(id), { signal: this.#events.signal });
      button.addEventListener('keydown', (event) => this.#onTabKeydown(event, index), { signal: this.#events.signal });
    });

    this.#buttons.forEach((button, index) => {
      button.setAttribute('aria-selected', String(index === this.#selectedIndex));
      button.tabIndex = index === this.#selectedIndex ? 0 : -1;
    });

  }

  #onSurfaceResponse: (direction: Vector3, strength: number) => void;

  #select(id: CapabilityId) {
    if (!this.#enabled || this.#scrollOwnsScene) return;
    const next = CAPABILITY_IDS.indexOf(id);
    if (next < 0 || next === this.#selectedIndex) return;

    this.#previousIndex = this.#selectedIndex;
    this.#selectedIndex = next;
    this.#selectionElapsed = 0;
    this.#interactionState = 'transitioning';
    this.#buttons.forEach((button, index) => {
      button.setAttribute('aria-selected', String(index === next));
      button.tabIndex = index === next ? 0 : -1;
    });
    this.#panels.forEach((panel, index) => { panel.hidden = index !== next; });
    this.#status.textContent = `${capabilities[next].name} selected.`;
    if (this.#reducedMotion.matches) {
      this.#selectionElapsed = 1;
      this.#interactionState = 'idle';
    }
  }

  #onTabKeydown(event: KeyboardEvent, index: number) {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % this.#buttons.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + this.#buttons.length) % this.#buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.#buttons.length - 1;
    else return;
    event.preventDefault();
    this.#buttons[next].focus();
    this.#buttons[next].click();
  }

  update(progress: number, dt: number, hit: Vector3 | null) {
    if (this.#disposed) return;
    const copyLayerActive = progress >= 1.5 && progress < 3;
    if (copyLayerActive !== this.#copyLayerActive) {
      this.#copyLayerActive = copyLayerActive;
      if (copyLayerActive) {
        // Keep the live semantic content, but render it in a body-level overlay.
        // A fixed WebGL canvas can be promoted above a transformed long page by
        // Chromium's compositor even when CSS z-index says otherwise.
        this.#overlay.append(this.#content, this.#footer);
        this.#overlay.hidden = false;
        this.#overlay.removeAttribute('aria-hidden');
      } else {
        this.#overlay.hidden = true;
        this.#overlay.setAttribute('aria-hidden', 'true');
        this.#contentPlaceholder.before(this.#content);
        this.#footerPlaceholder.before(this.#footer);
      }
    }
    const intro = clamp01(progress - 1);
    const outro = progress <= 2 ? 1 : 1 - smooth(2.0, 2.26, progress);
    const typeReveal = smooth(0.77, 0.9, intro) * outro;
    const leadReveal = smooth(0.83, 0.94, intro) * outro;
    const navReveal = smooth(0.76, 0.915, intro) * outro;
    const cameraSettle = smooth(0.7, 0.78, intro);
    const ownsInteraction = navReveal > 0.001;
    this.#scrollOwnsScene = !ownsInteraction;
    this.#enabled = ownsInteraction;
    this.#navigation.style.opacity = String(navReveal);
    this.#navigation.style.pointerEvents = ownsInteraction ? 'auto' : 'none';
    this.#navigation.style.setProperty('--capability-index', String(this.#selectedIndex));
    this.#section.style.setProperty('--cap-heading-reveal', String(typeReveal));
    this.#section.style.setProperty('--cap-lead-reveal', String(leadReveal));
    this.#section.style.setProperty('--cap-camera-settle', String(cameraSettle));
    this.#overlay.style.setProperty('--cap-heading-reveal', String(typeReveal));
    this.#overlay.style.setProperty('--cap-lead-reveal', String(leadReveal));
    this.#overlay.style.setProperty('--cap-camera-settle', String(cameraSettle));
    this.#overlay.style.setProperty('--cap-footer-reveal', String(typeReveal));
    this.#buttons.forEach((button) => {
      button.disabled = !ownsInteraction;
      button.setAttribute('aria-disabled', String(!ownsInteraction));
    });

    this.#selectionElapsed = Math.min(1, this.#selectionElapsed + dt);
    if (this.#selectionElapsed >= 1) this.#interactionState = 'idle';

    const strengthTarget = hit && ownsInteraction ? 1 : 0;
    this.#pointerTarget.copy(hit && ownsInteraction ? hit : FOLDS[this.#selectedIndex]);
    const releaseSeconds = strengthTarget > this.#pointerStrength ? 0.22 : 0.62;
    this.#pointerStrength += (strengthTarget - this.#pointerStrength) * (1 - Math.exp(-dt / releaseSeconds));
    this.#pointerDirection.lerp(this.#pointerTarget, 1 - Math.exp(-dt / 0.24)).normalize();
    const pulse = Math.sin(Math.PI * this.#selectionElapsed);
    const fold = navReveal * (0.32 + 0.62 * pulse);
    const pressure = fold + (1 - fold) * this.#pointerStrength;
    this.#onSurfaceResponse(this.#pointerDirection, this.#reducedMotion.matches ? 0 : pressure);
  }

  inspect() {
    return {
      activeCapability: CAPABILITY_IDS[this.#selectedIndex],
      previousCapability: CAPABILITY_IDS[this.#previousIndex],
      targetCapability: CAPABILITY_IDS[this.#selectedIndex],
      interactionState: this.#interactionState,
      scrollOwnsScene: this.#scrollOwnsScene,
      cursorStrength: Number(this.#pointerStrength.toFixed(3)),
      visiblePlanes: 0,
    };
  }

  dispose() {
    this.#disposed = true;
    if (this.#content.parentElement !== this.#section) this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.replaceWith(this.#footer);
    this.#contentPlaceholder.remove();
    this.#overlay.remove();
    this.#events.abort();
    window.clearTimeout(this.#hoverTimer);
    this.#section.style.removeProperty('--cap-heading-reveal');
    this.#section.style.removeProperty('--cap-lead-reveal');
    this.#section.style.removeProperty('--cap-camera-settle');
    this.#overlay.style.removeProperty('--cap-heading-reveal');
    this.#overlay.style.removeProperty('--cap-lead-reveal');
    this.#overlay.style.removeProperty('--cap-camera-settle');
    this.#navigation.style.removeProperty('--capability-index');
    this.#navigation.style.removeProperty('opacity');
    this.#navigation.style.removeProperty('pointer-events');
    this.#buttons.forEach((button, index) => {
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      button.setAttribute('aria-selected', String(index === 0));
      button.tabIndex = index === 0 ? 0 : -1;
    });
  }
}
