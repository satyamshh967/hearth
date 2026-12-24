import React, { useState } from 'react';
import { QuickReply } from '../types';
import { Volume2, X } from 'lucide-react';
import { useOpenDialog } from './Modal';

interface QuickRepliesDrawerProps {
  replies: QuickReply[];
  onDismiss: () => void;
}

const sayAloud = (text: string) => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'hi-IN';
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
};

/** The reply as a card that the person across the table can read. */
export const LargeReply: React.FC<{ text: string; onClose: () => void }> = ({ text, onClose }) => (
  <dialog ref={useOpenDialog()} aria-label="Reply shown large" onCancel={onClose} className="large-reply">
    <div className="flex h-full flex-col">
      <p className="m-auto max-w-5xl text-balance break-words text-center text-5xl font-bold leading-tight sm:text-7xl sm:leading-tight">
        {text}
      </p>
      <div className="flex justify-center gap-3">
        <button onClick={() => sayAloud(text)} data-autofocus className="btn min-h-14 bg-ink px-7 text-lg text-white">
          <Volume2 className="h-5 w-5" />
          Say it aloud
        </button>
        <button onClick={onClose} className="btn btn-plain min-h-14 px-7 text-lg">
          Close
        </button>
      </div>
    </div>
  </dialog>
);

export const QuickRepliesDrawer: React.FC<QuickRepliesDrawerProps> = ({ replies, onDismiss }) => {
  const [large, setLarge] = useState<string | null>(null);

  return (
    <section aria-label="Quick replies" className="relative px-4 pb-4 sm:px-11 sm:pb-8 sm:pt-3 short:!pb-3 short:!pt-0">
      {/* A phone shows only the short answers, side by side: all of them must be visible at once. The large card has the
          whole sentence. */}
      <p className="flex h-11 items-center px-1 font-display font-semibold text-soft sm:hidden">Answer</p>
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-3 gap-2 sm:max-w-6xl sm:gap-3">
          {replies.map((reply) => (
            <button
              key={reply.text}
              onClick={() => setLarge(reply.text)}
              title="Show it large, or say it aloud"
              className="btn btn-key flex-col gap-0.5 px-2 py-3 text-center leading-snug sm:items-start sm:justify-start sm:px-4 sm:text-left short:!items-center short:!justify-center short:!py-2"
            >
              <span className="sm:font-normal sm:text-[#5f524c] short:!font-semibold short:!text-ink">{reply.label}</span>
              <span className="max-sm:sr-only short:sr-only">{reply.text}</span>
            </button>
          ))}
        </div>
        <button onClick={onDismiss} aria-label="Hide quick replies" title="Hide" className="btn btn-plain btn-icon max-sm:absolute max-sm:right-4 max-sm:top-0 sm:-mr-3">
          <X className="h-5 w-5" />
        </button>
      </div>
      {large && <LargeReply text={large} onClose={() => setLarge(null)} />}
    </section>
  );
};
