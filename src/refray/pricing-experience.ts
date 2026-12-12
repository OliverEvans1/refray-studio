import { requiredElement } from './required-element';
import { MathUtils } from 'three';
import { trackRefrayEvent } from './contact-analytics';
import { pricingSelection } from './pricing-selection';

const smooth = (value: number, start: number, end: number) => MathUtils.smoothstep(value, start, end);

/** Pins the existing Pricing DOM into the shared cinematic viewport and keeps its selection reversible. */
export class PricingExperience {
  readonly #content: HTMLElement;
  readonly #footer: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #footerPlaceholder: Comment;
  readonly #cards: HTMLElement[];
  #active = false;
  #visible = false;

  constructor(section: HTMLElement) {
    this.#content = requiredElement(section, '.section-content');
    this.#footer = requiredElement(section, '.chapter-foot');
    this.#cards = [...section.querySelectorAll<HTMLElement>('.pricing-card')];
    this.#overlay = document.createElement('section');
    this.#overlay.className = 'pricing-overlay chapter chapter--pricing';
    this.#overlay.setAttribute('aria-labelledby', 'pricing-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Pricing content returns to its document section when inactive.');
    this.#footerPlaceholder = document.createComment('Pricing footer returns to its document section when inactive.');
    this.#content.before(this.#contentPlaceholder);
    this.#footer.before(this.#footerPlaceholder);
    this.#overlay.append(this.#content, this.#footer);
    document.body.append(this.#overlay);
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);

    this.#cards.forEach((card) => {
      const select = card.querySelector<HTMLButtonElement>('.pricing-select');
      const contact = card.querySelector<HTMLAnchorElement>('.pricing-contact');
      const type = card.dataset.projectType ?? '';
      select?.addEventListener('click', () => {
        const next = pricingSelection.get() === type ? null : type;
        pricingSelection.set(next);
        if (next) trackRefrayEvent('pricing_format_selected', { projectType: next });
      });
      contact?.addEventListener('click', () => {
        pricingSelection.set(type);
        trackRefrayEvent('pricing_format_selected', { projectType: type });
      });
      card.addEventListener('pointermove', (event) => {
        const bounds = card.getBoundingClientRect();
        card.style.setProperty('--pointer-x', `${event.clientX - bounds.left}px`);
        card.style.setProperty('--pointer-y', `${event.clientY - bounds.top}px`);
      });
    });
    window.addEventListener(pricingSelection.eventName, this.#syncSelection);
    this.#syncSelection();
  }

  readonly #syncSelection = () => {
    const selected = pricingSelection.get();
    this.#cards.forEach((card) => {
      const active = card.dataset.projectType === selected;
      card.classList.toggle('is-selected', active);
      card.querySelector<HTMLButtonElement>('.pricing-select')?.setAttribute('aria-expanded', String(active));
      const detail = card.querySelector<HTMLElement>('.pricing-card-detail');
      if (detail) detail.hidden = !active;
    });
  };

  update(progress: number, reducedMotion: boolean) {
    const entry = reducedMotion ? 5.08 : 5.53;
    const active = progress >= entry && progress <= 6.16;
    if (active !== this.#active) {
      this.#active = active;
      this.#visible = active;
      this.#overlay.hidden = !active;
      this.#overlay.setAttribute('aria-hidden', String(!active));
      if (active) this.#overlay.append(this.#content, this.#footer);
      else {
        this.#contentPlaceholder.before(this.#content);
        this.#footerPlaceholder.before(this.#footer);
      }
    }
    if (!active) return;

    const reveal = reducedMotion ? 1 : smooth(progress, 5.53, 6);
    const fade = 1 - smooth(progress, 6, 6.16);
    const visible = reveal * fade;
    const revealPhase = (start: number, end: number) => reducedMotion ? 1 : smooth(progress, start, end);
    this.#overlay.style.setProperty('--pricing-reveal', String(reveal));
    this.#overlay.style.setProperty('--pricing-opacity', String(visible));
    this.#overlay.style.setProperty('--pricing-kicker-reveal', String(revealPhase(5.53, 5.88) * fade));
    this.#overlay.style.setProperty('--pricing-heading-reveal', String(revealPhase(5.58, 5.86) * fade));
    this.#overlay.style.setProperty('--pricing-lead-reveal', String(revealPhase(5.63, 5.9) * fade));
    this.#cards.forEach((card, index) => {
      const start = 5.68 + index * 0.043;
      card.style.setProperty('--card-reveal', String(revealPhase(start, Math.min(6, start + 0.19)) * fade));
    });
    this.#footer.style.setProperty('--pricing-footer-reveal', String(revealPhase(5.79, 6) * fade));
  }

  get isVisible() { return this.#visible; }

  dispose() {
    window.removeEventListener(pricingSelection.eventName, this.#syncSelection);
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);
    this.#overlay.remove();
    this.#overlay.removeAttribute('style');
    this.#footer.style.removeProperty('--pricing-footer-reveal');
    this.#cards.forEach((card) => { card.style.removeProperty('--card-reveal'); });
  }
}
