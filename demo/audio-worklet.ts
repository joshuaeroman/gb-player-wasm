import type { Block, Control, Progress, RequestBlock } from "./protocol.js";

class StereoOutput extends AudioWorkletProcessor {
  private engine!: MessagePort;
  private session = -1;
  private playing = false;
  private started = false;
  private offset = 0;
  private queue: Block[] = [];

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<Control>) => {
      if ("port" in data) {
        this.engine?.close();
        this.engine = data.port;
        this.engine.onmessage = ({ data }: MessageEvent<Block>) => {
          if (data.session === this.session) this.queue.push(data);
        };
        return;
      }
      if (data.session !== this.session) {
        this.queue.length = 0;
        this.offset = 0;
        this.started = false;
        this.session = data.session;
      }
      this.playing = data.playing;
      if (this.playing && !this.started) {
        this.started = true;
        // Four 16 ms stereo buffers at 48 kHz, recycled on consumption.
        for (let i = 0; i < 4; i++) this.request(new Float32Array(1536));
      }
    };
  }

  private request(pcm: Float32Array) {
    this.engine.postMessage(
      { session: this.session, pcm } satisfies RequestBlock,
      [pcm.buffer],
    );
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const [left, right] = outputs[0];
    for (let i = 0; this.playing && i < left.length; i++) {
      const block = this.queue[0];
      if (!block) break;
      left[i] = block.pcm[this.offset++];
      right[i] = block.pcm[this.offset++];
      if (this.offset === block.pcm.length) {
        this.queue.shift();
        this.offset = 0;
        const { session, seconds, notes, ended } = block;
        this.port.postMessage(
          { session, seconds, notes, ended } satisfies Progress,
          [notes.buffer],
        );
        if (ended) this.playing = false;
        else this.request(block.pcm);
      }
    }
    return true;
  }
}
registerProcessor("stereo-output", StereoOutput);
