import React, { useState, useEffect } from 'react';
import { ShieldCheck, Trash2, X, Lock, CheckCircle, AlertTriangle } from 'lucide-react';
import { verifyOfflineApi, deleteAllDataApi } from '../services/api';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataDeleted: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({
  isOpen,
  onClose,
  onDataDeleted,
}) => {
  const [offlineStatus, setOfflineStatus] = useState<any | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      checkPrivacy();
    }
  }, [isOpen]);

  const checkPrivacy = async () => {
    try {
      const data = await verifyOfflineApi();
      setOfflineStatus(data);
    } catch (e) {
      setOfflineStatus(null);
      console.error(e);
    }
  };

  const handleDeleteAll = async () => {
    setIsDeleting(true);
    try {
      await deleteAllDataApi();
      onDataDeleted();
      setDeleteConfirm(false);
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-6">
          <div className="flex items-center space-x-3">
            <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-white">Privacy Guarantee</h3>
              <p className="text-xs text-slate-400">Speech is recognised on this computer</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Privacy Proof Card */}
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-800/50 space-y-3">
            <div className="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
              <Lock className="w-4 h-4" />
              <span>
                {!offlineStatus
                  ? 'Could not check: the Hearth server did not answer'
                  : offlineStatus.local_only
                    ? 'Network guard is on'
                    : offlineStatus.guard_active
                      ? `Network guard is on, except for ${offlineStatus.allowed_remote_hosts.join(', ')}`
                      : 'Network guard is OFF'}
              </span>
            </div>

            <div className="text-xs space-y-1.5 text-slate-300">
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Audio stream discarded immediately after transcription</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Outbound connections blocked since start: <strong>{offlineStatus?.blocked_attempts ?? 'unknown'}</strong></span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Speech recognition: {offlineStatus?.asr_provider === 'mock' ? 'TEST MODE, captions are not real' : `faster-whisper on this computer (${offlineStatus?.asr_device ?? 'unknown'})`}</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Diarization: Local centroid embeddings (audio-free)</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-850 border border-slate-800 text-xs text-slate-300 space-y-2">
            <div className="font-bold text-slate-200">Local Data Retention</div>
            <p>
              Transcripts are kept in a database on this computer and erased after {offlineStatus?.retention_days ?? 7} days. Words you add and corrections stay until you delete everything.
            </p>
          </div>

          {/* Delete All Data Button */}
          <div className="pt-2">
            {!deleteConfirm ? (
              <button
                onClick={() => setDeleteConfirm(true)}
                className="w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-2xl bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 text-sm font-bold transition"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Everything (Transcripts, Names, Learned Words)</span>
              </button>
            ) : (
              <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-700 space-y-3">
                <div className="flex items-center space-x-2 text-rose-300 font-bold text-sm">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Are you sure? This action is permanent.</span>
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => setDeleteConfirm(false)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteAll}
                    disabled={isDeleting}
                    className="flex-1 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
                  >
                    {isDeleting ? 'Deleting...' : 'Yes, Permanently Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
