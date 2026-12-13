import { requiredElement } from './required-element';
import { MathUtils } from 'three';

const smooth = (value: number, start: number, end: number) => MathUtils.smoothstep(value, start, end);

/** Reveals the existing Contact DOM over the final part of the shared camera move. */
export class ContactExperience {
  readonly #content: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #heading: HTMLElement;
  readonly #introduction: HTMLElement;
  readonly #lead: HTMLElement;
  readonly #form: HTMLElement;
  readonly #whatsapp: HTMLElement;
  readonly #bottom: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #mobile = matchMedia('(max-width:700px)');
  #active = false;

  constructor(section: HTMLElement) {
    this.#content = requiredElement(section, '.contact-content');
    this.#heading = requiredElement(this.#content, '#contact-heading');
    this.#introduction = requiredElement(this.#content, '.contact-introduction');
    this.#lead = requiredElement(this.#content, '.contact-lead');
    this.#form = requiredElement(this.#content, '.contact-form');
    this.#whatsapp = requiredElement(this.#content, '.contact-whatsapp');
    this.#bottom = requiredElement(this.#content, '.contact-bottom');
    this.#overlay = document.createElement('section');
    this.#overlay.className = 'contact-overlay chapter chapter--contact';
    this.#overlay.setAttribute('aria-labelledby', 'contact-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Contact content returns to its document section when inactive.');
    this.#content.before(this.#contentPlaceholder);
    this.#overlay.append(this.#content);
    document.body.append(this.#overlay);
    this.#contentPlaceholder.before(this.#content);
  }

  update(progress: number, reducedMotion: boolean) {
    const active = progress > 6.08;
    if (active !== this.#active) {
      this.#active = active;
      this.#overlay.hidden = !active;
      this.#overlay.setAttribute('aria-hidden', String(!active));
      if (active) this.#overlay.append(this.#content);
      else this.#contentPlaceholder.before(this.#content);
    }
    if (!active) return;

    // Let page gestures finish the camera move before the form can scroll.
    const arriving = this.#mobile.matches && progress < 6.99;
    if (this.#overlay.inert !== arriving) {
      this.#overlay.inert = arriving;
      if (arriving) this.#overlay.scrollTop = 0;
    }
    this.#form.inert = !reducedMotion && progress < 6.95;
    this.#whatsapp.inert = !reducedMotion && progress < 6.97;
    const reveal = (start: number, end: number) => reducedMotion ? 1 : smooth(progress, start, end);
    const cameraSettle = reducedMotion ? 1 : smooth(progress, 6.55, 6.91);
    this.#overlay.style.setProperty('--contact-opacity', String(smooth(progress, 6.08, 6.24)));
    this.#overlay.style.setProperty('--contact-settle', String(cameraSettle));
    this.#content.style.setProperty('--contact-kicker-reveal', String(reveal(6.53, 6.76)));
    this.#heading.style.setProperty('--contact-heading-reveal', String(reveal(6.61, 6.88)));
    this.#introduction.style.setProperty('--contact-lead-reveal', String(reveal(6.7, 6.91)));
    this.#form.style.setProperty('--contact-form-reveal', String(reveal(6.75, 6.97)));
    this.#whatsapp.style.setProperty('--contact-whatsapp-reveal', String(reveal(6.91, 6.99)));
    this.#bottom.style.setProperty('--contact-bottom-reveal', String(reveal(6.94, 7)));
  }

  dispose() {
    this.#contentPlaceholder.before(this.#content);
    this.#overlay.remove();
    this.#content.removeAttribute('style');
    this.#heading.removeAttribute('style');
    this.#introduction.removeAttribute('style');
    this.#lead.removeAttribute('style');
    this.#form.removeAttribute('style');
    this.#whatsapp.removeAttribute('style');
    this.#bottom.removeAttribute('style');
    this.#form.inert = false;
    this.#whatsapp.inert = false;
  }
}
