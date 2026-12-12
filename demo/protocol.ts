export const rate = 48000;
export type Command =
  | { type: "load"; rom: ArrayBuffer; port: MessagePort }
  | { type: "select"; index: number; session: number }
  | { type: "mix"; muted: boolean[]; tempo: number };

export type Event =
  | { type: "catalog"; title: string; songs: string[]; channels: number }
  | { type: "timing"; session: number; intro: number; loop: number }
  | { type: "error"; message: string };

export interface RequestBlock {
  session: number;
  pcm: Float32Array;
}
export interface Progress {
  session: number;
  notes: Uint8Array;
  seconds: number;
  ended: boolean;
}
export type Block = RequestBlock & Progress;
export type Control =
  { port: MessagePort } | { session: number; playing: boolean };
