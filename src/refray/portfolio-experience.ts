import { requiredElement } from './required-element';
import { LinearFilter, Texture, VideoTexture } from 'three';
import { portfolioProjects, type PortfolioProject } from './content/site-content';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const reveal = (from: number, to: number, progress: number) => {
  const t = clamp01((progress - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Scroll-scoped project showcase, one reusable video texture, and accessible player controls. */
export class PortfolioExperience {
  readonly #section: HTMLElement;
  readonly #content: HTMLElement;
  readonly #footer: HTMLElement;
  readonly #overlay: HTMLElement;
  readonly #contentPlaceholder: Comment;
  readonly #footerPlaceholder: Comment;
  readonly #buttons: HTMLButtonElement[];
  readonly #video: HTMLVideoElement;
  readonly #videoTexture: VideoTexture;
  readonly #posters: Texture[];
  readonly #title: HTMLElement;
  readonly #metadata: HTMLElement;
  readonly #play: HTMLButtonElement;
  readonly #playLabel: HTMLElement;
  readonly #durationBadge: HTMLElement;
  readonly #seek: HTMLInputElement;
  readonly #currentTime: HTMLTimeElement;
  readonly #totalTime: HTMLTimeElement;
  readonly #mute: HTMLButtonElement;
  readonly #fullscreen: HTMLButtonElement;
  readonly #status: HTMLElement;
  readonly #events = new AbortController();
  #selectedIndex = 0;
  #overlayActive = false;
  #interactive = false;
  #mediaActive = false;
  #source = '';
  #sourceTimer?: number;
  #playAttempt = 0;
  #disposed = false;

  constructor(section: HTMLElement) {
    this.#section = section;
    this.#content = requiredElement(section, '.section-content');
    this.#footer = requiredElement(section, '.chapter-foot');
    this.#buttons = [...section.querySelectorAll<HTMLButtonElement>('[data-project-index]')];
    this.#video = requiredElement<HTMLVideoElement>(section, '[data-portfolio-video]');
    this.#title = requiredElement(section, '.featured-player-title');
    this.#metadata = requiredElement(section, '.featured-player-metadata');
    this.#play = requiredElement<HTMLButtonElement>(section, '[data-player-action="toggle"]');
    this.#playLabel = requiredElement(section, '.player-play-label');
    this.#durationBadge = requiredElement(section, '.player-duration-badge');
    this.#seek = requiredElement<HTMLInputElement>(section, '.player-seek');
    this.#currentTime = requiredElement<HTMLTimeElement>(section, '.player-current-time');
    this.#totalTime = requiredElement<HTMLTimeElement>(section, '.player-total-time');
    this.#mute = requiredElement<HTMLButtonElement>(section, '[data-player-action="mute"]');
    this.#fullscreen = requiredElement<HTMLButtonElement>(section, '[data-player-action="fullscreen"]');
    this.#status = requiredElement(section, '[data-player-status]');

    this.#video.crossOrigin = 'anonymous';
    this.#video.loop = true;
    this.#video.muted = true;
    this.#video.playsInline = true;
    this.#video.preload = 'none';
    this.#video.setAttribute('webkit-playsinline', '');
    this.#videoTexture = new VideoTexture(this.#video);

    this.#videoTexture.minFilter = LinearFilter;
    this.#videoTexture.magFilter = LinearFilter;
    this.#videoTexture.generateMipmaps = false;

    this.#posters = this.#buttons.map(button => {
      const image = requiredElement<HTMLImageElement>(button, 'img');
      const texture = new Texture(image);
      if (image.complete && image.naturalWidth) texture.needsUpdate = true;
      else image.addEventListener('load', () => { texture.needsUpdate = true; }, { signal: this.#events.signal });
      return texture;
    });

    this.#overlay = document.createElement('section');
    this.#overlay.className = 'chapter chapter--portfolio portfolio-overlay';
    this.#overlay.setAttribute('aria-labelledby', 'portfolio-heading');
    this.#overlay.setAttribute('aria-hidden', 'true');
    this.#overlay.hidden = true;
    this.#contentPlaceholder = document.createComment('Section 05 portfolio content returns here when inactive.');
    this.#footerPlaceholder = document.createComment('Section 05 footer returns with its content.');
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
      button.addEventListener('keydown', (event) => this.#onProjectKeydown(event, index), { signal: this.#events.signal });
    });
    this.#play.addEventListener('click', () => void this.#togglePlayback(), { signal: this.#events.signal });
    this.#mute.addEventListener('click', () => this.#toggleMute(), { signal: this.#events.signal });
    this.#fullscreen.addEventListener('click', () => void this.#openFullscreen(), { signal: this.#events.signal });
    this.#seek.addEventListener('input', () => this.#seekToInput(), { signal: this.#events.signal });
    this.#video.addEventListener('loadedmetadata', () => this.#onMetadata(), { signal: this.#events.signal });
    this.#video.addEventListener('loadeddata', () => this.#setStatus(`${this.#activeProject().projectName} showreel ready.`), { signal: this.#events.signal });
    this.#video.addEventListener('timeupdate', () => this.#updateTimeline(), { signal: this.#events.signal });
    this.#video.addEventListener('durationchange', () => this.#onMetadata(), { signal: this.#events.signal });
    this.#video.addEventListener('play', () => this.#updatePlaybackControls(), { signal: this.#events.signal });
    this.#video.addEventListener('pause', () => this.#updatePlaybackControls(), { signal: this.#events.signal });
    this.#video.addEventListener('ended', () => this.#updatePlaybackControls(), { signal: this.#events.signal });
    this.#video.addEventListener('error', () => {
      if (this.#video.error) this.#setStatus('This temporary showreel could not be loaded. Choose another project or try again.');
    }, { signal: this.#events.signal });
    this.#video.addEventListener('fullscreenchange', () => {
      this.#video.controls = document.fullscreenElement === this.#video;
    }, { signal: this.#events.signal });
    this.#renderProject(0);
    this.#updatePlaybackControls();
  }

  #activeProject(): PortfolioProject {
    return portfolioProjects[this.#selectedIndex];
  }

  #setStatus(message: string) {
    this.#status.textContent = message;
  }

  #formatTime(time: number) {
    if (!Number.isFinite(time) || time < 0) return '0:00';
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  #renderProject(index: number) {
    const project = portfolioProjects[index];
    this.#title.textContent = project.projectName;
    this.#metadata.textContent = project.showcaseMetadata ?? project.projectType ?? '';
    this.#title.id = 'featured-project-title';
    this.#play.setAttribute('aria-label', `Play ${project.projectName} showreel`);
    this.#video.poster = project.projectPreview;
    this.#buttons.forEach((button, current) => {
      const selected = current === index;
      button.setAttribute('aria-pressed', String(selected));
      if (selected) button.dataset.active = 'true';
      else delete button.dataset.active;
    });
    this.#durationBadge.textContent = '0:00';
    this.#currentTime.textContent = '0:00';
    this.#totalTime.textContent = '0:00';
    this.#seek.value = '0';
    this.#seek.style.setProperty('--playback-progress', '0%');
    this.#seek.disabled = true;
  }

  #select(index: number) {
    if (!this.#interactive || index === this.#selectedIndex) return;
    this.#cancelScheduledSource();
    this.#playAttempt++;
    this.#video.pause();
    this.#selectedIndex = index;
    this.#renderProject(index);
    this.#source = '';
    this.#setStatus(`${this.#activeProject().projectName} selected. The showreel is paused.`);
    if (this.#mediaActive) this.#scheduleSelectedSource();
  }

  #scheduleSelectedSource(delay = 240) {
    this.#cancelScheduledSource();
    if (!this.#activeProject().demoVideo) return;
    const selected = this.#selectedIndex;
    this.#sourceTimer = window.setTimeout(() => {
      this.#sourceTimer = undefined;
      if (this.#mediaActive && this.#selectedIndex === selected) this.#loadSelectedSource();
    }, delay);
  }

  #cancelScheduledSource() {
    if (this.#sourceTimer === undefined) return;
    window.clearTimeout(this.#sourceTimer);
    this.#sourceTimer = undefined;
  }

  #onProjectKeydown(event: KeyboardEvent, index: number) {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % this.#buttons.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + this.#buttons.length) % this.#buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.#buttons.length - 1;
    else return;
    event.preventDefault();
    this.#buttons[next].focus();
  }

  #loadSelectedSource() {
    const project = this.#activeProject();
    const source = project.demoVideo;
    if (!source) {
      this.#video.removeAttribute('src');
      this.#video.load();
      this.#setStatus(`No showreel is available for ${project.projectName} yet.`);
      return;
    }
    if (this.#source === source) return;
    this.#source = source;
    this.#video.preload = 'auto';
    this.#video.src = source;
    this.#video.load();
    this.#setStatus(`Loading ${project.projectName} showreel.`);
  }

  #onMetadata() {
    if (!Number.isFinite(this.#video.duration)) return;
    const duration = this.#formatTime(this.#video.duration);
    this.#durationBadge.textContent = duration;
    this.#totalTime.textContent = duration;
    this.#seek.disabled = !this.#interactive;
    this.#updateTimeline();
  }

  #updateTimeline() {
    const duration = this.#video.duration;
    const current = this.#video.currentTime;
    this.#currentTime.textContent = this.#formatTime(current);
    if (Number.isFinite(duration) && duration > 0) {
      const progress = current / duration;
      this.#seek.value = String(Math.round(progress * 1000));
      this.#seek.style.setProperty('--playback-progress', `${Math.round(progress * 100)}%`);
    }
  }

  #updatePlaybackControls() {
    const playing = !this.#video.paused && !this.#video.ended;
    this.#play.setAttribute('aria-pressed', String(playing));
    this.#play.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${this.#activeProject().projectName} showreel`);
    this.#playLabel.textContent = playing ? 'Pause showreel' : 'Play showreel';
    this.#play.dataset.playing = String(playing);
    this.#mute.textContent = this.#video.muted ? 'Sound off' : 'Sound on';
    this.#mute.setAttribute('aria-pressed', String(!this.#video.muted));
    this.#mute.setAttribute('aria-label', this.#video.muted ? 'Turn showreel sound on' : 'Mute showreel');
  }

  async #togglePlayback() {
    if (!this.#interactive) return;
    this.#cancelScheduledSource();
    if (!this.#video.paused) {
      this.#playAttempt++;
      this.#video.pause();
      this.#setStatus(`${this.#activeProject().projectName} showreel paused.`);
      return;
    }
    this.#loadSelectedSource();
    if (!this.#activeProject().demoVideo) return;
    const attempt = ++this.#playAttempt;
    try {
      await this.#video.play();
      if (attempt !== this.#playAttempt || !this.#mediaActive) {
        this.#video.pause();
        return;
      }
      this.#setStatus(`Playing ${this.#activeProject().projectName} showreel.`);
    } catch (error) {
      if (attempt !== this.#playAttempt) return;
      this.#setStatus(error instanceof Error ? `Playback did not start: ${error.message}` : 'Playback did not start. Press Play to try again.');
    }
  }

  #toggleMute() {
    if (!this.#interactive) return;
    this.#video.muted = !this.#video.muted;
    this.#updatePlaybackControls();
    this.#setStatus(this.#video.muted ? 'Showreel muted.' : 'Showreel sound on.');
  }

  async #openFullscreen() {
    if (!this.#interactive) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        this.#video.controls = true;
        await this.#video.requestFullscreen();
      }
    } catch {
      this.#video.controls = false;
      this.#setStatus('Fullscreen is not available in this browser.');
    }
  }

  #seekToInput() {
    if (!this.#interactive || !Number.isFinite(this.#video.duration)) return;
    this.#video.currentTime = Number(this.#seek.value) / 1000 * this.#video.duration;
    this.#updateTimeline();
  }

  update(progress: number) {
    if (this.#disposed) return;
    const overlayActive = progress >= 3.42 && progress < 4.32;
    if (overlayActive !== this.#overlayActive) {
      this.#overlayActive = overlayActive;
      if (overlayActive) {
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

    const headingReveal = reveal(3.57, 3.86, progress) * (1 - reveal(4.01, 4.19, progress));
    const leadReveal = reveal(3.63, 3.9, progress) * (1 - reveal(4.01, 4.19, progress));
    const cardsReveal = reveal(3.68, 4, progress) * (1 - reveal(4.01, 4.17, progress));
    const playerReveal = reveal(3.8, 4, progress) * (1 - reveal(4.04, 4.22, progress));
    this.#overlay.style.setProperty('--portfolio-heading-reveal', String(headingReveal));
    this.#overlay.style.setProperty('--portfolio-lead-reveal', String(leadReveal));
    this.#overlay.style.setProperty('--portfolio-cards-reveal', String(cardsReveal));
    this.#overlay.style.setProperty('--portfolio-player-reveal', String(playerReveal));
    this.#section.style.setProperty('--portfolio-heading-reveal', String(headingReveal));
    this.#section.style.setProperty('--portfolio-lead-reveal', String(leadReveal));
    this.#section.style.setProperty('--portfolio-cards-reveal', String(cardsReveal));
    this.#section.style.setProperty('--portfolio-player-reveal', String(playerReveal));

    this.#interactive = progress >= 3.99 && progress < 4.12;
    this.#buttons.forEach((button, index) => {
      button.disabled = !this.#interactive;
      button.setAttribute('aria-disabled', String(!this.#interactive));
      button.style.setProperty('--project-reveal', String(clamp01((cardsReveal - index * 0.02) / 0.75)));
    });
    this.#play.disabled = !this.#interactive;
    this.#mute.disabled = !this.#interactive;
    this.#fullscreen.disabled = !this.#interactive;
    this.#seek.disabled = !this.#interactive || this.#video.readyState < HTMLMediaElement.HAVE_METADATA;

    const mediaActive = progress >= 3.78 && progress < 4.24;
    if (mediaActive && !this.#mediaActive) this.#scheduleSelectedSource(350);
    if (!mediaActive && this.#mediaActive) {
      this.#cancelScheduledSource();
      this.#playAttempt++;
      this.#video.pause();
    }
    this.#mediaActive = mediaActive;
    if (!mediaActive) return;
    const opacity = reveal(3.78, 3.99, progress) * (1 - reveal(4.01, 4.24, progress));
    if (this.#source === this.#activeProject().demoVideo
      && this.#video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && this.#video.videoHeight) {
      return { texture: this.#videoTexture, aspect: this.#video.videoWidth / this.#video.videoHeight, opacity };
    }
    const texture = this.#posters[this.#selectedIndex];
    const image = texture.image as HTMLImageElement;
    if (image.naturalHeight) return { texture, aspect: image.naturalWidth / image.naturalHeight, opacity };
  }

  dispose() {
    this.#disposed = true;
    this.#events.abort();
    this.#cancelScheduledSource();
    this.#playAttempt++;
    this.#video.pause();
    this.#video.removeAttribute('src');
    this.#video.load();
    this.#videoTexture.dispose();
    this.#posters.forEach(texture => { texture.dispose(); });
    this.#contentPlaceholder.before(this.#content);
    this.#footerPlaceholder.before(this.#footer);
    this.#overlay.remove();
    [this.#section, this.#overlay].forEach((element) => {
      ['--portfolio-heading-reveal', '--portfolio-lead-reveal', '--portfolio-cards-reveal', '--portfolio-player-reveal'].forEach((name) => { element.style.removeProperty(name); });
    });
    this.#buttons.forEach((button) => {
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      button.style.removeProperty('--project-reveal');
    });
  }
}
