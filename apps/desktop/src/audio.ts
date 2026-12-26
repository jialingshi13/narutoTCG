import { assetUrl } from "./assets";

export type BgmScene = "menu" | "deck" | "battle";
export type BuiltinBgmId = "menu" | "deck" | "battle" | "classic";
export type BgmChoice = BuiltinBgmId | "custom";

export type AudioSettings = {
  bgmVolume: number;
  sfxVolume: number;
  bgmMuted: boolean;
  sfxMuted: boolean;
  tracks: Record<BgmScene, BgmChoice>;
  customNames: Record<BgmScene, string>;
};

export type SfxName =
  | "click"
  | "hover"
  | "draw"
  | "summon"
  | "support"
  | "attack"
  | "damage"
  | "recover"
  | "error"
  | "win"
  | "lose";

export const BGM_SCENES: BgmScene[] = ["menu", "deck", "battle"];
export const BUILTIN_BGM: { id: BuiltinBgmId; file: string; titleKey: string }[] = [
  { id: "menu", file: "audio/menu.mp3", titleKey: "bgmTrackMenu" },
  { id: "deck", file: "audio/deck.mp3", titleKey: "bgmTrackDeck" },
  { id: "battle", file: "audio/battle.mp3", titleKey: "bgmTrackBattle" },
  { id: "classic", file: "audio/bgm.mp3", titleKey: "bgmTrackClassic" }
];

const STORAGE_KEY = "naruto-tcg-audio";
const DB_NAME = "naruto-tcg-bgm";
const DB_STORE = "custom";
const FADE_MS = 420;
const MAX_CUSTOM_BYTES = 25 * 1024 * 1024;
const AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|flac|webm)$/i;

const DEFAULT_TRACKS: Record<BgmScene, BgmChoice> = {
  menu: "menu",
  deck: "deck",
  battle: "battle"
};

export const DEFAULT_AUDIO: AudioSettings = {
  bgmVolume: 0.45,
  sfxVolume: 0.7,
  bgmMuted: false,
  sfxMuted: false,
  tracks: { ...DEFAULT_TRACKS },
  customNames: { menu: "", deck: "", battle: "" }
};

type Listener = (settings: AudioSettings) => void;
type CustomRecord = { scene: BgmScene; name: string; blob: Blob };

let settings: AudioSettings = loadAudioSettings();
const listeners = new Set<Listener>();
let bgm: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let unlocked = false;
let currentScene: BgmScene = "menu";
let previewScene: BgmScene | null = null;
let currentUrl = "";
let fading = false;
let refreshChain: Promise<void> = Promise.resolve();
const customUrls: Partial<Record<BgmScene, string>> = {};
let libraryReady: Promise<void> | null = null;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function isScene(value: unknown): value is BgmScene {
  return value === "menu" || value === "deck" || value === "battle";
}

function isChoice(value: unknown): value is BgmChoice {
  return value === "menu" || value === "deck" || value === "battle" || value === "classic" || value === "custom";
}

function parseTracks(raw: unknown): Record<BgmScene, BgmChoice> {
  const next = { ...DEFAULT_TRACKS };
  if (!raw || typeof raw !== "object") return next;
  const parsed = raw as Partial<Record<BgmScene, unknown>>;
  for (const scene of BGM_SCENES) {
    if (isChoice(parsed[scene])) next[scene] = parsed[scene];
  }
  return next;
}

function parseCustomNames(raw: unknown): Record<BgmScene, string> {
  const next = { menu: "", deck: "", battle: "" };
  if (!raw || typeof raw !== "object") return next;
  const parsed = raw as Partial<Record<BgmScene, unknown>>;
  for (const scene of BGM_SCENES) {
    if (typeof parsed[scene] === "string") next[scene] = parsed[scene];
  }
  return next;
}

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO, tracks: { ...DEFAULT_TRACKS }, customNames: { ...DEFAULT_AUDIO.customNames } };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      bgmVolume: clamp01(parsed.bgmVolume ?? DEFAULT_AUDIO.bgmVolume),
      sfxVolume: clamp01(parsed.sfxVolume ?? DEFAULT_AUDIO.sfxVolume),
      bgmMuted: Boolean(parsed.bgmMuted),
      sfxMuted: Boolean(parsed.sfxMuted),
      tracks: parseTracks(parsed.tracks),
      customNames: parseCustomNames(parsed.customNames)
    };
  } catch {
    return { ...DEFAULT_AUDIO, tracks: { ...DEFAULT_TRACKS }, customNames: { ...DEFAULT_AUDIO.customNames } };
  }
}

export function getAudioSettings(): AudioSettings {
  return settings;
}

