import React, { useState } from 'react';
import { LexiconItem } from '../types';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from './Modal';

interface LexiconModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: LexiconItem[];
  onAddWord: (word: string, category: string) => void;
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
  const [search, setSearch] = useState('');
  const [newWord, setNewWord] = useState('');
  const [newCategory, setNewCategory] = useState('family');

  if (!isOpen) return null;

  const query = search.toLowerCase();
  const filtered = items.filter((item) => item.word.toLowerCase().includes(query) || item.category.toLowerCase().includes(query));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (newWord.trim()) {
      onAddWord(newWord.trim(), newCategory);
      setNewWord('');
    }
  };

  return (
    <Modal title="Your words" description="Names, dishes and medicines that Hearth should recognise." onClose={onClose} size="max-w-xl">
      <form onSubmit={handleAdd} className="flex flex-wrap gap-2">
        <input
          type="text"
          value={newWord}
          onChange={(e) => setNewWord(e.target.value)}
          aria-label="New word"
          placeholder="Add a word"
          data-autofocus
          className="field min-w-[10rem] flex-1"
        />
        <select
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          aria-label="Kind of word"
          className="field w-auto flex-1 sm:flex-none"
        >
          {Object.entries(CATEGORIES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!newWord.trim()} className="btn btn-primary">
          <Plus className="h-4 w-4" />
          Add
        </button>
      </form>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="Search your words"
        placeholder={`Search ${items.length} words`}
        className="field mt-6"
      />

      {filtered.length === 0 ? (
        <p className="py-8 text-center text-slate-300">{items.length === 0 ? 'No words yet. Add the first one above.' : 'No word matches.'}</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-800">
          {filtered.map((item) => (
            <li key={item.id || item.word} className="flex items-center gap-3 py-1">
              <span className="min-w-0 flex-1 break-words text-base font-semibold text-white">{item.word}</span>
              <span className="text-sm text-slate-400 first-letter:uppercase">{CATEGORIES[item.category] ?? item.category}</span>
              <button
                onClick={() => onDeleteWord(item.word)}
                aria-label={`Remove ${item.word}`}
                title="Remove"
                className="btn btn-icon text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};
