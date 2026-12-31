// Mengubah suara mic jadi potongan PCM 16-bit sepanjang 256 sampel (5,3 ms) dan langsung menyerahkannya ke pekerja jaringan.
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(256);
    this.n = 0;
    this.port.onmessage = ({ data }) => { this.out = data; };
  }
  process([[ch]]) {
    if (!ch || !this.out) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = Math.max(-1, Math.min(1, ch[i])) * 32767;
      if (this.n === 256) {
        this.out.postMessage(this.buf.buffer, [this.buf.buffer]);
        this.buf = new Int16Array(256);
        this.n = 0;
      }
    }
    return true;
  }
});
