export class OpticalTimeline {
  #progress = 0;
  #direction: -1 | 0 | 1 = 0;
  #target = 0;
  #duration = 1.8;

  get progress() { return this.#progress; }
  get direction() { return this.#direction; }

  seek(value: number) {
    if (!Number.isFinite(value)) return;
    this.#progress = Math.min(1, Math.max(0, value));
    this.pause();
  }

  play(direction: -1 | 1, duration = 1.8) {
    this.playTo(direction === 1 ? 1 : 0, duration);
  }

  playTo(target: number, duration = 1.8) {
    if (!Number.isFinite(target) || !Number.isFinite(duration) || duration <= 0) return;
    this.#target = Math.min(1, Math.max(0, target));
    this.#duration = duration;
    this.#direction = Math.sign(this.#target - this.#progress) as -1 | 0 | 1;
  }

  pause() { this.#direction = 0; }

  advance(delta: number, speed = 1) {
    if (!this.#direction || !Number.isFinite(delta) || delta <= 0 ||
        !Number.isFinite(speed) || speed <= 0) return;
    const position = this.#progress + this.#direction * delta * speed / this.#duration;
    const reached = this.#direction > 0 ? position >= this.#target - 1e-12 : position <= this.#target + 1e-12;
    this.#progress = reached ? this.#target : position;
    if (reached) this.pause();
  }
}
