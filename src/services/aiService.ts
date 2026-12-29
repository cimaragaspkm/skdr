import { auth } from '../firebase';
import type { NarrationTone, SafeBulletinDataset } from '../utils/videoBulletin';

export type TtsVoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export const TTS_VOICE_OPTIONS: Array<{ id: TtsVoiceName; label: string; desc: string }> = [
  { id: 'Kore', label: 'Kore', desc: 'Ramah & jernih' },
  { id: 'Zephyr', label: 'Zephyr', desc: 'Lembut & tenang' },
  { id: 'Puck', label: 'Puck', desc: 'Ceria & dinamis' },
  { id: 'Charon', label: 'Charon', desc: 'Tegas & informatif' },
  { id: 'Fenrir', label: 'Fenrir', desc: 'Hangat & dalam' },
];

export const TTS_STYLE_PRESETS: Array<{ id: string; label: string; prompt: string }> = [
  {
    id: 'edukatif',
    label: 'Penyiar Edukatif Ramah',
    prompt: 'Hangat, ramah, artikulasi jelas, tempo sedang seperti penyiar edukasi kesehatan masyarakat Indonesia',
  },
  {
    id: 'resmi',
    label: 'Resmi & Menenangkan',
    prompt: 'Resmi, berwibawa namun tetap lembut dan menenangkan seperti pembaca buletin kesehatan Puskesmas',
  },
  {
    id: 'ringkas',
    label: 'Segar untuk Reels / TikTok',
    prompt: 'Segar, bersahabat, komunikatif, sedikit lebih cepat namun tetap jelas untuk video pendek media sosial',
  },
];

export interface WeeklyAiAnalysis {
  judul: string;
  ringkasanEksekutif: string;
  poinTemuan: string[];
  sinyalKewaspadaan: string;
  rekomendasiTindakLanjut: string[];
  sudutCeritaVideo: string;
}

export interface EbsNarrativeResult {
  gejala: string;
  informasiKronologi: string;
  dataPendukung: string;
  uraianPengendalianRisiko: string;
}

export interface AlertNarrativeResult {
  deskripsiKejadian: string;
  gejalaKlinis: string;
  kronologiKasus: string;
  tindakanSudah: string;
  rencanaTindakLanjut: string;
}

export interface VisitBookExtractedRow {
  nama: string;
  jenisKelamin: string;
  umurTahun: number;
  umurBulan: number;
  tglPeriksa: string;
  desa: string;
  keluhan: string;
  diagnosa: string;
  penyakitSkdr: string;
  isSkdrSuspect: boolean;
  catatan: string;
}

export interface VisitBookExtractionResult {
  tanggalTerdeteksi: string;
  totalBarisTerbaca: number;
  catatanUmum: string;
  rows: VisitBookExtractedRow[];
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan login terlebih dahulu untuk menggunakan fitur AI.');
  }
  let token: string;
  try {
    token = await user.getIdToken();
  } catch {
    throw new Error(
      'Gagal memperbarui sesi login (periksa koneksi internet). Muat ulang halaman lalu coba lagi.',
    );
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const payload = JSON.stringify(body);
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45000);
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: payload,
        signal: controller.signal,
      });
      const rawText = await resp.text();
      let data = {} as { error?: string } & T;
      try {
        data = rawText ? (JSON.parse(rawText) as { error?: string } & T) : ({} as { error?: string } & T);
      } catch {
        data = {} as { error?: string } & T;
      }
      if (!resp.ok) {
        if (resp.status >= 502 && resp.status <= 504 && attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 800));
          continue;
        }
        throw new Error(
          data.error ||
            (resp.status === 504 || resp.status === 524
              ? 'Server AI terlalu lama merespons. Silakan klik ulang.'
              : `Permintaan AI gagal (${resp.status}). Silakan coba lagi.`),
        );
      }
      return data;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(
          'Waktu tunggu AI habis. Periksa koneksi internet lalu klik ulang beberapa saat lagi.',
        );
      }
      if (err instanceof TypeError) {
        if (attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 800));
          continue;
        }
        throw new Error(
          'Tidak dapat terhubung ke server AI (koneksi terputus atau waktu tunggu habis). Periksa internet lalu coba lagi.',
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw new Error('Gagal memproses permintaan AI. Silakan coba lagi.');
}

/**
 * Hanya mengirim field agregat aman publik ke backend AI.
 */
