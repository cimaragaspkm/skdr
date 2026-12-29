import { AlertTriangle, CheckCircle2, Clock, Download, Printer, Save, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SKDR_STATUS_LABELS } from '../data/skdrCatalog';
import type {
  AlertVerificationDoc,
  AlertVerificationPayload,
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
} from '../types';
import { downloadAlertPdf } from '../utils/pdfExport';
import { formatAlertFullCopyText } from '../utils/surveillanceCopy';
import { scanTextForPotentialPii } from '../utils/videoBulletin';
import { generateAiFormNarrative } from '../services/aiService';
import { CopyButton } from './CopyButton';
import { PrintAlertForm } from './PrintAlertForm';
import { SearchSelect } from './SearchSelect';
import { StaffAiNarrativePanel } from './StaffAiNarrativePanel';

export interface DetectedAlertItem {
  key: string;
  tahun: number;
  minggu: number;
  penyakit: string;
  jumlahKasus: number;
  alasan: string;
  cases: SkdrCaseRecord[];
}

export interface AlertDraft {
  id?: string;
  tahun: number;
  minggu: number;
  penyakit: string;
  noReferensiSkdr: string;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: AlertVerificationPayload;
}

interface AlertVerificationViewProps {
  detectedAlerts: DetectedAlertItem[];
  verifications: AlertVerificationDoc[];
  draft: AlertDraft | null;
  profile: UnitProfile;
  onCreateFromDetected: (item: DetectedAlertItem) => void;
  onSelectVerification: (doc: AlertVerificationDoc) => void;
  onUpdateDraft: (draft: AlertDraft) => void;
  onSaveDraft: (draft: AlertDraft) => Promise<void>;
  onDeleteVerification: (id: string) => Promise<void>;
  onPrint: () => void;
  onNotify?: (text: string, kind?: 'ok' | 'err') => void;
  onGoToRules: () => void;
  saving: boolean;
}

