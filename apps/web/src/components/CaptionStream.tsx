import React, { useEffect, useRef, useState } from 'react';
import { Utterance, StreamingState } from '../types';
import { Bell, ChevronDown, Edit2, Languages, Stethoscope, Volume2 } from 'lucide-react';

interface CaptionStreamProps {
  utterances: Utterance[];
  streamingState?: StreamingState | null;
  /** Shown until the first words arrive */
  emptyText: string;
  fontSize: number;
  fontFamily: 'sans' | 'dyslexic';
  lowConfidenceUnderline: boolean;
  plainLanguageMode: boolean;
  onCorrectWord: (word: string, context: string) => void;
  onRenameSpeaker: (speakerId: string, currentName: string) => void;
  onRequestPlainLanguage: (uttId: string, text: string) => void;
  onSpeakText: (text: string, lang: string) => void;
}

// No amber: that colour means "live" or "said to you".
const PALETTE = [
  { card: 'border-sky-800/70 bg-sky-950/30', name: 'text-sky-300' },
  { card: 'border-emerald-800/70 bg-emerald-950/30', name: 'text-emerald-300' },
  { card: 'border-rose-800/70 bg-rose-950/30', name: 'text-rose-300' },
  { card: 'border-violet-800/70 bg-violet-950/30', name: 'text-violet-300' },
  { card: 'border-lime-800/70 bg-lime-950/30', name: 'text-lime-300' },
];

function speakerColor(speakerId: string) {
  let hash = 0;
  for (const ch of speakerId) hash = ((hash << 5) - hash + ch.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export const CaptionStream: React.FC<CaptionStreamProps> = ({
  utterances,
  streamingState,
  emptyText,
  fontSize,
  fontFamily,
  lowConfidenceUnderline,
  plainLanguageMode,
  onCorrectWord,
  onRenameSpeaker,
  onRequestPlainLanguage,
  onSpeakText,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const followNewest = useRef(true);
  const live = streamingState && (streamingState.committed_source || streamingState.tentative_source) ? streamingState : null;
  const captionSize = { fontSize: `${fontSize}px`, lineHeight: 1.35 };
  const translationSize = { fontSize: `${Math.max(16, fontSize * 0.85)}px`, lineHeight: 1.35 };

  const scrollToNewest = () => {
    const box = containerRef.current!;
    box.scrollTop = box.scrollHeight;
  };

  // Keep the newest line in view, unless the reader has scrolled up. Watching sizes instead of captions also covers a
  // rotated phone, a changed text size and the quick replies opening below.
  useEffect(() => {
    const box = containerRef.current!;
    const observer = new ResizeObserver(() => {
      if (followNewest.current) scrollToNewest();
    });
    observer.observe(box);
    observer.observe(box.firstElementChild!);
    return () => observer.disconnect();
  }, []);

  const handleScroll = () => {
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current!;
    followNewest.current = scrollHeight - scrollTop - clientHeight < 60;
    setAutoScroll(followNewest.current);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        role="log"
        aria-label="Captions"
        tabIndex={0}
        className={`h-full overflow-y-auto px-4 py-4 -outline-offset-2 ${fontFamily === 'dyslexic' ? 'font-dyslexic' : 'font-sans'}`}
      >
        <div className="mx-auto flex min-h-full max-w-5xl flex-col gap-3">
          {utterances.length === 0 && !live && (
            <p className="m-auto max-w-md text-balance text-center text-xl text-slate-300">{emptyText}</p>
          )}

          {utterances.map((utt) => {
            const color = speakerColor(utt.speaker_id || utt.speaker);
            return (
              <article
                key={utt.utt_id}
                className={`rounded-2xl border px-5 pb-4 pt-2 ${
                  utt.addressed_to_me ? 'border-amber-400 bg-amber-950/40 ring-1 ring-amber-400' : color.card
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    onClick={() => onRenameSpeaker(utt.speaker_id || utt.speaker, utt.speaker)}
                    title="Rename this speaker"
                    className={`btn -ml-2 min-w-0 px-2 ${color.name}`}
                  >
                    <span className="truncate">{utt.speaker}</span>
                    <Edit2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </button>
                  <div className="flex shrink-0 items-center gap-3 text-sm font-semibold">
                    {utt.addressed_to_me && (
                      <span className="flex items-center gap-1.5 text-amber-300">
                        <Bell className="h-4 w-4" />
                        To you
                      </span>
                    )}
                    {utt.task === 'translate' && (
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <Languages className="h-4 w-4" />
                        Translated to English
                      </span>
                    )}
                    <button
                      onClick={() => onSpeakText(utt.translated_text || utt.text, utt.lang)}
                      aria-label="Read this caption aloud"
                      title="Read aloud"
                      className="btn btn-icon -mr-2 text-slate-400 hover:text-white"
                    >
                      <Volume2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                <p style={captionSize} className="select-text break-words font-semibold text-white">
                  {utt.words && utt.words.length > 0
                    ? utt.words.map((w, i) => {
                        // Only doubtful words are keyboard stops: a stop on every word would make the page unusable.
                        const doubtful = lowConfidenceUnderline && w.conf < 0.65;
                        const Word = doubtful ? 'button' : 'span';
                        return (
                          <React.Fragment key={i}>
                            <Word
                              onClick={() => onCorrectWord(w.w, utt.text)}
                              title={`${(w.conf * 100).toFixed(0)}% sure. Tap to correct.`}
                              className={`cursor-pointer select-text rounded hover:bg-amber-400/20 ${
                                doubtful ? 'underline decoration-amber-400 decoration-dotted decoration-2 underline-offset-4' : ''
                              }`}
                            >
                              {w.w}
                            </Word>{' '}
                          </React.Fragment>
                        );
                      })
                    : utt.text}
                </p>

                {utt.translated_text && (
                  <p style={translationSize} className="mt-2 select-text break-words font-medium text-sky-200">
                    {utt.translated_text}
                  </p>
                )}

                {utt.plain_text && (
                  <div className="mt-3 rounded-xl bg-slate-800 p-4 text-slate-100">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-300">
                      <Stethoscope className="h-4 w-4" />
                      In plain language
                    </p>
                    <p className="mt-1 text-lg leading-relaxed">{utt.plain_text}</p>
                  </div>
                )}

                {plainLanguageMode && !utt.plain_text && (
                  <button onClick={() => onRequestPlainLanguage(utt.utt_id, utt.text)} className="btn btn-quiet mt-3">
                    <Stethoscope className="h-4 w-4" />
                    Explain in plain language
                  </button>
                )}
              </article>
            );
          })}

          {/* What is being said now: settled words are white, words that may still change are grey */}
          {live && (
            <article aria-live="off" className="rounded-2xl border border-amber-500/60 bg-slate-900 px-5 pb-4 pt-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {live.speaker || 'Speaking'} (live)
              </p>
              <p style={captionSize} className="break-words font-semibold text-white">
                {live.committed_source} <span className="font-normal text-slate-400">{live.tentative_source}</span>
              </p>
              {(live.committed_translated || live.tentative_translated) && (
                <p style={translationSize} className="mt-2 break-words font-medium text-sky-200">
                  {live.committed_translated} <span className="font-normal text-slate-400">{live.tentative_translated}</span>
                </p>
              )}
            </article>
          )}
        </div>
      </div>

      {!autoScroll && (
        <button
          onClick={scrollToNewest}
          className="btn btn-primary absolute inset-x-0 bottom-4 z-20 mx-auto w-fit rounded-full shadow-xl"
        >
          <ChevronDown className="h-5 w-5" />
          Newest captions
        </button>
      )}
    </div>
  );
};
