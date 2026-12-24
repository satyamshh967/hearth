import React from 'react';
import { X } from 'lucide-react';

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

  const decodeMs = latencyBreakdown.asr_inference_ms;
  const rows = [
    ['Captions behind speech', captionLagMs > 0 ? `${captionLagMs.toFixed(0)} ms` : '–'],
    ['Last speech decode', decodeMs !== undefined ? `${decodeMs.toFixed(0)} ms` : '–'],
    ['Speech model', modelProfile],
    ['Mode', activeMode],
    ['Languages', `${sourceLang} to ${targetLang}`],
  ];

  return (
    <aside
      aria-label="Latency details"
      className="fixed bottom-4 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-700 bg-slate-900 p-4 text-sm shadow-xl"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-white">Latency (Ctrl+Shift+L)</h2>
        <button onClick={onClose} aria-label="Close latency details" className="btn btn-icon -mr-2 -mt-2 text-slate-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      <dl className="space-y-1.5">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4">
            <dt className="text-slate-300">{term}</dt>
            <dd className="font-semibold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-slate-400">
        Measured while someone is speaking. With a phone as the microphone, a difference between the two devices&apos; clocks is
        included.
      </p>
    </aside>
  );
};