export function AlertVerificationView({
  detectedAlerts,
  verifications,
  draft,
  profile,
  onCreateFromDetected,
  onSelectVerification,
  onUpdateDraft,
  onSaveDraft,
  onDeleteVerification,
  onPrint,
  onNotify,
  onGoToRules,
  saving,
}: AlertVerificationViewProps) {
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [exportingPdf, setExportingPdf] = useState(false);

  const sortedVerifications = useMemo(
    () => [...verifications].sort((a, b) => b.tahun * 100 + b.minggu - (a.tahun * 100 + a.minggu)),
    [verifications],
  );

  function updatePayload<K extends keyof AlertVerificationPayload>(
    key: K,
    value: AlertVerificationPayload[K],
  ) {
    if (!draft) return;
    onUpdateDraft({
      ...draft,
      payload: {
        ...draft.payload,
        [key]: value,
      },
    });
  }

  const fullCopyText = draft ? formatAlertFullCopyText(draft.payload) : '';

  async function handleDownloadPdf() {
    if (!draft || exportingPdf) return;
    setExportingPdf(true);
    try {
      const filename = await downloadAlertPdf(draft.payload, profile, draft.noReferensiSkdr);
      onNotify?.(`PDF berhasil diunduh: ${filename}`, 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `Gagal membuat PDF: ${err.message}` : 'Gagal membuat file PDF.',
        'err',
      );
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleAiAlertNarrative(officerNote: string) {
    if (!draft) return;
    const fieldsToCheck = [
      draft.payload.gejalaKlinis,
      draft.payload.kronologiKasus,
      draft.payload.tindakanSudah,
      draft.payload.rencanaTindakLanjut,
    ].join('\n');
    const piiHits = scanTextForPotentialPii(fieldsToCheck);
    if (piiHits.length > 0) {
      const labels = piiHits.map((h) => h.kind).join(', ');
      throw new Error(
        `Terdeteksi pola mirip data pribadi (${labels}) di isian narasi alert. Mohon hapus terlebih dahulu sebelum memakai AI.`,
      );
    }
    // Jangan kirim deskripsiKejadian mentah ke AI karena bisa memuat inisial/alamat pasien lokal
    const result = await generateAiFormNarrative({
      formType: 'alert',
      officerNote,
      contextData: {
        penyakit: draft.payload.penyakitAlert,
        mingguLabel: draft.payload.mingguLabel,
        jumlahKasus: draft.payload.jumlahKasus,
        jumlahKematian: draft.payload.jumlahKematian,
        tanggalAlert: draft.payload.tanggalAlert,
        deskripsiSaatIni: `Tercatat ${draft.payload.jumlahKasus} kasus ${draft.payload.penyakitAlert} pada ${draft.payload.mingguLabel} (identitas pasien tersimpan lokal dan tidak dikirim).`,
        gejalaSaatIni: draft.payload.gejalaKlinis,
        kronologiSaatIni: draft.payload.kronologiKasus,
        tindakanSaatIni: draft.payload.tindakanSudah,
        rencanaSaatIni: draft.payload.rencanaTindakLanjut,
        statusKlb: draft.payload.statusKlb,
        kondisiAkhir: draft.payload.kondisiAkhirKasus,
      },
    });
    onUpdateDraft({
      ...draft,
      payload: {
        ...draft.payload,
        // Pertahankan deskripsiKejadian lokal yang berisi inisial/alamat arsip petugas kecuali user memang minta lewat catatan
        gejalaKlinis: result.gejalaKlinis || draft.payload.gejalaKlinis,
        kronologiKasus: result.kronologiKasus || draft.payload.kronologiKasus,
        tindakanSudah: result.tindakanSudah || draft.payload.tindakanSudah,
        rencanaTindakLanjut: result.rencanaTindakLanjut || draft.payload.rencanaTindakLanjut,
      },
    });
    onNotify?.(
      'Narasi verifikasi alert dirapikan dengan bahasa sederhana ala petugas. Deskripsi lokal pasien tetap terjaga.',
      'ok',
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        {/* Detected Alerts Strip */}
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Alert Terdeteksi (Sesuai Aturan Pilihan Anda)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daftar ini dihitung otomatis dari kasus tersimpan dan aturan penyakit di menu Atur Alert.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToRules}
              className="px-3 py-1.5 text-xs font-medium text-[#0f4c5c] border border-[#0f4c5c]/30 rounded-md hover:bg-[#eef5f7] transition-colors whitespace-nowrap"
            >
              Atur Penyakit Alert
            </button>
          </div>

          {detectedAlerts.length === 0 ? (
            <div className="text-sm text-slate-500 py-4 border-t border-slate-100">
              Belum ada penyakit yang melewati ambang alert atau ditandai manual pada minggu yang
              tersedia.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {detectedAlerts.map((item) => {
                const existing = verifications.find(
                  (v) =>
                    v.tahun === item.tahun &&
                    v.minggu === item.minggu &&
                    v.penyakit.toLowerCase() === item.penyakit.toLowerCase(),
                );
                return (
                  <div
                    key={item.key}
                    className="py-3 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#b91c1c] shrink-0" />
                        <span className="text-sm font-semibold text-slate-900">
                          {item.penyakit}
                        </span>
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          · {item.tahun} Minggu {item.minggu} · {item.jumlahKasus} kasus
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 ml-6">{item.alasan}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {existing ? (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            existing.skdrStatus === 'belum_diinput'
                              ? 'text-[#b91c1c]'
                              : 'text-[#15803d]'
                          }`}
                        >
                          {existing.skdrStatus === 'belum_diinput' ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{SKDR_STATUS_LABELS[existing.skdrStatus]}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Belum dibuat formulir</span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          existing ? onSelectVerification(existing) : onCreateFromDetected(item)
                        }
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap"
                      >
                        {existing ? 'Buka Verifikasi' : 'Buat Form Verifikasi'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Archive + Form Editor */}
        <div className="grid grid-cols-1 xl:grid-cols-[300px_1fr] gap-6 items-start">
          <aside className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Arsip Verifikasi Alert</h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {sortedVerifications.length} formulir tersimpan
              </p>
            </div>
            {sortedVerifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada formulir verifikasi tersimpan.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[560px] overflow-y-auto">
                {sortedVerifications.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => onSelectVerification(v)}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        draft?.id === v.id ? 'bg-[#eef5f7]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{v.penyakit}</span>
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {v.jumlahKasus} kss
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {v.tahun} · Minggu {v.minggu}
                      </div>
                      <div
                        className={`text-xs font-medium mt-1 ${
                          v.skdrStatus === 'belum_diinput' ? 'text-[#b91c1c]' : 'text-[#15803d]'
                        }`}
                      >
                        {SKDR_STATUS_LABELS[v.skdrStatus]}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {!draft ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Pilih satu alert terdeteksi di atas untuk membuat Formulir Verifikasi Alert siap
                salin dan cetak hitam-putih.
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex bg-slate-100 p-1 rounded-md">
                    <button
                      type="button"
                      onClick={() => setViewMode('edit')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                        viewMode === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Isi &amp; Salin
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                        viewMode === 'preview'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Pratinjau Cetak (Hitam-Putih)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton text={fullCopyText} label="Salin Semua" />
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={() => void handleDownloadPdf()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded-md hover:bg-[#dcebef] transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onPrint}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onSaveDraft(draft)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] whitespace-nowrap disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Menyimpan...' : 'Simpan'}</span>
                    </button>
                    {draft.id && (
                      <button
                        type="button"
                        onClick={() => onDeleteVerification(draft.id!)}
                        title="Hapus formulir verifikasi"
                        className="p-1.5 text-slate-400 hover:text-[#b91c1c]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Penanda Input Web SKDR */}
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Penanda Input Web SKDR
                    </label>
                    <SearchSelect
                      value={draft.skdrStatus}
                      onChange={(e) => {
                        const next = e.target.value as SkdrSyncStatus;
                        const today = new Date();
                        const dmy = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
                        onUpdateDraft({
                          ...draft,
                          skdrStatus: next,
                          skdrInputTanggal:
                            next !== 'belum_diinput' && !draft.skdrInputTanggal
                              ? dmy
                              : draft.skdrInputTanggal,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="belum_diinput">Belum diinput ke SKDR</option>
                      <option value="sudah_diinput">Sudah diinput ke SKDR</option>
                      <option value="sudah_diverifikasi">Sudah diverifikasi SKDR</option>
                    </SearchSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      No. Referensi SKDR
                    </label>
                    <input
                      type="text"
                      value={draft.noReferensiSkdr}
                      onChange={(e) => onUpdateDraft({ ...draft, noReferensiSkdr: e.target.value })}
                      placeholder="Opsional"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tanggal Input SKDR
                    </label>
                    <input
                      type="text"
                      value={draft.skdrInputTanggal}
                      onChange={(e) =>
                        onUpdateDraft({ ...draft, skdrInputTanggal: e.target.value })
                      }
                      placeholder="DD-MM-YYYY"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Catatan Petugas
                    </label>
                    <input
                      type="text"
                      value={draft.catatanPetugas}
                      onChange={(e) => onUpdateDraft({ ...draft, catatanPetugas: e.target.value })}
                      placeholder="Catatan tindak lanjut..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {viewMode === 'preview' ? (
                  <div className="p-6 bg-slate-100 overflow-x-auto space-y-3">
                    <div className="max-w-[780px] mx-auto flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3.5 py-2">
                      <span className="text-xs text-slate-600">
                        Jika dialog <strong>Cetak</strong> tidak terbuka di pratinjau, gunakan
                        tombol <strong>Unduh PDF</strong> untuk menyimpan dokumen hitam-putih A4.
                      </span>
                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={() => void handleDownloadPdf()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded hover:bg-[#dcebef] transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{exportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
                      </button>
                    </div>
                    <div className="max-w-[780px] mx-auto bg-white border border-black p-8 shadow-xs">
                      <PrintAlertForm
                        payload={draft.payload}
                        profile={profile}
                        noReferensiSkdr={draft.noReferensiSkdr}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-6 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Penyakit (Alert)</label>
                        <input
                          type="text"
                          value={draft.payload.penyakitAlert}
                          onChange={(e) => updatePayload('penyakitAlert', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Minggu Pelaporan</label>
                        <input
                          type="text"
                          value={draft.payload.mingguLabel}
                          onChange={(e) => updatePayload('mingguLabel', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Alert</label>
                        <input
                          type="text"
                          value={draft.payload.tanggalAlert}
                          onChange={(e) => updatePayload('tanggalAlert', e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jam Alert</label>
                        <input
                          type="text"
                          value={draft.payload.jamAlert}
                          onChange={(e) => updatePayload('jamAlert', e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    <StaffAiNarrativePanel
                      title="Rapikan Narasi Verifikasi Alert (Bahasa Sederhana Ala Petugas)"
                      description="Merapikan gejala, kronologi, tindakan, dan rencana tindak lanjut agar tidak template & tidak terdengar kaku. Deskripsi identitas lokal tetap di perangkat Anda."
                      placeholder="Masukan opsional (mis: 1 kasus suspek campak berasal dari luar wilayah Kec. Cimaragas, sudah dilakukan PE telepon dan edukasi)"
                      onGenerate={handleAiAlertNarrative}
                    />

                    {(
                      [
                        ['deskripsiKejadian', 'Deskripsi Kejadian (Inisial, Umur, JK, Alamat)', 6],
                        ['gejalaKlinis', 'Gejala Klinis & Tgl Mulai Sakit', 3],
                        ['kronologiKasus', 'Kronologi Kasus (Riwayat 2 Mgg Sebelum Sakit)', 3],
                        ['tindakanSudah', 'Tindakan yang Sudah Dilakukan', 4],
                        ['rencanaTindakLanjut', 'Rencana Tindak Lanjut', 4],
                      ] as const
                    ).map(([key, label, rows]) => (
                      <div key={key}>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">{label}</label>
                          <CopyButton compact label="Salin" text={draft.payload[key]} />
                        </div>
                        <textarea
                          rows={rows}
                          value={draft.payload[key]}
                          onChange={(e) => updatePayload(key, e.target.value)}
                          className="w-full px-3 py-2 text-sm leading-relaxed border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                    ))}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-200">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Diperiksa Lab</label>
                        <SearchSelect
                          value={draft.payload.diperiksaLab}
                          onChange={(e) =>
                            updatePayload('diperiksaLab', e.target.value as 'Tidak' | 'Ya')
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Tidak">Tidak</option>
                          <option value="Ya">Ya</option>
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Respon &lt; 24 Jam</label>
                        <SearchSelect
                          value={draft.payload.respon24Jam}
                          onChange={(e) =>
                            updatePayload('respon24Jam', e.target.value as 'Ya' | 'Tidak')
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Ya">Ya</option>
                          <option value="Tidak">Tidak</option>
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Status KLB</label>
                        <SearchSelect
                          value={draft.payload.statusKlb}
                          onChange={(e) =>
                            updatePayload('statusKlb', e.target.value as 'Tidak' | 'Ya')
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Tidak">Tidak</option>
                          <option value="Ya">Ya</option>
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Kondisi Akhir Kasus</label>
                        <input
                          type="text"
                          value={draft.payload.kondisiAkhirKasus}
                          onChange={(e) => updatePayload('kondisiAkhirKasus', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Petugas Verifikator</label>
                        <input
                          type="text"
                          value={draft.payload.namaPetugasVerifikator}
                          onChange={(e) => updatePayload('namaPetugasVerifikator', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jenis Verifikasi</label>
                        <input
                          type="text"
                          value={draft.payload.jenisVerifikasi}
                          onChange={(e) => updatePayload('jenisVerifikasi', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {/* Print Target */}
      {draft && (
        <div className="print-only">
          <PrintAlertForm
            payload={draft.payload}
            profile={profile}
            noReferensiSkdr={draft.noReferensiSkdr}
          />
        </div>
      )}
    </div>
  );
}
