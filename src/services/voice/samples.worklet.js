/* global AudioWorkletProcessor, registerProcessor */
// The AudioContext resamples to 16 kHz. Send small 50 ms chunks to the page,
// leaving speech detection, time limits and network I/O outside the audio thread.
class CinemaSamples extends AudioWorkletProcessor {
  buffer = new Int16Array(800);
  cursor = 0;

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (const sample of input) {
      this.buffer[this.cursor++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.cursor === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Int16Array(800);
        this.cursor = 0;
      }
    }
    return true;
  }
}
registerProcessor('cinema-samples', CinemaSamples);
