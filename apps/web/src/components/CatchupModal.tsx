import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Modal } from './Modal';

interface CatchupModalProps {
  isOpen: boolean;
  onClose: () => void;
  recapText: string;
  isLoading: boolean;
}

export const CatchupModal: React.FC<CatchupModalProps> = ({ isOpen, onClose, recapText, isLoading }) => {
  if (!isOpen) return null;

  return (
    <Modal title="What did I miss?" description="The last 60 to 90 seconds." onClose={onClose} size="sm:max-w-xl">
      <div aria-live="polite" aria-busy={isLoading} className="min-h-[8rem]">
        {isLoading ? (
          <p className="flex items-center gap-3 text-lg text-soft">
            <RefreshCw className="h-5 w-5 animate-spin" />
            Catching up on the conversation…
          </p>
        ) : (
          <p className="text-pretty text-2xl font-medium leading-relaxed text-fg">
            {recapText || 'Nothing to recap yet. This fills in once people have spoken.'}
          </p>
        )}
      </div>
      <button data-close data-autofocus className="btn btn-primary mt-6 min-h-12 w-full">
        Done
      </button>
    </Modal>
  );
};
