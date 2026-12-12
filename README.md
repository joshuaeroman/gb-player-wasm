# gb-player-wasm

**[Try the live demo](https://joshuaeroman.github.io/gb-player-wasm/)** with your own ROM or GBS file. No installation required.

WebAssembly bindings for [SeeLog’s GB Player](https://github.com/SeeLog/gb-player). Play music from supported Game Boy, Game Boy Color, Game Boy Advance and Nintendo DS ROMs or GBS files in the browser. The original music engine runs locally. No ROMs are included.

## Run the demo

You'll need Rust and Cargo, Node.js 22+ with npm, and Python 3 for the local server. With Rust installed via rustup:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm ci
npm run demo
```

Open [127.0.0.1:5184](http://127.0.0.1:5184/), drop in a file, and pick a song. Watch the piano roll, solo or mute channels, and adjust playback speed from 50% to 200%. Files stay in your browser.

`npm run build:demo` produces a static `site/` directory. Serve it over HTTPS or localhost for AudioWorklet support.

## Use the bindings

`npm run build` generates the JavaScript module, TypeScript declarations and WASM binary in `dist/`. Keep the JS and WASM files together. In a browser module, given a `File` from a file picker:

```js
import init, { Cartridge } from './dist/gb-player-wasm.js';

await init();
const game = new Cartridge(new Uint8Array(await file.arrayBuffer()), 48000);
try {
  console.log(game.title, game.songs);
  game.play(0);
  const pcm = new Float32Array(48000 * 2);
  game.render(pcm); // One second of interleaved stereo, not speaker playback
  const notes = game.takeNotes(); // Per frame, per channel: pitch, volume, trigger count
  console.log(notes);
} finally {
  game.free();
}
```

For continuous playback, see the [render worker](demo/engine.ts) and [AudioWorklet](demo/audio-worklet.ts). Channel snapshots are not a MIDI transcription.

## Tests

After building, run `npm test`. To include the optional Pokémon Red integration test, run `POKEMON_RED_ROM=/path/to/red.gb npm test`.

## License

[MIT](LICENSE). The underlying [GB Player engine](https://github.com/SeeLog/gb-player) is by SeeLog and retains its [MIT notice](LICENSE.gb-player).
