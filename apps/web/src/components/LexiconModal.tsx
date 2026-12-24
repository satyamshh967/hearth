import React, { useState } from 'react';
import { LexiconItem } from '../types';
import { X } from 'lucide-react';
import { Modal } from './Modal';

interface LexiconModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: LexiconItem[];
  onAddWord: (word: string, category: string) => Promise<void>;
  onDeleteWord: (word: string) => void;
}

const CATEGORIES: Record<string, string> = {
  family: 'Name or family word',
  food: 'Food',
  medicine: 'Medicine',
  phrase: 'Phrase',
  custom: 'Other',
};

export const LexiconModal: React.FC<LexiconModalProps> = ({ isOpen, onClose, items, onAddWord, onDeleteWord }) => {
  const [word, setWord] = useState('');
  const [category, setCategory] = useState('family');

  if (!isOpen) return null;

  const query = word.trim().toLowerCase();
  const matching = items.filter((item) => item.word.toLowerCase().includes(query));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query) return;
    await onAddWord(word.trim(), category);
    setWord('');
  };

  return (
    <Modal title="Your words" description="Names, dishes and medicines that Hearth should recognise." onClose={onClose} size="sm:max-w-xl">
      <form onSubmit={handleAdd} className="flex flex-wrap gap-2">
        <input
          type="text"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          aria-label="Find or add a word"
          placeholder="Find or add a word"
          data-autofocus
          className="field min-w-[12rem] flex-1"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Kind of word"
          className="field w-auto flex-1 sm:flex-none"
        >
          {Object.entries(CATEGORIES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!query} className="btn btn-primary min-h-12">
          Add
        </button>
      </form>

      {matching.length === 0 ? (
        <p className="py-10 text-center text-soft">{items.length === 0 ? 'No words yet.' : 'Not in your words yet. Press Add.'}</p>
      ) : (
        <ul className="mt-4">
          {matching.map((item) => (
            <li key={item.id || item.word} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 break-words text-lg text-fg">{item.word}</span>
              <span className="text-soft first-letter:uppercase">{CATEGORIES[item.category] ?? item.category}</span>
              <button
                onClick={() => onDeleteWord(item.word)}
                aria-label={`Remove ${item.word}`}
                title="Remove"
                className="btn btn-plain btn-icon -mr-3 text-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};
