import React, { useEffect, useRef, useState } from 'react';
import { Utterance, StreamingState } from '../types';
import { Bell, ChevronDown, Pencil, Stethoscope, Volume2 } from 'lucide-react';

interface CaptionStreamProps {
  utterances: Utterance[];
  streamingState?: StreamingState | null;
  /** Shown until the first words arrive, in two parts like a caption: settled words, then words still to come */
  emptyText: [string, string];
  fontSize: number;
  fontFamily: 'sans' | 'dyslexic';
  lowConfidenceUnderline: boolean;
  plainLanguageMode: boolean;
  onCorrectWord: (word: string, context: string) => void;
  onRenameSpeaker: (speakerId: string, currentName: string) => void;
  onRequestPlainLanguage: (uttId: string, text: string) => void;
  onSpeakText: (text: string, lang: string) => void;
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
  const lastSize = useRef('');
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
    const atNewest = scrollHeight - scrollTop - clientHeight < 60;
    // After a change of size the browser moves the text itself. Only the reader's own scrolling may stop the following.
    const size = `${scrollHeight} ${clientHeight}`;
    const resized = size !== lastSize.current;
    lastSize.current = size;
    if (resized && !atNewest) return;
    followNewest.current = atNewest;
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
        className={`h-full overflow-y-auto px-6 sm:px-11 -outline-offset-2 [mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] ${
          fontFamily === 'dyslexic' ? 'font-dyslexic' : 'font-sans'
        }`}
      >
        <div className="flex min-h-full max-w-6xl flex-col justify-end pb-4 pt-10 short:!pb-2 short:!pt-6">
          {utterances.length === 0 && !live && (
            <p className="my-auto max-w-[24ch] text-balance text-4xl font-semibold leading-tight tracking-tight sm:text-7xl sm:leading-[1.08]">
              {emptyText[0]} <span className="text-unsettled">{emptyText[1]}</span>
            </p>
          )}

          {utterances.map((utt, i) => {
            const newest = i === utterances.length - 1;
            return (
              <article
                key={utt.utt_id}
                className={`group ${i > 0 ? 'mt-3' : ''} ${utt.addressed_to_me ? 'on-lamp -mx-4 rounded-2xl px-4 py-3' : ''}`}
              >
                {utt.speaker !== utterances[i - 1]?.speaker && (
                  <button
                    onClick={() => onRenameSpeaker(utt.speaker_id || utt.speaker, utt.speaker)}
                    title="Rename this speaker"
                    className={`btn btn-plain -ml-3 max-w-full px-3 !text-soft ${i > 0 ? 'mt-3' : ''}`}
                  >
                    <span className="truncate">{utt.speaker}</span>
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-soft" />
                  </button>
                )}

                {utt.addressed_to_me && (
                  <p className="flex items-center gap-1.5 text-base font-semibold">
                    <Bell className="h-4 w-4" />
                    Said to you
                  </p>
                )}

                <div className="flex items-start gap-2">
                  <p style={captionSize} className={`flex-1 select-text break-words font-medium ${(newest && !live) || utt.addressed_to_me ? 'text-fg' : 'text-soft'}`}>
                    {utt.words && utt.words.length > 0
                      ? utt.words.map((w, k) => {
                          // Only doubtful words are keyboard stops: a stop on every word would make the page unusable.
                          const doubtful = lowConfidenceUnderline && w.conf < 0.65;
                          const Word = doubtful ? 'button' : 'span';
                          return (
                            <React.Fragment key={k}>
                              <Word
                                onClick={() => onCorrectWord(w.w, utt.text)}
                                title={`${(w.conf * 100).toFixed(0)}% sure. Tap to correct.`}
                                className={`cursor-pointer select-text rounded hover:bg-key ${
                                  doubtful ? 'underline decoration-current decoration-dotted decoration-2 underline-offset-[6px]' : ''
                                }`}
                              >
                                {w.w}
                              </Word>{' '}
                            </React.Fragment>
                          );
                        })
                      : utt.text}
                  </p>
                  {/* One is enough on a touch screen; with a mouse, the others appear on hover */}
                  <button
                    onClick={() => onSpeakText(utt.translated_text || utt.text, utt.lang)}
                    aria-label="Read this caption aloud"
                    title="Read aloud"
                    className={`btn btn-plain btn-icon -my-1 -mr-3 text-soft ${
                      newest ? '' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden'
                    }`}
                  >
                    <Volume2 className="h-5 w-5" />
                  </button>
                </div>

                {utt.translated_text && (
                  <p style={translationSize} className="mt-1 select-text break-words text-translated">
                    {utt.translated_text}
                  </p>
                )}

                {utt.plain_text && (
                  <p className="mt-2 flex gap-2 text-xl leading-relaxed text-soft">
                    <Stethoscope className="mt-1.5 h-5 w-5 shrink-0 text-soft" aria-label="In plain language" />
                    {utt.plain_text}
                  </p>
                )}

                {plainLanguageMode && !utt.plain_text && (
                  <button onClick={() => onRequestPlainLanguage(utt.utt_id, utt.text)} className="btn btn-quiet my-1 px-4">
                    <Stethoscope className="h-4 w-4" />
                    Explain
                  </button>
                )}
              </article>
            );
          })}

          {/* What is being said now: settled words are white, words that may still change are grey */}
          {live && (
            <article aria-live="off" className={utterances.length > 0 ? 'mt-3' : ''}>
              <p style={captionSize} className="break-words font-medium text-fg">
                {live.committed_source} <span className="text-unsettled">{live.tentative_source}</span>
              </p>
              {(live.committed_translated || live.tentative_translated) && (
                <p style={translationSize} className="mt-1 break-words text-translated">
                  {live.committed_translated} <span className="text-unsettled">{live.tentative_translated}</span>
                </p>
              )}
            </article>
          )}
        </div>
      </div>

      {!autoScroll && (
        <button onClick={scrollToNewest} className="btn btn-key absolute inset-x-0 bottom-3 z-20 mx-auto w-fit">
          <ChevronDown className="h-5 w-5" />
          Newest captions
        </button>
      )}
    </div>
  );
};
