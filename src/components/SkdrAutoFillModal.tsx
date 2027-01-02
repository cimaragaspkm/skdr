import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { EbsFormPayload, UnitProfile } from '../types';
import {
  buildSkdrAutoFillPayload,
  buildSkdrConsoleScript,
  downloadSkdrExtensionZip,
  sumSkdrAgeBuckets,
  validateSkdrAutoFillPayload,
} from '../utils/skdrAutoFill';

interface SkdrAutoFillModalProps {
  open: boolean;
  onClose: () => void;
  payload: EbsFormPayload;
  profile?: UnitProfile;
  nomorEbsResmi?: string;
  onNotify?: (text: string, kind?: 'ok' | 'err') => void;
}

type ModalTab = 'extension' | 'batch' | 'console' | 'review';

export function SkdrAutoFillModal({
  open,
  onClose,
  payload,
  profile,
  nomorEbsResmi = '',
  onNotify,
}: SkdrAutoFillModalProps) {
  const [tab, setTab] = useState<ModalTab>('extension');
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [showScriptPreview, setShowScriptPreview] = useState(false);

  const autoData = useMemo(
    () => buildSkdrAutoFillPayload(payload, nomorEbsResmi, profile),
    [payload, nomorEbsResmi, profile],
  );

  const issues = useMemo(() => validateSkdrAutoFillPayload(autoData), [autoData]);
  const ageSums = useMemo(() => sumSkdrAgeBuckets(autoData), [autoData]);
  const jsonText = useMemo(() => JSON.stringify(autoData, null, 2), [autoData]);
  const consoleScript = useMemo(
    () => buildSkdrConsoleScript(payload, nomorEbsArsipOrEmpty(nomorEbsResmi), profile),
    [payload, nomorEbsResmi, profile],
  );

  if (!open) return null;

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.filter((i) => i.level === 'warn').length;

  async function copyText(text: string, key: string, successMessage: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedKey(key);
    onNotify?.(successMessage, 'ok');
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? '' : prev));
    }, 2400);
  }

  function handleDownloadZip() {
    downloadSkdrExtensionZip();
    onNotify?.(
      'File AutoIsi-EBS-SKDR-Chrome.zip diunduh. Ekstrak folder lalu pasang di chrome://extensions.',
      'ok',
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0f4c5c] text-white px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold leading-tight">
                Auto-Isi Formulir EBS SKDR (Semi Auto-Pilot)
              </h2>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/15 border border-white/20">
                Tidak auto-Simpan
              </span>
            </div>
            <p className="text-xs text-white/85">
              Mengisi otomatis Tab 1 &amp; Tab 2 di{' '}
              <span className="font-mono">skdr.kemkes.go.id/form-ebs-new/add</span> berdasarkan{' '}
              <strong>{autoData.tab2.penyakitRumor || 'EBS'}</strong> ({autoData.tab2.jumlahKasus}{' '}
              kasus · tgl diketahui {autoData.tab1.tglDiketahui || '-'}).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pre-flight alert summary */}
        {issues.length > 0 && (
          <div
            className={`px-5 py-2.5 text-xs border-b shrink-0 flex items-start gap-2.5 ${
              errorCount > 0
                ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                : 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <strong>
                {errorCount > 0
                  ? `Ada ${errorCount} hal penting yang sebaiknya diperbaiki dulu`
                  : `Ada ${warnCount} catatan kecil sebelum mengisi SKDR`}
              </strong>
              <div>
                {issues[0].message}
                {issues.length > 1 ? ` (+${issues.length - 1} lainnya di tab "Cek Isian & Keamanan").` : ''}
              </div>
            </div>
          </div>
        )}

        {/* Tab Bar */}
        <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('extension')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border border-b-0 transition-colors ${
              tab === 'extension'
                ? 'bg-white text-[#0f4c5c] border-slate-200 -mb-px pb-[9px]'
                : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <Puzzle className="w-3.5 h-3.5" />
            <span>Ekstensi Chrome (v1.2.1)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('batch')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border border-b-0 transition-colors ${
              tab === 'batch'
                ? 'bg-white text-[#0f4c5c] border-slate-200 -mb-px pb-[9px]'
                : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Hapus &ldquo;Belum diupdate&rdquo;</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('console')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border border-b-0 transition-colors ${
              tab === 'console'
                ? 'bg-white text-[#0f4c5c] border-slate-200 -mb-px pb-[9px]'
                : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Script Console (F12)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('review')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border border-b-0 transition-colors ${
              tab === 'review'
                ? 'bg-white text-[#0f4c5c] border-slate-200 -mb-px pb-[9px]'
                : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              Cek Isian &amp; Keamanan
              {issues.length > 0 ? ` (${issues.length})` : ''}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm text-slate-700">
          {tab === 'extension' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#0f4c5c]/25 bg-[#eef5f7] p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-[#0f4c5c]">
                      Langkah Rutin (Setiap Input)
                    </div>
                    <p className="text-xs text-slate-700 mt-1">
                      Salin seluruh data formulir EBS ini dalam format JSON siap tempel ke ekstensi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        jsonText,
                        'json',
                        'Paket JSON auto-isi disalin. Buka halaman SKDR lalu tempel di ekstensi.',
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642] transition-colors"
                  >
                    {copiedKey === 'json' ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Paket JSON Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4" />
                        <span>Salin Paket Auto-Isi (JSON)</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      Pasang Sekali Saja
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Ekstensi Chrome v1.2 (Auto-Isi, hapus &ldquo;Belum diupdate&rdquo;, &amp;{' '}
                      <strong>Ganti Minggu Otomatis</strong> berdasarkan Tgl Upload &amp; Tgl
                      Periksa).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-semibold text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-lg hover:bg-[#eef5f7] transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Ekstensi v1.2.1 (.zip)</span>
                  </button>
                </div>
              </div>

              {/* Tutorial Pemula */}
              <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Tutorial Pemula — Pasang Ekstensi Chrome (Cukup 1x)
                </h3>
                <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-5 leading-relaxed">
                  <li>
                    Klik <strong>Download Ekstensi (.zip)</strong> di atas, lalu klik kanan file
                    ZIP tersebut → pilih <strong>Extract All / Ekstrak Semua</strong> ke folder yang
                    mudah diingat (misal: <code>Documents\AutoIsi-SKDR</code>).
                  </li>
                  <li>
                    Buka tab baru di Google Chrome, ketik{' '}
                    <code className="px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200">
                      chrome://extensions
                    </code>{' '}
                    lalu tekan <strong>Enter</strong>.
                  </li>
                  <li>
                    Aktifkan sakelar <strong>Developer mode / Mode Pengembang</strong> di pojok
                    kanan atas.
                  </li>
                  <li>
                    Klik tombol <strong>Load unpacked / Muat yang belum dibongkar</strong>, lalu
                    pilih folder hasil ekstrak yang di dalamnya ada file{' '}
                    <code>manifest.json</code>.
                  </li>
                  <li>
                    Klik ikon puzzle (ekstensi) di pojok kanan atas Chrome, lalu tekan ikon{' '}
                    <strong>Pin</strong> di sebelah <strong>Auto-Isi EBS SKDR</strong> supaya selalu
                    muncul.
                  </li>
                </ol>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Cara Pakai Setiap Kali Lapor ke SKDR
                </h3>
                <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-5 leading-relaxed">
                  <li>
                    Klik tombol <strong>Salin Paket Auto-Isi (JSON)</strong> di atas.
                  </li>
                  <li>
                    Buka halaman tambah EBS SKDR (login seperti biasa terlebih dahulu), pastikan
                    alamatnya berakhiran <code>/form-ebs-new/add</code>.
                  </li>
                  <li>
                    Klik ikon ekstensi <strong>Auto-Isi EBS SKDR</strong> di kanan atas Chrome →
                    klik <strong>Tempel Clipboard</strong> → klik{' '}
                    <strong>Isi Otomatis Form SKDR</strong>.
                  </li>
                  <li>
                    Periksa kembali isian di <strong>Tab 1 (Informasi Dasar)</strong> dan{' '}
                    <strong>Tab 2 (Informasi Penyakit)</strong>, lalu klik{' '}
                    <strong>Simpan / Simpan Dan Keluar</strong> sendiri.
                  </li>
                </ol>
                <div className="pt-1">
                  <a
                    href="https://skdr.kemkes.go.id/form-ebs-new/add"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Halaman Tambah EBS di Web SKDR</span>
                  </a>
                </div>
              </div>
            </>
          )}

          {tab === 'console' && (
            <>
              <div className="rounded-lg border border-[#0f4c5c]/25 bg-[#eef5f7] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-md">
                  <div className="text-xs font-bold uppercase tracking-wide text-[#0f4c5c]">
                    Tanpa Pasang Ekstensi (Cepat Sekali Pakai)
                  </div>
                  <p className="text-xs text-slate-700">
                    Script di bawah sudah memuat seluruh nilai formulir EBS ini. Tinggal salin lalu
                    tempel di Console DevTools Chrome (<code>F12</code>).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      consoleScript,
                      'script',
                      'Script Console siap tempel berhasil disalin.',
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642] transition-colors shrink-0"
                >
                  {copiedKey === 'script' ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Script Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4" />
                      <span>Salin Script Siap Tempel</span>
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Tutorial Pemula — Cara Menempel di Console (F12)
                </h3>
                <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-5 leading-relaxed">
                  <li>
                    Klik tombol <strong>Salin Script Siap Tempel</strong> di atas.
                  </li>
                  <li>
                    Buka halaman{' '}
                    <a
                      href="https://skdr.kemkes.go.id/form-ebs-new/add"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#0f4c5c] hover:underline"
                    >
                      skdr.kemkes.go.id/form-ebs-new/add
                    </a>{' '}
                    di Chrome (setelah login).
                  </li>
                  <li>
                    Tekan tombol <strong>F12</strong> di keyboard (atau klik kanan di ruang kosong →{' '}
                    <strong>Inspect / Periksa</strong>).
                  </li>
                  <li>
                    Pilih tab <strong>Console</strong> di panel yang muncul.
                  </li>
                  <li>
                    Jika Chrome menampilkan peringatan <em>&ldquo;Don&apos;t paste code...&rdquo;</em>,
                    ketik persis:{' '}
                    <code className="px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200">
                      allow pasting
                    </code>{' '}
                    lalu tekan <strong>Enter</strong>. (Ini hanya perlu sekali.)
                  </li>
                  <li>
                    Tekan <strong>Ctrl + V</strong> lalu tekan <strong>Enter</strong>. Tunggu 1–2
                    detik hingga banner biru <strong>Auto-Isi EBS Selesai</strong> muncul di pojok
                    kanan bawah layar SKDR.
                  </li>
                  <li>
                    Cek Tab 1 &amp; Tab 2, pastikan semuanya tepat, lalu klik{' '}
                    <strong>Simpan</strong> sendiri.
                  </li>
                </ol>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowScriptPreview((v) => !v)}
                  className="w-full px-4 py-2.5 bg-slate-50 text-left text-xs font-semibold text-slate-700 flex items-center justify-between hover:bg-slate-100 transition-colors"
                >
                  <span>Lihat Isi Script (Opsional / Untuk Dicek)</span>
                  <span className="text-[#0f4c5c]">
                    {showScriptPreview ? 'Sembunyikan' : 'Tampilkan'}
                  </span>
                </button>
                {showScriptPreview && (
                  <pre className="p-3 bg-slate-900 text-slate-100 text-[10.5px] font-mono overflow-x-auto max-h-60 leading-relaxed">
                    {consoleScript}
                  </pre>
                )}
              </div>
            </>
          )}

          {tab === 'review' && (
            <>
              {issues.length === 0 ? (
                <div className="rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-3.5 flex items-center gap-2.5 text-xs text-[#166534]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Semua validasi awal aman: jumlah umur cocok dengan jumlah kasus, tanggal
                    diketahui valid, dan kolom wajib sudah terisi.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  {issues.map((item, idx) => (
                    <div
                      key={idx}
                      className={`rounded-lg border p-3 flex items-start gap-2.5 text-xs ${
                        item.level === 'error'
                          ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                          : 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{item.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Ringkasan Kolom yang Akan Diisi Otomatis
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Pelapor &amp; HP</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {autoData.tab1.namaPelapor || '-'} · {autoData.tab1.noHpPelapor || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Status &amp; Tgl Diketahui</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {autoData.tab1.statusKejadian || '-'} · {autoData.tab1.tglDiketahui || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Sumber Info / Verifikasi</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {autoData.tab1.sumberInformasi || '-'} /{' '}
                      {autoData.tab1.sumberVerifikasi || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Prov / Kab / Kec (14–16)</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {!autoData.tab1.provinsiDomisili && !autoData.tab1.kabKotaDomisili ? (
                        <em className="text-slate-500">Dikosongkan (campuran / luar wilayah)</em>
                      ) : (
                        `${autoData.tab1.provinsiDomisili || '-'} / ${autoData.tab1.kabKotaDomisili || '-'} / ${autoData.tab1.kecamatanDomisili || '-'}`
                      )}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">17. Alamat Domisili</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {autoData.tab1.alamatDomisiliKasus || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Penyakit Rumor / Verif</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      {autoData.tab2.penyakitRumor || '-'} /{' '}
                      {autoData.tab2.penyakitTerverifikasi || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Kasus / Kematian / Umur</span>
                    <span className="col-span-2 font-medium text-slate-900 tabular-nums">
                      {autoData.tab2.jumlahKasus} kasus · {autoData.tab2.jumlahKematian} meninggal ·
                      Tabel umur: {ageSums.total} (L {ageSums.pria} + P {ageSums.wanita})
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Kronologi (CKEditor)</span>
                    <span className="col-span-2 text-slate-800 line-clamp-2">
                      {autoData.tab2.informasiKronologi || '-'}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">Lab / Tata Laksana</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      Lab: {autoData.tab2.lab.status || '-'} · Tata Laksana:{' '}
                      {autoData.tab2.tataLaksana.status || '-'} (
                      {autoData.tab2.tataLaksana.jenis || '-'} ·{' '}
                      {autoData.tab2.tataLaksana.tgl || '-'})
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">C. Status KLB (22–30)</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      KLB: {autoData.tab2.klb.memenuhiKriteria || '-'} · W1:{' '}
                      {autoData.tab2.klb.formW1 || '-'} · SK KLB:{' '}
                      {autoData.tab2.klb.skKlb || '-'} · Tgl PE:{' '}
                      {autoData.tab2.klb.tglPe || '-'} · TGC:{' '}
                      {autoData.tab2.klb.skTgc || '-'} ({autoData.tab2.klb.tglTgc || '-'})
                    </span>
                  </div>
                  <div className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <span className="text-slate-500">D. Tindakan (34–40)</span>
                    <span className="col-span-2 font-medium text-slate-900">
                      Faktor Risiko: {autoData.tab2.tindakan.faktorRisikoStatus || '-'} (
                      {autoData.tab2.tindakan.tglFaktorRisiko || '-'}) · Komunikasi:{' '}
                      {autoData.tab2.tindakan.komunikasiRisikoStatus || '-'} (
                      {autoData.tab2.tindakan.tglPenyuluhan || '-'}) · LP/LS:{' '}
                      {autoData.tab2.tindakan.koordinasiLintasStatus || '-'} (
                      {autoData.tab2.tindakan.tglKoordLp || '-'})
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs text-slate-700">
                <div className="flex items-center gap-1.5 font-bold text-[#0f4c5c]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Jaminan Keamanan Semi Auto-Pilot</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 leading-relaxed">
                  <li>Tidak pernah menyimpan username atau kata sandi akun SKDR Kemenkes Anda.</li>
                  <li>Tidak mengirim data pasien ke server pihak ketiga mana pun.</li>
                  <li>
                    Tidak pernah mengklik tombol <strong>Simpan</strong> atau{' '}
                    <strong>Simpan Dan Keluar</strong> otomatis — petugas tetap wajib memeriksa
                    ulang isian sebelum mengirim laporan resmi.
                  </li>
                  <li>
                    Menggunakan ID kolom asli halaman SKDR termasuk penyesuaian otomatis dropdown
                    AJAX Kecamatan Domisili, editor teks kaya CKEditor kronologi, 22 kolom umur, dan
                    typo bawaan ID SKDR (<code>l_sts_kominikasi_resiko</code>,{' '}
                    <code>l_sts_kood_lintas</code>).
                  </li>
                </ul>
              </div>
            </>
          )}

          {tab === 'batch' && (
            <>
              <div className="rounded-lg border border-[#0f4c5c]/25 bg-[#eef5f7] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-lg">
                  <div className="text-xs font-bold uppercase tracking-wide text-[#0f4c5c]">
                    Otomatis Klik Edit &rarr; Simpan Dan Keluar (Ekstensi v1.2)
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Khusus di halaman daftar{' '}
                    <span className="font-mono">skdr.kemkes.go.id/form-ebs-new</span> untuk
                    menghilangkan tulisan <strong>&ldquo;Belum diupdate&rdquo;</strong> satu per satu
                    secara otomatis. Fitur ini ada di dalam <strong>Ekstensi Chrome v1.2</strong>{' '}
                    (sekarang juga sudah dilengkapi tab <strong>Ganti Minggu</strong> khusus filter
                    Tgl Upload &amp; hitung minggu otomatis dari Tgl Periksa).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642] transition-colors shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Ekstensi v1.2.1 (.zip)</span>
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Cara Update dari v1.0 / v1.1 (Bila Sudah Pernah Pasang)
                </h3>
                <ol className="text-xs text-slate-700 space-y-1.5 list-decimal pl-5 leading-relaxed">
                  <li>
                    Ekstrak file ZIP v1.2 di atas ke folder ekstensi lama Anda (pilih{' '}
                    <strong>Replace / Timpa semua file</strong>).
                  </li>
                  <li>
                    Buka{' '}
                    <code className="px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200">
                      chrome://extensions
                    </code>{' '}
                    lalu klik tombol <strong>Reload (panah melingkar)</strong> pada{' '}
                    <strong>Auto-Isi EBS SKDR</strong>.
                  </li>
                  <li>
                    Refresh tab{' '}
                    <a
                      href="https://skdr.kemkes.go.id/form-ebs-new"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#0f4c5c] hover:underline"
                    >
                      skdr.kemkes.go.id/form-ebs-new
                    </a>
                    .
                  </li>
                </ol>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Cara Pakai untuk Menghapus &ldquo;Belum diupdate&rdquo;
                </h3>
                <ol className="text-xs text-slate-700 space-y-1.5 list-decimal pl-5 leading-relaxed">
                  <li>
                    Buka halaman daftar{' '}
                    <span className="font-mono">skdr.kemkes.go.id/form-ebs-new</span> dan tunggu
                    tabel data selesai muncul.
                  </li>
                  <li>
                    Klik ikon ekstensi <strong>Auto-Isi EBS SKDR</strong> di kanan atas Chrome —
                    otomatis membuka tab <strong>Hapus &ldquo;Belum diupdate&rdquo;</strong> dan
                    menampilkan jumlah barisnya.
                  </li>
                  <li>
                    Pilih batas maksimal baris (<strong>5</strong>, <strong>10</strong>,{' '}
                    <strong>20</strong>, atau <strong>Semua</strong>).
                  </li>
                  <li>
                    Klik <strong>Mulai Edit &rarr; Simpan &amp; Keluar</strong>. Bilah progres akan
                    muncul di pojok kanan bawah layar SKDR lengkap dengan tombol merah{' '}
                    <strong>Hentikan</strong>.
                  </li>
                </ol>
              </div>

              <div className="rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-xs text-[#92400e] space-y-1">
                <div className="font-bold">Catatan Keamanan &amp; Validasi:</div>
                <ul className="list-disc pl-5 space-y-0.5 leading-relaxed">
                  <li>
                    Pada halaman tambah baru (<code>/form-ebs-new/add</code>), ekstensi{' '}
                    <strong>tetap tidak pernah</strong> mengklik Simpan otomatis.
                  </li>
                  <li>
                    Jika ada baris lama yang gagal validasi SKDR (misalnya kolom{' '}
                    <em>Prop/Kab Domisili</em> bernilai <code>0</code> atau tanggal &gt; 30 hari),
                    ekstensi otomatis <strong>melewati baris tersebut</strong> dan mencatatnya agar
                    tidak macet — silakan cek baris yang dilewati secara manual.
                  </li>
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Format terverifikasi dari HTML <span className="font-mono">form-ebs-new/add</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

function nomorEbsArsipOrEmpty(val?: string): string {
  return (val || '').trim();
}
