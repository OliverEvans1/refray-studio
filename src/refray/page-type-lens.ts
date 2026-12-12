import { MathUtils } from 'three';
import type { LensBounds } from './hero-lens';

/** Keep live section copy selectable while the glass passes over it. */
export class PageTypeLens {
  readonly #blocks = Array.from(document.querySelectorAll<HTMLElement>('.chapter h2, .chapter-body, .investment-intro'), element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    const words: HTMLSpanElement[] = [];
    element.classList.add('lens-copy');
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const token of node.data.split(/(\s+)/)) {
        if (!token.trim()) {
          fragment.append(token);
          continue;
        }
        const word = document.createElement('span');
        word.className = 'lens-word';
        word.textContent = token;
        words.push(word);
        fragment.append(word);
      }
      node.replaceWith(fragment);
    }
    return { element, words, active: false };
  });

  readonly #headings = this.#blocks
    .filter(block => block.element.tagName === 'H2')
    .map(({ element }) => element);

  readonly #resize = () => this.#fitHeadings();

  constructor() {
    this.#fitHeadings();
    window.addEventListener('resize', this.#resize, { passive: true });
    void document.fonts.ready.then(this.#resize);
  }

  #fitHeadings() {
    for (const element of this.#headings) {
      element.style.removeProperty('font-size');
      // These oversized authored line breaks define the display lockups' measure.
      if (element.classList.contains('growth-display') || element.classList.contains('contact-display')) continue;
      if (window.matchMedia('(max-width: 700px)').matches) continue;
      const baseFontSize = Number.parseFloat(getComputedStyle(element).fontSize);
      const authoredLines: HTMLSpanElement[][] = [[]];
      const walk = (node: Node) => {
        for (const child of node.childNodes) {
          if (child.nodeName === 'BR') authoredLines.push([]);
          else if (child instanceof HTMLSpanElement && child.classList.contains('lens-word')) authoredLines.at(-1)?.push(child);
          else walk(child);
        }
      };
      walk(element);
      const spaceWidth = baseFontSize * 0.5;
      const longestLine = Math.max(0, ...authoredLines.map(line =>
        line.reduce((width, word) => width + word.offsetWidth, Math.max(0, line.length - 1) * spaceWidth),
      ));
      const availableWidth = Math.max(0, element.clientWidth - 24);
      const fit = longestLine > 0 ? Math.min(1, availableWidth / longestLine) : 1;
      element.style.fontSize = `${baseFontSize * fit}px`;
    }
  }

  update(lens: LensBounds, focus: number, height: number, interactionGain = 1) {
    // Collect layout reads before writing any transforms.
    const transforms: [HTMLSpanElement, string][] = [];
    for (const block of this.#blocks) {
      const rect = block.element.getBoundingClientRect();
      if (!rect.width || !rect.height || !(lens.rx > 0) || !(lens.ry > 0)
        || rect.bottom < 0 || rect.top > height || rect.bottom < lens.y - lens.ry || rect.top > lens.y + lens.ry
        || rect.right < lens.x - lens.rx || rect.left > lens.x + lens.rx) {
        if (block.active) block.words.forEach(word => transforms.push([word, '']));
        block.active = false;
        continue;
      }
      block.active = true;
      for (const word of block.words) {
        const dx = rect.left + word.offsetLeft + word.offsetWidth / 2 - lens.x;
        const dy = rect.top + word.offsetTop + word.offsetHeight / 2 - lens.y;
        const r2 = (dx / lens.rx) ** 2 + (dy / lens.ry) ** 2;
        // Each heading word is a separate DOM box. Leave room for its neighbours.
        const isHeading = block.element.tagName === 'H2';
        const strength = (isHeading ? 0.022 + 0.008 * focus : 0.075 + 0.063 * focus) * interactionGain;
        const gain = strength * (1 - MathUtils.smoothstep(r2, 0.34, 1));
        transforms.push([word, gain ? `translate(${dx * gain}px,${dy * gain}px) scale(${1 + gain})` : '']);
      }
    }
    for (const [word, transform] of transforms) word.style.transform = transform;
  }

  dispose() {
    window.removeEventListener('resize', this.#resize);
    for (const { element, words } of this.#blocks) {
      element.style.removeProperty('font-size');
      for (const word of words) word.replaceWith(word.textContent ?? '');
      element.classList.remove('lens-copy');
      element.normalize();
    }
  }
}
