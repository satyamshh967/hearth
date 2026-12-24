import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Modal } from './Modal';

interface CatchupModalProps {
  isOpen: boolean;
  onClose: () => void;
  recapText: string;
  topic?: string;
  speakers?: string[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const CatchupModal: React.FC<CatchupModalProps> = ({ isOpen, onClose, recapText, topic, speakers, isLoading, onRefresh }) => {
  if (!isOpen) return null;

  return (
    <Modal title="What did I miss?" description="A short recap of the last 60 to 90 seconds." onClose={onClose} size="max-w-xl">
      <div aria-live="polite" aria-busy={isLoading} className="min-h-[8rem]">
        {isLoading ? (
          <p className="flex items-center gap-3 text-lg text-slate-300">
            <RefreshCw className="h-5 w-5 animate-spin" />
            Catching up on the conversation…
          </p>
        ) : (
          <>
            <p className="text-pretty text-2xl font-semibold leading-relaxed text-white">
              {recapText || 'Nothing to recap yet. This fills in once people have spoken.'}
            </p>
            {recapText && (
              <p className="mt-4 text-base text-slate-300">
                {topic && <>Topic: {topic}. </>}
                {speakers && speakers.length > 0 && <>Speakers: {speakers.join(', ')}.</>}
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-6 flex justify-end gap-3">
        <button onClick={onRefresh} disabled={isLoading} className="btn btn-quiet">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
        <button onClick={onClose} data-autofocus className="btn btn-primary">
          Got it
        </button>
      </div>
    </Modal>
  );
};
