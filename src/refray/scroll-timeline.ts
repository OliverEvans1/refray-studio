import { MathUtils } from 'three';

// Each chapter has a readable resting range around its native anchor.
// The remaining distance is reserved for the reversible camera move.
const restBefore = [0, 0.035, 0.08, 0.08, 0.11, 0.08, 0.09, 0.04];
const restAfter = [0.025, 0, 0.045, 0.035, 0.075, 0.025, 0.04, 0];

export class ScrollTimeline {
  #anchors: number[] = [];

  measure(chapters: HTMLElement[]) {
    const viewport = document.documentElement.clientHeight;
    const lastScroll = document.documentElement.scrollHeight - viewport;
    this.#anchors = chapters.map((chapter, index) => {
      if (index === 0) return 0;
      if (index === chapters.length - 1) return lastScroll;
      return chapter.offsetTop;
    });
  }

  progress(scrollY: number) {
    const last = this.#anchors.length - 1;
    for (let index = 0; index < last; index++) {
      const start = this.#anchors[index];
      const end = this.#anchors[index + 1];
      if (scrollY > end) continue;
      const position = (scrollY - start) / Math.max(1, end - start);
      const travelStart = restAfter[index];
      const travelEnd = 1 - restBefore[index + 1];
      return index + MathUtils.clamp((position - travelStart) / (travelEnd - travelStart), 0, 1);
    }
    return Math.max(0, last);
  }
}
