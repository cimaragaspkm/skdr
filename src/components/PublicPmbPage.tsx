import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  Send,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PMB_DISEASE_OPTIONS } from '../data/pmbCatalog';
import {
  checkPublicPmbDriveConfig,
  loadPmbFacilities,
  submitPublicPmbReport,
  uploadPublicPmbPhoto,
} from '../services/pmbService';
import type { PmbFacilityDoc, PmbPhotoItem } from '../types';
import { isoDateToDmy } from '../utils/fileParser';
import { compressImageForVision } from '../utils/imageCompress';
import { SearchableSelect } from './SearchableSelect';

const PMB_PROFILE_KEY = 'pmb_last_profile_v2';
const LAST_SUBMIT_KEY = 'pmb_last_submit_ms';
const COOLDOWN_MS = 4000;
const MAX_PHOTOS = 5;

interface SelectedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

export function PublicPmbPage() {
  const [facilities, setFacilities] = useState<PmbFacilityDoc[]>([]);
  const [loadingFacilities, setLoadingFacilities] = useState(true);
  const [driveWebhookReady, setDriveWebhookReady] = useState<boolean | null>(null);

  const [selectedFacilityId, setSelectedFacilityId] = useState('');
  const [kontakBidan, setKontakBidan] = useState('');
  const [tanggalIso, setTanggalIso] = useState(() => new Date().toISOString().slice(0, 10));

  const [totalKunjungan, setTotalKunjungan] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [catatan, setCatatan] = useState('');
  const [websiteHp, setWebsiteHp] = useState('');

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState<{
    tiketKode: string;
    tanggalLaporan: string;
    namaPmb: string;
    totalKunjungan: number;
    totalKasus: number;
    photoCount: number;
  } | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadPmbFacilities().catch(() => [] as PmbFacilityDoc[]),
      checkPublicPmbDriveConfig(),
    ]).then(([list, cfg]) => {
      if (!active) return;
      const activeList = list.filter((f) => f.aktif);
      setFacilities(activeList);
      setDriveWebhookReady(cfg.driveWebhookConfigured);
      setLoadingFacilities(false);

      try {
        const saved = localStorage.getItem(PMB_PROFILE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as {
            facilityId?: string;
            kontakBidan?: string;
          };
          if (parsed.facilityId && activeList.some((f) => f.id === parsed.facilityId)) {
            setSelectedFacilityId(parsed.facilityId);
          }
          if (parsed.kontakBidan) setKontakBidan(parsed.kontakBidan);
        }
      } catch {
        // abaikan
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Bersihkan URL preview agar hemat memori HP
  const photosRef = useRef<SelectedPhoto[]>([]);
  photosRef.current = photos;
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  const selectedFacility = useMemo(
    () => facilities.find((f) => f.id === selectedFacilityId) || null,
    [facilities, selectedFacilityId],
  );

  const facilityLabelOptions = useMemo(
    () => facilities.map((f) => `${f.namaPmb} — Desa ${f.desa}`),
    [facilities],
  );

  const selectedFacilityLabel = selectedFacility
    ? `${selectedFacility.namaPmb} — Desa ${selectedFacility.desa}`
    : '';

  const totalDiseaseTaps = useMemo(
    () => Object.values(counts).reduce((sum, n) => sum + (n || 0), 0),
    [counts],
  );

  function bumpDisease(skdrName: string, delta: number) {
    setCounts((prev) => {
      const next = Math.max(0, Math.min(200, (prev[skdrName] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[skdrName];
      else copy[skdrName] = next;
      return copy;
    });
    if (delta > 0 && totalKunjungan < totalDiseaseTaps + 1) {
      setTotalKunjungan(totalDiseaseTaps + 1);
    }
  }

  function handleAddPhotos(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      setErrorMsg('Pilih file foto berformat JPG, PNG, atau WebP.');
      return;
    }
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setErrorMsg(`Maksimal ${MAX_PHOTOS} foto per laporan.`);
      return;
    }
    const slice = incoming.slice(0, remaining);
    const added: SelectedPhoto[] = slice.map((file) => ({
      id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPhotos((prev) => [...prev, ...added]);
    if (incoming.length > remaining) {
      setErrorMsg(`Hanya ${remaining} foto pertama ditambahkan (maksimal ${MAX_PHOTOS} foto per laporan).`);
    }
  }

  function handleRemovePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function resetForm() {
    for (const p of photos) URL.revokeObjectURL(p.previewUrl);
    setPhotos([]);
    setTotalKunjungan(0);
    setCounts({});
    setCatatan('');
    setSubmitted(null);
    setErrorMsg('');
    setSubmitProgress('');
    setCopiedTicket(false);
    setTanggalIso(new Date().toISOString().slice(0, 10));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleCopyTicket() {
    if (!submitted) return;
    try {
      await navigator.clipboard.writeText(submitted.tiketKode);
      setCopiedTicket(true);
      window.setTimeout(() => setCopiedTicket(false), 2000);
    } catch {
      // abaikan
    }
  }

  const canSubmit = Boolean(selectedFacility && photos.length > 0 && driveWebhookReady !== false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (websiteHp.trim()) {
      setSubmitted({
        tiketKode: 'PMB-TERKIRIM',
        tanggalLaporan: isoDateToDmy(tanggalIso),
        namaPmb: selectedFacility?.namaPmb || '',
        totalKunjungan,
        totalKasus: totalDiseaseTaps,
        photoCount: photos.length,
      });
      return;
    }

    if (!selectedFacility) {
      setErrorMsg('Pilih nama PMB Anda dari daftar terlebih dahulu.');
      return;
    }

    if (photos.length === 0) {
      setErrorMsg('Wajib unggah minimal 1 foto buku kunjungan pasien sebelum mengirim laporan.');
      return;
    }

    if (driveWebhookReady === false) {
      setErrorMsg(
        'Pengunggahan foto otomatis ke Google Drive Puskesmas belum diaktifkan oleh admin. Hubungi petugas surveilans.',
      );
      return;
    }

    try {
      const lastMs = Number(localStorage.getItem(LAST_SUBMIT_KEY) || '0');
      if (lastMs && Date.now() - lastMs < COOLDOWN_MS) {
        setErrorMsg('Tunggu beberapa detik sebelum mengirim laporan berikutnya.');
        return;
      }
    } catch {
      // abaikan
    }

    const effectiveTotal = Math.max(totalKunjungan, totalDiseaseTaps);
    if (effectiveTotal === 0) {
      setErrorMsg('Isi Total Kunjungan hari ini (minimal 1 pasien, atau sesuaikan dengan buku kunjungan).');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedPhotos: PmbPhotoItem[] = [];
      let driveFolderId = selectedFacility.driveFolderId || '';

      for (let i = 0; i < photos.length; i += 1) {
        setSubmitProgress(`Mengompres & mengunggah foto buku (${i + 1}/${photos.length})...`);
        const compressed = await compressImageForVision(photos[i].file, 1600, 0.82);
        const up = await uploadPublicPmbPhoto({
          namaPmb: selectedFacility.namaPmb,
          driveFolderId,
          isoDate: tanggalIso,
          imageBase64: compressed.imageBase64,
          mimeType: compressed.mimeType,
        });
        uploadedPhotos.push(up.photo);
        if (up.driveFolderId) driveFolderId = up.driveFolderId;
      }

      setSubmitProgress('Menyimpan laporan PMB...');
      const tanggalLaporan = isoDateToDmy(tanggalIso);
      const res = await submitPublicPmbReport({
        tanggalLaporan,
        facilityId: selectedFacility.id,
        namaPmb: selectedFacility.namaPmb,
        desa: selectedFacility.desa,
        driveFolderId,
        totalKunjungan: effectiveTotal,
        counts,
        patients: [],
        photos: uploadedPhotos,
        catatan,
        namaBidan: selectedFacility.namaBidan || '',
        kontakBidan,
      });

      try {
        localStorage.setItem(
          PMB_PROFILE_KEY,
          JSON.stringify({
            facilityId: selectedFacility.id,
            kontakBidan: kontakBidan.trim(),
          }),
        );
        localStorage.setItem(LAST_SUBMIT_KEY, String(Date.now()));
      } catch {
        // abaikan
      }

      setSubmitted({
        tiketKode: res.tiketKode,
        tanggalLaporan: res.tanggalLaporan,
        namaPmb: selectedFacility.namaPmb,
        totalKunjungan: effectiveTotal,
        totalKasus: totalDiseaseTaps,
        photoCount: uploadedPhotos.length,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setErrorMsg(
        msg.includes('permission') || msg.includes('PERMISSION_DENIED')
          ? 'Laporan belum bisa disimpan. Periksa kelengkapan isian lalu coba lagi.'
          : msg || 'Gagal mengirim laporan. Periksa koneksi internet Anda lalu coba kembali.',
      );
    } finally {
      setSubmitting(false);
      setSubmitProgress('');
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="bg-[#0f4c5c] text-white">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-white text-[#0f4c5c] flex items-center justify-center shrink-0">
            <Stethoscope className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[#cde3e8] font-medium tracking-wide">
              UPTD Puskesmas Cimaragas · Jejaring PMB / Bidan Desa
            </div>
            <h1 className="text-lg sm:text-xl font-bold leading-snug">
              Lapor Cepat PMB (Jumlah + Foto Buku)
            </h1>
            <p className="text-xs text-[#d9ebf0] mt-0.5">
              Pilih PMB, tap jumlah kasus, lalu foto buku kunjungan · Tanpa perlu login
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 pb-14">
        {submitted ? (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center shadow-xs">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#ecfdf5] text-[#15803d] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Laporan PMB terkirim, terima kasih Ibu!
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              Laporan <strong>{submitted.namaPmb}</strong> tanggal{' '}
              <strong>{submitted.tanggalLaporan}</strong> — Total kunjungan{' '}
              <strong>{submitted.totalKunjungan}</strong> ({submitted.totalKasus} kasus SKDR) &amp;{' '}
              <strong>{submitted.photoCount} foto buku kunjungan</strong> sudah tersimpan rapi di
              arsip privat Puskesmas.
            </p>

            <div className="mt-5 p-4 rounded-lg bg-[#eef5f7] border border-[#cbdce1] inline-block w-full max-w-xs">
              <div className="text-xs text-[#0f4c5c] font-medium">Nomor Tiket</div>
              <div className="mt-1 text-lg font-mono font-bold text-slate-900">
                {submitted.tiketKode}
              </div>
              <button
                type="button"
                onClick={handleCopyTicket}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-slate-50"
              >
                {copiedTicket ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Nomor Tiket</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={resetForm}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642]"
              >
                Isi Laporan Tanggal Lain
              </button>
            </div>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {driveWebhookReady === false && (
              <div className="px-4 py-3 text-xs sm:text-sm text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-xl flex items-start gap-2.5">
                <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5 text-[#b45309]" />
                <div>
                  <div className="font-semibold">Penyimpanan Foto Google Drive Belum Diaktifkan</div>
                  <p className="mt-0.5 text-xs">
                    Admin Puskesmas perlu memasang link Apps Script pada pengaturan server agar foto
                    buku kunjungan dari halaman ini otomatis masuk ke folder privat Google Drive.
                  </p>
                </div>
              </div>
            )}

            {/* 1. Pilih PMB */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5">
              <div className="text-sm font-bold text-slate-900">1. Pilih PMB / Bidan Desa</div>

              {loadingFacilities ? (
                <div className="py-4 text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0f4c5c]" />
                  <span>Memuat daftar PMB...</span>
                </div>
              ) : facilities.length === 0 ? (
                <div className="px-3 py-3 text-xs text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-lg">
                  Daftar PMB belum ditambahkan oleh petugas Puskesmas. Silakan hubungi admin
                  surveilans untuk mendaftarkan nama PMB Anda di menu <strong>Pengelola PMB</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <SearchableSelect
                      label="Nama PMB"
                      required
                      value={selectedFacilityLabel}
                      options={facilityLabelOptions}
                      placeholder="Pilih nama PMB Anda..."
                      searchPlaceholder="Ketik nama PMB atau desa..."
                      onChange={(label) => {
                        const found = facilities.find(
                          (f) => `${f.namaPmb} — Desa ${f.desa}` === label,
                        );
                        setSelectedFacilityId(found ? found.id : '');
                      }}
                    />
                    {selectedFacility && (
                      <p className="mt-1 text-[11px] text-[#0f4c5c]">
                        Desa {selectedFacility.desa}
                        {selectedFacility.namaBidan ? ` · Bd. ${selectedFacility.namaBidan}` : ''}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="pmb-tgl" className="block text-xs font-medium text-slate-700 mb-1">
                      Tanggal Kunjungan <span className="text-[#b91c1c]">*</span>
                    </label>
                    <input
                      id="pmb-tgl"
                      type="date"
                      value={tanggalIso}
                      onChange={(e) => setTanggalIso(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="pmb-hp" className="block text-xs font-medium text-slate-700 mb-1">
                      No. WA Bidan (opsional)
                    </label>
                    <input
                      id="pmb-hp"
                      type="tel"
                      inputMode="tel"
                      maxLength={30}
                      value={kontakBidan}
                      onChange={(e) => setKontakBidan(e.target.value)}
                      placeholder="08..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Pilihan PMB akan tersimpan otomatis di HP ini agar lain kali tinggal tap saja.
              </p>
            </section>

            {/* 2. Total Kunjungan */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    2. Total Semua Kunjungan Hari Ini <span className="text-[#b91c1c]">*</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Termasuk KB, ANC, imunisasi, dan berobat umum (kode X Laporan W2).
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Kurangi total kunjungan"
                    onClick={() => setTotalKunjungan((v) => Math.max(0, v - 1))}
                    className="w-11 h-11 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center active:scale-95"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    aria-label="Total kunjungan"
                    value={totalKunjungan}
                    onChange={(e) =>
                      setTotalKunjungan(
                        Math.max(0, Math.min(500, Math.round(Number(e.target.value) || 0))),
                      )
                    }
                    className="w-20 h-11 text-center text-xl font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                  <button
                    type="button"
                    aria-label="Tambah total kunjungan"
                    onClick={() => setTotalKunjungan((v) => Math.min(500, v + 1))}
                    className="w-11 h-11 rounded-lg bg-[#0f4c5c] hover:bg-[#0a3642] text-white flex items-center justify-center active:scale-95"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </section>

            {/* 3. Tap Penyakit */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="mb-3">
                <div className="text-sm font-bold text-slate-900">
                  3. Tap Jumlah Penyakit SKDR
                </div>
                <p className="text-xs text-slate-500">
                  Biarkan 0 jika tidak ada kasus. Total kasus terketuk:{' '}
                  <strong className="text-[#0f4c5c] font-mono">{totalDiseaseTaps}</strong>
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {PMB_DISEASE_OPTIONS.map((d) => {
                  const val = counts[d.skdrName] || 0;
                  const active = val > 0;
                  return (
                    <div
                      key={d.kodeW2}
                      className={`rounded-xl border p-2.5 transition-all flex flex-col justify-between gap-2 ${
                        active
                          ? d.urgent
                            ? 'bg-[#fef2f2] border-[#b91c1c]'
                            : 'bg-[#eef5f7] border-[#0f4c5c]'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono text-slate-400">
                            {d.kodeW2}
                          </span>
                          {d.urgent && (
                            <span
                              className="w-2 h-2 rounded-full bg-[#b91c1c]"
                              title="Perlu perhatian cepat"
                            />
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight mt-0.5">
                          {d.shortLabel}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => bumpDisease(d.skdrName, -1)}
                          disabled={val === 0}
                          aria-label={`Kurangi ${d.shortLabel}`}
                          className="w-8 h-8 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-35 active:scale-95"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span
                          className={`text-lg font-mono font-bold tabular-nums ${
                            active
                              ? d.urgent
                                ? 'text-[#b91c1c]'
                                : 'text-[#0f4c5c]'
                              : 'text-slate-400'
                          }`}
                        >
                          {val}
                        </span>
                        <button
                          type="button"
                          onClick={() => bumpDisease(d.skdrName, 1)}
                          aria-label={`Tambah ${d.shortLabel}`}
                          className={`w-8 h-8 rounded-md flex items-center justify-center text-white active:scale-95 ${
                            d.urgent && active ? 'bg-[#b91c1c]' : 'bg-[#0f4c5c]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 4. WAJIB Upload Foto Buku Kunjungan */}
            <section
              className={`bg-white border-2 rounded-xl p-4 sm:p-5 space-y-3 ${
                photos.length === 0 ? 'border-[#fde68a]' : 'border-[#a7f3d0]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    4. Upload Foto Buku Kunjungan Pasien <span className="text-[#b91c1c]">* (Wajib)</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Data nama &amp; alamat pasien (BNBA) cukup difoto dari buku kunjungan — maksimal{' '}
                    {MAX_PHOTOS} halaman. File otomatis dinamai tanggal ({tanggalIso}).
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                    photos.length > 0
                      ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                      : 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]'
                  }`}
                >
                  {photos.length}/{MAX_PHOTOS} foto
                </span>
              </div>

              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleAddPhotos(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={galleryRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleAddPhotos(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={photos.length >= MAX_PHOTOS}
                  onClick={() => cameraRef.current?.click()}
                  className="py-3 px-4 text-sm font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" />
                  <span>Ambil Foto Buku (Kamera)</span>
                </button>
                <button
                  type="button"
                  disabled={photos.length >= MAX_PHOTOS}
                  onClick={() => galleryRef.current?.click()}
                  className="py-3 px-4 text-sm font-semibold text-[#0f4c5c] bg-[#eef5f7] hover:bg-[#dcebef] border border-[#cbdce1] rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Pilih dari Galeri</span>
                </button>
              </div>

              {photos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                  {photos.map((p, idx) => (
                    <div
                      key={p.id}
                      className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]"
                    >
                      <img
                        src={p.previewUrl}
                        alt={`Foto buku kunjungan ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-900/75 text-white rounded">
                        {idx === 0 ? `${tanggalIso}.jpg` : `${tanggalIso}_${String(idx + 1).padStart(2, '0')}.jpg`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(p.id)}
                        aria-label={`Hapus foto ${idx + 1}`}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-[#b91c1c] text-white flex items-center justify-center shadow"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#b45309] bg-[#fffbeb] border border-[#fde68a] rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Laporan belum bisa dikirim sebelum minimal 1 foto buku kunjungan diunggah.</span>
                </div>
              )}
            </section>

            {/* Catatan opsional */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <label htmlFor="pmb-catatan" className="block text-sm font-bold text-slate-900 mb-1">
                Catatan singkat <span className="text-slate-400 font-normal text-xs">(opsional)</span>
              </label>
              <textarea
                id="pmb-catatan"
                rows={2}
                maxLength={500}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Mis: ada 2 anak demam beruntun di Dusun Sirnarasa..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Foto buku kunjungan disimpan di arsip privat Puskesmas (tidak bisa dibuka oleh
                masyarakat umum).
              </p>
            </section>

            {/* Hidden honeypot */}
            <div aria-hidden="true" className="hidden">
              <label htmlFor="pmb-website-hp">Website</label>
              <input
                id="pmb-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHp}
                onChange={(e) => setWebsiteHp(e.target.value)}
              />
            </div>

            {errorMsg && (
              <div className="px-4 py-3 text-sm text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-lg flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !canSubmit}
              className="w-full py-3.5 px-5 text-base font-semibold text-white bg-[#0f4c5c] rounded-xl hover:bg-[#0a3642] transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 className="w-4.5 h-4.5 animate-spin" />
              ) : (
                <Send className="w-4.5 h-4.5" />
              )}
              <span>
                {submitting
                  ? submitProgress || 'Mengirim laporan...'
                  : photos.length === 0
                    ? 'Unggah Foto Buku Kunjungan Dulu'
                    : 'Kirim Laporan PMB'}
              </span>
            </button>
          </form>
        )}

        <footer className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span>UPTD Puskesmas Cimaragas · Jejaring PMB</span>
          <a href="/" className="inline-flex items-center gap-1 text-[#0f4c5c] hover:underline font-medium">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Halaman Petugas</span>
          </a>
        </footer>
      </main>
    </div>
  );
}
