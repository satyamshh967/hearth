export type ConnectionState = 'connecting' | 'open' | 'reconnecting';

interface Options {
  url: () => string; // asked for on every attempt, so a changed token is picked up
  onMessage: (message: any) => void;
  onState: (state: ConnectionState) => void;
  onReopen: () => void;
  create?: (url: string) => WebSocket;
}

const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 10_000;
const OPEN = 1;

export class ReconnectingSocket {
  private options: Options;
  private ws!: WebSocket;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private hasOpened = false;
  private closed = false;

  constructor(options: Options) {
    this.options = options;
    options.onState('connecting');
    this.connect();
  }

  send(data: string | ArrayBuffer): boolean {
    if (this.ws.readyState !== OPEN) return false;
    this.ws.send(data);
    return true;
  }

  close() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    this.ws.close();
  }

  private connect() {
    const { url, create = (u: string) => new WebSocket(u), onMessage, onState, onReopen } = this.options;
    const ws = create(url());
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed) return;
      this.failures = 0;
      onState('open');
      if (this.hasOpened) onReopen();
      this.hasOpened = true;
    };
    ws.onmessage = (event) => {
      if (this.closed) return;
      try {
        onMessage(JSON.parse(event.data));
      } catch (err) {
        console.error('Could not handle a message from the server:', err);
      }
    };
    ws.onclose = () => {
      if (this.closed) return;
      onState('reconnecting');
      const wait = Math.min(FIRST_RETRY_MS * 2 ** this.failures++, MAX_RETRY_MS);
      this.retryTimer = setTimeout(() => this.connect(), wait);
    };
  }
}
