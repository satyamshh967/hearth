import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check } from 'lucide-react';
import { fetchPairingToken } from '../services/api';
import { Modal } from './Modal';

interface TableMicModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
}

export const TableMicModal: React.FC<TableMicModalProps> = ({ isOpen, onClose, roomId }) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [token, setToken] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFailed(false);
    fetchPairingToken()
      .then((value) => {
        setToken(value);
        setFailed(!value);
      })
      .catch(() => setFailed(true));
  }, [isOpen]);

  // The server refuses devices on the network that lack this token
  const pairingUrl = `${window.location.origin}/?room=${encodeURIComponent(roomId)}&role=mic&token=${encodeURIComponent(token)}`;

  useEffect(() => {
    if (isOpen && token) {
      QRCode.toDataURL(pairingUrl, { width: 416, margin: 2 })
        .then(setQrDataUrl)
        .catch(() => setFailed(true));
    }
  }, [isOpen, token, pairingUrl]);

  if (!isOpen) return null;

  const copyUrl = async () => {
    await navigator.clipboard.writeText(pairingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      title="Use a phone as the microphone"
      description="Scan this with a phone on the same Wi-Fi, then lay it in the middle of the table."
      onClose={onClose}
      size="max-w-md"
    >
      <div className="mx-auto flex h-52 w-52 items-center justify-center overflow-hidden rounded-xl bg-white">
        {failed ? (
          <p role="alert" className="p-4 text-center font-semibold text-slate-900">
            Could not get a pairing code. Open Hearth on the computer that runs it.
          </p>
        ) : (
          qrDataUrl && <img src={qrDataUrl} alt="QR code with the pairing link" width={208} height={208} />
        )}
      </div>

      <div className="panel mt-6 flex items-center justify-between gap-4">
        <div>
          <div className="text-sm text-slate-300">Room</div>
          <div className="text-lg font-semibold tabular-nums text-white">{roomId}</div>
        </div>
        <button onClick={copyUrl} disabled={!token} className="btn btn-quiet">
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </Modal>
  );
};
