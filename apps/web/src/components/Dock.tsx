import React, { useEffect } from 'react';
import { History, Languages } from 'lucide-react';
import { Grille, GrilleHandle } from './Grille';

interface DockProps {
  /** Off on a device that only displays captions */
  canListen: boolean;
  isListening: boolean;
  onToggleListening: () => void;
  modeName: string;
  onOpenModes: () => void;
  onOpenRecap: () => void;
  grilleRef: React.RefObject<GrilleHandle>;
}

/** The controls stay in the same place before, during and after a conversation. */
export const Dock: React.FC<DockProps> = ({
  canListen,
  isListening,
  onToggleListening,
  modeName,
  onOpenModes,
  onOpenRecap,
  grilleRef,
}) => {
  const side = 'btn btn-key min-h-14 px-4 sm:px-6 sm:text-lg short:!min-h-11';

  useEffect(() => {
    if (!isListening) grilleRef.current?.clear();
  }, [isListening, grilleRef]);

  return (
    <div className="relative pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 short:!pb-2 short:!pt-2">
      {/* Behind the keys, except on a phone, where they would hide it */}
      <Grille
        ref={grilleRef}
        pitch={innerWidth < 640 ? 9 : 15}
        className="mb-3 h-10 w-full sm:absolute sm:inset-0 sm:mb-0 sm:h-full"
      />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 sm:px-10">
        <button onClick={onOpenModes} title="Choose a mode and languages" className={`${side} justify-self-start`}>
          <Languages className="h-5 w-5" />
          <span>
            Mode<span className="max-sm:hidden">: {modeName}</span>
          </span>
        </button>

        {canListen ? (
          // The well the knob sits in. Its rim is lit while the microphone is on.
          <div
            className={`rounded-full bg-[#8d1f02] p-1.5 shadow-[inset_0_4px_10px_#0008] sm:p-2 short:!p-1 ${isListening ? 'ring-4 ring-[#FFE9DF]' : ''}`}
          >
            <button
              onClick={onToggleListening}
              data-on={isListening}
              className="knob h-24 w-24 text-2xl [view-transition-name:knob] sm:h-32 sm:w-32 sm:text-[2rem] short:!h-16 short:!w-16 short:!text-lg"
            >
              {isListening ? 'Stop' : 'Start'}
            </button>
          </div>
        ) : (
          <span className="rounded-xl bg-key px-5 py-4 text-base font-semibold">Display only</span>
        )}

        <button onClick={onOpenRecap} title="A short recap of what you missed" className={`${side} justify-self-end`}>
          <History className="h-5 w-5" />
          Recap
        </button>
      </div>
    </div>
  );
};