export function saveAudioSettings(next: AudioSettings) {
  settings = {
    bgmVolume: clamp01(next.bgmVolume),
    sfxVolume: clamp01(next.sfxVolume),
    bgmMuted: next.bgmMuted,
    sfxMuted: next.sfxMuted,
    tracks: parseTracks(next.tracks),
    customNames: parseCustomNames(next.customNames)
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
  applyBgmVolume();
  void refreshBgm();
  for (const listener of listeners) listener(settings);
}

export function subscribeAudio(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener(settings);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: "scene" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readCustom(scene: BgmScene): Promise<CustomRecord | null> {
  const db = await openDb();
  try {
    const tx = db.transaction(DB_STORE, "readonly");
    const row = await idbReq(tx.objectStore(DB_STORE).get(scene));
    return (row as CustomRecord | undefined) ?? null;
  } finally {
    db.close();
  }
}

async function writeCustom(record: CustomRecord): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(DB_STORE, "readwrite");
    await idbReq(tx.objectStore(DB_STORE).put(record));
  } finally {
    db.close();
  }
}

async function removeCustom(scene: BgmScene): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(DB_STORE, "readwrite");
    await idbReq(tx.objectStore(DB_STORE).delete(scene));
  } finally {
    db.close();
  }
}

function revokeCustom(scene: BgmScene) {
  const url = customUrls[scene];
  if (url) URL.revokeObjectURL(url);
  delete customUrls[scene];
}

async function loadAllCustomTracks() {
  for (const scene of BGM_SCENES) {
    try {
      const row = await readCustom(scene);
      if (!row?.blob) continue;
      revokeCustom(scene);
      customUrls[scene] = URL.createObjectURL(row.blob);
      if (row.name) settings.customNames[scene] = row.name;
    } catch {
      /* IndexedDB may be unavailable */
    }
  }
  notify();
}

export function initBgmLibrary(): Promise<void> {
  if (!libraryReady) libraryReady = loadAllCustomTracks();
  return libraryReady;
}

export function hasCustomBgm(scene: BgmScene): boolean {
  return Boolean(customUrls[scene]);
}

export function defaultTrackFor(scene: BgmScene): BuiltinBgmId {
  return DEFAULT_TRACKS[scene] as BuiltinBgmId;
}

function builtinUrl(id: BuiltinBgmId): string {
  const item = BUILTIN_BGM.find((track) => track.id === id) ?? BUILTIN_BGM[0];
  return assetUrl(item.file);
}

export function resolveBgmUrl(scene: BgmScene): string {
  const choice = settings.tracks[scene];
  if (choice === "custom") return customUrls[scene] || builtinUrl(defaultTrackFor(scene));
  return builtinUrl(choice);
}

function activeScene(): BgmScene {
  return previewScene ?? currentScene;
}

function targetVolume(): number {
  return settings.bgmMuted ? 0 : settings.bgmVolume;
}

function ensureBgm(): HTMLAudioElement {
  if (!bgm) {
    bgm = new Audio();
    bgm.loop = true;
    bgm.preload = "auto";
    applyBgmVolume();
  }
  return bgm;
}

function applyBgmVolume() {
  if (!bgm || fading) return;
  bgm.volume = targetVolume();
}

function fadeVolume(el: HTMLAudioElement, from: number, to: number, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    const tick = () => {
      const t = ms <= 0 ? 1 : Math.min(1, (performance.now() - start) / ms);
      el.volume = from + (to - from) * t;
      if (t < 1) window.setTimeout(tick, 16);
      else resolve();
    };
    tick();
  });
}

async function playUrl(url: string) {
  const track = ensureBgm();
  if (currentUrl === url) {
    fading = false;
    applyBgmVolume();
    if (unlocked && track.paused) {
      try {
        await track.play();
      } catch {
        /* wait for the next gesture */
      }
    }
    return;
  }

  const nextVolume = targetVolume();
  fading = true;
  if (!track.paused && currentUrl && track.volume > 0.01) {
    await fadeVolume(track, track.volume, 0, FADE_MS);
  }
  track.pause();
  track.src = url;
  currentUrl = url;
  track.loop = true;
  try {
    track.currentTime = 0;
  } catch {
    /* ignore */
  }
  track.volume = 0;
  if (unlocked) {
    try {
      await track.play();
    } catch {
      /* wait for the next gesture */
    }
  }
  await fadeVolume(track, 0, nextVolume, FADE_MS);
  fading = false;
  applyBgmVolume();
}

function refreshBgm() {
  refreshChain = refreshChain.then(runRefresh, runRefresh);
  return refreshChain;
}

async function runRefresh() {
  await initBgmLibrary();
  await playUrl(resolveBgmUrl(activeScene()));
}

export function setBgmScene(scene: BgmScene) {
  if (!isScene(scene)) return;
  currentScene = scene;
  previewScene = null;
  void refreshBgm();
}

export function previewBgmScene(scene: BgmScene) {
  previewScene = scene;
  void refreshBgm();
}

export function stopBgmPreview() {
  if (!previewScene) return;
  previewScene = null;
  void refreshBgm();
}

export function getBgmPreviewScene(): BgmScene | null {
  return previewScene;
}

