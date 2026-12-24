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
  soundAlerts: boolean;
  onToggleSoundAlerts: () => void;
  hapticAlerts: boolean;
  onToggleHapticAlerts: () => void;
  deviceRole: DeviceRole;
  onChangeDeviceRole: (role: DeviceRole) => void;
}

const ROLES: { id: DeviceRole; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'display', label: 'Display only' },
  { id: 'mic', label: 'Microphone only' },
];

const Switch: React.FC<{ label: string; hint: string; on: boolean; onToggle: () => void }> = ({ label, hint, on, onToggle }) => (
  <button role="switch" aria-checked={on} onClick={onToggle} className="flex w-full items-center justify-between gap-4 rounded py-3 text-left">
    <span>
      <span className="block text-base font-semibold text-white">{label}</span>
      <span className="block text-sm text-slate-400">{hint}</span>
    </span>
    <span className={`flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors duration-150 ${on ? 'bg-amber-500' : 'bg-slate-600'}`}>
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
  soundAlerts,
  onToggleSoundAlerts,
  hapticAlerts,
  onToggleHapticAlerts,
  deviceRole,
  onChangeDeviceRole,
}) => {
  if (!isOpen) return null;

  return (
    <Modal title="Settings" onClose={onClose}>
      <label className="flex items-center justify-between text-base font-semibold text-white" htmlFor="caption-size">
        Caption size
        <span className="tabular-nums text-slate-300">{fontSize} px</span>
      </label>
      <input
        id="caption-size"
        type="range"
        min="18"
        max="46"
        step="2"
        value={fontSize}
        onChange={(e) => onChangeFontSize(Number(e.target.value))}
        className="mt-2 h-6 w-full cursor-pointer"
      />
      {/* The dialog covers the captions, so show the effect here */}
      <p
        style={{ fontSize: `${fontSize}px`, lineHeight: 1.35 }}
        className={`mt-2 flex h-20 items-center overflow-hidden whitespace-nowrap rounded-xl bg-slate-950 px-4 font-semibold text-white ${
          fontFamily === 'dyslexic' ? 'font-dyslexic' : ''
        }`}
      >
        Dinner is ready.
      </p>

      <div className="mt-4 divide-y divide-slate-800">
        <Switch
          label="Dyslexia-friendly typeface"
          hint="OpenDyslexic if it is installed, otherwise Comic Sans"
          on={fontFamily === 'dyslexic'}
          onToggle={() => onChangeFontFamily(fontFamily === 'sans' ? 'dyslexic' : 'sans')}
        />
        <Switch label="Mark uncertain words" hint="Dotted underline; tap a word to correct it" on={lowConfidenceUnderline} onToggle={onToggleLowConfidence} />
        <Switch label="Sound when someone calls you" hint="A soft chime" on={soundAlerts} onToggle={onToggleSoundAlerts} />
        <Switch label="Vibrate when someone calls you" hint="On devices that can vibrate" on={hapticAlerts} onToggle={onToggleHapticAlerts} />
      </div>

      <h3 className="mt-4 text-base font-semibold text-white">This device is used for</h3>
      <div role="group" aria-label="This device is used for" className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {ROLES.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => onChangeDeviceRole(id)}
            aria-pressed={deviceRole === id}
            className={`btn px-2 ${deviceRole === id ? 'btn-on' : 'btn-quiet'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </Modal>
  );
};
