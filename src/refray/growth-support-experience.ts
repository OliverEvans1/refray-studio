import { requiredElement } from './required-element';
import { MathUtils } from 'three';

const reveal = (value: number, start: number, end: number) =>
  MathUtils.smoothstep(value, start, end);

/** Scroll-driven editorial reveal for Section 06; the document section keeps its original height. */
export class GrowthSupportExperience {
  readonly #content: HTMLElement;
  readonly #footer: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #footerPlaceholder: Comment;
  readonly #items: HTMLElement[];
  readonly #pricingLink: HTMLAnchorElement;
  #active = false;

  constructor(section: HTMLElement) {
    this.#content = requiredElement(section, '.section-content');
    this.#footer = requiredElement(section, '.chapter-foot');
    this.#items = [...section.querySelectorAll<HTMLElement>('.growth-list > li')];
    this.#pricingLink = requiredElement<HTMLAnchorElement>(section, '.growth-pricing-link');
    this.#overlay = document.createElement('section');
    this.#overlay.className = 'growth-overlay chapter chapter--growth-support';
    this.#overlay.setAttribute('aria-labelledby', 'growth-support-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Section 06 content returns to its document section when inactive.');
    this.#footerPlaceholder = document.createComment('Section 06 footer returns to its document section when inactive.');
    this.#content.before(this.#contentPlaceholder);
    this.#footer.before(this.#footerPlaceholder);
    this.#overlay.append(this.#content, this.#footer);
    document.body.append(this.#overlay);
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);
  }

  update(progress: number) {
    const active = progress >= 4.64 && progress < 5.42;
    if (active !== this.#active) {
      this.#active = active;
      this.#overlay.hidden = !active;
      this.#overlay.setAttribute('aria-hidden', String(!active));
      if (active) this.#overlay.append(this.#content, this.#footer);
      else {
        this.#contentPlaceholder.before(this.#content);
        this.#footerPlaceholder.before(this.#footer);
      }
    }
    if (!active) return;

    const t = MathUtils.clamp((progress - 4) / 1.12, 0, 1);
    const transitionOut = 1 - reveal(progress, 5.02, 5.38);
    this.#overlay.style.setProperty('--growth-shade', String(reveal(progress, 4.64, 4.82) * transitionOut));
    this.#overlay.style.setProperty('--growth-progress', String(t));
    // Complete the reveal before the chapter's resting range.
    this.#overlay.style.setProperty('--growth-label-reveal', String(reveal(t, 0.58, 0.66) * transitionOut));
    this.#overlay.style.setProperty('--growth-heading-reveal', String(reveal(t, 0.62, 0.72) * transitionOut));
    this.#overlay.style.setProperty('--growth-lead-reveal', String(reveal(t, 0.65, 0.76) * transitionOut));
    this.#overlay.style.setProperty('--growth-detail-reveal', String(reveal(t, 0.68, 0.78) * transitionOut));
    this.#overlay.style.setProperty('--growth-pricing-reveal', String(reveal(t, 0.78, 0.88) * transitionOut));
    this.#pricingLink.tabIndex = t >= 0.88 && progress <= 5.22 ? 0 : -1;

    this.#items.forEach((item, index) => {
      const start = 0.68 + index * 0.02;
      item.style.setProperty('--growth-item-reveal', String(reveal(t, start, start + 0.07) * transitionOut));
    });
    this.#footer.style.setProperty('--growth-footer-reveal', String(reveal(t, 0.82, 0.9) * transitionOut));
  }

  dispose() {
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);
    this.#overlay.remove();
    this.#overlay.removeAttribute('style');
    this.#footer.style.removeProperty('--growth-footer-reveal');
    this.#items.forEach((item) => { item.style.removeProperty('--growth-item-reveal'); });
    this.#pricingLink.tabIndex = 0;
  }
}
