// AudioWorkletProcessor for Hearth
// Captures mic input, downsamples to 16000 Hz mono, buffers into 40ms frames, and converts to Int16 PCM buffers.

class PCMRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    this.chunkSize = 640; // 40ms at 16kHz
    this.buffer = new Float32Array(this.chunkSize);
    this.bufferIndex = 0;
    this.position = 0; // where to read next, in input samples from the start of the current block
    this.lastSample = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channelData = input[0]; // Float32 mono channel
    const sampleRateRatio = sampleRate / this.targetSampleRate;

    // Linear interpolation. The read position and last sample carry over between blocks: restarting
    // at every 128-sample block dropped over 1% of the audio at 44.1 and 48 kHz.
    // shortcut: no low-pass filter, only matters if the browser ignores our request for 16 kHz.
    const resampled = [];
    const n = channelData.length;
    for (; this.position < n - 1; this.position += sampleRateRatio) {
      const i = Math.floor(this.position);
      const before = i < 0 ? this.lastSample : channelData[i];
      resampled.push(before + (channelData[i + 1] - before) * (this.position - i));
    }
    this.position -= n;
    this.lastSample = channelData[n - 1];

    // Accumulate into 40ms chunks
    for (let i = 0; i < resampled.length; i++) {
      this.buffer[this.bufferIndex++] = resampled[i];
      if (this.bufferIndex >= this.chunkSize) {
        this._emitChunk(this.buffer);
        this.bufferIndex = 0;
      }
    }

    return true;
  }

  _emitChunk(float32Array) {
    // 8-byte header: Float64 t_capture in epoch seconds (matching time.time() in Python)
    const t_capture = Date.now() / 1000.0;
    const sampleCount = float32Array.length;
    const payload = new ArrayBuffer(8 + sampleCount * 2);

    const f64 = new Float64Array(payload, 0, 1);
    f64[0] = t_capture;

    // Convert Float32 [-1.0, 1.0] to Int16 [-32768, 32767]
    const int16 = new Int16Array(payload, 8, sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      let s = Math.max(-1, Math.min(1, float32Array[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    this.port.postMessage(payload, [payload]);
  }
}

registerProcessor('pcm-recorder-processor', PCMRecorderProcessor);
