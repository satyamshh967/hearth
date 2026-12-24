import React from 'react';
import {
  Mic,
  MicOff,
  Flame,
  ShieldCheck,
  Stethoscope,
  QrCode,
  BookOpen,
  Sliders,
  FolderClock,
  History,
  Languages,
} from 'lucide-react';
import { DeviceRole } from '../types';

interface HeaderProps {
  /** Off on the home screen, which has its own Start button and mode choice */
  showActions: boolean;
  isListening: boolean;
  onToggleListening: () => void;
  deviceRole: DeviceRole;
  translateMode: boolean;
  onToggleTranslate: () => void;
  plainLanguageMode: boolean;
  onTogglePlainLanguage: () => void;
  onOpenCatchup: () => void;
  onOpenLexicon: () => void;
  onOpenPairing: () => void;
  onOpenSettings: () => void;
  onOpenSessions: () => void;
  onOpenPrivacy: () => void;
  latencyMs: number;
}

export const Header: React.FC<HeaderProps> = ({
  showActions,
  isListening,
  onToggleListening,
  deviceRole,
  translateMode,
  onToggleTranslate,
  plainLanguageMode,
  onTogglePlainLanguage,
  onOpenCatchup,
  onOpenLexicon,
  onOpenPairing,
  onOpenSettings,
  onOpenSessions,
  onOpenPrivacy,
  latencyMs,
}) => {
  const tools = [
    { label: 'Phone microphone', icon: QrCode, onClick: onOpenPairing },
    { label: 'Your words', icon: BookOpen, onClick: onOpenLexicon },
    { label: 'Past conversations', icon: FolderClock, onClick: onOpenSessions },
    { label: 'Settings', icon: Sliders, onClick: onOpenSettings },
    { label: 'Privacy', icon: ShieldCheck, onClick: onOpenPrivacy },
  ];
  const state = deviceRole === 'display' ? 'Display only' : isListening ? 'Listening' : 'Microphone off';

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800 bg-slate-900 px-4 py-2">
      <div className="flex items-center gap-3">
        <Flame className="h-7 w-7 fill-amber-500 text-amber-500" />
        <div>
          <h1 className="text-lg font-bold leading-tight text-white">Hearth</h1>
          <p className="hidden text-sm tabular-nums text-slate-400 sm:block">
            {state}
            {latencyMs > 0 && `, last caption ${(latencyMs / 1000).toFixed(1)} s after speech`}
          </p>
        </div>
      </div>

      {showActions && (
        <div className="order-last flex w-full items-center gap-2 lg:order-none lg:w-auto">
          {deviceRole !== 'display' && (
            <button onClick={onToggleListening} className={`btn flex-1 lg:flex-none ${isListening ? 'btn-danger' : 'btn-primary'}`}>
              {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              {isListening ? 'Stop' : 'Start'}
            </button>
          )}
          <button
            onClick={onToggleTranslate}
            title="Choose a mode and languages"
            className={`btn px-3 ${translateMode ? 'btn-on' : 'btn-quiet'}`}
          >
            <Languages className="hidden h-4 w-4 sm:block" />
            Modes
          </button>
          <button onClick={onOpenCatchup} title="A short recap of what you missed" className="btn btn-quiet px-3">
            <History className="hidden h-4 w-4 sm:block" />
            Recap
          </button>
          <button
            onClick={onTogglePlainLanguage}
            aria-pressed={plainLanguageMode}
            title="Explain medical terms in plain language"
            className={`btn px-3 ${plainLanguageMode ? 'btn-on' : 'btn-quiet'}`}
          >
            <Stethoscope className="hidden h-4 w-4 sm:block" />
            <span>
              Plain<span className="hidden sm:inline"> Language</span>
            </span>
          </button>
        </div>
      )}

      <div className="flex items-center gap-1">
        {tools.map(({ label, icon: Icon, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            aria-label={label}
            title={label}
            className={`btn btn-icon text-slate-300 hover:bg-slate-800 hover:text-white ${showActions ? '' : 'lg:w-auto lg:px-3'}`}
          >
            <Icon className="h-5 w-5" />
            {/* The home screen has room to say what the icons mean */}
            {!showActions && <span className="hidden lg:inline">{label}</span>}
          </button>
        ))}
      </div>
    </header>
  );
};
