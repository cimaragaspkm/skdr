import {
  Clapperboard,
  Download,
  FileAudio,
  FileText,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  SBM_DEMO_NAME,
  SBM_DEMO_PHONE,
  SBM_LINK,
  SOCIAL_MEDIA_PACK,
  TTS_SCRIPT_16_9,
  TTS_SCRIPT_9_16,
  buildDefaultTimeline,
  buildTimelineFromSrt,
  getActiveTimelineState,
  parseSrtText,
  type SrtCue,
  type TutorialRatio,
} from '../utils/sbmTutorialData';
import {
  createInitialCameraState,
  renderSbmTutorialFrame,
} from '../utils/sbmTutorialRenderer';
import { CopyButton } from './CopyButton';

interface SbmTutorialStudioProps {
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

function formatTimeSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function SbmTutorialStudio({ onNotify }: SbmTutorialStudioProps) {
  const [ratio, setRatio] = useState<TutorialRatio>('9:16');
  const [studioTab, setStudioTab] = useState<'tts' | 'sosmed' | 'youtube'>('tts');

  // Uploaded audio (MP3/WAV) & SRT (TurboScribe)
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState('');
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [srtCues, setSrtCues] = useState<SrtCue[]>([]);
  const [srtFileName, setSrtFileName] = useState('');

  // Player state
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const camStateRef = useRef(createInitialCameraState('9:16'));
  const playStartRef = useRef<number>(0);
  const timeRef = useRef<number>(0);
  const playingRef = useRef<boolean>(false);
  const recordingRef = useRef<boolean>(false);

  const canvasW = ratio === '9:16' ? 1080 : 1920;
  const canvasH = ratio === '9:16' ? 1920 : 1080;

  const totalDuration = useMemo(() => {
    if (audioDuration > 1) {
      return ratio === '9:16' ? Math.min(90, audioDuration) : audioDuration;
    }
    if (srtCues.length > 0) {
      const srtEnd = srtCues[srtCues.length - 1].endSec + 1.5;
      return ratio === '9:16' ? Math.min(90, srtEnd) : srtEnd;
    }
    return ratio === '9:16' ? 82 : 125;
  }, [audioDuration, srtCues, ratio]);

  const timeline = useMemo(
    () =>
      srtCues.length > 0
        ? buildTimelineFromSrt(srtCues, totalDuration)
        : buildDefaultTimeline(totalDuration),
    [srtCues, totalDuration],
  );

  // Reset camera when ratio switches
  useEffect(() => {
    camStateRef.current = createInitialCameraState(ratio);
  }, [ratio]);

  // Clean up object URL on unmount/replace
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Keep refs in sync
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  // Main Canvas Animation Loop
  useEffect(() => {
    let rafId = 0;

    function tick(now: number) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (playingRef.current) {
        if (audioRef.current && audioUrl && !audioRef.current.paused) {
          timeRef.current = audioRef.current.currentTime;
        } else {
          timeRef.current = Math.max(0, (now - playStartRef.current) / 1000);
        }

        if (timeRef.current >= totalDuration) {
          timeRef.current = totalDuration;
          setCurrentTime(totalDuration);
          setPlaying(false);
          playingRef.current = false;
          if (audioRef.current) audioRef.current.pause();
          if (recordingRef.current && recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        } else {
          setCurrentTime(timeRef.current);
          if (recordingRef.current) {
            setRecordProgress(Math.min(100, Math.round((timeRef.current / totalDuration) * 100)));
          }
        }
      }

      if (canvas && ctx) {
        const state = getActiveTimelineState(timeRef.current, timeline, srtCues);
        renderSbmTutorialFrame({
          ctx,
          width: canvasW,
          height: canvasH,
          ratio,
          scene: state.scene,
          sceneProgress: state.sceneProgress,
          globalTime: timeRef.current,
          totalDuration,
          caption: state.activeCaption,
          camState: camStateRef.current,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [canvasW, canvasH, ratio, timeline, srtCues, totalDuration, audioUrl]);

  function handleUploadAudio(file: File | undefined) {
    if (!file) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const nextUrl = URL.createObjectURL(file);
    setAudioUrl(nextUrl);
    setAudioFileName(file.name);
    setPlaying(false);
    timeRef.current = 0;
    setCurrentTime(0);

    const probe = new Audio(nextUrl);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDuration(probe.duration);
        const warning =
          ratio === '9:16' && probe.duration > 90
            ? ' (Perhatian: durasi > 90 detik, video 9:16 akan dibatasi maksimal 90 detik).'
            : '';
        onNotify(`Audio "${file.name}" dimuat (${formatTimeSec(probe.duration)})${warning}`, 'ok');
      }
    });
  }

  async function handleUploadSrt(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const cues = parseSrtText(text);
      if (cues.length === 0) {
        onNotify('File SRT tidak terbaca atau kosong. Pastikan format ekspor dari TurboScribe (.srt).', 'err');
        return;
      }
      setSrtCues(cues);
      setSrtFileName(file.name);
      onNotify(`SRT "${file.name}" berhasil disinkronkan (${cues.length} baris subtitle).`, 'ok');
    } catch {
      onNotify('Gagal membaca file SRT.', 'err');
    }
  }

  function handleSeek(nextSec: number) {
    const clamped = Math.max(0, Math.min(totalDuration, nextSec));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    playStartRef.current = performance.now() - clamped * 1000;
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = Math.min(clamped, audioDuration || clamped);
    }
  }

  async function togglePlay() {
    if (playing) {
      setPlaying(false);
      if (audioRef.current) audioRef.current.pause();
      return;
    }
    if (timeRef.current >= totalDuration - 0.1) {
      handleSeek(0);
    }
    playStartRef.current = performance.now() - timeRef.current * 1000;
    setPlaying(true);
    if (audioRef.current && audioUrl) {
      try {
        audioRef.current.muted = muted;
        audioRef.current.currentTime = timeRef.current;
        await audioRef.current.play();
      } catch {
        // Fallback silently to visual preview if browser blocks autoplay
      }
    }
  }

  function handleRestart() {
    handleSeek(0);
    if (audioRef.current) audioRef.current.pause();
    setPlaying(false);
  }

  function stopRecordingEarly() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setPlaying(false);
    if (audioRef.current) audioRef.current.pause();
  }

