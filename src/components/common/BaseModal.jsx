import { useEffect, useId } from 'react';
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

const BaseModal = ({
  isOpen,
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
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !disableClose) {
        onClose?.();
      }
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, disableClose, onClose]);

  if (!isOpen) return null;

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.default;
  const handleClose = () => {
    if (!disableClose) onClose?.();
  };

  const content = (
    <div
      className={`nex-modal-layer ${layerClassName}`.trim()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={!hideHeader && title ? titleId : undefined}
      aria-label={hideHeader || !title ? ariaLabel || title || 'Hộp thoại' : undefined}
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
        className={`nex-modal-panel ${sizeClass} ${panelClassName}`.trim()}
        data-size={size}
      >
        {!hideHeader ? (
          <header className="nex-modal-header">
            <div className="min-w-0">
              {eyebrow && (
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-red-600">
                  {eyebrow}
                </p>
              )}
              {title && (
                <h3 id={titleId} className="truncate text-lg font-bold tracking-tight text-neutral-950 sm:text-xl">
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
          </header>
        ) : (
          <div />
        )}

        <div className={`nex-modal-body ${bodyClassName}`.trim()}>
          {children}
        </div>

        {footer && (
          <footer className="nex-modal-footer">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? content : createPortal(content, document.body);
};

export default BaseModal;
