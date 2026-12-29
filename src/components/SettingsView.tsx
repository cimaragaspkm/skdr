import { RotateCcw, Save, Stamp, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { KAB_KOTA_OPTIONS, PROVINSI_OPTIONS } from '../data/skdrCatalog';
import type { KopTtdConfig, UnitProfile } from '../types';
import {
  DEFAULT_KOP_TTD_CONFIG,
  DEFAULT_PRINT_ASSET_URLS,
  normalizeKopTtdConfig,
  resizeImageFileToDataUrl,
} from '../utils/printAssets';
import { OfficialKopSurat, OfficialSignatureBlock } from './OfficialPrintParts';
import { SearchSelect } from './SearchSelect';

interface SettingsViewProps {
  profile: UnitProfile;
  userEmail: string;
  onSaveProfile: (profile: UnitProfile) => Promise<void>;
  saving: boolean;
}

type AssetKey =
  | 'logoDataUrl'
  | 'ttdKepalaDataUrl'
  | 'ttdPelaporDataUrl'
  | 'stempelDataUrl';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = 'mm',
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-600">{label}</span>
        <span className="font-mono tabular-nums text-slate-800">
          {step < 1 ? value.toFixed(2) : value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#0f4c5c] h-1.5 bg-slate-200 rounded-lg cursor-pointer"
      />
    </div>
  );
}

