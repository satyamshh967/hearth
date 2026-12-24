import React from 'react';
import { DeviceRole } from '../types';
import { Modal } from './Modal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  fontFamily: 'sans' | 'dyslexic';
  onChangeFontFamily: (family: 'sans' | 'dyslexic') => void;
  lowConfidenceUnderline: boolean;
  onToggleLowConfidence: () => void;
  plainLanguageMode: boolean;
  onTogglePlainLanguage: () => void;
  soundAlerts: boolean;
  onToggleSoundAlerts: () => void;
  hapticAlerts: boolean;
  onToggleHapticAlerts: () => void;
  wordList: { id: string; vocatives: string[] };
  onChangeWordList: (id: string) => void;
  deviceRole: DeviceRole;
  onChangeDeviceRole: (role: DeviceRole) => void;
}

const Switch: React.FC<{ label: string; hint?: string; on: boolean; onToggle: () => void }> = ({ label, hint, on, onToggle }) => (
  <button role="switch" aria-checked={on} onClick={onToggle} className="flex min-h-14 w-full items-center justify-between gap-4 rounded py-2 text-left">
    <span>
      <span className="block text-lg leading-snug text-fg">{label}</span>
      {hint && <span className="block text-base leading-snug text-soft">{hint}</span>}
    </span>
    <span className={`flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors duration-150 ${on ? 'bg-lacquer' : 'bg-[--line]'}`}>
      <span className={`h-5 w-5 rounded-full bg-white transition-transform duration-150 ease-out ${on ? 'translate-x-5' : ''}`} />
    </span>
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  fontSize,
  onChangeFontSize,
  fontFamily,
  onChangeFontFamily,
  lowConfidenceUnderline,
  onToggleLowConfidence,
  plainLanguageMode,
  onTogglePlainLanguage,
  soundAlerts,
  onToggleSoundAlerts,
  hapticAlerts,
  onToggleHapticAlerts,
  wordList,
  onChangeWordList,
  deviceRole,
  onChangeDeviceRole,
}) => {
  if (!isOpen) return null;

  return (
    <Modal title="Settings" onClose={onClose}>
      {/* The dialog covers the captions, so show the effect here */}
      <p
        style={{ fontSize: `${fontSize}px`, lineHeight: 1.35 }}
        className={`window mb-3 flex h-32 items-center overflow-hidden whitespace-nowrap px-6 font-medium ${fontFamily === 'dyslexic' ? 'font-dyslexic' : ''}`}
      >
        Dinner is ready.
      </p>
      <label className="flex items-center gap-4 text-lg text-fg">
        Text size
        <input
          type="range"
          min="18"
          max="72"
          step="2"
          value={fontSize}
          onChange={(e) => onChangeFontSize(Number(e.target.value))}
          className="h-11 min-w-0 flex-1 cursor-pointer"
        />
      </label>

      <div className="mt-2">
        <Switch
          label="Dyslexia-friendly typeface"
          hint="OpenDyslexic if installed, otherwise Comic Sans"
          on={fontFamily === 'dyslexic'}
          onToggle={() => onChangeFontFamily(fontFamily === 'sans' ? 'dyslexic' : 'sans')}
        />
        <Switch label="Mark uncertain words" hint="Tap a dotted word to correct it" on={lowConfidenceUnderline} onToggle={onToggleLowConfidence} />
        <Switch label="Explain medical words" hint="Adds an Explain button to each caption" on={plainLanguageMode} onToggle={onTogglePlainLanguage} />
        <Switch label="Chime when someone calls you" on={soundAlerts} onToggle={onToggleSoundAlerts} />
        <Switch label="Vibrate when someone calls you" on={hapticAlerts} onToggle={onToggleHapticAlerts} />
      </div>

      <label className="mt-3 flex items-center justify-between gap-4 text-lg leading-snug text-fg">
        <span>
          Listen for
          <span className="block text-base leading-snug text-soft">Calling you: {wordList.vocatives.join(', ')}</span>
        </span>
        <select value={wordList.id} onChange={(e) => onChangeWordList(e.target.value)} className="field w-auto">
          <option value="default">Everyday words</option>
          <option value="family">Family words</option>
          <option value="clinic">Clinic words</option>
          <option value="work">Work words</option>
        </select>
      </label>

      <label className="mt-3 flex items-center justify-between gap-4 text-lg text-fg">
        Use this device as
        <select value={deviceRole} onChange={(e) => onChangeDeviceRole(e.target.value as DeviceRole)} className="field w-auto">
          <option value="all">Microphone and screen</option>
          <option value="display">Screen only</option>
          <option value="mic">Microphone only</option>
        </select>
      </label>
    </Modal>
  );
};
