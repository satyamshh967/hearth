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
    <Modal title="Rename speaker" onClose={onClose} size="max-w-sm">
      <form onSubmit={handleSubmit}>
        <label className="text-sm font-semibold text-slate-300">
          Name for {currentName}
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
            data-autofocus
            className="field mt-2"
          />
        </label>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-quiet">
            Cancel
          </button>
          <button type="submit" disabled={!name.trim()} className="btn btn-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
};
