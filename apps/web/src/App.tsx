import React, { useState, useEffect, useRef } from 'react';
import {
  Utterance,
  QuickReply,
  LexiconItem,
  DeviceRole,
  AppMode,
  StreamingState,
} from './types';
import { Header } from './components/Header';
import { CaptionStream } from './components/CaptionStream';
import { ConversationView } from './components/ConversationView';
import { HomeScreen } from './components/HomeScreen';
import { ModeSelectorSheet } from './components/ModeSelectorSheet';
import { DebugHud } from './components/DebugHud';
import { AddressedAlertBanner } from './components/AddressedAlertBanner';
import { QuickRepliesDrawer } from './components/QuickRepliesDrawer';
import { CatchupModal } from './components/CatchupModal';
import { WordCorrectionModal } from './components/WordCorrectionModal';
import { TableMicModal } from './components/TableMicModal';
import { LexiconModal } from './components/LexiconModal';
import { SessionHistoryModal } from './components/SessionHistoryModal';
import { SettingsModal } from './components/SettingsModal';
import { PrivacyModal } from './components/PrivacyModal';
import { SpeakerRenameModal } from './components/SpeakerRenameModal';

import { audioCapture } from './services/audio';
import { ReconnectingSocket, ConnectionState } from './services/socket';
import { keepRecent, replaceWord } from './services/text';
import { playGentleChime, triggerHaptic } from './services/chime';
import {
  fetchHealth,
  fetchLexicon,
  addLexiconWord,
  deleteLexiconWord,
  recordCorrection,
  simplifyPlainLanguageApi,
  withToken,
} from './services/api';

