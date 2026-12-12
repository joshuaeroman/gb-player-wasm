import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import init, { Cartridge } from 'gb-player-wasm';

const wasm = new URL(import.meta.resolve('gb-player-wasm/gb-player-wasm_bg.wasm'));
await init({ module_or_path: await readFile(wasm) });

test('rejects invalid audio rates and truncated ROMs', () => {
  assert.throws(() => new Cartridge(new Uint8Array(3), 0), /sample rate/);
  assert.throws(() => new Cartridge(new Uint8Array(3), 48000), error => error instanceof Error && !(error instanceof WebAssembly.RuntimeError));
});

const path = process.env.POKEMON_RED_ROM;
test('Pokémon Red: loop, four independent channels and timed PCM', { skip: !path }, async () => {
  const bytes = await readFile(path);
  const game = new Cartridge(bytes, 48000);
  try {
    const songs = game.songs;
    const index = songs.indexOf('Cycling');
    assert.notEqual(index, -1);
    assert.equal(game.channels, 4);
    assert.throws(() => game.play(songs.length), /song index/);
    assert.throws(() => game.setMuted(4, true), /channel index/);
    assert.throws(() => game.render(new Float32Array(3)), /stereo/);
    const [intro, period] = game.analyze(index);
    assert.ok(intro > 0 && period / game.frameRate > 30);
    game.play(index);
    const out = new Float32Array(48000 * 2);
    game.render(out);
    assert.ok(out.every(Number.isFinite) && out.some(v => Math.abs(v) > 0.001));
    const notes = game.takeNotes();
    assert.equal(notes.length % 12, 0);
    assert.equal(notes[0], 67); // Pulse 1 starts on G4
    assert.equal(notes[3], 72); // Pulse 2 starts on C5
    assert.ok(Math.abs(notes.length / 12 - game.frameRate) < 2);
    assert.equal(game.takeNotes().length, 0);
    for (let channel = 0; channel < 4; channel++) {
      assert.ok(notes.some((v, i) => i % 12 === channel * 3 + 1 && v > 0));
    }
    const muted = new Cartridge(bytes, 48000);
    try {
      muted.play(index);
      muted.setMuted(1, true);
      const backing = new Float32Array(out.length);
      muted.render(backing);
      assert.ok(backing.some(v => v !== 0));
      assert.ok(backing.some((v, i) => Math.abs(v - out[i]) > 0.001));
    } finally { muted.free(); }
  } finally { game.free(); }
});
