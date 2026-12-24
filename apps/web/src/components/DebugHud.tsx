import React from 'react';
import { Activity, X } from 'lucide-react';

interface DebugHudProps {
  isOpen: boolean;
  onClose: () => void;
  latencyBreakdown?: Record<string, number>;
  modelProfile: string;
  activeMode: string;
  sourceLang: string;
  targetLang: string;
  captionLagMs: number;
}

export const DebugHud: React.FC<DebugHudProps> = ({
  isOpen,
  onClose,
  latencyBreakdown = {},
  modelProfile,
  activeMode,
  sourceLang,
  targetLang,
  captionLagMs,
}) => {
  if (!isOpen) return null;

  return (
    <aside
      className="fixed bottom-4 right-4 z-50 w-96 p-4 rounded-2xl bg-slate-950/95 border border-amber-500/40 shadow-2xl backdrop-blur-md text-xs font-mono text-slate-300"
      aria-label="Latency details"
    >
      <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-800">
        <div className="flex items-center space-x-2 text-amber-400 font-bold">
          <Activity className="w-4 h-4 animate-pulse" />
          <span>Latency (Ctrl+Shift+L)</span>
        </div>
        <button
          onClick={onClose}
          className="text-slate-500 hover:text-white p-1 rounded-lg transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 mb-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
        <div>
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
            Captions behind speech
          </span>
          <span className="text-2xl font-black text-amber-400">
            {captionLagMs > 0 ? `${captionLagMs.toFixed(0)} ms` : '-- ms'}
          </span>
        </div>
        <div className="text-right text-[11px] text-slate-400">
          <div>Profile: <span className="text-white font-semibold">{modelProfile}</span></div>
          <div>Mode: <span className="text-amber-300 font-semibold">{activeMode}</span></div>
          <div>Pair: <span className="text-indigo-300 font-semibold">{sourceLang} → {targetLang}</span></div>
        </div>
      </div>

      <div className="flex justify-between py-1">
        <span className="text-slate-400">Speech recognition, last decode:</span>
        <span className="text-white font-semibold">
          {latencyBreakdown.asr_inference_ms !== undefined ? `${latencyBreakdown.asr_inference_ms.toFixed(0)} ms` : '--'}
        </span>
      </div>
      <p className="pt-2 mt-2 border-t border-slate-800 text-[10px] text-slate-500">
        Measured while someone is speaking. With a phone as the microphone, a difference between the two
        devices&apos; clocks is included.
      </p>
    </aside>
  );
};