export const App: React.FC = () => {
  // Query parameters for table-mic pairing
  const queryParams = new URLSearchParams(window.location.search);
  const initialRoom = queryParams.get('room') || 'TABLE-1001';
  const initialRole = (queryParams.get('role') as DeviceRole) || 'all';

  // Core Real-Time State
  const [isListening, setIsListening] = useState(false);
  const [utterances, setUtterances] = useState<Utterance[]>([]);
  const [streamingState, setStreamingState] = useState<StreamingState | null>(null);
  const [roomId] = useState(initialRoom);
  const [deviceRole, setDeviceRole] = useState<DeviceRole>(initialRole);
  const [modelProfile, setModelProfile] = useState('balanced');
  const [latencyMs, setLatencyMs] = useState(0);
  const [captionLagMs, setCaptionLagMs] = useState(0);
  const [activeProfileName, setActiveProfileName] = useState('Default (General)');

  // Mode and Language Selection
  const [activeMode, setActiveMode] = useState<AppMode>('captions');
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [targetLang, setTargetLang] = useState<string>('en');
  const [isModeSheetOpen, setIsModeSheetOpen] = useState(false);
  const [isDebugHudOpen, setIsDebugHudOpen] = useState(false);
  const [hasStartedSession, setHasStartedSession] = useState(false);
  const [micFailed, setMicFailed] = useState(false);

  // Intelligence State
  const [activeAlert, setActiveAlert] = useState<{ vocative: string; utt_id: string } | null>(null);
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [plainLanguageMode, setPlainLanguageMode] = useState(false);

  // Modals & Drawers
  const [isCatchupOpen, setIsCatchupOpen] = useState(false);
  const [catchupRecap, setCatchupRecap] = useState({ text: '', topic: '', speakers: [] as string[] });
  const [isCatchupLoading, setIsCatchupLoading] = useState(false);

  const [correctionTarget, setCorrectionTarget] = useState<{ word: string; context: string } | null>(null);

  const [isPairingOpen, setIsPairingOpen] = useState(false);
  const [isLexiconOpen, setIsLexiconOpen] = useState(false);
  const [isSessionsOpen, setIsSessionsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);

  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);

  // Accessibility Settings
  const [fontSize, setFontSize] = useState<number>(() => {
    return Number(localStorage.getItem('hearth_font_size')) || 28;
  });
  const [fontFamily, setFontFamily] = useState<'sans' | 'dyslexic'>(() => {
    return (localStorage.getItem('hearth_font_family') as any) || 'sans';
  });
  const [lowConfidenceUnderline, setLowConfidenceUnderline] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(true);
  const [hapticAlerts, setHapticAlerts] = useState(true);

  // Lexicon items
  const [lexiconItems, setLexiconItems] = useState<LexiconItem[]>([]);

  // WebSocket Ref
  const wsRef = useRef<ReconnectingSocket | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');

  // Keyboard Shortcuts: Ctrl+Shift+L for Debug HUD, Space for mic start/stop
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault();
        setIsDebugHudOpen((prev) => !prev);
      } else if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        latest.current.handleToggleListening();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Sync settings to localStorage
  useEffect(() => {
    localStorage.setItem('hearth_font_size', String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    localStorage.setItem('hearth_font_family', fontFamily);
  }, [fontFamily]);

  // Load initial health & lexicon
  useEffect(() => {
    fetchHealth()
      .then((data) => {
        if (data.profile) setModelProfile(data.profile);
        if (data.mode) setActiveMode(data.mode);
        if (data.active_profile) setActiveProfileName(data.active_profile);
      })
      .catch((err) => console.debug('Health fetch failed:', err));

    loadLexicon();
  }, []);

  const loadLexicon = async () => {
    try {
      const data = await fetchLexicon();
      setLexiconItems(data.items || []);
    } catch (e) {
      console.debug('Failed to load lexicon:', e);
    }
  };

  // Connect WebSocket
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new ReconnectingSocket({
      url: () =>
        withToken(
          `${protocol}//${window.location.host}/ws?room=${encodeURIComponent(roomId)}&role=${encodeURIComponent(deviceRole)}`
        ),
      onMessage: (msg) => latest.current.handleServerMessage(msg),
      onState: (state) => {
        setConnection(state);
        if (state === 'reconnecting') {
          setStreamingState(null);
          setIsCatchupLoading(false);
        }
      },
      onReopen: () => latest.current.restoreRoomSettings(),
    });
    wsRef.current = socket;
    return () => socket.close();
  }, [roomId, deviceRole]);

  // A restarted server has forgotten the mode and languages chosen here.
  const restoreRoomSettings = () => {
    sendJson({ type: 'set_mode', mode: activeMode });
    sendJson({ type: 'set_language_pair', source_lang: sourceLang, target_lang: targetLang });
  };

  const sendJson = (message: object) => wsRef.current?.send(JSON.stringify(message)) ?? false;

  // Handle incoming server messages
  const handleServerMessage = (msg: any) => {
    const renderTime = Date.now() / 1000.0;

    if (msg.type === 'status') {
      if (msg.latency_ms) setLatencyMs(msg.latency_ms);
      if (msg.profile) setModelProfile(msg.profile);
      if (msg.mode) setActiveMode(msg.mode);
      if (msg.source_lang) setSourceLang(msg.source_lang);
      if (msg.target_lang) setTargetLang(msg.target_lang);
      if (msg.active_profile) setActiveProfileName(msg.active_profile);

    } else if (msg.type === 'streaming_update') {
      // Live streaming update with solid committed words + tentative mutable tail
      setStreamingState({
        utt_id: msg.utt_id,
        committed_source: msg.committed_source || '',
        tentative_source: msg.tentative_source || '',
        committed_translated: msg.committed_translated || '',
        tentative_translated: msg.tentative_translated || '',
        speaker: msg.speaker || 'Speaker',
        source_lang: msg.source_lang || 'en',
        target_lang: msg.target_lang || 'en',
        mode: msg.mode || activeMode,
        t_capture: msg.t_capture || renderTime,
        latency_breakdown: msg.latency_breakdown,
      });

      // How old the newest audio behind this caption is.
      if (msg.t_audio) setCaptionLagMs((renderTime - msg.t_audio) * 1000);

    } else if (msg.type === 'final') {
      // Utterance finalized at silence endpoint
      setStreamingState(null);

      const newUtt: Utterance = {
        utt_id: msg.utt_id,
        speaker: msg.speaker || 'Speaker',
        speaker_id: msg.speaker_id,
        text: msg.text,
        translated_text: msg.translated_text || '',
        lang: msg.lang || 'en',
        source_lang: sourceLang,
        target_lang: targetLang,
        task: msg.task,
        start: msg.start || 0,
        end: msg.end || 0,
        words: msg.words || [],
        latency_ms: msg.latency_ms,
        is_final: true,
        timestamp: Date.now(),
        t_capture: msg.t_capture,
        latency_breakdown: msg.latency_breakdown,
      };

      setUtterances((prev) => keepRecent(prev, newUtt));
      if (msg.latency_ms) setLatencyMs(msg.latency_ms);

      // Auto speech output if in Listening mode and user desires voice
      if (activeMode === 'listening' && msg.translated_text) {
        handleSpeakText(msg.translated_text, targetLang);
      }

    } else if (msg.type === 'alert') {
      if (msg.kind === 'name') {
        const vocative = msg.vocative || 'Notice';
        setActiveAlert({ vocative, utt_id: msg.utt_id });
        if (soundAlerts) playGentleChime();
        if (hapticAlerts) triggerHaptic();

        setUtterances((prev) =>
          prev.map((u) => (u.utt_id === msg.utt_id ? { ...u, addressed_to_me: true } : u))
        );
      }

    } else if (msg.type === 'suggestions') {
      if (msg.replies && msg.replies.length > 0) {
        setQuickReplies(msg.replies);
      }

    } else if (msg.type === 'recap') {
      setCatchupRecap({
        text: msg.text,
        topic: msg.topic || 'General conversation',
        speakers: msg.speakers || [],
      });
      setIsCatchupLoading(false);

    } else if (msg.type === 'plain_language') {
      setUtterances((prev) =>
        prev.map((u) => (u.utt_id === msg.utt_id ? { ...u, plain_text: msg.plain_text } : u))
      );
    }
  };

  // Toggle mic listening
  const handleToggleListening = async () => {
    if (isListening) {
      audioCapture.stop();
      setIsListening(false);
    } else {
      setHasStartedSession(true);
      setMicFailed(false);
      try {
        await audioCapture.start(
          (buffer) => wsRef.current?.send(buffer),
          () => setIsListening(false)
        );
        setIsListening(true);
      } catch (err) {
        setMicFailed(true);
      }
    }
  };

  // Long-lived listeners call through this, so they always see the current mode, language and settings.
  const latest = useRef({ handleServerMessage, restoreRoomSettings, handleToggleListening });
  latest.current = { handleServerMessage, restoreRoomSettings, handleToggleListening };

  // Mode switching
  const handleSelectMode = (mode: AppMode) => {
    setActiveMode(mode);
    sendJson({ type: 'set_mode', mode });
  };

  // Language pair switching
  const handleSelectSourceLang = (lang: string) => {
    setSourceLang(lang);
    sendJson({ type: 'set_language_pair', source_lang: lang, target_lang: targetLang });
  };

  const handleSelectTargetLang = (lang: string) => {
    setTargetLang(lang);
    sendJson({ type: 'set_language_pair', source_lang: sourceLang, target_lang: lang });
  };

  const handleSwapLanguages = () => {
    if (sourceLang === 'auto') return;
    const oldSrc = sourceLang;
    const oldTgt = targetLang;
    setSourceLang(oldTgt);
    setTargetLang(oldSrc);
    sendJson({ type: 'set_language_pair', source_lang: oldTgt, target_lang: oldSrc });
  };

  // Offline speech synthesis
  const handleSpeakText = (text: string, lang: string) => {
    if ('speechSynthesis' in window && text) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Lexicon Actions
  const handleAddLexiconWord = async (word: string, category: string) => {
    await addLexiconWord(word, category);
    await loadLexicon();
  };

  const handleDeleteLexiconWord = async (word: string) => {
    await deleteLexiconWord(word);
    await loadLexicon();
  };

  // Word Correction
  const handleCorrectWord = (word: string, context: string) => {
    setCorrectionTarget({ word, context });
  };

  const handleSaveCorrection = async (original: string, corrected: string) => {
    await recordCorrection(original, corrected, correctionTarget?.context);
    setUtterances((prev) =>
      prev.map((u) => ({
        ...u,
        text: replaceWord(u.text, original, corrected),
        words: u.words?.map((w) => ({ ...w, w: replaceWord(w.w, original, corrected) })),
      }))
    );
    await loadLexicon();
    setCorrectionTarget(null);
  };

  // Speaker Renaming
  const handleRenameSpeaker = (speakerId: string, currentName: string) => {
    setRenameTarget({ id: speakerId, name: currentName });
  };

  const handleSaveSpeakerRename = async (speakerId: string, newName: string) => {
    sendJson({ type: 'rename_speaker', speaker_id: speakerId, new_name: newName });
    setUtterances((prev) =>
      prev.map((u) =>
        u.speaker_id === speakerId
          ? { ...u, speaker: newName }
          : u
      )
    );
    setRenameTarget(null);
  };

  // Catch-up Recap
  const handleOpenCatchup = () => {
    setIsCatchupOpen(true);
    setIsCatchupLoading(sendJson({ type: 'catchup' }));
  };

  // Plain Language Simplification
  const handleRequestPlainLanguage = async (uttId: string, text: string) => {
    try {
      const data = await simplifyPlainLanguageApi(text);
      setUtterances((prev) =>
        prev.map((u) => (u.utt_id === uttId ? { ...u, plain_text: data.plain_text } : u))
      );
    } catch (e) {
      console.debug('Failed to simplify language:', e);
    }
  };

  const whisperTranslates = activeMode === 'listening' && targetLang === 'en';

  // A display-only device waits for captions from another microphone, so it has nothing to start.
  const showHomeScreen = deviceRole !== 'display' && !hasStartedSession && utterances.length === 0;
  const emptyText =
    deviceRole === 'display'
      ? 'Waiting for the table microphone. Captions appear here as soon as someone speaks.'
      : isListening
        ? 'Listening. Captions appear as soon as someone speaks.'
        : 'Press Start to begin live captions.';
  const picker = {
    activeMode,
    onSelectMode: handleSelectMode,
    sourceLang,
    targetLang,
    onSelectSourceLang: handleSelectSourceLang,
    onSelectTargetLang: handleSelectTargetLang,
    onSwapLanguages: handleSwapLanguages,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-950 text-slate-100 select-none">
      <Header
        showActions={!showHomeScreen}
        isListening={isListening}
        onToggleListening={handleToggleListening}
        deviceRole={deviceRole}
        translateMode={activeMode !== 'captions'}
        onToggleTranslate={() => setIsModeSheetOpen(true)}
        plainLanguageMode={plainLanguageMode}
        onTogglePlainLanguage={() => setPlainLanguageMode((prev) => !prev)}
        onOpenCatchup={handleOpenCatchup}
        onOpenLexicon={() => setIsLexiconOpen(true)}
        onOpenPairing={() => setIsPairingOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenSessions={() => setIsSessionsOpen(true)}
        onOpenPrivacy={() => setIsPrivacyOpen(true)}
        latencyMs={latencyMs}
      />

      {connection === 'reconnecting' && (
        <div role="alert" className="bg-rose-900 px-4 py-2 text-center text-base font-semibold text-white">
          Connection lost. Reconnecting… Anything said now is not being captioned.
        </div>
      )}

      {micFailed && (
        <div role="alert" className="bg-rose-900 px-4 py-2 text-center text-base font-semibold text-white">
          Could not start the microphone. Check that one is connected and that this page may use it, then press Start.
        </div>
      )}

      {activeMode !== 'captions' && activeMode !== 'custom' && !whisperTranslates && (
        <div role="note" className="bg-slate-800 px-4 py-2 text-center text-sm text-slate-200">
          Demo translation: only a few built-in English phrases are translated. Everything else stays in the original
          language. Live Listening into English is translated by the speech model.
        </div>
      )}

      <main className="relative flex min-h-0 flex-1 flex-col">
        {activeAlert && <AddressedAlertBanner vocative={activeAlert.vocative} onDismiss={() => setActiveAlert(null)} />}

        {showHomeScreen ? (
          <HomeScreen {...picker} onStart={handleToggleListening} modelProfile={modelProfile} activeProfileName={activeProfileName} />
        ) : activeMode === 'conversation' ? (
          <ConversationView
            utterances={utterances}
            streamingState={streamingState}
            emptyText={emptyText}
            sourceLang={sourceLang}
            targetLang={targetLang}
            fontSize={fontSize}
            onSpeakText={handleSpeakText}
          />
        ) : (
          <CaptionStream
            utterances={utterances}
            streamingState={streamingState}
            emptyText={emptyText}
            fontSize={fontSize}
            fontFamily={fontFamily}
            lowConfidenceUnderline={lowConfidenceUnderline}
            plainLanguageMode={plainLanguageMode}
            onCorrectWord={handleCorrectWord}
            onRenameSpeaker={handleRenameSpeaker}
            onRequestPlainLanguage={handleRequestPlainLanguage}
            onSpeakText={handleSpeakText}
          />
        )}
      </main>

      {/* Quick Replies Drawer */}
      {quickReplies.length > 0 && (
        <QuickRepliesDrawer
          replies={quickReplies}
          onDismiss={() => setQuickReplies([])}
        />
      )}

      <ModeSelectorSheet {...picker} isOpen={isModeSheetOpen} onClose={() => setIsModeSheetOpen(false)} />

      {/* Debug Latency HUD (Ctrl+Shift+L) */}
      <DebugHud
        isOpen={isDebugHudOpen}
        onClose={() => setIsDebugHudOpen(false)}
        latencyBreakdown={streamingState?.latency_breakdown}
        modelProfile={modelProfile}
        activeMode={activeMode}
        sourceLang={sourceLang}
        targetLang={targetLang}
        captionLagMs={captionLagMs}
      />

      {/* Modals */}
      <CatchupModal
        isOpen={isCatchupOpen}
        onClose={() => setIsCatchupOpen(false)}
        recapText={catchupRecap.text}
        topic={catchupRecap.topic}
        speakers={catchupRecap.speakers}
        isLoading={isCatchupLoading}
        onRefresh={handleOpenCatchup}
      />

      {correctionTarget && (
        <WordCorrectionModal
          onClose={() => setCorrectionTarget(null)}
          originalWord={correctionTarget.word}
          context={correctionTarget.context}
          onSaveCorrection={handleSaveCorrection}
        />
      )}

      <TableMicModal
        isOpen={isPairingOpen}
        onClose={() => setIsPairingOpen(false)}
        roomId={roomId}
      />

      <LexiconModal
        isOpen={isLexiconOpen}
        onClose={() => setIsLexiconOpen(false)}
        items={lexiconItems}
        onAddWord={handleAddLexiconWord}
        onDeleteWord={handleDeleteLexiconWord}
      />

      <SessionHistoryModal
        isOpen={isSessionsOpen}
        onClose={() => setIsSessionsOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        fontSize={fontSize}
        onChangeFontSize={setFontSize}
        fontFamily={fontFamily}
        onChangeFontFamily={setFontFamily}
        lowConfidenceUnderline={lowConfidenceUnderline}
        onToggleLowConfidence={() => setLowConfidenceUnderline((prev) => !prev)}
        soundAlerts={soundAlerts}
        onToggleSoundAlerts={() => setSoundAlerts((prev) => !prev)}
        hapticAlerts={hapticAlerts}
        onToggleHapticAlerts={() => setHapticAlerts((prev) => !prev)}
        deviceRole={deviceRole}
        onChangeDeviceRole={setDeviceRole}
      />

      <PrivacyModal
        isOpen={isPrivacyOpen}
        onClose={() => setIsPrivacyOpen(false)}
        onDataDeleted={() => setUtterances([])}
      />

      {renameTarget && (
        <SpeakerRenameModal
          onClose={() => setRenameTarget(null)}
          speakerId={renameTarget.id}
          currentName={renameTarget.name}
          onSaveRename={handleSaveSpeakerRename}
        />
      )}
    </div>
  );
};

export default App;
