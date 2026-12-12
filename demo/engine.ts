import init, { Cartridge } from "./gb-player-wasm.js";
import {
  rate,
  type Command,
  type Event,
  type Block,
  type RequestBlock,
} from "./protocol.js";

let game: Cartridge;
let session = 0,
  tempo = 100,
  seconds = 0,
  end = Infinity;
const timing = new Map<number, Uint32Array>();

function fail(error: unknown) {
  self.postMessage({ type: "error", message: String(error) } satisfies Event);
}

// Only render when the audio thread returns a buffer. No timers or unbounded queue.
function stream(port: MessagePort) {
  port.onmessage = ({ data }: MessageEvent<RequestBlock>) => {
    if (data.session !== session) return;
    try {
      const { pcm } = data;
      game.render(pcm);
      seconds += ((pcm.length / (2 * rate)) * tempo) / 100;
      const notes = game.takeNotes();
      const block: Block = {
        session,
        pcm,
        notes,
        seconds,
        ended: seconds >= end,
      };
      port.postMessage(block, [pcm.buffer, notes.buffer]);
    } catch (error) {
      fail(error);
    }
  };
}

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  try {
    switch (data.type) {
      case "load": {
        await init();
        game = new Cartridge(new Uint8Array(data.rom), rate);
        const songs = game.songs;
        if (!songs.length) throw Error("No songs found in this file.");
        stream(data.port);
        self.postMessage({
          type: "catalog",
          title: game.title,
          songs,
          channels: game.channels,
        } satisfies Event);
        break;
      }
      case "select": {
        session = data.session;
        seconds = 0;
        const frames = timing.get(data.index) ?? game.analyze(data.index);
        timing.set(data.index, frames);
        const intro = (frames[0] ?? 0) / game.frameRate;
        const loop = (frames[1] ?? 0) / game.frameRate;
        end = loop || !intro ? Infinity : intro;
        game.play(data.index);
        game.takeNotes();
        self.postMessage({
          type: "timing",
          session,
          intro,
          loop,
        } satisfies Event);
        break;
      }
      case "mix":
        tempo = data.tempo;
        game.setTempo(tempo);
        data.muted.forEach((mute, i) => game.setMuted(i, mute));
    }
  } catch (error) {
    fail(error);
  }
};
