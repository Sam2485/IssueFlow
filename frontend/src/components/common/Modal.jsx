import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR = [
  'button:not(:disabled)',
  '[href]',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const openModalStack = [];

function getFocusableElements(container) {
  if (!container) {
    return [];
  }
  return [...container.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
  );
}

export function Modal({
  isOpen,
  title,
  onClose,
  children,
  footer,
  size = 'md',
  closeDisabled = false,
}) {
  const headingId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeDisabledRef.current = closeDisabled;
  });

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const dialogEl = dialogRef.current;
    previousFocusRef.current = document.activeElement;
    openModalStack.push(dialogEl);
    document.body.classList.add('modal-open');

    if (dialogEl && !dialogEl.contains(document.activeElement)) {
      const focusables = getFocusableElements(dialogEl);
      if (focusables.length > 0 && typeof focusables[0].focus === 'function') {
        focusables[0].focus();
      } else {
        dialogEl.focus();
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !closeDisabledRef.current) {
        onCloseRef.current?.();
        return;
      }

      if (event.key !== 'Tab' || !dialogEl) {
        return;
      }

      // Only the topmost open modal traps Tab focus in nested dialog stacks
      if (openModalStack[openModalStack.length - 1] !== dialogEl) {
        return;
      }

      const focusables = getFocusableElements(dialogEl);
      if (focusables.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const isInside = dialogEl.contains(active);

      if (event.shiftKey) {
        if (!isInside || active === first || active === dialogEl) {
          event.preventDefault();
          last.focus();
        }
      } else if (!isInside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const stackIdx = openModalStack.lastIndexOf(dialogEl);
      if (stackIdx !== -1) {
        openModalStack.splice(stackIdx, 1);
      }
      if (openModalStack.length === 0) {
        document.body.classList.remove('modal-open');
      }
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [isOpen]);

  // If closeDisabled toggles while open and focus escapes (e.g. X button disabled),
  // keep focus inside the dialog without resetting previousFocusRef or modal stack.
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const dialogEl = dialogRef.current;
    if (dialogEl && !dialogEl.contains(document.activeElement)) {
      const focusables = getFocusableElements(dialogEl);
      if (focusables.length > 0 && typeof focusables[0].focus === 'function') {
        focusables[0].focus();
      } else {
        dialogEl.focus();
      }
    }
  }, [isOpen, closeDisabled]);

  if (!isOpen) {
    return null;
  }

  const sizeClass = size === 'sm' ? 'modal--sm' : size === 'lg' ? 'modal--lg' : '';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      onClick={() => {
        if (!closeDisabled) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`modal ${sizeClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__header">
          <h2 id={headingId} className="modal__title">
            {title}
          </h2>
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