function pickSafePayload(dataset: SafeBulletinDataset) {
  return {
    unitNama: dataset.unitNama,
    kecamatan: dataset.kecamatan,
    kabKota: dataset.kabKota,
    provinsi: dataset.provinsi,
    periodeLabel: dataset.periodeLabel,
    periodeSingkat: dataset.periodeSingkat,
    mingguFokus: dataset.mingguFokus,
    isAllWeeks: dataset.isAllWeeks,
    totalKasusSkdr: dataset.totalKasusSkdr,
    totalKunjunganW2X: dataset.totalKunjunganW2X,
    proporsiKasusPersen: dataset.proporsiKasusPersen,
    perubahanVsMingguLalu: dataset.perubahanVsMingguLalu,
    distribusiPenyakit: dataset.distribusiPenyakit,
    trenMingguan: dataset.trenMingguan,
    sebaranWilayah: dataset.sebaranWilayah,
    kasusLuarWilayah: dataset.kasusLuarWilayah,
    kasusAlamatBelumLengkap: dataset.kasusAlamatBelumLengkap,
    catatanKlarifikasiWilayah: dataset.catatanKlarifikasiWilayah,
    pesanPencegahan: dataset.pesanPencegahan,
    pernyataanPrivasi: dataset.pernyataanPrivasi,
  };
}

export async function generateAiNarration(params: {
  dataset: SafeBulletinDataset;
  tone: NarrationTone;
  mode: 'generate' | 'polish';
  currentDraft?: string;
  instruction?: string;
}): Promise<string> {
  const res = await postJson<{ narration: string }>('/api/ai/narration', {
    dataset: pickSafePayload(params.dataset),
    tone: params.tone,
    mode: params.mode,
    currentDraft: params.currentDraft,
    instruction: params.instruction,
  });
  return res.narration;
}

export async function generateAiWeeklyAnalysis(
  dataset: SafeBulletinDataset,
  focus?: string,
): Promise<WeeklyAiAnalysis> {
  const res = await postJson<{ analysis: WeeklyAiAnalysis }>('/api/ai/analysis', {
    dataset: pickSafePayload(dataset),
    focus,
  });
  return res.analysis;
}

export async function generateAiTtsAudio(params: {
  text: string;
  voice: TtsVoiceName;
  style: string;
}): Promise<{ blob: Blob; mimeType: string }> {
  const res = await postJson<{ audioBase64: string; mimeType: string }>('/api/ai/tts', params);
  const binary = atob(res.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const mimeType = res.mimeType || 'audio/wav';
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
  };
}

export function formatAnalysisAsText(analysis: WeeklyAiAnalysis, periodeLabel: string): string {
  const lines = [
    analysis.judul,
    `Periode: ${periodeLabel}`,
    '',
    'Ringkasan:',
    analysis.ringkasanEksekutif,
    '',
    'Temuan Utama:',
    ...analysis.poinTemuan.map((p, i) => `${i + 1}. ${p}`),
    '',
    'Catatan Kewaspadaan Dini:',
    analysis.sinyalKewaspadaan,
    '',
    'Rekomendasi Tindak Lanjut:',
    ...analysis.rekomendasiTindakLanjut.map((r, i) => `${i + 1}. ${r}`),
    '',
    'Ide Sudut Cerita Buletin Video:',
    analysis.sudutCeritaVideo,
  ];
  return lines.join('\n');
}

export async function generateAiFormNarrative(params: {
  formType: 'ebs';
  contextData: Record<string, string | number>;
  officerNote?: string;
}): Promise<EbsNarrativeResult>;
export async function generateAiFormNarrative(params: {
  formType: 'alert';
  contextData: Record<string, string | number>;
  officerNote?: string;
}): Promise<AlertNarrativeResult>;
export async function generateAiFormNarrative(params: {
  formType: 'ebs' | 'alert';
  contextData: Record<string, string | number>;
  officerNote?: string;
}): Promise<EbsNarrativeResult | AlertNarrativeResult> {
  const res = await postJson<{ narrative: EbsNarrativeResult | AlertNarrativeResult }>(
    '/api/ai/form-narrative',
    params,
  );
  return res.narrative;
}

export async function extractVisitBookFromImage(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  defaultDateDmy?: string;
  defaultDesa?: string;
}): Promise<VisitBookExtractionResult> {
  const res = await postJson<{ extracted: VisitBookExtractionResult }>(
    '/api/ai/extract-visit-book',
    params,
  );
  return res.extracted;
}

export function downloadBlobFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
