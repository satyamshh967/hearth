import React from 'react';
import { Utterance, StreamingState } from '../types';
import { Volume2 } from 'lucide-react';

interface ConversationViewProps {
  utterances: Utterance[];
  streamingState?: StreamingState | null;
  emptyText: [string, string];
  sourceLang: string;
  fontSize: number;
  onSpeakText: (text: string, lang: string) => void;
}

export const ConversationView: React.FC<ConversationViewProps> = ({
  utterances,
  streamingState: live,
  emptyText,
  sourceLang,
  fontSize,
  onSpeakText,
}) => {
  const recent = utterances.slice(-6);
  const newest = utterances[utterances.length - 1];
  // Each half is short, so very large text gives way to three whole lines
  const size = { fontSize: `min(${fontSize}px, 4.6dvh)`, lineHeight: 1.3 };
  const half = 'flex min-h-0 flex-1 basis-0 flex-col px-6 py-4 sm:px-11';
  // The newest lines sit at the bottom; older ones fade out at the top edge
  const lines = 'flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)]';
  const color = (utt: Utterance) => (utt === newest && !live ? 'text-fg' : 'text-soft');
  const empty = recent.length === 0 && !live && (
    <p className="text-2xl text-fg">
      {emptyText[0]} <span className="text-soft">{emptyText[1]}</span>
    </p>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Upside down, for the person sitting across the table */}
      <div className={`${half} rotate-180 bg-[#2e231e]`}>
        <div className={lines}>
          {empty}
          {recent.map((utt) => (
            <p key={utt.utt_id} style={size} className={`break-words font-medium ${color(utt)}`}>
              {utt.translated_text || utt.text}
            </p>
          ))}
          {live && (live.committed_translated || live.tentative_translated) && (
            <p style={size} className="break-words font-medium text-fg">
              {live.committed_translated} <span className="text-unsettled">{live.tentative_translated}</span>
            </p>
          )}
        </div>
      </div>

      <div className={half}>
        <div className={lines}>
          {empty}
          {recent.map((utt) => (
            <div key={utt.utt_id} className="flex items-start gap-2">
              <p style={size} className={`flex-1 select-text break-words font-medium ${color(utt)}`}>
                {utt.text}
              </p>
              {utt === newest && (
                <button
                  onClick={() => onSpeakText(utt.text, sourceLang)}
                  aria-label="Read this caption aloud"
                  title="Read aloud"
                  className="btn btn-plain btn-icon -my-1 -mr-3"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              )}
            </div>
          ))}
          {live && (live.committed_source || live.tentative_source) && (
            <p style={size} className="break-words font-medium text-fg">
              {live.committed_source} <span className="text-unsettled">{live.tentative_source}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
