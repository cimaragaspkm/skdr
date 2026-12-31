import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  FileDown,
  Film,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SearchSelect } from './SearchSelect';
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
  type WeeklyAiAnalysis,
} from '../services/aiService';
import type { SkdrCaseRecord, UnitProfile, W2ReportDoc } from '../types';
import { downloadBulletinPdf } from '../utils/bulletinPdfExport';
import {
  OFFICIAL_VILLAGES,
  REGION_CATEGORY_OPTIONS,
  classifyCasesRegions,
  loadRegionOverrides,
  saveRegionOverrides,
  summarizeRegionCounts,
  type RegionCategory,
  type RegionOverridesState,
} from '../utils/regionClassifier';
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
import { SbmTutorialStudio } from './SbmTutorialStudio';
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
  const [studioMode, setStudioMode] = useState<'bulletin' | 'sbm-tutorial'>('bulletin');
  const [subTab, setSubTab] = useState<'narasi' | 'prompt' | 'pratinjau' | 'pdf'>('narasi');

  // Koreksi wilayah kerja (5 desa resmi + luar wilayah + catatan klarifikasi)
  const [regionOverrides, setRegionOverrides] = useState<RegionOverridesState>(() =>
    loadRegionOverrides(),
  );
  const [regionPanelOpen, setRegionPanelOpen] = useState(false);
  const [showOnlyFlagged, setShowOnlyFlagged] = useState(true);

  useEffect(() => {
    saveRegionOverrides(regionOverrides);
  }, [regionOverrides]);

  // Pengaturan Buletin PDF
  const [pdfMode, setPdfMode] = useState<'publik' | 'internal'>('publik');
  const [pdfIncludePhone, setPdfIncludePhone] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Analisis tren AI yang terhubung ke narasi, prompt claude.ai, dan PDF
  const [linkedAnalysis, setLinkedAnalysis] = useState<WeeklyAiAnalysis | null>(null);

  useEffect(() => {
    if (targetWeekKey !== 'ALL' && !weekOptions.some((w) => w.key === targetWeekKey)) {
      setTargetWeekKey(weekOptions[0]?.key || 'ALL');
    }
  }, [weekOptions, targetWeekKey]);

  const selectedPeriodCases = useMemo(() => {
    if (targetWeekKey === 'ALL') return cases;
    return cases.filter((c) => {
      const wk = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
      return wk.key === targetWeekKey;
    });
  }, [cases, targetWeekKey]);

  const classifiedCases = useMemo(
    () => classifyCasesRegions(selectedPeriodCases, regionOverrides),
    [selectedPeriodCases, regionOverrides],
  );
  const regionSummary = useMemo(
    () => summarizeRegionCounts(classifiedCases),
    [classifiedCases],
  );

  const visibleReviewRows = useMemo(() => {
    const base = showOnlyFlagged
      ? classifiedCases.filter(
          (r) =>
            r.needsReview ||
            r.finalStatus === 'Luar Wilayah Kerja' ||
            r.finalStatus === 'Belum Lengkap / Perlu Cek' ||
            r.isManualOverride,
        )
      : classifiedCases;
    return base.slice(0, 60);
  }, [classifiedCases, showOnlyFlagged]);

  const options = useMemo(
    () => ({
      targetWeekKey,
      includeDesaAggregate,
      includeW2Visits,
      tone,
      aspectRatio,
      fps,
      regionOverrides,
    }),
    [targetWeekKey, includeDesaAggregate, includeW2Visits, tone, aspectRatio, fps, regionOverrides],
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
    () => generateClaudeVideoPrompt(dataset, narrationText, options, linkedAnalysis),
    [dataset, narrationText, options, linkedAnalysis],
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
    () => scanTextForPotentialPii(`${narrationText}\n${regionOverrides.clarificationNote}`),
    [narrationText, regionOverrides.clarificationNote],
  );

  function handleCaseRegionOverride(caseId: string, nextStatus: RegionCategory) {
    setRegionOverrides((prev) => ({
      ...prev,
      byCaseId: {
        ...prev.byCaseId,
        [caseId]: nextStatus,
      },
    }));
  }

  function handleResetRegionOverrides() {
    setRegionOverrides({ byCaseId: {}, byRawLabel: {}, clarificationNote: '' });
    onNotify('Koreksi wilayah dikembalikan ke deteksi otomatis.', 'info');
  }

  function handleResetNarration() {
    setIsCustomEdited(false);
    setNarrationText(autoNarration);
    setAiNarrationError('');
    onNotify('Narasi dikembalikan ke teks otomatis aman publik.', 'ok');
  }

  async function handleAiNarration(mode: 'generate' | 'polish', customInstruction?: string) {
    const activeInstruction = (customInstruction ?? aiInstruction).trim();
    if (piiWarnings.length > 0 && mode === 'polish') {
      setAiNarrationError('Hapus pola mirip data pribadi pada narasi/catatan sebelum memproses dengan AI.');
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
        instruction: activeInstruction || undefined,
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

  async function handleUseAnalysisForVideo(analysis: WeeklyAiAnalysis) {
    setLinkedAnalysis(analysis);
    const guide = [
      `Gunakan sudut cerita utama ini agar segar: ${analysis.sudutCeritaVideo}`,
      analysis.poinTemuan[0] ? `Soroti temuan kunci: ${analysis.poinTemuan[0]}` : '',
      analysis.sinyalKewaspadaan ? `Sampaikan kewaspadaan secara tenang: ${analysis.sinyalKewaspadaan}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    setAiInstruction(guide.slice(0, 500));
    setSubTab('narasi');
    onNotify('Analisis tren dihubungkan ke Narasi TTS, Prompt claude.ai, dan Buletin PDF.', 'info');
    await handleAiNarration('generate', guide.slice(0, 500));
  }

  async function handleGenerateTts() {
    if (!narrationText.trim()) {
      setTtsError('Naskah narasi masih kosong.');
      return;
    }
    if (scanTextForPotentialPii(narrationText).length > 0) {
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
        ...(dataset.kasusLuarWilayah > 0 ? { kasus_luar_wilayah: dataset.kasusLuarWilayah } : {}),
        ...(dataset.catatanKlarifikasiWilayah
          ? { catatan_klarifikasi_wilayah: dataset.catatanKlarifikasiWilayah }
          : {}),
        ...(linkedAnalysis ? { sorotan_analisis_tren: linkedAnalysis } : {}),
        pesan_pencegahan: dataset.pesanPencegahan,
        catatan_privasi: dataset.pernyataanPrivasi,
      },
      null,
      2,
    );
    downloadTextFile(`data-agregat-buletin-${slug}.json`, safeJson, 'application/json;charset=utf-8');
    onNotify('File data agregat aman publik (.json) berhasil diunduh.', 'ok');
  }

  async function handleDownloadBulletinPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const filename = await downloadBulletinPdf(dataset, profile, {
        mode: pdfMode,
        includeContactPhone: pdfIncludePhone,
        analysis: linkedAnalysis,
      });
      onNotify(`Buletin PDF berhasil diunduh: ${filename}`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? `Gagal membuat Buletin PDF: ${err.message}` : 'Gagal membuat PDF.',
        'err',
      );
    } finally {
      setExportingPdf(false);
    }
  }

  const hasData = dataset.totalKasusSkdr > 0 || (dataset.totalKunjunganW2X || 0) > 0;

  return (
    <div className="space-y-5">
      {/* Pemilih Mode Studio Video */}
      <div className="bg-white border border-slate-200 rounded-lg p-1.5 inline-flex flex-wrap gap-1 w-fit">
        <button
          type="button"
          onClick={() => setStudioMode('bulletin')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
            studioMode === 'bulletin'
              ? 'bg-[#0f4c5c] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Clapperboard className="w-3.5 h-3.5" />
          <span>Buletin Mingguan SKDR</span>
        </button>
        <button
          type="button"
          onClick={() => setStudioMode('sbm-tutorial')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
            studioMode === 'sbm-tutorial'
              ? 'bg-[#0f4c5c] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Film className="w-3.5 h-3.5" />
          <span>Tutorial SBM (9:16 WA &amp; 16:9 TV/YouTube)</span>
        </button>
      </div>

      {studioMode === 'sbm-tutorial' ? (
        <SbmTutorialStudio onNotify={onNotify} />
      ) : (
      <>
      {/* Alur kerja ringkas */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#15803d]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Mode Aman Publik: nama pasien, NIK, No. eRM, nomor HP, dan alamat rumah otomatis
              tidak pernah disertakan ke AI, video, maupun buletin publik.
            </span>
          </div>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Cek 5 Desa → Analisis AI → Narasi &amp; Audio (.wav) → Prompt claude.ai / Buletin PDF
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
            <SearchSelect
              value={targetWeekKey}
              onChange={(e) => {
                setTargetWeekKey(e.target.value);
                setIsCustomEdited(false);
                setLinkedAnalysis(null);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="ALL">Seluruh Minggu Tersimpan</option>
              {weekOptions.map((wk) => (
                <option key={wk.key} value={wk.key}>
                  Minggu ke-{wk.minggu}/{wk.tahun} ({wk.startDmy} s.d. {wk.endDmy})
                </option>
              ))}
            </SearchSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Gaya Narasi TTS
            </label>
            <SearchSelect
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
            </SearchSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Format Video claude.ai
            </label>
            <SearchSelect
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as VideoAspectRatio)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="9:16">9:16 Vertikal (Reels / TikTok / Shorts)</option>
              <option value="16:9">16:9 Mendatar (YouTube / TV Puskesmas)</option>
            </SearchSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Kehalusan Gerak (FPS)
            </label>
            <SearchSelect
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) === 60 ? 60 : 30)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value={30}>30 fps (Standar halus &amp; ringan)</option>
              <option value={60}>60 fps (Ekstra lembut / silky smooth)</option>
            </SearchSelect>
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
              Sertakan sebaran 5 desa publik{' '}
              <span className="text-slate-500">(wilayah &lt; 3 kasus otomatis digabung)</span>
            </span>
          </label>
        </div>
      </section>

      {/* Panel Koreksi 5 Desa Wilayah Kerja & Catatan Klarifikasi Luar Daerah */}
      {selectedPeriodCases.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                <MapPin className="w-4 h-4 text-[#0f4c5c] shrink-0" />
                <span>Validasi Wilayah Kerja (5 Desa Resmi Puskesmas Cimaragas)</span>
                {regionSummary.needsReviewCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fffbeb] border border-[#fde68a] text-[#b45309] text-[11px] font-medium">
                    <AlertTriangle className="w-3 h-3" />
                    {regionSummary.needsReviewCount} alamat perlu dicek
                  </span>
                )}
                {regionSummary.totalOutside > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-[11px] font-medium">
                    {regionSummary.totalOutside} luar wilayah
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                {OFFICIAL_VILLAGES.map((v) => (
                  <span key={v}>
                    {v}: <strong className="text-slate-900">{regionSummary.counts[v]}</strong>
                  </span>
                ))}
                <span>
                  Luar Wilayah:{' '}
                  <strong className={regionSummary.totalOutside > 0 ? 'text-[#b91c1c]' : 'text-slate-900'}>
                    {regionSummary.totalOutside}
                  </strong>
                </span>
                {regionSummary.totalUnknown > 0 && (
                  <span>
                    Belum Lengkap:{' '}
                    <strong className="text-[#b45309]">{regionSummary.totalUnknown}</strong>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setRegionPanelOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#c3dde3] rounded-md hover:bg-[#dcebef] transition-colors shrink-0"
            >
              <span>{regionPanelOpen ? 'Tutup Koreksi' : 'Koreksi Alamat & Catatan'}</span>
              {regionPanelOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {regionPanelOpen && (
            <div className="px-4 pb-4 pt-3 border-t border-slate-200 space-y-4 bg-slate-50/40">
              {/* Input catatan klarifikasi petugas (ikut ke narasi, AI, prompt, PDF) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Catatan Klarifikasi Wilayah Petugas (otomatis ikut ke Narasi AI, Prompt claude.ai &amp; Buletin PDF)
                </label>
                <textarea
                  rows={2}
                  value={regionOverrides.clarificationNote}
                  onChange={(e) => {
                    setRegionOverrides((prev) => ({ ...prev, clarificationNote: e.target.value }));
                    setIsCustomEdited(false);
                  }}
                  maxLength={450}
                  placeholder="Contoh: 1 kasus suspek campak merupakan warga luar wilayah Kecamatan Cimaragas yang berobat di Puskesmas, bukan penularan lokal di 5 desa wilayah kerja."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                <p className="text-[11px] text-slate-500">
                  Jangan tulis nama pasien, NIK, nomor HP, atau alamat RT/RW di catatan ini.
                </p>
              </div>

              {/* Tabel koreksi desa/alamat mentah ePus */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={showOnlyFlagged}
                        onChange={(e) => setShowOnlyFlagged(e.target.checked)}
                        className="rounded border-slate-300 text-[#0f4c5c]"
                      />
                      <span>Tampilkan yang perlu dicek / luar wilayah saja</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetRegionOverrides}
                    className="text-[11px] text-slate-500 hover:text-[#b91c1c] underline"
                  >
                    Reset koreksi manual
                  </button>
                </div>

                {visibleReviewRows.length === 0 ? (
                  <p className="text-xs text-[#15803d] bg-[#f0fdf4] border border-[#bbf7d0] rounded-md px-3 py-2">
                    Semua alamat pada periode ini sudah cocok dengan 5 desa resmi wilayah kerja.
                  </p>
                ) : (
                  <div className="overflow-x-auto bg-white border border-slate-200 rounded-md max-h-[260px] overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-600 sticky top-0">
                        <tr className="border-b border-slate-200">
                          <th className="py-2 px-3 font-medium">Penyakit / Tgl</th>
                          <th className="py-2 px-3 font-medium">Desa / Alamat Mentah ePus</th>
                          <th className="py-2 px-3 font-medium">Keterangan Sistem</th>
                          <th className="py-2 px-3 font-medium w-[205px]">Koreksi Wilayah</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleReviewRows.map((row) => (
                          <tr key={row.caseId} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 align-top">
                              <div className="font-medium text-slate-900">{row.penyakit}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                M{row.minggu} · {row.tglPeriksa || '-'}
                              </div>
                            </td>
                            <td className="py-2 px-3 align-top max-w-[260px]">
                              <div className="text-slate-800 break-words">
                                {row.rawKelurahan || <span className="text-slate-400 italic">(Desa kosong)</span>}
                              </div>
                              {row.rawAlamat && (
                                <div className="text-[11px] text-slate-500 truncate">
                                  {row.rawAlamat}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 align-top text-[11px] text-slate-600">
                              {row.reason}
                            </td>
                            <td className="py-2 px-3 align-top">
                              <SearchSelect
                                value={row.finalStatus}
                                onChange={(e) =>
                                  handleCaseRegionOverride(row.caseId, e.target.value as RegionCategory)
                                }
                                className={`w-full px-2 py-1 text-xs rounded border bg-white ${
                                  row.finalStatus === 'Luar Wilayah Kerja'
                                    ? 'border-[#fecaca] text-[#b91c1c]'
                                    : row.finalStatus === 'Belum Lengkap / Perlu Cek'
                                      ? 'border-[#fde68a] text-[#b45309]'
                                      : 'border-slate-300 text-slate-800'
                                }`}
                              >
                                {REGION_CATEGORY_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </SearchSelect>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {!hasData ? (
        <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <Clapperboard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900">
            Belum ada data surveilans untuk dirangkum
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Unggah data SKDR atau Laporan W2 terlebih dahulu agar narasi, prompt video, dan buletin
            PDF terisi otomatis dari angka yang sah.
          </p>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Sub-tabs */}
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-md gap-0.5">
              {(
                [
                  ['narasi', '1. Narasi TTS'],
                  ['prompt', '2. Prompt claude.ai'],
                  ['pratinjau', '3. Analisis & Data Aman'],
                  ['pdf', '4. Buletin PDF'],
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
              {linkedAnalysis && (
                <span className="text-[#15803d] font-medium">
                  Analisis AI terhubung
                </span>
              )}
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
                    Naskah Narasi Siap Tempel / Ubah ke Audio TTS
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tanpa emoji atau simbol agar suara TTS mengalir natural. Anda bisa mengedit
                    langsung sebelum menyalin atau membuat audio.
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
                      onClick={() => void handleAiNarration('polish')}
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
                      onClick={() => void handleAiNarration('generate')}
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
                  placeholder="Arahan tambahan opsional (otomatis terisi saat klik 'Pakai ke Narasi Video' dari Analisis Tren)"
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
                      Buat audio langsung di sini, putar pratinjau, lalu unduh file{' '}
                      <strong>.wav</strong> untuk diunggah ke TurboScribe.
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
                      onClick={() => void handleGenerateTts()}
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
                    <SearchSelect
                      value={ttsVoice}
                      onChange={(e) => setTtsVoice(e.target.value as TtsVoiceName)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {TTS_VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.desc}
                        </option>
                      ))}
                    </SearchSelect>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Karakter Pembawaan
                    </label>
                    <SearchSelect
                      value={ttsStyleId}
                      onChange={(e) => setTtsStyleId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {TTS_STYLE_PRESETS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </SearchSelect>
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
                  Lanjutkan: unduh audio <strong>.wav</strong> → ubah jadi <strong>.srt</strong> di
                  TurboScribe → buka tab <strong>2. Prompt claude.ai</strong>.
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
                    TurboScribe, lalu tempel prompt ini.{' '}
                    {linkedAnalysis
                      ? 'Sorotan analisis tren minggu ini sudah otomatis disisipkan.'
                      : 'Tip: buat Analisis Tren di tab 3 agar sorotan mingguan ikut masuk.'}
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
              <WeeklyAiAnalysisCard
                dataset={dataset}
                onNotify={onNotify}
                title="Analisis Tren Mingguan AI (Terhubung ke Video & Buletin PDF)"
                onAnalysisChange={setLinkedAnalysis}
                onUseForVideo={(a) => void handleUseAnalysisForVideo(a)}
              />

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
                    Wilayah kerja resmi terdiri dari 5 desa ({OFFICIAL_VILLAGES.join(', ')}) dengan
                    pemisahan jelas untuk kasus luar wilayah kerja.
                  </li>
                  <li>
                    Wilayah dengan kurang dari 3 kasus otomatis digabung ke{' '}
                    <strong>Wilayah lainnya</strong> pada mode publik.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {subTab === 'pdf' && (
            <div className="p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Laporan Buletin Surveilans Infografis (PDF A4 Berwarna)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Desain editorial modern siap cetak dan bagikan ke Kepala Puskesmas, lintas
                    sektor, maupun masyarakat.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleDownloadBulletinPdf()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-60"
                  >
                    {exportingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4" />
                    )}
                    <span>{exportingPdf ? 'Membuat PDF...' : 'Unduh Buletin PDF'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
                <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-md">
                  <button
                    type="button"
                    onClick={() => setPdfMode('publik')}
                    className={`px-3 py-1 rounded text-xs font-medium ${
                      pdfMode === 'publik' ? 'bg-[#0f4c5c] text-white' : 'text-slate-600'
                    }`}
                  >
                    Mode Aman Publik
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfMode('internal')}
                    className={`px-3 py-1 rounded text-xs font-medium ${
                      pdfMode === 'internal' ? 'bg-[#0f4c5c] text-white' : 'text-slate-600'
                    }`}
                  >
                    Mode Internal (5 Desa + Luar Wilayah)
                  </button>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pdfIncludePhone}
                    onChange={(e) => setPdfIncludePhone(e.target.checked)}
                    className="rounded border-slate-300 text-[#0f4c5c]"
                  />
                  <span>Tampilkan nomor WA/HP layanan surveilans di kotak kontak</span>
                </label>
              </div>

              {/* Pratinjau Visual Buletin */}
              <div className="max-w-[780px] mx-auto bg-[#f8fafc] border border-slate-300 rounded-lg overflow-hidden shadow-xs">
                <div className="bg-[#0f4c5c] text-white px-6 py-5 border-b-4 border-[#15803d] flex items-center gap-4">
                  <img
                    src="/assets/aistudio/images_50c233df.png"
                    alt="Logo Surveilans"
                    className="w-14 h-14 bg-white rounded-lg p-1.5 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold tracking-wider text-sky-200 uppercase">
                      {pdfMode === 'publik' ? 'EDISI INFORMASI PUBLIK' : 'EDISI INTERNAL PUSKESMAS'} ·{' '}
                      {dataset.unitNama}
                    </div>
                    <h3 className="text-xl font-bold leading-tight mt-0.5">
                      BULETIN SURVEILANS MINGGUAN SKDR
                    </h3>
                    <div className="text-xs text-slate-200 mt-0.5">
                      Periode: {dataset.periodeSingkat}
                    </div>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-white border border-slate-200 rounded-md p-3 border-t-2 border-t-[#0f4c5c]">
                      <div className="text-[11px] text-slate-500">Kasus Dipantau</div>
                      <div className="text-2xl font-bold font-mono text-[#0f4c5c]">
                        {dataset.totalKasusSkdr}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-3 border-t-2 border-t-slate-800">
                      <div className="text-[11px] text-slate-500">Kunjungan W2 (X)</div>
                      <div className="text-2xl font-bold font-mono text-slate-900">
                        {dataset.totalKunjunganW2X ?? '—'}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-3 border-t-2 border-t-[#0a3642]">
                      <div className="text-[11px] text-slate-500">Proporsi Kasus</div>
                      <div className="text-2xl font-bold font-mono text-[#0a3642]">
                        {dataset.proporsiKasusPersen !== null ? `${dataset.proporsiKasusPersen}%` : '—'}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-md p-3 border-t-2 border-t-[#15803d]">
                      <div className="text-[11px] text-slate-500">Perubahan</div>
                      <div
                        className={`text-2xl font-bold font-mono ${
                          dataset.perubahanVsMingguLalu?.arah === 'naik'
                            ? 'text-[#b91c1c]'
                            : dataset.perubahanVsMingguLalu?.arah === 'turun'
                              ? 'text-[#15803d]'
                              : 'text-slate-800'
                        }`}
                      >
                        {dataset.perubahanVsMingguLalu
                          ? `${dataset.perubahanVsMingguLalu.selisih > 0 ? '+' : ''}${dataset.perubahanVsMingguLalu.selisih}`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {(dataset.catatanKlarifikasiWilayah || dataset.kasusLuarWilayah > 0) && (
                    <div className="p-3.5 rounded-md bg-[#fffbeb] border border-[#fde68a] border-l-4 border-l-[#b45309] text-xs text-slate-800">
                      <div className="font-bold text-[#b45309] uppercase text-[10px] tracking-wide mb-0.5">
                        Catatan Klarifikasi Wilayah
                      </div>
                      <p>
                        {dataset.catatanKlarifikasiWilayah ||
                          `Terdapat ${dataset.kasusLuarWilayah} laporan berasal dari warga luar wilayah kerja Kecamatan Cimaragas yang berobat di Puskesmas.`}
                      </p>
                    </div>
                  )}

                  <div className="bg-white border border-slate-200 rounded-md p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-semibold text-slate-900">
                        {pdfMode === 'publik'
                          ? 'Sebaran Wilayah (Agregat Aman Publik)'
                          : 'Sebaran 5 Desa Wilayah Kerja & Luar Wilayah'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {pdfMode === 'publik'
                          ? 'Kelompok < 3 kasus digabung demi privasi'
                          : 'Beber, Bojongmalang, Cimaragas, Raksabaya, Jayaraksa'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center">
                      {(pdfMode === 'publik'
                        ? dataset.sebaranWilayah.length > 0
                          ? dataset.sebaranWilayah
                          : [{ wilayah: 'Data Wilayah', jumlah: dataset.totalKasusSkdr }]
                        : [
                            ...dataset.sebaran5DesaLengkap,
                            { wilayah: 'Luar Wilayah', jumlah: dataset.kasusLuarWilayah },
                          ]
                      ).map((w) => (
                        <div
                          key={w.wilayah}
                          className={`p-2 rounded border ${
                            w.wilayah.toLowerCase().includes('luar')
                              ? 'bg-[#fffbeb] border-[#fde68a] text-[#b45309]'
                              : 'bg-[#eef5f7] border-[#d1e3e8] text-[#0f4c5c]'
                          }`}
                        >
                          <div className="text-lg font-bold font-mono">{w.jumlah}</div>
                          <div className="text-[10px] text-slate-700 truncate">{w.wilayah}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {linkedAnalysis && (
                    <div className="bg-white border border-slate-200 rounded-md p-4 text-xs space-y-1.5">
                      <div className="font-semibold text-[#0f4c5c]">{linkedAnalysis.judul}</div>
                      <p className="text-slate-700">{linkedAnalysis.ringkasanEksekutif}</p>
                    </div>
                  )}

                  <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-md p-4 text-xs space-y-1">
                    <div className="font-semibold text-[#15803d]">
                      Pesan Pencegahan Masyarakat (PHBS &amp; 3M Plus)
                    </div>
                    {dataset.pesanPencegahan.map((t, idx) => (
                      <div key={idx} className="text-slate-800">
                        {idx + 1}. {t}
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>{dataset.pernyataanPrivasi}</span>
                    <span className="font-medium">
                      PDF lengkap memuat grafik batang &amp; garis vektor tajam
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
      </>
      )}
    </div>
  );
}
