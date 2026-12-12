import {
  rate,
  type Command,
  type Control,
  type Event,
  type Progress,
} from "./protocol.js";
import { PianoRoll, noteName, color } from "./visualizer.js";

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const file = el<HTMLInputElement>("file"),
  search = el<HTMLInputElement>("search");
const tempo = el<HTMLInputElement>("tempo"),
  play = el<HTMLButtonElement>("play");
const roll = new PianoRoll(el<HTMLCanvasElement>("roll"));
const mixer = el("mixer"),
  list = el("songs");
let ctx: AudioContext, output: AudioWorkletNode, worker: Worker;
let songs: string[] = [],
  index = 0,
  session = 0,
  loading = 0;
let playing = false,
  ended = false,
  ready = false,
  intro = 0,
  period = 0;
interface Channel {
  mute: HTMLButtonElement;
  solo: HTMLButtonElement;
  level: HTMLElement;
  pitch: HTMLSpanElement;
}
let voices: Channel[] = [];
let silence: boolean[] = [];

function showError(message: string) {
  worker?.terminate();
  control(false);
  el("error").textContent = message;
  el("player").hidden = el("open").hidden = true;
  el("welcome").hidden = false;
  el("choose").textContent = "Choose file";
}

function control(active: boolean) {
  playing = active;
  play.setAttribute("aria-label", active ? "Pause" : "Play");
  play
    .querySelector("use")!
    .setAttribute("href", active ? "#pause-icon" : "#play-icon");
  output?.port.postMessage({ playing: active, session } satisfies Control);
}

