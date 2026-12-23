import { useId, useState } from 'react';
import { AlertTriangle, Info, Loader2, X } from 'lucide-react';
import BaseModal from './BaseModal';

const VARIANT_CONFIG = {
  danger: {
    Icon: AlertTriangle,
    iconWrap: 'bg-red-50 text-red-600 ring-1 ring-red-200',
    ringClass: 'nex-confirm-ring--danger',
    defaultSignalRing: true,
    consequenceClass: 'border-red-200 bg-red-50 text-red-800',
    confirmBtn: 'bg-red-700 hover:bg-red-800 text-white',
  },
  warning: {
    Icon: AlertTriangle,
    iconWrap: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
    ringClass: 'nex-confirm-ring--warning',
    defaultSignalRing: false,
    consequenceClass: 'border-amber-200 bg-amber-50 text-amber-900',
    confirmBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  info: {
    Icon: Info,
    iconWrap: 'bg-blue-50 text-blue-600 ring-1 ring-blue-200',
    ringClass: '',
    defaultSignalRing: false,
    consequenceClass: 'border-blue-200 bg-blue-50 text-blue-900',
    confirmBtn: 'bg-neutral-900 hover:bg-neutral-800 text-white',
  },
};

const ConfirmDialogContent = ({
  title,
  message,
  consequence,
  frictionLabel,
  signalRing,
  confirmText,
  cancelText,
  variant,
  isLoading,
  onConfirm,
  onCancel,
}) => {
  const titleId = useId();
  const [frictionChecked, setFrictionChecked] = useState(false);

  const normalizedVariant = variant === 'danger' || variant === 'warning' ? variant : 'info';
  const config = VARIANT_CONFIG[normalizedVariant];
  const { Icon } = config;
  const showRing = signalRing ?? config.defaultSignalRing;
  const isConfirmDisabled = isLoading || (Boolean(frictionLabel) && !frictionChecked);

  return (
    <BaseModal
      isOpen
      onClose={onCancel}
      size="sm"
      hideHeader
      disableClose={isLoading}
      ariaLabelledBy={titleId}
      bodyClassName="relative p-6"
      layerClassName="z-[120]"
    >
      <button
        type="button"
        onClick={onCancel}
        disabled={isLoading}
        aria-label="Đóng"
        title="Đóng"
        className="absolute right-4 top-4 inline-grid size-8 place-items-center rounded-lg text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X size={18} />
      </button>

      <div className="flex flex-col items-start text-left">
        <span
          className={`mb-4 inline-grid size-11 place-items-center rounded-xl ${config.iconWrap} ${
            showRing && config.ringClass ? config.ringClass : ''
          }`.trim()}
          aria-hidden="true"
        >
          <Icon size={21} strokeWidth={1.9} />
        </span>

        <h2
          id={titleId}
          className="pr-8 text-lg font-bold leading-snug tracking-tight text-neutral-950"
        >
          {title}
        </h2>

        {message && (
          <p className="mt-2 text-sm leading-relaxed text-neutral-600">
            {message}
          </p>
        )}

        {consequence && (
          <div className={`mt-4 w-full rounded-xl border px-3.5 py-2.5 text-xs font-medium leading-relaxed ${config.consequenceClass}`}>
            {consequence}
          </div>
        )}

        {frictionLabel && (
          <label className="mt-4 flex w-full cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-xs font-medium leading-relaxed text-neutral-800 select-none hover:border-neutral-300">
            <input
              type="checkbox"
              checked={frictionChecked}
              onChange={(event) => setFrictionChecked(event.target.checked)}
              disabled={isLoading}
              className="mt-0.5 size-4 shrink-0 accent-red-700"
            />
            <span>{frictionLabel}</span>
          </label>
        )}

        <div className="mt-6 flex w-full flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isConfirmDisabled}
            className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${config.confirmBtn}`}
          >
            {isLoading && <Loader2 size={15} className="animate-spin" />}
            {isLoading ? 'Đang xử lý…' : confirmText}
          </button>
        </div>
      </div>
    </BaseModal>
  );
};

const ConfirmDialog = ({
  isOpen,
  title,
  message,
  consequence,
  frictionLabel,
  signalRing,
  confirmText = 'Xác nhận',
  cancelText = 'Quay lại',
  variant = 'info',
  isLoading = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <ConfirmDialogContent
      title={title}
      message={message}
      consequence={consequence}
      frictionLabel={frictionLabel}
      signalRing={signalRing}
      confirmText={confirmText}
      cancelText={cancelText}
      variant={variant}
      isLoading={isLoading}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
};

export default ConfirmDialog;
