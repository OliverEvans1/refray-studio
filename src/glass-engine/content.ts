import {
  Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Texture, VideoTexture,
} from 'three';
import type { Object3D } from 'three';

export type GlassContent =
  | { kind: 'none' }
  | { kind: 'image' | 'video'; url: string }
  | { kind: 'animated'; texture: Texture; aspect: number; update: (seconds: number) => void }
  | { kind: 'object'; object: Object3D };

export interface VideoProjection {
  texture: VideoTexture;
  aspect: number;
}

function waitForVideo(video: HTMLVideoElement, url: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function finish(error?: unknown) {
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('error', unavailable);
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve();
    }
    const ready = () => finish();
    const unavailable = () => finish(new Error('Unsupported or inaccessible video.'));
    const aborted = () => finish(signal.reason);
    video.addEventListener('loadeddata', ready, { once: true });
    video.addEventListener('error', unavailable, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
    video.src = url;
  });
}

function waitForImage(image: HTMLImageElement, url: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function finish(error?: unknown) {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve();
    }
    const aborted = () => {
      image.removeAttribute('src');
      finish(signal.reason);
    };
    image.onload = () => finish();
    image.onerror = () => finish(new Error('Unsupported or inaccessible image.'));
    signal.addEventListener('abort', aborted, { once: true });
    image.src = url;
  });
}

function releaseVideo(video?: HTMLVideoElement) {
  if (!video) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
}

export class ContentSlot {
  readonly root = new Group();
  #geometry = new PlaneGeometry(1, 1, 36, 16);
  #material = new MeshBasicMaterial({ color: 0xcacaca });
  #surface = new Mesh(this.#geometry, this.#material);
  #texture?: Texture;
  #ownsTexture = false;
  #video?: HTMLVideoElement;
  #videoProjection?: VideoProjection;
  #object?: Object3D;
  #update?: (time: number) => void;
  #pending?: AbortController;
  #active = true;
  #playing = false;
  #playError?: Error;

  constructor() {
    const positions = this.#geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      positions.setZ(i, -0.40 * positions.getX(i) ** 2);
    }
    this.#geometry.computeVertexNormals();
    this.#surface.position.set(0, 0.015, 0.97);
    this.#surface.visible = false;
    this.root.add(this.#surface);
  }

  get hasContent() { return this.#surface.visible || Boolean(this.#object || this.#videoProjection); }
  get videoProjection() { return this.#videoProjection; }
  get videoTime() { return this.#video?.currentTime ?? null; }
  get videoDuration() { return this.#video?.duration ?? 0; }
  get videoLoop() { return this.#video?.loop ?? false; }
  get playbackRate() { return this.#video?.playbackRate ?? 1; }
  get playbackError() { return this.#playError; }
  get animated() { return this.#playing && Boolean(this.#update || (this.#video && !this.#video.paused)); }

  async set(source: GlassContent) {
    this.#pending?.abort();
    const request = new AbortController();
    this.#pending = request;
    const { signal } = request;
    let texture: Texture | undefined;
    let video: HTMLVideoElement | undefined;
    let aspect = 1;
    try {
      switch (source.kind) {
        case 'video':
          video = document.createElement('video');
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.preload = 'auto';
          video.crossOrigin = 'anonymous';
          await waitForVideo(video, source.url, signal);
          signal.throwIfAborted();
          texture = new VideoTexture(video);
          texture.needsUpdate = true;
          aspect = video.videoWidth / video.videoHeight;
          break;
        case 'image': {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          await waitForImage(image, source.url, signal);
          signal.throwIfAborted();
          texture = new Texture(image);
          texture.needsUpdate = true;
          aspect = image.naturalWidth / image.naturalHeight;
          break;
        }
        case 'animated':
          texture = source.texture;
          aspect = source.aspect;
          break;
      }

      this.#releaseCurrent();
      if (source.kind === 'object') {
        this.#object = source.object;
        this.root.add(this.#object);
      }
      if (source.kind === 'animated') this.#update = source.update;
      if (texture) {
        this.#ownsTexture = source.kind !== 'animated';
        if (this.#ownsTexture) texture.colorSpace = SRGBColorSpace;
        this.#texture = texture;
        this.#video = video;
        if (texture instanceof VideoTexture && video) {
          this.#videoProjection = { texture, aspect };
        } else {
          const width = Math.min(1.48, 0.96 * aspect);
          this.#surface.scale.set(width, width / aspect, 1);
          this.#surface.visible = true;
          this.#material.map = texture;
          this.#material.needsUpdate = true;
        }
        this.#syncPlayback();
      }
    } catch (error) {
      releaseVideo(video);
      throw error;
    } finally {
      if (this.#pending === request) this.#pending = undefined;
    }
  }

  setActive(active: boolean) {
    this.#active = active;
    this.#syncPlayback();
  }

  setPlaying(playing: boolean) {
    this.#playing = playing;
    this.#syncPlayback();
  }

  setLoop(loop: boolean) {
    if (this.#video) this.#video.loop = loop;
  }

  setPlaybackRate(rate: number) {
    if (!this.#video || !Number.isFinite(rate) || rate <= 0) return;
    this.#video.playbackRate = Math.min(2, Math.max(0.25, rate));
  }

  seekVideo(time: number) {
    const video = this.#video;
    if (!video || !Number.isFinite(time) || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(video.duration, Math.max(0, time));
  }

  update(time: number) {
    if (this.#playing && this.#active) this.#update?.(time);
  }

  #syncPlayback() {
    const video = this.#video;
    if (!video) return;
    if (this.#active && this.#playing) {
      this.#playError = undefined;
      void video.play().catch((error: unknown) => {
        if (video === this.#video && this.#playing && this.#active && video.paused &&
            error instanceof Error && error.name !== 'AbortError') {
          this.#playError = error;
        }
      });
    } else {
      video.pause();
    }
  }

  #releaseCurrent() {
    releaseVideo(this.#video);
    if (this.#ownsTexture) this.#texture?.dispose();
    this.#object?.removeFromParent();
    this.#texture = undefined;
    this.#video = undefined;
    this.#videoProjection = undefined;
    this.#object = undefined;
    this.#update = undefined;
    this.#playError = undefined;
    this.#ownsTexture = false;
    this.#surface.visible = false;
    if (this.#material.map) {
      this.#material.map = null;
      this.#material.needsUpdate = true;
    }
  }

  dispose() {
    this.#pending?.abort();
    this.#releaseCurrent();
    this.root.removeFromParent();
    this.#geometry.dispose();
    this.#material.dispose();
  }
}
