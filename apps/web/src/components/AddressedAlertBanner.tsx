import React from 'react';
import { Bell, X } from 'lucide-react';

interface AddressedAlertBannerProps {
  vocative: string;
  onDismiss: () => void;
}

export const AddressedAlertBanner: React.FC<AddressedAlertBannerProps> = ({ vocative, onDismiss }) => (
  <div className="pointer-events-none z-30 flex justify-center px-3 pb-3 sm:absolute sm:inset-x-0 sm:top-3.5 sm:pb-0 short:!top-1">
    <div
      role="alert"
      className="alert-banner on-lamp pointer-events-auto flex max-w-full items-center max-sm:w-full gap-3 rounded-2xl py-1.5 pl-6 pr-1.5 short:!py-0 shadow-xl"
    >
      <Bell className="h-5 w-5 shrink-0" />
      <p className="min-w-0 break-words text-lg font-bold leading-snug max-sm:flex-1">
        {vocative ? `Someone said “${vocative}”` : 'Someone is talking to you'}
      </p>
      <button onClick={onDismiss} aria-label="Dismiss" className="btn btn-plain btn-icon">
        <X className="h-5 w-5" />
      </button>
    </div>
  </div>
);