export function SettingsView({
  profile,
  userEmail,
  onSaveProfile,
  saving,
}: SettingsViewProps) {
  const [form, setForm] = useState<UnitProfile>(() => ({
    ...profile,
    kopTtdConfig: normalizeKopTtdConfig(profile.kopTtdConfig),
  }));
  const [savedOk, setSavedOk] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [uploadingAsset, setUploadingAsset] = useState<AssetKey | null>(null);

  useEffect(() => {
    setForm({
      ...profile,
      kopTtdConfig: normalizeKopTtdConfig(profile.kopTtdConfig),
    });
  }, [profile]);

  const cfg = normalizeKopTtdConfig(form.kopTtdConfig);

  function updateCfg<K extends keyof KopTtdConfig>(key: K, value: KopTtdConfig[K]) {
    setForm((prev) => ({
      ...prev,
      kopTtdConfig: {
        ...normalizeKopTtdConfig(prev.kopTtdConfig),
        [key]: value,
      },
    }));
  }

  async function handleUploadImage(key: AssetKey, file: File | undefined) {
    if (!file) return;
    setAssetError(null);
    setUploadingAsset(key);
    try {
      const maxChars = key === 'stempelDataUrl' ? 260000 : 185000;
      const maxDim = key === 'logoDataUrl' ? 420 : 540;
      const dataUrl = await resizeImageFileToDataUrl(file, maxDim, maxChars);
      setForm((prev) => ({ ...prev, [key]: dataUrl }));
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : 'Gagal memuat file gambar.');
    } finally {
      setUploadingAsset(null);
    }
  }

  function handleResetImage(key: AssetKey) {
    setAssetError(null);
    setForm((prev) => ({ ...prev, [key]: '' }));
  }

  function handleResetLayout() {
    setForm((prev) => ({
      ...prev,
      kopTtdConfig: { ...DEFAULT_KOP_TTD_CONFIG },
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedOk(false);
    setAssetError(null);
    await onSaveProfile({
      ...form,
      kopTtdConfig: normalizeKopTtdConfig(form.kopTtdConfig),
    });
    setSavedOk(true);
    window.setTimeout(() => setSavedOk(false), 2400);
  }

  const today = new Date();
  const todayLabel = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;

  const assetCards: Array<{
    key: AssetKey;
    title: string;
    subtitle: string;
    defaultUrl: string;
    showKey: 'showLogo' | 'showTtdKepala' | 'showTtdPelapor' | 'showStempel';
  }> = [
    {
      key: 'logoDataUrl',
      title: 'Logo Kop Surat',
      subtitle: 'Bawaan: Logo_Kop_Surat_Ciamis.png',
      defaultUrl: DEFAULT_PRINT_ASSET_URLS.logo,
      showKey: 'showLogo',
    },
    {
      key: 'ttdKepalaDataUrl',
      title: 'TTD Kepala Puskesmas',
      subtitle: 'Bawaan: TTD_KAPUS_WIDIA.png',
      defaultUrl: DEFAULT_PRINT_ASSET_URLS.ttdKepala,
      showKey: 'showTtdKepala',
    },
    {
      key: 'ttdPelaporDataUrl',
      title: 'TTD Petugas Surveilans',
      subtitle: 'Bawaan: TTD_Rian_2025_Hitam.png',
      defaultUrl: DEFAULT_PRINT_ASSET_URLS.ttdPelapor,
      showKey: 'showTtdPelapor',
    },
    {
      key: 'stempelDataUrl',
      title: 'Stempel Puskesmas',
      subtitle: 'Bawaan: Stempel_PKM_New_158.png',
      defaultUrl: DEFAULT_PRINT_ASSET_URLS.stempel,
      showKey: 'showStempel',
    },
  ];

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl">
      {/* IDENTITAS & PENANDATANGAN */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Identitas Puskesmas &amp; Pejabat Penandatangan
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Dipakai otomatis pada Kop Surat, formulir EBS, Verifikasi Alert, dan PDF siap kirim SKDR.
            Akun masuk: <span className="font-mono text-xs text-slate-700">{userEmail}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Unit Pelapor</label>
            <input
              type="text"
              value={form.unitPelapor}
              onChange={(e) => setForm({ ...form, unitPelapor: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Unit Pelapor</label>
            <input
              type="text"
              value={form.jenisUnitPelapor}
              onChange={(e) => setForm({ ...form, jenisUnitPelapor: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Provinsi</label>
            <SearchSelect
              value={form.provinsi}
              onChange={(e) => setForm({ ...form, provinsi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {PROVINSI_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </SearchSelect>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kab/Kota</label>
            <SearchSelect
              value={form.kabKota}
              onChange={(e) => setForm({ ...form, kabKota: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {KAB_KOTA_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </SearchSelect>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kecamatan</label>
            <input
              type="text"
              value={form.kecamatan}
              onChange={(e) => setForm({ ...form, kecamatan: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">No. HP / WA Pelapor</label>
            <input
              type="text"
              value={form.noHpPelapor}
              onChange={(e) => setForm({ ...form, noHpPelapor: e.target.value })}
              placeholder="08xxxxxxxxxx"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alamat Kop Surat Puskesmas
            </label>
            <input
              type="text"
              value={form.alamatUnit}
              onChange={(e) => setForm({ ...form, alamatUnit: e.target.value })}
              placeholder="Jl. Raya Cimaragas No. ..., Kab. Ciamis"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Kepala UPTD Puskesmas
            </label>
            <input
              type="text"
              value={form.namaKepala}
              onChange={(e) => setForm({ ...form, namaKepala: e.target.value })}
              placeholder="dr. / Hj. Widia..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NIP Kepala Puskesmas
            </label>
            <input
              type="text"
              value={form.nipKepala}
              onChange={(e) => setForm({ ...form, nipKepala: e.target.value })}
              placeholder="19xxxxxxxxxxxxxxx"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Petugas Surveilans / Pelapor
            </label>
            <input
              type="text"
              value={form.namaPelapor}
              onChange={(e) => setForm({ ...form, namaPelapor: e.target.value })}
              placeholder="Rian Rimenda, S.KM"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NIP Petugas Surveilans
            </label>
            <input
              type="text"
              value={form.nipPelapor}
              onChange={(e) => setForm({ ...form, nipPelapor: e.target.value })}
              placeholder="199xxxxxxxxxxxxxxx"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
            />
          </div>
        </div>
      </section>

      {/* PENGELOLAAN LOGO KOP, TTD & STEMPEL */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Stamp className="w-4 h-4 text-[#0f4c5c]" />
              <span>Logo Kop Surat, Tanda Tangan &amp; Stempel</span>
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              File bawaan sudah terpasang otomatis. Anda dapat mengganti PNG kapan saja (misal saat
              pergantian Kepala Puskesmas), menyembunyikan, atau mengatur posisi dan ukurannya agar
              pas di PDF maupun hasil cetak.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetLayout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Posisi &amp; Ukuran</span>
          </button>
        </div>

        {assetError && (
          <div className="px-3 py-2 text-xs rounded-md border bg-[#fef2f2] border-[#fecaca] text-[#b91c1c]">
            {assetError}
          </div>
        )}

        {/* Kartu Kelola 4 Aset Gambar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {assetCards.map((item) => {
            const customVal = form[item.key];
            const activeSrc = customVal || item.defaultUrl;
            const isShown = cfg[item.showKey];
            return (
              <div
                key={item.key}
                className="border border-slate-200 rounded-md p-3 flex flex-col justify-between gap-2.5 bg-slate-50/50"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                      <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                        {customVal ? 'File kustom terunggah' : item.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="h-20 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                    <img
                      src={activeSrc}
                      alt={item.title}
                      className={`max-h-full max-w-full object-contain transition-opacity ${
                        isShown ? 'opacity-100' : 'opacity-30'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isShown}
                      onChange={(e) => updateCfg(item.showKey, e.target.checked)}
                      className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                    />
                    <span>Tampilkan di surat</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-xs font-medium text-[#0f4c5c] bg-white border border-[#0f4c5c]/30 rounded hover:bg-[#eef5f7] cursor-pointer whitespace-nowrap">
                      <Upload className="w-3 h-3" />
                      <span>{uploadingAsset === item.key ? 'Memuat...' : 'Ganti PNG'}</span>
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        className="sr-only"
                        onChange={(e) => {
                          void handleUploadImage(item.key, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {customVal && (
                      <button
                        type="button"
                        onClick={() => handleResetImage(item.key)}
                        className="px-2 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                        title="Kembali ke file bawaan"
                      >
                        Bawaan
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Mode Warna & Sasaran Stempel */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-slate-200 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cfg.logoGrayscale}
              onChange={(e) => updateCfg('logoGrayscale', e.target.checked)}
              className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
            />
            <span>Logo Kop Hitam-Putih</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cfg.ttdGrayscale}
              onChange={(e) => updateCfg('ttdGrayscale', e.target.checked)}
              className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
            />
            <span>TTD &amp; Stempel Hitam-Putih (1 warna)</span>
          </label>
          <div className="inline-flex items-center gap-2">
            <span className="text-slate-600">Letak Stempel:</span>
            <SearchSelect
              value={cfg.stempelTarget}
              onChange={(e) =>
                updateCfg('stempelTarget', e.target.value === 'pelapor' ? 'pelapor' : 'kepala')
              }
              className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="kepala">Sisi Kepala Puskesmas (Kiri)</option>
              <option value="pelapor">Sisi Petugas Surveilans (Kanan)</option>
            </SearchSelect>
          </div>
        </div>

        {/* Kontrol Geser & Ukuran */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-200">
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">Posisi &amp; Ukuran Logo Kop</div>
            <SliderRow
              label="Lebar Logo"
              value={cfg.logoWidthMm}
              min={8}
              max={30}
              onChange={(v) => updateCfg('logoWidthMm', v)}
            />
            <SliderRow
              label="Geser Kiri / Kanan"
              value={cfg.logoOffsetXMm}
              min={-15}
              max={20}
              onChange={(v) => updateCfg('logoOffsetXMm', v)}
            />
            <SliderRow
              label="Geser Atas / Bawah"
              value={cfg.logoOffsetYMm}
              min={-10}
              max={12}
              onChange={(v) => updateCfg('logoOffsetYMm', v)}
            />
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">TTD Kepala Puskesmas</div>
            <SliderRow
              label="Lebar TTD"
              value={cfg.ttdKepalaWidthMm}
              min={16}
              max={68}
              onChange={(v) => updateCfg('ttdKepalaWidthMm', v)}
            />
            <SliderRow
              label="Geser Kiri / Kanan"
              value={cfg.ttdKepalaOffsetXMm}
              min={-30}
              max={30}
              onChange={(v) => updateCfg('ttdKepalaOffsetXMm', v)}
            />
            <SliderRow
              label="Geser Atas / Bawah"
              value={cfg.ttdKepalaOffsetYMm}
              min={-22}
              max={16}
              onChange={(v) => updateCfg('ttdKepalaOffsetYMm', v)}
            />
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">TTD Petugas Surveilans</div>
            <SliderRow
              label="Lebar TTD"
              value={cfg.ttdPelaporWidthMm}
              min={16}
              max={68}
              onChange={(v) => updateCfg('ttdPelaporWidthMm', v)}
            />
            <SliderRow
              label="Geser Kiri / Kanan"
              value={cfg.ttdPelaporOffsetXMm}
              min={-30}
              max={30}
              onChange={(v) => updateCfg('ttdPelaporOffsetXMm', v)}
            />
            <SliderRow
              label="Geser Atas / Bawah"
              value={cfg.ttdPelaporOffsetYMm}
              min={-22}
              max={16}
              onChange={(v) => updateCfg('ttdPelaporOffsetYMm', v)}
            />
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">Stempel Puskesmas</div>
            <SliderRow
              label="Diameter Stempel"
              value={cfg.stempelSizeMm}
              min={16}
              max={54}
              onChange={(v) => updateCfg('stempelSizeMm', v)}
            />
            <SliderRow
              label="Geser Kiri / Kanan"
              value={cfg.stempelOffsetXMm}
              min={-45}
              max={45}
              onChange={(v) => updateCfg('stempelOffsetXMm', v)}
            />
            <SliderRow
              label="Geser Atas / Bawah"
              value={cfg.stempelOffsetYMm}
              min={-22}
              max={16}
              onChange={(v) => updateCfg('stempelOffsetYMm', v)}
            />
            <SliderRow
              label="Kepekatan (Opacity)"
              value={cfg.stempelOpacity}
              min={0.25}
              max={1}
              step={0.05}
              unit=""
              onChange={(v) => updateCfg('stempelOpacity', v)}
            />
          </div>
        </div>

        {/* Live Preview */}
        <div className="pt-4 border-t border-slate-200 space-y-2">
          <div className="text-xs font-semibold text-slate-700">
            Pratinjau Langsung Kop Surat &amp; Blok Tanda Tangan (Skala Kertas A4)
          </div>
          <div className="bg-slate-100 p-4 rounded-md overflow-x-auto">
            <div className="w-[182mm] mx-auto bg-white border border-black p-5 text-black">
              <OfficialKopSurat profile={form} />
              <div className="my-4 border-t border-dashed border-slate-300 text-center pt-2 text-[8pt] text-slate-400">
                [ Isi Formulir EBS / Verifikasi Alert ]
              </div>
              <OfficialSignatureBlock
                profile={form}
                dateLabel={todayLabel}
                rightRole="Petugas Surveilans,"
                rightName={form.namaPelapor}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving || uploadingAsset !== null}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </button>
        {savedOk && (
          <span className="text-xs font-medium text-[#15803d]">
            Pengaturan, Kop, TTD &amp; Stempel tersimpan.
          </span>
        )}
      </div>
    </form>
  );
}
