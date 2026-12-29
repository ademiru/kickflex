// One mono draft in memory. Never route the microphone to the speaker output.
class DraftRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(sampleRate * 30);
    this.used = 0;
    this.peak = 0;
    this.next = 0;
    this.port.onmessage = ({ data }) => {
      if (!this.samples) return;
      if (data === "preview") {
        const samples = this.samples.slice(0, this.used);
        this.port.postMessage({ samples, preview: true }, [samples.buffer]);
      } else this.finish();
    };
  }

  finish() {
    if (!this.samples) return;
    const samples = this.samples.subarray(0, this.used);
    this.port.postMessage({ samples }, [samples.buffer]);
    this.samples = null;
  }

  process(inputs) {
    if (!this.samples) return false;
    const frame = inputs[0]?.[0];
    if (!frame) return true;
    for (let i = 0; i < frame.length && this.used < this.samples.length; i++) {
      const v = Math.max(-1, Math.min(1, frame[i]));
      this.peak = Math.max(this.peak, Math.abs(v));
      this.samples[this.used++] = v * 32767;
    }
    if (this.used >= this.next) {
      this.port.postMessage({ peak: this.peak, seconds: Math.floor(this.used / sampleRate) });
      this.next = this.used + sampleRate / 12;
      this.peak = 0;
    }
    if (this.used === this.samples.length) this.finish();
    return !!this.samples;
  }
}
registerProcessor('draft-recorder', DraftRecorder);
