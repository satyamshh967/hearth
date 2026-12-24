import React from 'react';
import { Modal } from './Modal';
import { ModePicker, ModePickerProps } from './ModePicker';

interface ModeSelectorSheetProps extends ModePickerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ModeSelectorSheet: React.FC<ModeSelectorSheetProps> = ({ isOpen, onClose, ...picker }) => {
  if (!isOpen) return null;

  return (
    <Modal title="Modes" description="How Hearth captures, translates and shows the conversation." onClose={onClose} size="max-w-2xl">
      <ModePicker {...picker} />
      <div className="mt-6 flex justify-end">
        <button onClick={onClose} className="btn btn-primary">
          Done
        </button>
      </div>
    </Modal>
  );
};
