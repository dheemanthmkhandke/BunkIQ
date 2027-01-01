import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}

// Track nested modal open count so body scroll lock restores safely.
let activeModalCount = 0;

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  headerActions,
  footer,
  maxWidthClass = 'max-w-md',
  children,
  asForm = false,
  onSubmit,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    activeModalCount += 1;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      activeModalCount = Math.max(0, activeModalCount - 1);
      if (activeModalCount === 0) {
        document.body.style.overflow = prevOverflow || '';
      }
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const panelClass = `relative w-full ${maxWidthClass} max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col rounded-t-3xl sm:rounded-3xl glass-modal text-slate-900 dark:text-slate-100 overflow-hidden animate-modal-in`;

  const inner = (
    <>
      {/* Pinned Header */}
      <div className="shrink-0 flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-slate-200/70 dark:border-white/[0.08]">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="type-h3 sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="type-micro text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerActions}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Independently Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-4">
        {children}
      </div>

      {/* Pinned Footer Actions (always visible above mobile keyboard / fold) */}
      {footer && (
        <div className="shrink-0 px-5 sm:px-6 py-4 pb-safe border-t border-slate-200/70 dark:border-white/[0.08] bg-white/50 dark:bg-[#0D131D]/60 flex flex-wrap items-center justify-end gap-2">
          {footer}
        </div>
      )}
    </>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-950/60 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {asForm ? (
        <form onSubmit={onSubmit} className={panelClass}>
          {inner}
        </form>
      ) : (
        <div className={panelClass}>{inner}</div>
      )}
    </div>,
    document.body
  );
};
