import React from 'react';
import { Bell, X } from 'lucide-react';

interface AddressedAlertBannerProps {
  vocative: string;
  onDismiss: () => void;
}

export const AddressedAlertBanner: React.FC<AddressedAlertBannerProps> = ({ vocative, onDismiss }) => (
  <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-4">
    <div
      role="alert"
      className="alert-banner pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-amber-500 py-2 pl-5 pr-2 text-slate-950 shadow-xl"
    >
      <Bell className="h-6 w-6 shrink-0" />
      <p className="flex-1 text-lg font-bold leading-snug">Someone called: {vocative}</p>
      <button onClick={onDismiss} aria-label="Dismiss" className="btn btn-icon hover:bg-amber-600/40">
        <X className="h-5 w-5" />
      </button>
    </div>
  </div>
);
