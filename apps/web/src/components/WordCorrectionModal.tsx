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
    <Modal title="Correct a word" description="Hearth also adds it to your words, to recognise it next time." onClose={onClose} size="sm:max-w-md">
      <form onSubmit={handleSubmit}>
        <p className="line-clamp-2 text-lg text-soft">“{context}”</p>
        <label className="mt-4 block text-base text-soft">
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
        <button type="submit" disabled={!changed} className="btn btn-primary mt-4 min-h-12 w-full">
          Save
        </button>
      </form>
    </Modal>
  );
};
