import React, { useState } from 'react';
import { QuickReply } from '../types';
import { Volume2, Maximize2, X } from 'lucide-react';

interface QuickRepliesDrawerProps {
  replies: QuickReply[];
  onDismiss: () => void;
}

export const QuickRepliesDrawer: React.FC<QuickRepliesDrawerProps> = ({ replies, onDismiss }) => {
  const [fullscreenText, setFullscreenText] = useState<string | null>(null);

  const speakText = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'hi-IN';
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    }
  };

  if (fullscreenText) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reply shown large"
        onKeyDown={(e) => e.key === 'Escape' && setFullscreenText(null)}
        className="fixed inset-0 z-50 flex flex-col bg-amber-500 p-6 text-slate-950"
      >
        <button autoFocus onClick={() => setFullscreenText(null)} className="btn min-h-14 self-end bg-slate-950 text-lg text-amber-400">
          <X className="h-6 w-6" />
          Close
        </button>
        <p className="m-auto text-balance break-words text-center text-5xl font-bold leading-tight sm:text-7xl">{fullscreenText}</p>
      </div>
    );
  }

  return (
    <section aria-label="Quick replies" className="border-t border-slate-800 bg-slate-900 px-4 pb-4 pt-1">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300">Quick replies</h2>
          <button onClick={onDismiss} aria-label="Hide quick replies" className="btn btn-icon -mr-2 text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* One swipeable row on phones, so the captions stay visible */}
        <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
          {replies.map((reply) => (
            <div key={reply.text} className="flex w-64 shrink-0 snap-start flex-col rounded-xl border border-slate-700 bg-slate-800 p-3 sm:w-auto">
              <div className="text-sm text-slate-300">{reply.label}</div>
              <p className="mb-3 mt-0.5 text-base font-semibold leading-snug text-white">{reply.text}</p>
              <div className="mt-auto flex gap-2">
                <button onClick={() => speakText(reply.text)} className="btn flex-1 bg-slate-700 text-white hover:bg-slate-600">
                  <Volume2 className="h-4 w-4" />
                  Speak
                </button>
                <button
                  onClick={() => setFullscreenText(reply.text)}
                  aria-label={`Show large: ${reply.text}`}
                  title="Show large, across the table"
                  className="btn btn-icon bg-slate-700 text-white hover:bg-slate-600"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
