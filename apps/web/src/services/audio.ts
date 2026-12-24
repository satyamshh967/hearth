export class AudioCaptureService {
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private onDataCallback: ((buffer: ArrayBuffer) => void) | null = null;
  private isCapturing = false;
  private starting: Promise<void> | null = null;

  start(onData: (buffer: ArrayBuffer) => void, onEnded: () => void = () => {}): Promise<void> {
    if (this.isCapturing) return Promise.resolve();
    this.starting ??= this.open(onData, onEnded).finally(() => (this.starting = null));
    return this.starting;
  }

  private async open(onData: (buffer: ArrayBuffer) => void, onEnded: () => void) {
    this.onDataCallback = onData;

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: { ideal: 16000 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      // Unplugged, or permission withdrawn. Not fired when we stop the track ourselves.
      this.mediaStream.getTracks().forEach((track) => {
        track.onended = () => {
          this.stop();
          onEnded();
        };
      });

      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 16000,
      });

      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      const source = this.audioContext.createMediaStreamSource(this.mediaStream);

      // Try AudioWorklet first
      try {
        await this.audioContext.audioWorklet.addModule('/pcm-recorder-processor.js');
        this.workletNode = new AudioWorkletNode(this.audioContext, 'pcm-recorder-processor');
        this.workletNode.port.onmessage = (event) => {
          if (this.onDataCallback && this.isCapturing) {
            this.onDataCallback(event.data);
          }
        };
        source.connect(this.workletNode);
        const muteGain = this.audioContext.createGain();
        muteGain.gain.value = 0.0;
        this.workletNode.connect(muteGain);
        muteGain.connect(this.audioContext.destination);
      } catch (workletError) {
        console.warn('AudioWorklet module failed, falling back to ScriptProcessor:', workletError);
        // Fallback: ScriptProcessorNode
        this.scriptProcessor = this.audioContext.createScriptProcessor(2048, 1, 1);
        this.scriptProcessor.onaudioprocess = (e) => {
          if (!this.isCapturing || !this.onDataCallback) return;
          const input = e.inputBuffer.getChannelData(0);
          const sampleCount = input.length;
          const payload = new ArrayBuffer(8 + sampleCount * 2);
          const f64 = new Float64Array(payload, 0, 1);
          f64[0] = Date.now() / 1000.0;
          const pcm16 = new Int16Array(payload, 8, sampleCount);
          for (let i = 0; i < sampleCount; i++) {
            let s = Math.max(-1, Math.min(1, input[i]));
            pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
          }
          this.onDataCallback(payload);
        };
        source.connect(this.scriptProcessor);
        const muteGain = this.audioContext.createGain();
        muteGain.gain.value = 0.0;
        this.scriptProcessor.connect(muteGain);
        muteGain.connect(this.audioContext.destination);
      }

      this.isCapturing = true;
    } catch (err) {
      console.error('Failed to access microphone:', err);
      this.stop(); // the microphone may already be open
      throw err;
    }
  }

  stop() {
    this.isCapturing = false;
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.scriptProcessor) {
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }

  isActive(): boolean {
    return this.isCapturing;
  }
}

export const audioCapture = new AudioCaptureService();

/** Loudness of a chunk, from 0 (quiet room) to 1 (someone speaking nearby). Its first 8 bytes are the capture time. */
export function loudness(chunk: ArrayBuffer): number {
  const pcm = new Int16Array(chunk, 8);
  let sum = 0;
  for (const sample of pcm) sum += sample * sample;
  const decibels = 20 * Math.log10(Math.sqrt(sum / (pcm.length || 1)) / 32768 + 1e-6);
  return Math.min(1, Math.max(0, (decibels + 55) / 40));
}
