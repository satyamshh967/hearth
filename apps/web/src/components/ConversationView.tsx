import React from 'react';
import { Utterance, StreamingState } from '../types';
import { Volume2 } from 'lucide-react';

interface ConversationViewProps {
  utterances: Utterance[];
  streamingState?: StreamingState | null;
  emptyText: string;
  sourceLang: string;
  targetLang: string;
  fontSize: number;
  onSpeakText: (text: string, lang: string) => void;
}

export const ConversationView: React.FC<ConversationViewProps> = ({
  utterances,
  streamingState: live,
  emptyText,
  sourceLang,
  targetLang,
  fontSize,
  onSpeakText,
}) => {
  const recent = utterances.slice(-6);
  const languageName = (code: string) => (code === 'auto' ? 'any language' : code.toUpperCase());
  const empty = <p className="text-lg text-slate-300">{emptyText}</p>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Upside down, for the person sitting across the table */}
      <div className="flex flex-1 basis-0 rotate-180 flex-col justify-end gap-3 overflow-hidden bg-slate-900 p-6">
        {recent.length === 0 && !live && empty}
        {recent.map((utt) => (
          <div key={utt.utt_id}>
            <div className="text-sm font-semibold text-sky-300">{utt.speaker}</div>
            <p style={{ fontSize: `${Math.max(18, fontSize * 0.85)}px` }} className="break-words font-semibold leading-snug text-white">
              {utt.translated_text || utt.text}
            </p>
          </div>
        ))}
        {live && (live.committed_translated || live.tentative_translated) && (
          <div>
            <div className="text-sm font-semibold text-amber-300">{live.speaker || 'Speaking'}</div>
            <p style={{ fontSize: `${Math.max(18, fontSize * 0.85)}px` }} className="break-words font-semibold leading-snug text-white">
              {live.committed_translated} <span className="font-normal text-slate-400">{live.tentative_translated}</span>
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 border-y border-slate-700 bg-slate-800 px-6 py-2 text-sm font-semibold">
        <span className="text-sky-300">Partner: {languageName(targetLang)}</span>
        <span className="text-amber-300">You: {languageName(sourceLang)}</span>
      </div>

      <div className="flex flex-1 basis-0 flex-col justify-end gap-3 overflow-hidden p-6">
        {recent.length === 0 && !live && empty}
        {recent.map((utt) => (
          <div key={utt.utt_id}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-amber-300">{utt.speaker}</span>
              <button
                onClick={() => onSpeakText(utt.text, sourceLang)}
                aria-label="Read this caption aloud"
                title="Read aloud"
                className="btn btn-icon -my-2 text-slate-400 hover:text-white"
              >
                <Volume2 className="h-5 w-5" />
              </button>
            </div>
            <p style={{ fontSize: `${fontSize}px` }} className="select-text break-words font-semibold leading-snug text-white">
              {utt.text}
            </p>
            {utt.translated_text && <p className="text-base text-sky-200">{utt.translated_text}</p>}
          </div>
        ))}
        {live && (live.committed_source || live.tentative_source) && (
          <div>
            <div className="text-sm font-semibold text-amber-300">{live.speaker || 'Speaking'}</div>
            <p style={{ fontSize: `${fontSize}px` }} className="break-words font-semibold leading-snug text-white">
              {live.committed_source} <span className="font-normal text-slate-400">{live.tentative_source}</span>
            </p>
            {live.committed_translated && <p className="text-base text-sky-200">{live.committed_translated}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
