import { LexiconItem, MemoryItem } from '../types';

const API_BASE = '/api';

// A paired LAN device (table mic) opens the QR link with ?token=...; the host machine needs none.
export const pairingToken: string =
  new URLSearchParams(window.location.search).get('token') || sessionStorage.getItem('hearth_token') || '';
if (pairingToken) sessionStorage.setItem('hearth_token', pairingToken);

/** Append the pairing token to a URL used outside fetch (WebSocket, download links). */
export function withToken(url: string): string {
  if (!pairingToken) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(pairingToken)}`;
}

function apiFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (pairingToken) headers.set('X-Hearth-Token', pairingToken);
  return fetch(url, { ...init, headers });
}

export async function fetchPairingToken(): Promise<string> {
  const res = await apiFetch(`${API_BASE}/pairing`);
  return res.ok ? (await res.json()).token : '';
}

export async function fetchHealth() {
  const res = await apiFetch(`${API_BASE}/health`);
  return res.json();
}

export async function fetchConfig() {
  const res = await apiFetch(`${API_BASE}/config`);
  return res.json();
}

export async function fetchLexicon(): Promise<{ items: LexiconItem[]; prompt_biasing_string: string }> {
  const res = await apiFetch(`${API_BASE}/lexicon`);
  return res.json();
}

export async function addLexiconWord(word: string, category: string = 'custom'): Promise<LexiconItem> {
  const res = await apiFetch(`${API_BASE}/lexicon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ word, category }),
  });
  return res.json();
}

export async function deleteLexiconWord(word: string): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/lexicon/${encodeURIComponent(word)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  return data.success;
}

export async function recordCorrection(original: string, corrected: string, context?: string) {
  const res = await apiFetch(`${API_BASE}/corrections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ original, corrected, context }),
  });
  return res.json();
}

export async function fetchSessions() {
  const res = await apiFetch(`${API_BASE}/sessions`);
  return res.json();
}

export async function fetchSession(sessionId: string) {
  const res = await apiFetch(`${API_BASE}/sessions/${sessionId}`);
  return res.json();
}

export async function createSession(title: string) {
  const res = await apiFetch(`${API_BASE}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  return res.json();
}

export async function addSessionMemory(sessionId: string, memory: MemoryItem) {
  const res = await apiFetch(`${API_BASE}/sessions/${sessionId}/memories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(memory),
  });
  return res.json();
}

export async function toggleMemoryConfirmed(memoryId: number) {
  const res = await apiFetch(`${API_BASE}/memories/${memoryId}/toggle`, {
    method: 'POST',
  });
  return res.json();
}

export async function renameSpeakerApi(speakerId: string, newName: string) {
  const res = await apiFetch(`${API_BASE}/speakers/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ speaker_id: speakerId, new_name: newName }),
  });
  return res.json();
}

export async function simplifyPlainLanguageApi(text: string) {
  const res = await apiFetch(`${API_BASE}/plain_language`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return res.json();
}

export async function deleteAllDataApi() {
  const res = await apiFetch(`${API_BASE}/privacy/delete-all`, {
    method: 'POST',
  });
  return res.json();
}

export async function verifyOfflineApi() {
  const res = await apiFetch(`${API_BASE}/privacy/verify-offline`);
  return res.json();
}