  async function handleRecordAndDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof MediaRecorder === 'undefined') {
      onNotify('Browser Anda belum mendukung perekaman video langsung. Coba gunakan Chrome atau Edge terbaru.', 'err');
      return;
    }

    try {
      handleSeek(0);
      setRecordProgress(0);
      setRecording(true);

      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      // Hubungkan audio MP3 jika sudah diunggah agar suara ikut terekam dalam file video
      if (audioRef.current && audioUrl) {
        if (!audioCtxRef.current) {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (!mediaSourceRef.current) {
          mediaSourceRef.current = ctx.createMediaElementSource(audioRef.current);
          mediaDestRef.current = ctx.createMediaStreamDestination();
          mediaSourceRef.current.connect(mediaDestRef.current);
          mediaSourceRef.current.connect(ctx.destination);
        }
        if (mediaDestRef.current) {
          tracks.push(...mediaDestRef.current.stream.getAudioTracks());
        }
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: ratio === '9:16' ? 4500000 : 6000000,
      });
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `Tutorial_SBM_PKM_Cimaragas_${ratio.replace(':', 'x')}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
        setRecording(false);
        setRecordProgress(0);
        setPlaying(false);
        onNotify(
          `Video tutorial ${ratio} berhasil direkam & diunduh! (${audioUrl ? 'lengkap dengan audio voice-over' : 'tanpa audio'})`,
          'ok',
        );
      };

      recorder.start(250);
      playStartRef.current = performance.now();
      setPlaying(true);
      if (audioRef.current && audioUrl) {
        audioRef.current.muted = false;
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
      }
      onNotify('Sedang merekam video dari awal sampai selesai... Mohon biarkan tab ini tetap terbuka.', 'info');
    } catch (err) {
      setRecording(false);
      setPlaying(false);
      const msg = err instanceof Error ? err.message : 'Gagal memulai perekaman video.';
      onNotify(msg, 'err');
    }
  }

  const activeState = getActiveTimelineState(currentTime, timeline, srtCues);
  const words9 = TTS_SCRIPT_9_16.trim().split(/\s+/).length;
  const words16 = TTS_SCRIPT_16_9.trim().split(/\s+/).length;

  return (
    <div className="space-y-5">
      {/* Hidden audio element for synced playback & MediaRecorder */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="auto"
          muted={muted}
          crossOrigin="anonymous"
        />
      )}

      {/* Kontrol Utama Studio */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Film className="w-4 h-4 text-[#0f4c5c]" />
              <span>Studio Video Tutorial SBM — Siap Status WA, TV &amp; YouTube</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Otomatis menampilkan zoom dinamis, penanda sudut siku bercahaya (bukan bulat), ketik nama{' '}
              <strong>{SBM_DEMO_NAME}</strong> &amp; No. HP <strong>{SBM_DEMO_PHONE}</strong>, serta tautan{' '}
              <strong>{SBM_LINK}</strong>.
            </p>
          </div>

          <div className="inline-flex bg-slate-100 p-1 rounded-md shrink-0 w-fit">
            <button
              type="button"
              disabled={recording}
              onClick={() => {
                setRatio('9:16');
                handleRestart();
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                ratio === '9:16'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              9:16 Status WA / Shorts (≤90 dtk)
            </button>
            <button
              type="button"
              disabled={recording}
              onClick={() => {
                setRatio('16:9');
                handleRestart();
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                ratio === '16:9'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              16:9 TV Ruang Tunggu / YouTube
            </button>
          </div>
        </div>

        {/* Upload MP3 & SRT TurboScribe */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-dashed border-[#cbdce1] bg-[#eef5f7]/50 hover:bg-[#eef5f7] cursor-pointer transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileAudio className="w-5 h-5 text-[#0f4c5c] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 truncate">
                  {audioFileName || '1. Upload Audio Voice Over (MP3 / WAV)'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {audioDuration > 0
                    ? `Durasi terbaca: ${formatTimeSec(audioDuration)}${ratio === '9:16' && audioDuration > 90 ? ' · dipotong 90 dtk' : ''}`
                    : 'Buat suara TTS dari naskah di bawah, lalu unggah ke sini.'}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded text-slate-700 shrink-0">
              <Upload className="w-3 h-3" />
              Pilih
            </span>
            <input
              type="file"
              accept="audio/*"
              className="sr-only"
              onChange={(e) => handleUploadAudio(e.target.files?.[0])}
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-dashed border-[#cbdce1] bg-[#eef5f7]/50 hover:bg-[#eef5f7] cursor-pointer transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-5 h-5 text-[#0f4c5c] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 truncate">
                  {srtFileName || '2. Upload Subtitle SRT (dari TurboScribe)'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {srtCues.length > 0
                    ? `${srtCues.length} cue tersinkron otomatis ke adegan & subtitle!`
                    : 'Adegan zoom & penanda otomatis mengikuti waktu narasi SRT.'}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded text-slate-700 shrink-0">
              <Upload className="w-3 h-3" />
              Pilih
            </span>
            <input
              type="file"
              accept=".srt,text/plain"
              className="sr-only"
              onChange={(e) => void handleUploadSrt(e.target.files?.[0])}
            />
          </label>
        </div>
      </section>

      {/* Preview Canvas + Controls */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-[#06222a] rounded-xl p-4 flex flex-col items-center gap-3">
          <div className="w-full flex items-center justify-between text-[11px] text-[#cde4ea]">
            <span className="font-semibold">
              Adegan: <strong className="text-white">{activeState.activeLabel}</strong>
            </span>
            <span className="font-mono tabular-nums">
              {formatTimeSec(currentTime)} / {formatTimeSec(totalDuration)} · {canvasW}×{canvasH}
            </span>
          </div>

          <div
            className={`relative rounded-lg overflow-hidden shadow-2xl border border-white/15 bg-black flex items-center justify-center ${
              ratio === '9:16' ? 'w-full max-w-[330px] aspect-[9/16]' : 'w-full aspect-video'
            }`}
          >
            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              className="w-full h-full block"
            />
          </div>

          {/* Scrubber */}
          <div className="w-full space-y-2">
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDuration)}
              step={0.1}
              value={currentTime}
              disabled={recording}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="w-full accent-[#34d399]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={recording}
                  onClick={() => void togglePlay()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#34d399] text-[#05222a] rounded-md hover:bg-[#6ee7b7] disabled:opacity-50"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Jeda' : 'Putar Pratinjau'}</span>
                </button>
                <button
                  type="button"
                  disabled={recording}
                  onClick={handleRestart}
                  className="p-2 text-white/85 bg-white/10 hover:bg-white/20 rounded-md disabled:opacity-50"
                  title="Ulang dari awal"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                {audioUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setMuted((m) => !m);
                      if (audioRef.current) audioRef.current.muted = !muted;
                    }}
                    className="p-2 text-white/85 bg-white/10 hover:bg-white/20 rounded-md"
                    title={muted ? 'Nyalakan suara' : 'Bisukan'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>

              {recording ? (
                <button
                  type="button"
                  onClick={stopRecordingEarly}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#b91c1c] text-white rounded-md hover:bg-[#991b1b]"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Merekam {recordProgress}% · Hentikan</span>
                  <Square className="w-3 h-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRecordAndDownload()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white text-[#0f4c5c] rounded-md hover:bg-[#eef5f7]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Rekam &amp; Unduh Video (.webm)</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Panel Kanan: Timeline + Info Sinkronisasi */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Urutan Adegan Otomatis</h3>
            <span className="text-[11px] font-mono text-slate-500">
              {srtCues.length > 0 ? 'Sinkron SRT' : 'Durasi Default'}
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Klik salah satu baris untuk melompat langsung ke adegan tersebut. Saat file SRT diunggah,
            waktu setiap adegan otomatis mengikuti suara narasi Anda.
          </p>
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-[400px] overflow-y-auto text-xs">
            {timeline.map((seg, idx) => {
              const isActive = currentTime >= seg.startSec && currentTime < seg.endSec;
              return (
                <li key={`${seg.scene}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleSeek(seg.startSec)}
                    className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2 transition-colors ${
                      isActive ? 'bg-[#eef5f7] text-[#0f4c5c]' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{seg.label}</div>
                      {seg.caption && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {seg.caption}
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-[11px] shrink-0 tabular-nums text-slate-500">
                      {formatTimeSec(seg.startSec)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 text-[11px] text-slate-600 leading-relaxed">
            <strong>Tips hasil terbaik:</strong> Putar unduhan <code>.webm</code> langsung di TV ruang tunggu,
            WA Status, atau YouTube. Bila aplikasi editor (mis. CapCut) meminta <code>.mp4</code>,
            cukup ubah formatnya 1 klik di konverter online atau langsung unggah ke YouTube/TikTok (sudah mendukung WebM!).
          </div>
        </div>
      </section>

      {/* Paket Teks Siap Tempel: Naskah TTS, Caption Sosmed, YouTube (Shorts & Full) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-slate-100 p-1 rounded-md">
            <button
              type="button"
              onClick={() => setStudioTab('tts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded ${
                studioTab === 'tts' ? 'bg-white text-[#0f4c5c] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Naskah TTS (AI Studio)</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('sosmed')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded ${
                studioTab === 'sosmed' ? 'bg-white text-[#0f4c5c] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Caption WA / IG / FB / TikTok</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('youtube')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded ${
                studioTab === 'youtube' ? 'bg-white text-[#0f4c5c] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Youtube className="w-3.5 h-3.5" />
              <span>YouTube (Shorts &amp; Full)</span>
            </button>
          </div>
        </div>

        {studioTab === 'tts' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <CopyCard
              title="Naskah TTS 9:16 — Status WA / Reels / TikTok / Shorts"
              meta={`${words9} kata · ± 75–85 detik (pasti ≤ 90 detik)`}
              content={TTS_SCRIPT_9_16}
            />
            <CopyCard
              title="Naskah TTS 16:9 — TV Ruang Tunggu & YouTube Full"
              meta={`${words16} kata · ± 2 menit (lengkap & tenang)`}
              content={TTS_SCRIPT_16_9}
            />
          </div>
        )}

        {studioTab === 'sosmed' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <CopyCard title="Status WhatsApp" meta="Singkat + link resmi" content={SOCIAL_MEDIA_PACK.whatsappStatus} />
            <CopyCard title="Instagram (Reels / Feed)" meta="Caption + tagar + link" content={SOCIAL_MEDIA_PACK.instagram} />
            <CopyCard title="Facebook" meta="Ramah warga & grup desa" content={SOCIAL_MEDIA_PACK.facebook} />
            <CopyCard title="TikTok" meta="Padat + tagar lokal Ciamis" content={SOCIAL_MEDIA_PACK.tiktok} />
          </div>
        )}

        {studioTab === 'youtube' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
              <div className="text-xs font-bold text-[#0f4c5c] uppercase tracking-wide">
                1. YouTube Shorts (9:16 · ≤ 90 detik)
              </div>
              <CopyCard title="Judul YouTube Shorts" content={SOCIAL_MEDIA_PACK.ytShortTitle} rows={2} />
              <CopyCard title="Deskripsi & Tagar Shorts" content={SOCIAL_MEDIA_PACK.ytShortDescription} rows={7} />
              <CopyCard title="Tags (Kata Kunci YouTube Studio)" content={SOCIAL_MEDIA_PACK.ytShortTags} rows={3} />
            </div>
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
              <div className="text-xs font-bold text-[#0f4c5c] uppercase tracking-wide">
                2. YouTube Full (16:9 · TV &amp; Edukasi)
              </div>
              <CopyCard title="Judul YouTube Full 16:9" content={SOCIAL_MEDIA_PACK.ytFullTitle} rows={2} />
              <CopyCard title="Deskripsi, Chapters & Tagar Full" content={SOCIAL_MEDIA_PACK.ytFullDescription} rows={9} />
              <CopyCard title="Tags (Kata Kunci YouTube Studio)" content={SOCIAL_MEDIA_PACK.ytFullTags} rows={3} />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function CopyCard({
  title,
  meta,
  content,
  rows = 8,
}: {
  title: string;
  meta?: string;
  content: string;
  rows?: number;
}) {
  return (
    <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-900">{title}</div>
          {meta && <div className="text-[11px] text-slate-500">{meta}</div>}
        </div>
        <CopyButton text={content} label="Salin" />
      </div>
      <textarea
        readOnly
        rows={rows}
        value={content}
        className="w-full p-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md resize-y leading-relaxed"
      />
    </div>
  );
}
