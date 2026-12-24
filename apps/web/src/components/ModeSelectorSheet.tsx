import React from 'react';
import { ArrowRightLeft, Check } from 'lucide-react';
import { AppMode } from '../types';
import { Modal } from './Modal';

const MODES: { id: AppMode; title: string; description: string }[] = [
  { id: 'captions', title: 'Live Captions', description: 'In the language being spoken.' },
  { id: 'listening', title: 'Translate', description: 'Foreign speech into English, also read aloud. Other languages are only a sample.' },
  { id: 'conversation', title: 'Face to Face', description: 'Two people read from opposite sides of the table. Its translation is only a sample.' },
  { id: 'text_only', title: 'Text Only', description: 'Never plays a sound. Its translation is only a sample.' },
];

export const modeTitle = (mode: AppMode) => MODES.find((m) => m.id === mode)?.title ?? 'Custom';

const LANGUAGES = [
  { code: 'auto', name: 'Detect automatically' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
];

interface ModeSelectorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeMode: AppMode;
  onSelectMode: (mode: AppMode) => void;
  sourceLang: string;
  targetLang: string;
  onSelectSourceLang: (lang: string) => void;
  onSelectTargetLang: (lang: string) => void;
  onSwapLanguages: () => void;
}

export const ModeSelectorSheet: React.FC<ModeSelectorSheetProps> = ({
  isOpen,
  onClose,
  activeMode,
  onSelectMode,
  sourceLang,
  targetLang,
  onSelectSourceLang,
  onSelectTargetLang,
  onSwapLanguages,
}) => {
  if (!isOpen) return null;

  return (
    <Modal title="Mode" onClose={onClose}>
      <div role="group" aria-label="Mode" className="-mx-3 space-y-1">
        {MODES.map(({ id, title, description }) => {
          const selected = activeMode === id;
          return (
            <button
              key={id}
              onClick={() => onSelectMode(id)}
              aria-pressed={selected}
              className={`btn w-full justify-between rounded-2xl px-4 py-3 text-left ${selected ? 'bg-key' : 'hover:bg-key'}`}
            >
              <span>
                <span className="block text-lg text-fg">{title}</span>
                <span className="block font-normal leading-snug text-soft">{description}</span>
              </span>
              <Check className={`h-6 w-6 shrink-0 text-lacquer ${selected ? '' : 'invisible'}`} />
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="min-w-[10rem] flex-1 text-base text-soft">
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
              className="btn btn-plain btn-icon mb-0.5"
            >
              <ArrowRightLeft className="h-5 w-5" />
            </button>
            <label className="min-w-[10rem] flex-1 text-base text-soft">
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

      <button data-close className="btn btn-primary mt-6 min-h-12 w-full">
        Done
      </button>
    </Modal>
  );
};
