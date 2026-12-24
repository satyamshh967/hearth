import React, { useState, useEffect } from 'react';
import { CheckCircle2, Circle, Download } from 'lucide-react';
import { fetchSessions, fetchSession, toggleMemoryConfirmed, withToken } from '../services/api';
import { fromServerTime } from '../services/text';
import { Modal } from './Modal';

const EXPORTS = [
  { type: 'markdown', ext: 'md', label: 'Text', title: 'Transcript as a Markdown file' },
  { type: 'srt', ext: 'srt', label: 'SRT', title: 'Subtitles, SRT format' },
  { type: 'vtt', ext: 'vtt', label: 'VTT', title: 'Subtitles, WebVTT format' },
  { type: 'ics', ext: 'ics', label: 'Calendar', title: 'Reminders as a calendar file' },
];

interface SessionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SessionHistoryModal: React.FC<SessionHistoryModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedSession, setSelectedSession] = useState<any | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadSessions();
    }
  }, [isOpen]);

  const loadSessions = async () => {
    try {
      const data = await fetchSessions();
      setSessions(data || []);
      if (data && data.length > 0 && !selectedSession) {
        loadSessionDetails(data[0].session_id);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadSessionDetails = async (sessionId: string) => {
    try {
      const sess = await fetchSession(sessionId);
      setSelectedSession(sess);
    } catch (e) {
      console.error(e);
    }
  };

  const handleToggleMemory = async (memId: number) => {
    try {
      const res = await toggleMemoryConfirmed(memId);
      if (selectedSession && selectedSession.memories) {
        setSelectedSession({
          ...selectedSession,
          memories: selectedSession.memories.map((m: any) =>
            m.id === memId ? { ...m, confirmed: res.confirmed ? 1 : 0 } : m
          ),
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (!isOpen) return null;

  const memories = selectedSession?.memories ?? [];
  const utterances = selectedSession?.utterances ?? [];

  return (
    <Modal title="Past conversations" description="Kept on this computer only." onClose={onClose} size="max-w-4xl">
      {sessions.length === 0 ? (
        <p className="py-12 text-center text-lg text-slate-300">No past conversations yet.</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
          <ul className="max-h-48 space-y-1 overflow-y-auto p-0.5 md:max-h-[60dvh]">
            {sessions.map((s) => {
              const selected = selectedSession?.session_id === s.session_id;
              return (
                <li key={s.session_id}>
                  <button
                    onClick={() => loadSessionDetails(s.session_id)}
                    aria-pressed={selected}
                    className={`btn w-full flex-col items-start gap-0 px-3 py-2 text-left ${selected ? 'btn-on' : 'text-slate-200 hover:bg-slate-800'}`}
                  >
                    <span className="w-full truncate text-base">{s.title || 'Conversation'}</span>
                    <span className="font-normal text-slate-300">
                      {fromServerTime(s.created_at).toLocaleDateString()}, {s.utterance_count || 0} captions
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selectedSession && (
            <div className="min-w-0 space-y-6 md:max-h-[60dvh] md:overflow-y-auto md:p-0.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-base text-slate-300">{fromServerTime(selectedSession.created_at).toLocaleString()}</p>
                <div className="flex flex-wrap gap-2">
                  {EXPORTS.filter(({ type }) => type !== 'ics' || memories.length > 0).map(({ type, ext, label, title }) => (
                    <a
                      key={type}
                      href={withToken(`/api/sessions/${selectedSession.session_id}/export/${type}`)}
                      download={`hearth_${selectedSession.session_id}.${ext}`}
                      title={title}
                      className="btn btn-quiet px-3"
                    >
                      <Download className="h-4 w-4" />
                      {label}
                    </a>
                  ))}
                </div>
              </div>

              {memories.length > 0 && (
                <section>
                  <h3 className="text-base font-semibold text-white">Things to remember</h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {memories.map((m: any) => {
                      const Mark = m.confirmed ? CheckCircle2 : Circle;
                      return (
                        <button
                          key={m.id}
                          onClick={() => handleToggleMemory(m.id)}
                          aria-pressed={Boolean(m.confirmed)}
                          className="btn btn-quiet items-start justify-start gap-3 p-3 text-left"
                        >
                          <Mark className={`mt-0.5 h-5 w-5 shrink-0 ${m.confirmed ? 'text-emerald-400' : 'text-slate-400'}`} />
                          <span className="min-w-0">
                            <span className="block text-white">{m.title}</span>
                            <span className="block break-words font-normal text-slate-300">{m.detail}</span>
                            {m.time_or_date && <span className="block text-amber-300">{m.time_or_date}</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section>
                <h3 className="text-base font-semibold text-white">Transcript</h3>
                {utterances.length > 0 ? (
                  <ol className="mt-1 divide-y divide-slate-800">
                    {utterances.map((u: any, idx: number) => (
                      <li key={idx} className="select-text py-2">
                        <span className="text-sm font-semibold text-slate-300">{u.speaker}</span>
                        <p className="break-words text-base text-white">{u.text}</p>
                        {u.translation && <p className="break-words text-base text-sky-200">{u.translation}</p>}
                        {u.plain_text && <p className="break-words text-base text-slate-300">In plain language: {u.plain_text}</p>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 text-sm text-slate-400">Nothing was said in this conversation.</p>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