export async function setCustomBgm(scene: BgmScene, file: File): Promise<void> {
  if (!AUDIO_EXT.test(file.name) && !file.type.startsWith("audio/")) {
    throw new Error("unsupported");
  }
  if (file.size > MAX_CUSTOM_BYTES) throw new Error("too-large");
  await writeCustom({ scene, name: file.name, blob: file });
  revokeCustom(scene);
  customUrls[scene] = URL.createObjectURL(file);
  saveAudioSettings({
    ...settings,
    tracks: { ...settings.tracks, [scene]: "custom" },
    customNames: { ...settings.customNames, [scene]: file.name }
  });
}

export async function clearCustomBgm(scene: BgmScene): Promise<void> {
  try {
    await removeCustom(scene);
  } catch {
    /* ignore */
  }
  revokeCustom(scene);
  const nextChoice = settings.tracks[scene] === "custom" ? defaultTrackFor(scene) : settings.tracks[scene];
  saveAudioSettings({
    ...settings,
    tracks: { ...settings.tracks, [scene]: nextChoice },
    customNames: { ...settings.customNames, [scene]: "" }
  });
}

export function resetBgmScene(scene: BgmScene) {
  saveAudioSettings({
    ...settings,
    tracks: { ...settings.tracks, [scene]: defaultTrackFor(scene) }
  });
}

function audioContext(): AudioContext | null {
  const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

export async function unlockAudio() {
  unlocked = true;
  const context = audioContext();
  if (context && context.state === "suspended") {
    try {
      await context.resume();
    } catch {
      /* autoplay still blocked */
    }
  }
  await refreshBgm();
}

export function startBgm() {
  void unlockAudio();
}

function tone(
  context: AudioContext,
  frequency: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
  when = 0
) {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  const start = context.currentTime + when;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function noise(context: AudioContext, duration: number, gainValue: number, when = 0) {
  const length = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = context.createBufferSource();
  const gain = context.createGain();
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1400;
  src.buffer = buffer;
  const start = context.currentTime + when;
  gain.gain.setValueAtTime(gainValue, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  src.start(start);
}

export function playSfx(name: SfxName) {
  if (!unlocked || settings.sfxMuted || settings.sfxVolume <= 0) return;
  const context = audioContext();
  if (!context) return;
  if (context.state === "suspended") void context.resume();
  const vol = settings.sfxVolume;
  switch (name) {
    case "click":
      tone(context, 740, 0.06, "square", 0.05 * vol);
      break;
    case "hover":
      tone(context, 980, 0.035, "triangle", 0.025 * vol);
      break;
    case "draw":
      noise(context, 0.09, 0.08 * vol);
      tone(context, 520, 0.08, "triangle", 0.04 * vol);
      break;
    case "summon":
      tone(context, 330, 0.12, "sawtooth", 0.05 * vol);
      tone(context, 494, 0.16, "triangle", 0.05 * vol, 0.06);
      break;
    case "support":
      tone(context, 620, 0.1, "sine", 0.05 * vol);
      tone(context, 930, 0.14, "sine", 0.04 * vol, 0.05);
      break;
    case "attack":
      noise(context, 0.12, 0.1 * vol);
      tone(context, 180, 0.14, "square", 0.06 * vol);
      break;
    case "damage":
      tone(context, 140, 0.16, "sawtooth", 0.07 * vol);
      noise(context, 0.1, 0.07 * vol, 0.02);
      break;
    case "recover":
      tone(context, 392, 0.1, "sine", 0.05 * vol);
      tone(context, 523, 0.14, "sine", 0.05 * vol, 0.08);
      break;
    case "error":
      tone(context, 160, 0.12, "square", 0.05 * vol);
      break;
    case "win":
      tone(context, 523, 0.16, "triangle", 0.06 * vol);
      tone(context, 659, 0.16, "triangle", 0.06 * vol, 0.12);
      tone(context, 784, 0.28, "triangle", 0.07 * vol, 0.24);
      break;
    case "lose":
      tone(context, 392, 0.18, "triangle", 0.05 * vol);
      tone(context, 311, 0.22, "triangle", 0.05 * vol, 0.14);
      tone(context, 247, 0.3, "triangle", 0.05 * vol, 0.3);
      break;
  }
}

export function sfxForAction(type: string) {
  if (type === "summon" || type === "summonEx") playSfx("summon");
  else if (type === "setSupport" || type === "activateSupport" || type === "activateMain") playSfx("support");
  else if (type === "attack") playSfx("attack");
  else if (type === "recover") playSfx("recover");
  else if (type === "endTurn" || type === "passCutIn") playSfx("click");
  else playSfx("click");
}

export function sfxForLog(type: string, text = "") {
  if (type === "draw" || type === "setup" || (type === "phase" && /抽/.test(text))) playSfx("draw");
  else if (type === "summon") playSfx("summon");
  else if (type === "support" || type === "set") playSfx("support");
  else if (type === "attack") playSfx("attack");
  else if (type === "damage" || type === "ko") playSfx("damage");
  else if (type === "recover") playSfx("recover");
  else if (type === "illegal") playSfx("error");
  else if (type === "win") playSfx("win");
}
