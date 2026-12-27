/**
 * Modern Web Guidance helpers for native <dialog> light-dismiss fallback,
 * smooth top-layer exit animation fallback (Safari/Firefox), and
 * accessible post-interaction form validation (:user-invalid + ARIA sync).
 */

let supportsDisplayTransition;

function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

export async function closeDialogSmoothly(dialog, returnValue = '') {
  if (!dialog || !dialog.open) return;

  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }

  dialog.close(returnValue);
}

/**
 * Attach Safari/Firefox top-layer exit hook and light-dismiss fallback for <dialog closedby="any">.
 */
export function enhanceModalDialog(dialog, onClosed) {
  if (!dialog) return;

  // Route Esc / native cancel through smooth close helper
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDialogSmoothly(dialog);
  });

  // Always clear stale returnValue on close
  dialog.addEventListener('close', () => {
    const val = dialog.returnValue;
    dialog.returnValue = '';
    onClosed?.(val);
  });

  // Light-dismiss fallback where HTMLDialogElement.prototype.closedBy isn't supported (Safari)
  if (!('closedBy' in HTMLDialogElement.prototype) && dialog.getAttribute('closedby') === 'any') {
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) {
        closeDialogSmoothly(dialog);
      }
      pressedOutside = false;
    });
  }
}

/**
 * Sync aria-invalid and aria-describedby error links with :user-invalid
 * (with WeakMap fallback for older browsers).
 */
export function enhanceFormValidation(form) {
  if (!form) return;

  const supportsUserInvalid = Boolean(window.CSS?.supports?.('selector(:user-invalid)'));
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const syncField = (el) => {
    if (!el.matches?.('input, select, textarea')) return;
    const isInvalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : el.classList.contains('user-invalid-fallback');

    if (isInvalid) {
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
    }
  };

  const resetAll = () => {
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      dirtyState.delete(el);
      el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
    });
  };

  resetAll();

  const updateFallback = (el) => {
    if (supportsUserInvalid || !el.validity) return;
    const valid = el.validity.valid;
    el.classList.toggle('user-invalid-fallback', !valid);
    el.classList.toggle('user-valid-fallback', valid);
  };

  form.addEventListener(
    'blur',
    (e) => {
      const el = e.target;
      if (!el.matches?.('input, select, textarea')) return;
      if (!supportsUserInvalid) {
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.blurred = true;
        dirtyState.set(el, st);
        if (st.interacted) updateFallback(el);
      }
      syncField(el);
    },
    true
  );

  form.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const st = dirtyState.get(el) || { interacted: false, blurred: false };
      st.interacted = true;
      dirtyState.set(el, st);
      if (st.blurred) updateFallback(el);
    }
    syncField(el);
  });

  form.addEventListener(
    'invalid',
    (e) => {
      const el = e.target;
      if (!supportsUserInvalid) {
        dirtyState.set(el, { interacted: true, blurred: true });
        updateFallback(el);
      }
      syncField(el);
    },
    true
  );

  form.addEventListener('reset', () => {
    setTimeout(resetAll, 0);
  });

  return { resetAll, syncAll: () => form.querySelectorAll('input, select, textarea').forEach(syncField) };
}
