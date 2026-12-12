/**
 * Native <dialog> progressive enhancement helpers per modern-web-guidance:
 * - Accurate discrete display transition probe (handles Firefox bug 1882408)
 * - Top-layer exit animation fallback via [data-closing] + getAnimations()
 * - Light-dismiss fallback via pointerdown + pointerup outside bounding rect
 *   for browsers without HTMLDialogElement.prototype.closedBy
 */

let supportsDisplayTransition: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

export async function closeAnimatedDialog(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

export function enhanceModalDialog(
  dialog: HTMLDialogElement,
  hooks: { onOpen?: () => void; onClose?: () => void } = {}
): { open: () => void; close: () => Promise<void> } {
  // Intercept Esc / native close requests to run exit fallback cleanly
  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      void closeAnimatedDialog(dialog);
    }
  });

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
    hooks.onClose?.();
  });

  // Fallback for browsers without native closedby="any" support (e.g. Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) {
        void closeAnimatedDialog(dialog);
      }
      pressedOutside = false;
    });
  }

  return {
    open: () => {
      if (dialog.open) return;
      dialog.removeAttribute('data-closing');
      dialog.showModal();
      hooks.onOpen?.();
    },
    close: () => closeAnimatedDialog(dialog),
  };
}
