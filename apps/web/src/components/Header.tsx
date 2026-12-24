import React, { useRef } from 'react';
import { BookOpen, FolderClock, Menu, QrCode, ShieldCheck, Sliders } from 'lucide-react';

interface HeaderProps {
  onOpenLexicon: () => void;
  onOpenPairing: () => void;
  onOpenSettings: () => void;
  onOpenSessions: () => void;
  onOpenPrivacy: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenLexicon, onOpenPairing, onOpenSettings, onOpenSessions, onOpenPrivacy }) => {
  const menu = useRef<HTMLElement>(null);
  const items = [
    { label: 'Your words', icon: BookOpen, open: onOpenLexicon },
    { label: 'Past conversations', icon: FolderClock, open: onOpenSessions },
    { label: 'Phone microphone', icon: QrCode, open: onOpenPairing },
    { label: 'Settings', icon: Sliders, open: onOpenSettings },
    { label: 'Privacy', icon: ShieldCheck, open: onOpenPrivacy },
  ];

  return (
    <header className="flex items-center justify-between px-5 py-2 sm:px-10 sm:py-4 short:!py-1">
      <h1>
        <a href="#" title="Home page" className="btn -ml-3 px-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Hearth
        </a>
      </h1>

      {/* The browser opens it, and closes it on Escape or a click outside. React 18 has no types for these attributes.
          shortcut: does nothing in browsers from before 2024, replace with React state if such a tablet must be supported */}
      <button {...{ popovertarget: 'menu' }} className="btn btn-plain -mr-3 px-4 sm:-mr-4">
        <Menu className="h-5 w-5" />
        Menu
      </button>
      <nav ref={menu} id="menu" aria-label="Menu" {...{ popover: 'auto' }} className="menu">
        <div className="flex w-64 flex-col p-2">
          {items.map(({ label, icon: Icon, open }) => (
            <button
              key={label}
              onClick={() => {
                // First, so that focus is back on the Menu button when the dialog remembers where to return it
                menu.current?.hidePopover();
                open();
              }}
              className="btn btn-plain min-h-12 justify-start gap-3 px-4 text-lg font-medium"
            >
              <Icon className="h-5 w-5 text-soft" />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </header>
  );
};
