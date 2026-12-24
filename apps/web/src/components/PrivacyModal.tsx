import React, { useState, useEffect } from 'react';
import { ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { verifyOfflineApi, deleteAllDataApi } from '../services/api';
import { Modal } from './Modal';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataDeleted: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose, onDataDeleted }) => {
  const [status, setStatus] = useState<any | null>(null);
  const [check, setCheck] = useState<'checking' | 'done' | 'failed'>('checking');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDeleteConfirm(false);
    setDeleteFailed(false);
    setCheck('checking');
    verifyOfflineApi()
      .then((data) => {
        setStatus(data);
        setCheck('done');
      })
      .catch(() => {
        setStatus(null);
        setCheck('failed');
      });
  }, [isOpen]);

  const handleDeleteAll = async () => {
    setIsDeleting(true);
    setDeleteFailed(false);
    try {
      await deleteAllDataApi();
      onDataDeleted();
      onClose();
    } catch {
      setDeleteFailed(true);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  const guarded = Boolean(status?.local_only);
  const heading =
    check === 'checking'
      ? 'Checking…'
      : check === 'failed'
        ? 'Could not check: the Hearth server did not answer'
        : guarded
          ? 'Network guard is on'
          : status.guard_active
            ? `Network guard is on, except for ${status.allowed_remote_hosts.join(', ')}`
            : 'Network guard is off';
  const Shield = guarded ? ShieldCheck : ShieldAlert;

  return (
    <Modal title="Privacy" description="Speech is recognised on this computer." onClose={onClose}>
      <section className="panel">
        <h3
          role="status"
          className={`flex items-center gap-2 text-base font-semibold ${
            check === 'checking' ? 'text-slate-300' : guarded ? 'text-emerald-300' : 'text-amber-300'
          }`}
        >
          <Shield className="h-5 w-5 shrink-0" />
          {heading}
        </h3>
        {status && (
          <dl className="mt-3 space-y-2 text-sm">
            {[
              ['Outside connections blocked since start', status.blocked_attempts],
              [
                'Speech recognition',
                status.asr_provider === 'mock'
                  ? 'Test mode, captions are not real'
                  : `Whisper on this computer (${status.asr_device ?? 'unknown'})`,
              ],
              ['Audio', 'Never saved'],
              ['Transcripts', `Erased after ${status.retention_days ?? 7} days`],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4">
                <dt className="text-slate-300">{term}</dt>
                <dd className="text-right font-semibold tabular-nums text-white">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <p className="mt-4 text-sm leading-relaxed text-slate-300">
        Transcripts are kept in a database on this computer. Words you add and corrections stay until you delete everything.
      </p>

      <div className="mt-6">
        {!deleteConfirm ? (
          <button
            onClick={() => setDeleteConfirm(true)}
            className="btn w-full border-rose-800 text-rose-300 hover:bg-rose-950"
          >
            <Trash2 className="h-4 w-4" />
            Delete Everything
          </button>
        ) : (
          <div className="rounded-xl border border-rose-800 bg-rose-950/50 p-4">
            <p className="text-base font-semibold text-white">Delete all transcripts, names and learned words?</p>
            <p className="mt-1 text-sm text-rose-100">This cannot be undone.</p>
            {deleteFailed && (
              <p role="alert" className="mt-3 text-sm font-semibold text-amber-300">
                Nothing was confirmed as deleted: the Hearth server did not answer correctly. Try again.
              </p>
            )}
            <div className="mt-4 flex gap-3">
              <button onClick={() => setDeleteConfirm(false)} className="btn btn-quiet flex-1">
                Cancel
              </button>
              <button onClick={handleDeleteAll} disabled={isDeleting} className="btn btn-danger flex-1">
                {isDeleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
