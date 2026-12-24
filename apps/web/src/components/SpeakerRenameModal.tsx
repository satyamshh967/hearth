import React, { useState } from 'react';
import { Modal } from './Modal';

interface SpeakerRenameModalProps {
  onClose: () => void;
  speakerId: string;
  currentName: string;
  onSaveRename: (speakerId: string, newName: string) => void;
}

export const SpeakerRenameModal: React.FC<SpeakerRenameModalProps> = ({ onClose, speakerId, currentName, onSaveRename }) => {
  const [name, setName] = useState(currentName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSaveRename(speakerId, name.trim());
  };

  return (
    <Modal title={`Who is ${currentName}?`} onClose={onClose} size="sm:max-w-sm">
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          aria-label="Name"
          data-autofocus
          className="field"
        />
        <button type="submit" disabled={!name.trim()} className="btn btn-primary mt-4 min-h-12 w-full">
          Save
        </button>
      </form>
    </Modal>
  );
};
