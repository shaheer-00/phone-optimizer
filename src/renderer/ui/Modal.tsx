import { useEffect, useRef, type ReactNode } from 'react';

/**
 * One dialog implementation for the whole app.
 *
 * Everything modal should behave the same way: a backdrop that closes it,
 * Escape that closes it, and focus that cannot tab out into the page behind.
 * `className` lets each caller own its geometry and look.
 */
export function Modal(props: {
  onClose: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const { onClose, label, className, children } = props;
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Callers pass a fresh arrow each render; keep the current one without
  // re-running the effect (which would steal focus back on every keystroke).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = panelRef.current;
    el?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = Array.from(
        el.querySelectorAll<HTMLElement>('button, input, select, a[href], [tabindex]:not([tabindex="-1"])'),
      ).filter((n) => !n.hasAttribute('disabled') && n.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <div
        className={className ? `modal-panel ${className}` : 'modal-panel'}
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </>
  );
}
