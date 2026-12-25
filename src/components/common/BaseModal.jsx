import { useLayoutEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'max-w-[440px]',
  default: 'max-w-[640px]',
  md: 'max-w-[640px]',
  medium: 'max-w-[820px]',
  lg: 'max-w-[820px]',
  wide: 'max-w-[1040px]',
  xl: 'max-w-[1040px]',
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Module-level modal stack so Escape, Tab focus trap and body scroll lock
// only coordinate on the topmost open modal regardless of close order.
const modalStack = [];
let lockedOverflow = null;

const getFocusableElements = (container) => {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
};

const BaseModal = ({
  isOpen,
  native = false,
  onClose,
  title,
  eyebrow,
  description,
  children,
  footer,
  size = 'default',
  disableClose = false,
  hideHeader = false,
  bodyClassName = '',
  panelClassName = '',
  layerClassName = '',
  ariaLabel,
  ariaLabelledBy,
}) => {
  const titleId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const disableCloseRef = useRef(disableClose);

  useLayoutEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useLayoutEffect(() => { disableCloseRef.current = disableClose; }, [disableClose]);

  useLayoutEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;

    const entry = Symbol('nex-modal');
    const previousFocus = document.activeElement;

    if (modalStack.length === 0) {
      lockedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    modalStack.push(entry);

    const panel = panelRef.current;
    if (native) {
      panel.showModal();
    } else {
      const focusables = getFocusableElements(panel);
      if (focusables.length > 0) focusables[0].focus();
      else panel?.focus();
    }

    const handleKeyDown = (event) => {
      if (modalStack[modalStack.length - 1] !== entry) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!disableCloseRef.current) onCloseRef.current?.();
        return;
      }

      if (event.key !== 'Tab') return;
      event.stopImmediatePropagation();
      const currentPanel = panelRef.current;
      const items = getFocusableElements(currentPanel);
      if (items.length === 0) {
        event.preventDefault();
        currentPanel?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === currentPanel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!currentPanel?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };

    // Native dialogs contain focus in the browser and handle Escape on the panel.
    if (!native) document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      const wasTop = modalStack[modalStack.length - 1] === entry;
      const index = modalStack.lastIndexOf(entry);
      if (index !== -1) modalStack.splice(index, 1);
      if (modalStack.length === 0) {
        document.body.style.overflow = lockedOverflow ?? '';
        lockedOverflow = null;
      }
      if (native) panel.close();
      if (wasTop) previousFocus?.focus?.();
    };
  }, [isOpen, native]);

  if (!isOpen) return null;

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.default;
  const resolvedLabelledBy = ariaLabelledBy || (!hideHeader && title ? titleId : undefined);
  const handleClose = () => {
    if (!disableCloseRef.current) onCloseRef.current?.();
  };

  const content = native ? (
    <dialog
      ref={panelRef}
      className={`nex-dialog ${panelClassName}`.trim()}
      aria-label={ariaLabel || title}
      aria-labelledby={ariaLabelledBy}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        handleClose();
      }}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        if (event.target === panelRef.current) handleClose();
      }}
      onClick={event => { if (event.target === panelRef.current) handleClose(); }}
    >
      {children}
    </dialog>
  ) : (
    <div
      className={`nex-modal-layer ${layerClassName}`.trim()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={resolvedLabelledBy}
      aria-label={!resolvedLabelledBy ? ariaLabel || title || 'Hộp thoại' : undefined}
    >
      <button
        type="button"
        className="nex-modal-backdrop"
        onClick={handleClose}
        disabled={disableClose}
        aria-label="Đóng hộp thoại"
        tabIndex={-1}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`nex-modal-panel ${sizeClass} ${panelClassName}`.trim()}
        data-size={size}
      >
        {!hideHeader ? (
          <div className="nex-modal-header">
            <div className="min-w-0">
              {eyebrow && (
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-red-600">
                  {eyebrow}
                </p>
              )}
              {title && (
                <h3 id={titleId} className="line-clamp-2 text-lg font-bold leading-snug tracking-tight text-neutral-950 sm:text-xl">
                  {title}
                </h3>
              )}
              {description && (
                <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={disableClose}
              className="inline-grid size-9 shrink-0 place-items-center rounded-lg border border-neutral-200 bg-white text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Đóng"
              title="Đóng"
            >
              <X size={18} />
            </button>
          </div>
        ) : (
          <div />
        )}

        <div className={`nex-modal-body ${bodyClassName}`.trim()}>
          {children}
        </div>

        {footer && (
          <div className="nex-modal-footer">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? content : createPortal(content, document.body);
};

export default BaseModal;
