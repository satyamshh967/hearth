import React from 'react';
import { Subtitles, Headphones, Users2, FileText, Check, ArrowRightLeft } from 'lucide-react';
import { AppMode } from '../types';

const MODES: { id: AppMode; title: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
  {
    id: 'captions',
    title: 'Live Captions',
    description: 'Same-language captions with speaker labels and your own vocabulary.',
    icon: Subtitles,
  },
  {
    id: 'listening',
    title: 'Live Listening',
    description: 'Foreign speech into English captions. Other target languages are a demo.',
    icon: Headphones,
  },
  {
    id: 'conversation',
    title: 'Face to Face',
    description: 'Split screen for two people across a table. Translation is a demo.',
    icon: Users2,
  },
  {
    id: 'text_only',
    title: 'Text Only',
    description: 'Silent captions with no audio output. Translation is a demo.',
    icon: FileText,
  },
];

const LANGUAGES = [
  { code: 'auto', name: 'Detect automatically' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
];

export interface ModePickerProps {
  activeMode: AppMode;
  onSelectMode: (mode: AppMode) => void;
  sourceLang: string;
  targetLang: string;
  onSelectSourceLang: (lang: string) => void;
  onSelectTargetLang: (lang: string) => void;
  onSwapLanguages: () => void;
}

/** Mode and language choice, shared by the home screen and the Modes dialog. */
export const ModePicker: React.FC<ModePickerProps> = ({
  activeMode,
  onSelectMode,
  sourceLang,
  targetLang,
  onSelectSourceLang,
  onSelectTargetLang,
  onSwapLanguages,
}) => (
  <div className="space-y-6">
    <div role="group" aria-label="Mode" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {MODES.map(({ id, title, description, icon: Icon }) => {
        const selected = activeMode === id;
        return (
          <button
            key={id}
            onClick={() => onSelectMode(id)}
            aria-pressed={selected}
            className={`btn items-start justify-start gap-3 p-4 text-left ${
              selected ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800 bg-slate-900 hover:border-slate-600'
            }`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${selected ? 'text-amber-400' : 'text-slate-400'}`} />
            <span className="flex-1">
              <span className="block text-base text-white">{title}</span>
              <span className="mt-1 block font-normal leading-relaxed text-slate-300">{description}</span>
            </span>
            <Check className={`mt-0.5 h-5 w-5 shrink-0 text-amber-400 ${selected ? '' : 'invisible'}`} />
          </button>
        );
      })}
    </div>

    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[9rem] flex-1 text-sm font-semibold text-slate-300">
        Spoken language
        <select value={sourceLang} onChange={(e) => onSelectSourceLang(e.target.value)} className="field mt-2">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>

      {/* Plain captions stay in the spoken language, so there is nothing to choose. */}
      {activeMode !== 'captions' && (
        <>
          <button
            onClick={onSwapLanguages}
            disabled={sourceLang === 'auto'}
            aria-label="Swap languages"
            title={sourceLang === 'auto' ? 'Choose the spoken language to swap' : 'Swap languages'}
            className="btn btn-quiet btn-icon"
          >
            <ArrowRightLeft className="h-4 w-4" />
          </button>
          <label className="min-w-[9rem] flex-1 text-sm font-semibold text-slate-300">
            Translate into
            <select value={targetLang} onChange={(e) => onSelectTargetLang(e.target.value)} className="field mt-2">
              {LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  </div>
);
