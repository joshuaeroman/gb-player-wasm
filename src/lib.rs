use gb_music::{songdb::Names, PlayState, Player, SongLength};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Cartridge {
    player: Player,
    names: Names,
}

#[wasm_bindgen]
impl Cartridge {
    /// Decode ROM bytes in memory. Use the output device's sample rate.
    #[wasm_bindgen(constructor)]
    pub fn new(rom: Vec<u8>, sample_rate: u32) -> Result<Cartridge, JsError> {
        if !(8000..=192000).contains(&sample_rate) {
            return Err(JsError::new("Expected a sample rate of 8000–192000 Hz"));
        }
        let mut player = Player::new(rom, sample_rate)?;
        let driver = player
            .driver()
            .ok_or_else(|| JsError::new("Missing ROM driver"))?;
        let (names, _) = Names::new(driver, "en");
        // Align note frames to rendered audio, not the desktop piano roll preview.
        player.notes_ahead = false;
        Ok(Self { player, names })
    }

    #[wasm_bindgen(getter)]
    pub fn title(&self) -> String {
        self.names.game.clone()
    }

    /// Display names in play() index order.
    #[wasm_bindgen(getter)]
    pub fn songs(&self) -> Vec<String> {
        self.names.songs.clone()
    }

    #[wasm_bindgen(getter)]
    pub fn channels(&self) -> usize {
        self.player.channels().map_or(0, |c| c.count())
    }

    #[wasm_bindgen(getter, js_name = frameRate)]
    pub fn frame_rate(&self) -> f64 {
        gb_music::FRAME_RATE
    }

    /// Analyze offline in a worker. Returns [intro, loop] in engine frames,
    /// [duration, 0] for non-looping songs or an empty array if unknown.
    pub fn analyze(&self, index: usize) -> Result<Vec<u32>, JsError> {
        let p = &self.player;
        let song = p
            .songs()
            .get(index)
            .ok_or_else(|| JsError::new("Invalid song index"))?;
        let length = match song.length {
            Some(length) => length,
            None => gb_music::analyze(
                &p.rom().unwrap(),
                p.driver().unwrap(),
                song,
                gb_music::ANALYSIS_FRAMES,
            )?,
        };
        Ok(match length {
            SongLength::Loops { intro, period } => vec![intro, period],
            SongLength::Ends { at } => vec![at, 0],
            SongLength::Unknown => vec![],
        })
    }

    pub fn play(&mut self, index: usize) -> Result<(), JsError> {
        if index >= self.player.songs().len() {
            return Err(JsError::new("Invalid song index"));
        }
        self.player.play(index);
        self.check_state()
    }

    #[wasm_bindgen(js_name = setMuted)]
    pub fn set_muted(&mut self, channel: usize, muted: bool) -> Result<(), JsError> {
        if channel >= self.channels() {
            return Err(JsError::new("Invalid channel index"));
        }
        self.player.set_muted(channel, muted);
        Ok(())
    }

    /// Percent of original tempo, clamped by the engine to 50–200.
    #[wasm_bindgen(js_name = setTempo)]
    pub fn set_tempo(&mut self, percent: u32) {
        self.player.set_tempo(percent);
    }

    /// Fill interleaved left/right Float32 PCM. Reuse this buffer across calls.
    pub fn render(&mut self, output: &mut [f32]) -> Result<(), JsError> {
        if output.len() % 2 != 0 {
            return Err(JsError::new("Expected stereo pairs"));
        }
        self.player.render(output);
        self.check_state()
    }

    /// Drain per-frame, per-channel triples: MIDI pitch, volume (0–15), wrapping
    /// trigger count. Noise pitch is a clock value. Drain at least every 256
    /// frames; these are voice snapshots, not quantized sheet music.
    #[wasm_bindgen(js_name = takeNotes)]
    pub fn take_notes(&mut self) -> Vec<u8> {
        let frames = self.player.take_notes();
        let mut bytes = Vec::with_capacity(frames.len() * self.channels() * 3);
        for voice in frames.into_iter().flatten() {
            bytes.extend([voice.note, voice.volume, voice.triggers]);
        }
        bytes
    }
}

impl Cartridge {
    fn check_state(&self) -> Result<(), JsError> {
        match self.player.state() {
            PlayState::Failed(reason) => Err(JsError::new(&reason.to_string())),
            _ => Ok(()),
        }
    }
}
