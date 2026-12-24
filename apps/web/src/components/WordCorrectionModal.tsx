import React, { useState } from 'react';
import { Modal } from './Modal';

interface WordCorrectionModalProps {
  onClose: () => void;
  originalWord: string;
  context: string;
  onSaveCorrection: (original: string, corrected: string) => void;
}

export const WordCorrectionModal: React.FC<WordCorrectionModalProps> = ({ onClose, originalWord, context, onSaveCorrection }) => {
  const [correctedWord, setCorrectedWord] = useState(originalWord);
  const changed = correctedWord.trim() !== '' && correctedWord.trim() !== originalWord;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (changed) onSaveCorrection(originalWord, correctedWord.trim());
  };

  return (
    <Modal title="Correct a word" description="Hearth also adds it to your words, to recognise it next time." onClose={onClose} size="max-w-md">
      <form onSubmit={handleSubmit}>
        <p className="line-clamp-2 text-base text-slate-300">“{context}”</p>
        <label className="mt-4 block text-sm font-semibold text-slate-300">
          Instead of “{originalWord}”
          <input
            type="text"
            value={correctedWord}
            onChange={(e) => setCorrectedWord(e.target.value)}
            onFocus={(e) => e.target.select()}
            data-autofocus
            className="field mt-2"
          />
        </label>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-quiet">
            Cancel
          </button>
          <button type="submit" disabled={!changed} className="btn btn-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
};
