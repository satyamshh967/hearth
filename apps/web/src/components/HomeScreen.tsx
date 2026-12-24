import React from 'react';
import { Mic } from 'lucide-react';
import { ModePicker, ModePickerProps } from './ModePicker';

interface HomeScreenProps extends ModePickerProps {
  onStart: () => void;
  modelProfile: string;
  activeProfileName: string;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onStart, modelProfile, activeProfileName, ...picker }) => (
  <div className="min-h-0 flex-1 overflow-y-auto">
    <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 pt-8 sm:px-8">
      <div className="mb-8 text-center">
        <h2 className="text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Private live captions for conversations
        </h2>
        <p className="mt-3 text-pretty text-base text-slate-300">
          Speech is recognised on this computer. Works offline after the first download.
        </p>
      </div>

      <ModePicker {...picker} />

      <div className="sticky bottom-0 mt-4 bg-slate-950 py-4 text-center">
        <button onClick={onStart} className="btn btn-primary min-h-14 w-full text-lg sm:w-auto sm:min-w-[20rem]">
          <Mic className="h-5 w-5" />
          Start Live {picker.activeMode === 'captions' ? 'Captions' : 'Translation'}
        </button>
        <p className="mt-3 text-sm text-slate-400">
          Vocabulary: {activeProfileName}. Speech model: {modelProfile}.
        </p>
      </div>
    </div>
  </div>
);
