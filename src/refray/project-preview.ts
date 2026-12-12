import { CanvasTexture, LinearFilter, SRGBColorSpace, Texture, VideoTexture } from 'three';

interface ProceduralReel {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
  draw: (t: number) => void;
}

function createReel(drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void): ProceduralReel {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  return {
    canvas,
    ctx,
    tex,
    draw: (t: number) => {
      drawFn(ctx, 512, 512, t);
      tex.needsUpdate = true;
    },
  };
}

/**
 * Supplies real video (/glass/optical-demo.mp4) and high-contrast studio light reels
 * directly to the Sphere's ray-refracted optical shader (zero floating overlay meshes).
 */
export class SphereMediaDeck {
  #video?: HTMLVideoElement;
  #videoTex?: VideoTexture;
  #videoReady = false;
  #reels: ProceduralReel[];

  constructor() {
    // Reel 0 (fallback / blend base for Project 01): Cool ice-silver architectural light blades
    const reel0 = createReel((ctx, w, h, t) => {
      const bg = ctx.createRadialGradient(w * 0.48, h * 0.44, 16, w * 0.5, h * 0.5, w * 0.62);
      bg.addColorStop(0, '#182b49');
      bg.addColorStop(0.52, '#0a1220');
      bg.addColorStop(1, '#030508');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const phase = t * (0.45 + i * 0.08) + i * 1.15;
        const cx = w * (0.5 + 0.24 * Math.sin(phase));
        const cy = h * (0.5 + 0.18 * Math.cos(phase * 0.8));
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 135 + i * 18);
        g.addColorStop(0, i % 2 === 0 ? 'rgba(185, 222, 255, 0.34)' : 'rgba(235, 245, 255, 0.24)');
        g.addColorStop(0.55, 'rgba(90, 150, 225, 0.08)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      // Crisp architectural caustic arc
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(210, 234, 255, ${0.32 - k * 0.08})`;
        ctx.lineWidth = 2.4 - k * 0.5;
        const r = 108 + k * 34 + Math.sin(t * 0.9 + k) * 14;
        ctx.arc(w * 0.5, h * 0.52, r, 0.2 + t * 0.25 + k, 2.3 + t * 0.25 + k);
        ctx.stroke();
      }
      ctx.restore();
    });

    // Reel 1 (Project 02 — Selected Work): Warm amber-gold & obsidian organic caustic waves
    const reel1 = createReel((ctx, w, h, t) => {
      const bg = ctx.createRadialGradient(w * 0.52, h * 0.46, 12, w * 0.5, h * 0.5, w * 0.64);
      bg.addColorStop(0, '#362112');
      bg.addColorStop(0.5, '#141118');
      bg.addColorStop(1, '#030406');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(255, 196, 136, ${0.14 + i * 0.045})`;
        ctx.lineWidth = 14 - i * 1.8;
        for (let x = -20; x <= w + 20; x += 14) {
          const nx = x / w;
          const y = h * 0.5
            + Math.sin(nx * 5.2 + t * (0.85 + i * 0.11) + i * 0.7) * (54 + i * 9)
            + Math.cos(nx * 9.0 - t * 0.6) * 16;
          if (x === -20) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const glow = ctx.createRadialGradient(
        w * (0.5 + 0.16 * Math.cos(t * 0.6)),
        h * (0.48 + 0.14 * Math.sin(t * 0.5)),
        6,
        w * 0.5,
        h * 0.5,
        190,
      );
      glow.addColorStop(0, 'rgba(255, 228, 192, 0.36)');
      glow.addColorStop(0.5, 'rgba(225, 140, 75, 0.10)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    });

    // Reel 2 (Project 03 — Investment): Calm platinum & deep cobalt concentric horizon optics
    const reel2 = createReel((ctx, w, h, t) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#050811');
      bg.addColorStop(0.48, '#132038');
      bg.addColorStop(0.54, '#1f3354');
      bg.addColorStop(1, '#04060a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const r = 46 + i * 34 + Math.sin(t * 0.75 + i * 0.9) * 8;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(195, 225, 255, ${0.30 - i * 0.045})`;
        ctx.lineWidth = 2.0;
        ctx.ellipse(w * 0.5, h * 0.5, r * 1.25, r * 0.78, Math.sin(t * 0.2) * 0.18, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    this.#reels = [reel0, reel1, reel2];

    // Attach real studio video (/glass/optical-demo.mp4) for primary portfolio reveal
    if (typeof document !== 'undefined') {
      const video = document.createElement('video');
      video.src = `${import.meta.env.BASE_URL}glass/optical-demo.mp4`;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.preload = 'auto';
      video.addEventListener('loadeddata', () => {
        if (video.readyState >= 2) {
          this.#videoReady = true;
          video.play().catch(() => {});
        }
      });
      this.#video = video;
      const vTex = new VideoTexture(video);
      vTex.colorSpace = SRGBColorSpace;
      vTex.minFilter = LinearFilter;
      vTex.magFilter = LinearFilter;
      this.#videoTex = vTex;
    }
  }

  sample(timeMs: number, progress: number): { texA: Texture; texB: Texture; weight: number; mix: number; distort: number } {
    const t = timeMs * 0.001;
    if (progress < 4.55) {
      if (this.#video && !this.#video.paused) this.#video.pause();
      return { texA: this.#reels[0].tex, texB: this.#reels[0].tex, weight: 0, mix: 0, distort: 0 };
    }

    if (this.#video && this.#videoReady && this.#video.paused && progress < 6.15) {
      this.#video.play().catch(() => {});
    }

    const tex0: Texture = this.#videoReady && this.#videoTex ? this.#videoTex : this.#reels[0].tex;
    if (!this.#videoReady) this.#reels[0].draw(t);

    // Fade in smoothly as Cube rounds into Sphere (4.58 -> 4.98)
    const weight = progress < 5.0
      ? Math.max(0, Math.min(1, (progress - 4.58) / 0.40))
      : 1.0;

    if (progress <= 5.0) {
      return { texA: tex0, texB: tex0, weight: weight * weight * (3 - 2 * weight), mix: 0, distort: (1 - weight) * 0.35 };
    }
    if (progress <= 6.0) {
      const u = progress - 5.0; // 06 -> 07
      this.#reels[1].draw(t);
      return {
        texA: tex0,
        texB: this.#reels[1].tex,
        weight: 1.0,
        mix: u,
        distort: Math.sin(u * Math.PI),
      };
    }
    const u = Math.max(0, Math.min(1, progress - 6.0)); // 07 -> 08
    this.#reels[1].draw(t);
    this.#reels[2].draw(t);
    return {
      texA: this.#reels[1].tex,
      texB: this.#reels[2].tex,
      weight: 0.92,
      mix: u,
      distort: Math.sin(u * Math.PI),
    };
  }

  dispose() {
    if (this.#video) {
      this.#video.pause();
      this.#video.removeAttribute('src');
      this.#video.load();
    }
    this.#videoTex?.dispose();
    this.#reels.forEach((r) => r.tex.dispose());
  }
}
