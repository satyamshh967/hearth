import React, { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Opens a native dialog, which keeps focus inside and gives it back on close. */
export function useOpenDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  // A layout effect, because its cleanup runs while the dialog is still in the page: only then does close() restore focus.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);
  return ref;
}

const EXIT_MS = 150; // as in index.css

interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  /** Tailwind max-width class */
  size?: string;
  children: React.ReactNode;
}

/** The shell of every dialog. Any button inside marked data-close closes it. */
export const Modal: React.FC<ModalProps> = ({ title, description, onClose, size = 'sm:max-w-lg', children }) => {
  const ref = useOpenDialog();
  const titleId = useId();

  const close = () => {
    if (!ref.current?.open) return;
    ref.current.close();
    setTimeout(onClose, EXIT_MS);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onClick={(e) => {
        if ((e.target as Element).closest('[data-close]')) close();
      }}
      className={`modal ${size}`}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-start justify-between gap-4 pb-4 pl-6 pr-4 pt-4">
          <div className="pt-1.5">
            <h2 id={titleId} className="text-2xl font-bold leading-tight text-fg">
              {title}
            </h2>
            {description && <p className="mt-1 text-pretty text-base text-soft">{description}</p>}
          </div>
          <button data-close aria-label="Close" className="btn btn-plain btn-icon">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-6 pb-6 pt-2">{children}</div>
      </div>
    </dialog>
  );
};
