import { useEffect, useState } from "react";
import {
  BGM_SCENES,
  BUILTIN_BGM,
  clearCustomBgm,
  defaultTrackFor,
  getAudioSettings,
  getBgmPreviewScene,
  hasCustomBgm,
  playSfx,
  previewBgmScene,
  resetBgmScene,
  saveAudioSettings,
  setCustomBgm,
  stopBgmPreview,
  subscribeAudio,
  unlockAudio,
  type AudioSettings,
  type BgmChoice,
  type BgmScene
} from "./audio";
import { t, useLocale } from "./i18n";

const SCENE_KEYS: Record<BgmScene, string> = {
  menu: "bgmSceneMenu",
  deck: "bgmSceneDeck",
  battle: "bgmSceneBattle"
};

export function AudioPanel() {
  const { locale } = useLocale();
  const [audio, setAudio] = useState<AudioSettings>(() => getAudioSettings());
  const [preview, setPreview] = useState<BgmScene | null>(() => getBgmPreviewScene());
  const [error, setError] = useState("");

  useEffect(() => subscribeAudio(setAudio), []);
  useEffect(() => () => stopBgmPreview(), []);

  function update(next: AudioSettings) {
    saveAudioSettings(next);
    setAudio(next);
    void unlockAudio();
  }

  async function upload(scene: BgmScene, file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      await setCustomBgm(scene, file);
      setAudio(getAudioSettings());
      previewBgmScene(scene);
      setPreview(scene);
      void unlockAudio();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(code === "too-large" ? t(locale, "bgmTooLarge") : t(locale, "bgmUploadFail"));
    }
  }

  return (
    <div className="audioPanel">
      <h3>{t(locale, "audioTitle")}</h3>
      <label className="audioRow">
        <span>{t(locale, "bgmVolume")}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(audio.bgmVolume * 100)}
          onChange={(e) => update({ ...audio, bgmVolume: Number(e.target.value) / 100, bgmMuted: false })}
        />
        <em>{Math.round(audio.bgmVolume * 100)}</em>
      </label>
      <label className="audioRow">
        <span>{t(locale, "sfxVolume")}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(audio.sfxVolume * 100)}
          onChange={(e) => update({ ...audio, sfxVolume: Number(e.target.value) / 100, sfxMuted: false })}
          onMouseUp={() => playSfx("click")}
        />
        <em>{Math.round(audio.sfxVolume * 100)}</em>
      </label>
      <div className="audioToggles">
        <button
          className={audio.bgmMuted ? undefined : "primary"}
          onClick={() => update({ ...audio, bgmMuted: !audio.bgmMuted })}
        >
          {audio.bgmMuted ? t(locale, "unmuteBgm") : t(locale, "muteBgm")}
        </button>
        <button
          className={audio.sfxMuted ? undefined : "primary"}
          onClick={() => {
            const next = { ...audio, sfxMuted: !audio.sfxMuted };
            update(next);
            if (!next.sfxMuted) playSfx("click");
          }}
        >
          {audio.sfxMuted ? t(locale, "unmuteSfx") : t(locale, "muteSfx")}
        </button>
        <button
          onClick={() => {
            void unlockAudio();
            playSfx("summon");
          }}
        >
          {t(locale, "previewSfx")}
        </button>
      </div>

      <h3>{t(locale, "bgmAssignTitle")}</h3>
      <p className="audioHint">{t(locale, "bgmAssignHint")}</p>
      {BGM_SCENES.map((scene) => {
        const customReady = hasCustomBgm(scene);
        const choice = audio.tracks[scene];
        return (
          <div className="bgmAssign" key={scene}>
            <strong>{t(locale, SCENE_KEYS[scene])}</strong>
            <select
              value={choice === "custom" && !customReady ? defaultTrackFor(scene) : choice}
              onChange={(e) => {
                const next = e.target.value as BgmChoice;
                if (next === "custom" && !customReady) return;
                update({ ...audio, tracks: { ...audio.tracks, [scene]: next } });
                previewBgmScene(scene);
                setPreview(scene);
              }}
            >
              {BUILTIN_BGM.map((track) => (
                <option key={track.id} value={track.id}>{t(locale, track.titleKey)}</option>
              ))}
              {customReady && (
                <option value="custom">
                  {t(locale, "bgmTrackCustom", { name: audio.customNames[scene] || t(locale, "bgmCustomFallback") })}
                </option>
              )}
            </select>
            <label className="bgmUpload">
              {t(locale, "bgmUpload")}
              <input
                type="file"
                accept="audio/*,.mp3,.ogg,.wav,.m4a,.aac,.flac,.webm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void upload(scene, file);
                }}
              />
            </label>
            <button
              onClick={() => {
                if (preview === scene) {
                  stopBgmPreview();
                  setPreview(null);
                  return;
                }
                previewBgmScene(scene);
                setPreview(scene);
                void unlockAudio();
              }}
            >
              {preview === scene ? t(locale, "bgmStopPreview") : t(locale, "bgmPreview")}
            </button>
            <button
              onClick={() => {
                resetBgmScene(scene);
                setAudio(getAudioSettings());
                previewBgmScene(scene);
                setPreview(scene);
              }}
            >
              {t(locale, "bgmReset")}
            </button>
            {customReady && (
              <button
                onClick={() => {
                  void clearCustomBgm(scene).then(() => {
                    setAudio(getAudioSettings());
                    previewBgmScene(scene);
                    setPreview(scene);
                  });
                }}
              >
                {t(locale, "bgmClearCustom")}
              </button>
            )}
          </div>
        );
      })}
      {error && <p className="audioError">{error}</p>}
    </div>
  );
}
