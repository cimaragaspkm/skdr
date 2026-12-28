import {
  AlertCircle,
  AlertTriangle,
  Clapperboard,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TTS_STYLE_PRESETS,
  TTS_VOICE_OPTIONS,
  downloadBlobFile,
  generateAiNarration,
  generateAiTtsAudio,
  type TtsVoiceName,
} from '../services/aiService';
import type { SkdrCaseRecord, UnitProfile, W2ReportDoc } from '../types';
import {
  buildSafeBulletinDataset,
  downloadTextFile,
  estimateTtsDurationSeconds,
  formatDurationMmSs,
  generateClaudeVideoPrompt,
  generateTtsNarration,
  scanTextForPotentialPii,
  type NarrationTone,
  type VideoAspectRatio,
} from '../utils/videoBulletin';
import { getEpiWeekFromDmy, getEpiWeekFromYearWeek } from '../utils/w2Report';
import { CopyButton } from './CopyButton';
import { WeeklyAiAnalysisCard } from './WeeklyAiAnalysisCard';

interface VideoBulletinViewProps {
  cases: SkdrCaseRecord[];
  w2Reports: W2ReportDoc[];
  profile: UnitProfile;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function VideoBulletinView({
  cases,
  w2Reports,
  profile,
  onNotify,
}: VideoBulletinViewProps) {
  const weekOptions = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getEpiWeekFromYearWeek>>();
    for (const c of cases) {
      const wk = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
      map.set(wk.key, wk);
    }
    for (const r of w2Reports) {
      const wk = getEpiWeekFromYearWeek(r.tahun, r.minggu);
      map.set(wk.key, wk);
    }
    return Array.from(map.values()).sort((a, b) => b.startIso.localeCompare(a.startIso));
  }, [cases, w2Reports]);

  const [targetWeekKey, setTargetWeekKey] = useState<string>(() => weekOptions[0]?.key || 'ALL');
  const [tone, setTone] = useState<NarrationTone>('edukatif');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('9:16');
  const [fps, setFps] = useState<30 | 60>(30);
  const [includeW2Visits, setIncludeW2Visits] = useState(true);
  const [includeDesaAggregate, setIncludeDesaAggregate] = useState(false);
  const [subTab, setSubTab] = useState<'narasi' | 'prompt' | 'pratinjau'>('narasi');

  useEffect(() => {
    if (targetWeekKey !== 'ALL' && !weekOptions.some((w) => w.key === targetWeekKey)) {
      setTargetWeekKey(weekOptions[0]?.key || 'ALL');
    }
  }, [weekOptions, targetWeekKey]);

  const options = useMemo(
    () => ({
      targetWeekKey,
      includeDesaAggregate,
      includeW2Visits,
      tone,
      aspectRatio,
      fps,
    }),
    [targetWeekKey, includeDesaAggregate, includeW2Visits, tone, aspectRatio, fps],
  );

  const dataset = useMemo(
    () => buildSafeBulletinDataset(cases, w2Reports, profile, options),
    [cases, w2Reports, profile, options],
  );

  const autoNarration = useMemo(
    () => generateTtsNarration(dataset, tone),
    [dataset, tone],
  );

  const [narrationText, setNarrationText] = useState(autoNarration);
  const [isCustomEdited, setIsCustomEdited] = useState(false);

  // AI Narration states
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiNarrationLoading, setAiNarrationLoading] = useState<'generate' | 'polish' | null>(null);
  const [aiNarrationError, setAiNarrationError] = useState('');

  // AI TTS Audio states
  const [ttsVoice, setTtsVoice] = useState<TtsVoiceName>('Kore');
  const [ttsStyleId, setTtsStyleId] = useState<string>('edukatif');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState('');
  const [ttsAudioBlob, setTtsAudioBlob] = useState<Blob | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string>('');

  useEffect(() => {
    if (!isCustomEdited) {
      setNarrationText(autoNarration);
    }
  }, [autoNarration, isCustomEdited]);

  useEffect(() => {
    return () => {
      if (ttsAudioUrl) {
        URL.revokeObjectURL(ttsAudioUrl);
      }
    };
  }, [ttsAudioUrl]);

  const claudePrompt = useMemo(
    () => generateClaudeVideoPrompt(dataset, narrationText, options),
    [dataset, narrationText, options],
  );

  const wordCount = useMemo(
    () => narrationText.trim().split(/\s+/).filter(Boolean).length,
    [narrationText],
  );
  const estSeconds = useMemo(
    () => estimateTtsDurationSeconds(narrationText),
    [narrationText],
  );
  const piiWarnings = useMemo(
    () => scanTextForPotentialPii(narrationText),
    [narrationText],
  );

  function handleResetNarration() {
    setIsCustomEdited(false);
    setNarrationText(autoNarration);
    setAiNarrationError('');
    onNotify('Narasi dikembalikan ke teks otomatis aman publik.', 'ok');
  }

  async function handleAiNarration(mode: 'generate' | 'polish') {
    if (piiWarnings.length > 0 && mode === 'polish') {
      setAiNarrationError('Hapus pola mirip data pribadi pada narasi sebelum memproses dengan AI.');
      return;
    }
    setAiNarrationError('');
    setAiNarrationLoading(mode);
    try {
      const nextText = await generateAiNarration({
        dataset,
        tone,
        mode,
        currentDraft: mode === 'polish' ? narrationText : undefined,
        instruction: aiInstruction.trim() || undefined,
      });
      setNarrationText(nextText);
      setIsCustomEdited(true);
      onNotify(
        mode === 'polish'
          ? 'Draf narasi berhasil dipoles ulang dengan AI.'
          : 'Narasi baru siap pakai berhasil dibuat oleh AI.',
        'ok',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat narasi AI.';
      setAiNarrationError(msg);
      onNotify(msg, 'err');
    } finally {
      setAiNarrationLoading(null);
    }
  }

  async function handleGenerateTts() {
    if (!narrationText.trim()) {
      setTtsError('Naskah narasi masih kosong.');
      return;
    }
    if (piiWarnings.length > 0) {
      setTtsError('Hapus pola mirip data pribadi sebelum membuat audio TTS.');
      return;
    }
    setTtsError('');
    setTtsLoading(true);
    try {
      const preset = TTS_STYLE_PRESETS.find((s) => s.id === ttsStyleId) || TTS_STYLE_PRESETS[0];
      const { blob } = await generateAiTtsAudio({
        text: narrationText,
        voice: ttsVoice,
        style: preset.prompt,
      });
      if (ttsAudioUrl) {
        URL.revokeObjectURL(ttsAudioUrl);
      }
      const nextUrl = URL.createObjectURL(blob);
      setTtsAudioBlob(blob);
      setTtsAudioUrl(nextUrl);
      onNotify('Audio suara TTS (.wav) berhasil dibuat dan siap diputar atau diunduh.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat audio suara AI.';
      setTtsError(msg);
      onNotify(msg, 'err');
    } finally {
      setTtsLoading(false);
    }
  }

  function handleDownloadTtsAudio() {
    if (!ttsAudioBlob) return;
    const slug = (targetWeekKey === 'ALL' ? 'semua-minggu' : targetWeekKey).toLowerCase();
    downloadBlobFile(`suara-buletin-${slug}.wav`, ttsAudioBlob);
    onNotify('File audio suara (.wav) berhasil diunduh.', 'ok');
  }

  function handleDownloadNarration() {
    const slug = (targetWeekKey === 'ALL' ? 'semua-minggu' : targetWeekKey).toLowerCase();
    downloadTextFile(`narasi-tts-buletin-${slug}.txt`, narrationText);
    onNotify('File narasi TTS (.txt) berhasil diunduh.', 'ok');
  }

  function handleDownloadJson() {
    const slug = (targetWeekKey === 'ALL' ? 'semua-minggu' : targetWeekKey).toLowerCase();
    const safeJson = JSON.stringify(
      {
        unit: dataset.unitNama,
        periode: dataset.periodeSingkat,
        total_kasus_dipantau: dataset.totalKasusSkdr,
        total_kunjungan_w2_x: dataset.totalKunjunganW2X,
        proporsi_persen: dataset.proporsiKasusPersen,
        perbandingan_minggu_lalu: dataset.perubahanVsMingguLalu,
        distribusi_penyakit: dataset.distribusiPenyakit,
        tren_mingguan: dataset.trenMingguan,
        ...(dataset.sebaranWilayah.length > 0 ? { sebaran_wilayah_agregat: dataset.sebaranWilayah } : {}),
        pesan_pencegahan: dataset.pesanPencegahan,
        catatan_privasi: dataset.pernyataanPrivasi,
      },
      null,
      2,
    );
    downloadTextFile(`data-agregat-buletin-${slug}.json`, safeJson, 'application/json;charset=utf-8');
    onNotify('File data agregat aman publik (.json) berhasil diunduh.', 'ok');
  }

  const hasData = dataset.totalKasusSkdr > 0 || (dataset.totalKunjunganW2X || 0) > 0;

  return (
    <div className="space-y-5">
      {/* Alur kerja ringkas */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#15803d]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Mode Aman Publik: nama pasien, NIK, No. eRM, nomor HP, dan alamat rumah otomatis
              tidak pernah disertakan.
            </span>
          </div>
          <span className="text-[11px] text-slate-500 tabular-nums">
            1. Buat Narasi AI → 2. Buat Audio (.wav) atau salin ke TTS → 3. TurboScribe (.srt) → 4. Prompt claude.ai
          </span>
        </div>
      </section>

      {/* Kontrol Periode & Gaya */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Periode Surveilans (Minggu–Sabtu)
            </label>
            <select
              value={targetWeekKey}
              onChange={(e) => {
                setTargetWeekKey(e.target.value);
                setIsCustomEdited(false);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="ALL">Seluruh Minggu Tersimpan</option>
              {weekOptions.map((wk) => (
                <option key={wk.key} value={wk.key}>
                  Minggu ke-{wk.minggu}/{wk.tahun} ({wk.startDmy} s.d. {wk.endDmy})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Gaya Narasi TTS
            </label>
            <select
              value={tone}
              onChange={(e) => {
                setTone(e.target.value as NarrationTone);
                setIsCustomEdited(false);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="edukatif">Edukatif Ramah Masyarakat</option>
              <option value="resmi">Resmi Ringkas Buletin</option>
              <option value="ringkas">Singkat Padat (Reels / TikTok)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Format Video claude.ai
            </label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as VideoAspectRatio)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="9:16">9:16 Vertikal (Reels / TikTok / Shorts)</option>
              <option value="16:9">16:9 Mendatar (YouTube / TV Puskesmas)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Kehalusan Gerak (FPS)
            </label>
            <select
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) === 60 ? 60 : 30)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value={30}>30 fps (Standar halus &amp; ringan)</option>
              <option value={60}>60 fps (Ekstra lembut / silky smooth)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeW2Visits}
              onChange={(e) => {
                setIncludeW2Visits(e.target.checked);
                setIsCustomEdited(false);
              }}
              className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
            />
            <span>Sertakan Total Kunjungan W2 (X) jika tersedia</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeDesaAggregate}
              onChange={(e) => {
                setIncludeDesaAggregate(e.target.checked);
                setIsCustomEdited(false);
              }}
              className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
            />
            <span>
              Sertakan nama desa/kelurahan agregat{' '}
              <span className="text-slate-500">(wilayah &lt; 3 kasus otomatis digabung)</span>
            </span>
          </label>
        </div>
      </section>

      {!hasData ? (
        <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <Clapperboard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900">
            Belum ada data surveilans untuk dirangkum
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Unggah data SKDR atau Laporan W2 terlebih dahulu agar narasi dan prompt video terisi
            otomatis dari angka yang sah.
          </p>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Sub-tabs */}
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-slate-100 p-1 rounded-md">
              {(
                [
                  ['narasi', '1. Narasi TTS'],
                  ['prompt', '2. Prompt claude.ai'],
                  ['pratinjau', '3. Pratinjau Data Aman'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSubTab(k)}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    subTab === k
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums">
              <span>
                <strong className="text-slate-800">{wordCount}</strong> kata
              </span>
              <span>
                Estimasi TTS:{' '}
                <strong className="text-[#0f4c5c]">{formatDurationMmSs(estSeconds)}</strong>
              </span>
            </div>
          </div>

          {subTab === 'narasi' && (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Naskah Narasi Siap Tempel ke TTS
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tanpa emoji atau simbol agar suara TTS mengalir natural. Anda bisa mengedit
                    langsung sebelum menyalin.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isCustomEdited && (
                    <button
                      type="button"
                      onClick={handleResetNarration}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reset Otomatis</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadNarration}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh .txt</span>
                  </button>
                  <CopyButton text={narrationText} label="Salin Narasi TTS" />
                </div>
              </div>

              {piiWarnings.length > 0 && (
                <div className="px-3.5 py-2.5 bg-[#fef2f2] border border-[#fecaca] rounded-md text-xs text-[#b91c1c] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Peringatan Privasi: ditemukan pola yang menyerupai data pribadi</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {piiWarnings.map((w, idx) => (
                      <li key={idx}>
                        {w.kind}: <span className="font-mono">{w.sample}</span> — hapus sebelum
                        dipublikasikan.
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Panel Buat / Poles Narasi dengan AI */}
              <div className="p-3.5 rounded-md bg-[#eef5f7]/70 border border-[#d1e3e8] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Tulis &amp; Poles Narasi Orisinal dengan AI (Biar Tidak Template)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAiNarration('polish')}
                      disabled={aiNarrationLoading !== null || !narrationText.trim()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#9fc4ce] rounded-md hover:bg-slate-50 transition-colors disabled:opacity-50"
                    >
                      {aiNarrationLoading === 'polish' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>{aiNarrationLoading === 'polish' ? 'Memoles...' : 'Poles Ulang AI'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAiNarration('generate')}
                      disabled={aiNarrationLoading !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50"
                    >
                      {aiNarrationLoading === 'generate' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {aiNarrationLoading === 'generate' ? 'Menulis AI...' : 'Buat Narasi AI'}
                      </span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={aiInstruction}
                  onChange={(e) => setAiInstruction(e.target.value)}
                  maxLength={500}
                  placeholder="Arahan tambahan opsional (mis: awali dengan pertanyaan tentang musim hujan, selipkan ajakan 3M plus)"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                {aiNarrationError && (
                  <div className="px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded text-xs text-[#b91c1c] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{aiNarrationError}</span>
                  </div>
                )}
              </div>

              <textarea
                value={narrationText}
                onChange={(e) => {
                  setNarrationText(e.target.value);
                  setIsCustomEdited(true);
                }}
                rows={12}
                className="w-full p-4 text-sm leading-relaxed text-slate-800 bg-slate-50/70 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />

              {/* Panel Generate Suara / Audio TTS Langsung */}
              <div className="p-4 rounded-md border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Volume2 className="w-4 h-4 text-[#0f4c5c] shrink-0" />
                      <span>Generate Suara Langsung (TTS AI → .wav)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Tidak perlu salin ke luar — buat audio langsung di sini, putar pratinjau, lalu
                      unduh file <strong>.wav</strong> untuk diunggah ke TurboScribe.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ttsAudioBlob && (
                      <button
                        type="button"
                        onClick={handleDownloadTtsAudio}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Audio .wav</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleGenerateTts}
                      disabled={ttsLoading || !narrationText.trim()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50"
                    >
                      {ttsLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>{ttsLoading ? 'Membuat suara...' : 'Buat Suara AI (.wav)'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Pilihan Suara
                    </label>
                    <select
                      value={ttsVoice}
                      onChange={(e) => setTtsVoice(e.target.value as TtsVoiceName)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {TTS_VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.desc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Karakter Pembawaan
                    </label>
                    <select
                      value={ttsStyleId}
                      onChange={(e) => setTtsStyleId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {TTS_STYLE_PRESETS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {ttsError && (
                  <div className="px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded text-xs text-[#b91c1c] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{ttsError}</span>
                  </div>
                )}

                {ttsAudioUrl && (
                  <div className="pt-1">
                    <audio controls src={ttsAudioUrl} className="w-full h-10" />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Lanjutkan: unduh audio <strong>.wav</strong> (atau tempel ke TTS eksternal) → ubah
                  jadi <strong>.srt</strong> di TurboScribe → buka tab{' '}
                  <strong>2. Prompt claude.ai</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('prompt')}
                  className="inline-flex items-center gap-1 font-semibold text-[#0f4c5c] hover:underline whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Lanjut ke Prompt claude.ai</span>
                </button>
              </div>
            </div>
          )}

          {subTab === 'prompt' && (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Prompt Motion Graphic + Data Agregat untuk claude.ai
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lampirkan <strong>skill.md</strong> dan file <strong>.srt</strong> dari
                    TurboScribe, lalu tempel prompt ini.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Data .json</span>
                  </button>
                  <CopyButton text={claudePrompt} label="Salin Prompt claude.ai" />
                </div>
              </div>

              <pre className="p-4 text-xs leading-relaxed font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md overflow-x-auto max-h-[520px] whitespace-pre-wrap break-words">
                {claudePrompt}
              </pre>
            </div>
          )}

          {subTab === 'pratinjau' && (
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50">
                  <div className="text-xs text-slate-500">Periode Buletin</div>
                  <div className="text-sm font-semibold text-slate-900 mt-1">
                    {dataset.periodeSingkat}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50">
                  <div className="text-xs text-slate-500">Kasus Dipantau (Agregat)</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#0f4c5c] mt-0.5">
                    {dataset.totalKasusSkdr}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50">
                  <div className="text-xs text-slate-500">Total Kunjungan W2 (X)</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {dataset.totalKunjunganW2X !== null ? dataset.totalKunjunganW2X : '—'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="border border-slate-200 rounded-md p-4">
                  <h3 className="text-xs font-semibold text-slate-800 mb-3">
                    Distribusi Penyakit (Data Aman Video)
                  </h3>
                  {dataset.distribusiPenyakit.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Tidak ada kasus penyakit pada periode ini.
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={dataset.distribusiPenyakit.slice(0, 7)}
                          layout="vertical"
                          margin={{ left: 10, right: 20, top: 5, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis
                            type="category"
                            dataKey="penyakit"
                            width={115}
                            tick={{ fontSize: 11 }}
                          />
                          <Tooltip />
                          <Bar dataKey="jumlah" name="Kasus" fill="#0f4c5c" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-md p-4">
                  <h3 className="text-xs font-semibold text-slate-800 mb-3">
                    Tren Mingguan (Minggu–Sabtu)
                  </h3>
                  {dataset.trenMingguan.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Belum cukup data mingguan.
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={dataset.trenMingguan}
                          margin={{ left: 0, right: 16, top: 5, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="totalKasus"
                            name="Kasus"
                            stroke="#0f4c5c"
                            strokeWidth={2.5}
                            dot={{ r: 4, fill: '#0f4c5c' }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {includeDesaAggregate && (
                <div className="border border-slate-200 rounded-md p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Sebaran Wilayah Agregat (Minimal 3 Kasus per Wilayah)
                    </h3>
                    {dataset.jumlahWilayahDisamarkan > 0 && (
                      <span className="text-[11px] text-slate-500">
                        {dataset.jumlahWilayahDisamarkan} wilayah (&lt; 3 kasus) digabung demi
                        privasi
                      </span>
                    )}
                  </div>
                  {dataset.sebaranWilayah.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Tidak ada data desa/kelurahan pada periode ini.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
                      {dataset.sebaranWilayah.map((w) => (
                        <div
                          key={w.wilayah}
                          className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded"
                        >
                          <span className="truncate text-slate-700">{w.wilayah}</span>
                          <span className="font-mono font-semibold text-[#0f4c5c] ml-2">
                            {w.jumlah}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <WeeklyAiAnalysisCard
                dataset={dataset}
                onNotify={onNotify}
                title="Analisis Tren Mingguan AI (Bahan Evaluasi & Ide Konten)"
              />

              <div className="border border-slate-200 rounded-md p-4 bg-[#f0fdf4]/70">
                <h3 className="text-xs font-semibold text-[#15803d] mb-1.5">
                  Daftar Periksa Kepatuhan Publik
                </h3>
                <ul className="text-xs text-slate-700 space-y-1 list-disc pl-5">
                  <li>
                    Hanya memuat angka agregat (jumlah kasus, persentase, tren mingguan, dan W2).
                  </li>
                  <li>
                    Tidak ada nama pasien, inisial, NIK, No. eRM, nomor HP, atau alamat rumah.
                  </li>
                  <li>
                    Wilayah dengan kurang dari 3 kasus otomatis digabung ke{' '}
                    <strong>Wilayah lainnya</strong> bila opsi sebaran desa diaktifkan.
                  </li>
                  <li>Nada narasi edukatif &amp; menenangkan (menghindari kepanikan masyarakat).</li>
                </ul>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
