import React, { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  /** Tailwind max-width class */
  size?: string;
  children: React.ReactNode;
}

/** The shell of every dialog. The native element keeps focus inside, closes on Escape and gives the focus back. */
export const Modal: React.FC<ModalProps> = ({ title, description, onClose, size = 'max-w-lg', children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect, because its cleanup runs while the dialog is still in the page: only then does close() restore focus.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={onClose}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`modal ${size}`}
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 py-4 pl-6 pr-4">
          <div className="pt-1.5">
            <h2 id={titleId} className="text-xl font-bold leading-tight text-white">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-slate-400">{description}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="btn btn-icon text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-6">{children}</div>
      </div>
    </dialog>
  );
};