function clock(time: number) {
  const tenths = Math.floor(time * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}

function updateTime(seconds: number) {
  const pos =
    period && seconds >= intro ? intro + ((seconds - intro) % period) : seconds;
  const total = intro + period;
  el("elapsed").textContent = clock(total ? Math.min(pos, total) : pos);
  el("progress").style.width = total
    ? `${Math.min(100, (pos / total) * 100)}%`
    : "0";
}

function send(data: Command) {
  worker.postMessage(data);
}

function channel(name: string, i: number) {
  const row = document.createElement("div");
  row.className = "channel";
  row.style.setProperty("--color", color(i));
  row.innerHTML = `<b></b><div class="meter"><div></div></div><span>—</span><button aria-pressed="false">Mute</button><button aria-pressed="false">Solo</button>`;
  row.querySelector("b")!.textContent = name;
  const [mute, solo] = row.querySelectorAll("button");
  for (const button of [mute, solo]) {
    button.setAttribute("aria-label", `${button.textContent} ${name}`);
    button.onclick = () => {
      const state = button.ariaPressed !== "true";
      button.ariaPressed = String(state);
      if (state) (button === mute ? solo : mute).ariaPressed = "false";
      mix();
    };
  }
  mixer.append(row);
  return {
    mute,
    solo,
    level: row.querySelector<HTMLElement>(".meter div")!,
    pitch: row.querySelector("span")!,
  };
}

function mix() {
  const soloing = voices.some((v) => v.solo.ariaPressed === "true");
  silence = voices.map(
    (v) =>
      v.mute.ariaPressed === "true" ||
      (soloing && v.solo.ariaPressed !== "true"),
  );
  send({ type: "mix", tempo: +tempo.value, muted: silence });
  voices.forEach((v, i) => {
    if (silence[i]) {
      v.level.style.transform = "scaleX(0)";
      v.pitch.textContent = "—";
    }
  });
}

function progress({ data }: MessageEvent<Progress>) {
  if (data.session !== session || !playing) return;
  const { notes, seconds } = data;
  updateTime(seconds);
  if (notes.length) {
    roll.add(notes, silence);
    voices.forEach((v, i) => {
      const j = notes.length - 3 * (voices.length - i);
      const level = silence[i] ? 0 : notes[j + 1];
      v.level.style.transform = `scaleX(${level / 15})`;
      v.pitch.textContent = level
        ? voices.length === 4 && i === 3
          ? "Hit"
          : noteName(notes[j])
        : "—";
    });
  }
  if (data.ended) {
    ended = true;
    control(false);
  }
}

let autoPlay = false;
function selectSong(next: number, start: boolean) {
  index = (next + songs.length) % songs.length;
  autoPlay = start;
  session++;
  control(false);
  ready = ended = false;
  play.disabled = true;
  intro = period = 0;
  updateTime(0);
  el("marker").hidden = true;
  el("timing").textContent = "Analyzing…";
  el("title").textContent = songs[index];
  list.querySelector("[aria-current]")?.removeAttribute("aria-current");
  const button = list.children[index];
  button.setAttribute("aria-current", "true");
  if (list.scrollHeight > list.clientHeight)
    button.scrollIntoView({ block: "nearest" });
  roll.reset(voices.length);
  for (const v of voices) {
    v.level.style.transform = "scaleX(0)";
    v.pitch.textContent = "—";
  }
  send({ type: "select", index, session });
  mix();
}

function receive({ data }: MessageEvent<Event>) {
  if (data.type === "error") return showError(data.message);
  if (data.type === "catalog") {
    songs = data.songs;
    el("game").textContent = data.title;
    el("welcome").hidden = true;
    el("player").hidden = el("open").hidden = false;
    search.value = "";
    search.placeholder = `Search ${songs.length} songs`;
    list.replaceChildren();
    songs.forEach((name, i) => {
      const b = document.createElement("button"),
        number = document.createElement("span");
      number.textContent = String(i + 1).padStart(2, "0");
      b.append(number, name);
      b.onclick = () => {
        void ctx.resume();
        selectSong(i, true);
      };
      list.append(b);
    });
    mixer.replaceChildren();
    voices = Array.from({ length: data.channels }, (_, i) =>
      channel(
        data.channels === 4
          ? ["Pulse 1", "Pulse 2", "Wave", "Noise"][i]
          : `Track ${i + 1}`,
        i,
      ),
    );
    selectSong(0, false);
  } else if (data.session === session) {
    intro = data.intro;
    period = data.loop;
    el("timing").textContent = period
      ? `Loop ${clock(intro)} – ${clock(intro + period)}`
      : intro
        ? `Duration ${clock(intro)}`
        : "Duration unknown";
    if (period) {
      el("marker").hidden = false;
      el("marker").style.left = `${(intro / (intro + period)) * 100}%`;
    }
    ready = true;
    play.disabled = false;
    if (autoPlay) control(true);
  }
}

async function audio() {
  ctx = new AudioContext({ sampleRate: rate });
  await ctx.audioWorklet.addModule("./audio-worklet.js");
  output = new AudioWorkletNode(ctx, "stereo-output", {
    numberOfInputs: 0,
    outputChannelCount: [2],
  });
  output.port.onmessage = progress;
  output.onprocessorerror = () =>
    showError("Audio output stopped. Reload this tab to retry.");
  output.connect(ctx.destination);
}
let setup: Promise<void> | undefined;
async function load(f: File) {
  const id = ++loading;
  worker?.terminate();
  session++;
  control(false);
  el("error").textContent = "";
  el("player").hidden = el("open").hidden = true;
  el("welcome").hidden = false;
  el("choose").textContent = "Loading…";
  try {
    if (f.size > 512 * 1024 * 1024)
      throw Error("Choose a file no larger than 512 MB.");
    setup ??= audio();
    const [rom] = await Promise.all([f.arrayBuffer(), setup]);
    if (id !== loading) return;
    worker = new Worker("./engine.js", { type: "module" });
    worker.onmessage = receive;
    worker.onerror = (e) =>
      showError(e.message || "Unable to load the music engine.");
    const { port1, port2 } = new MessageChannel();
    output.port.postMessage({ port: port1 } satisfies Control, [port1]);
    worker.postMessage({ type: "load", rom, port: port2 } satisfies Command, [
      rom,
      port2,
    ]);
  } catch (e) {
    if (id === loading) showError(String(e));
  }
}

el("choose").onclick = el("open").onclick = () => file.click();
file.onchange = () => {
  const f = file.files?.[0];
  if (f) void load(f);
  file.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add("over");
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove("over");
};
window.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("over");
  const f = e.dataTransfer?.files[0];
  if (f) void load(f);
};
search.oninput = () => {
  const q = search.value.trim().toLowerCase();
  songs.forEach((s, i) => {
    (list.children[i] as HTMLElement).hidden = !s.toLowerCase().includes(q);
  });
};
play.onclick = () => {
  if (!ready) return;
  void ctx.resume();
  if (ended) selectSong(index, true);
  else control(!playing);
};
el("prev").onclick = () => {
  void ctx.resume();
  selectSong(index - 1, true);
};
el("next").onclick = () => {
  void ctx.resume();
  selectSong(index + 1, true);
};
el("restart").onclick = () => {
  void ctx.resume();
  selectSong(index, true);
};
tempo.oninput = () => {
  el("speed").textContent = tempo.value + "%";
  mix();
};
el("reset").onclick = () => {
  for (const v of voices) v.mute.ariaPressed = v.solo.ariaPressed = "false";
  mix();
};
