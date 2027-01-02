import {
  Check,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CIMARAGAS_VILLAGE_DIRECTORY } from '../data/sbmCatalog';
import type { CustomDusunItem, UnitProfile } from '../types';
import {
  formatRtRwLabel,
  getAddressEntryKey,
  normalizeCustomDusuns,
  normalizeVillageKey,
  OFFICIAL_DESA_NAMES,
  saveCustomDusunMappings,
} from '../utils/addressNormalizer';
import { SearchSelect } from './SearchSelect';

interface AddressManagerViewProps {
  profile: UnitProfile;
  saving: boolean;
  onSaveAddresses: (next: CustomDusunItem[]) => Promise<void>;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

function makeAddressId(): string {
  return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isOfficialDesa(desa: string): boolean {
  const key = normalizeVillageKey(desa);
  return OFFICIAL_DESA_NAMES.some((name) => normalizeVillageKey(name) === key);
}

export function AddressManagerView({
  profile,
  saving,
  onSaveAddresses,
  onNotify,
}: AddressManagerViewProps) {
  const entries = useMemo(
    () => normalizeCustomDusuns(profile.customDusuns || []),
    [profile.customDusuns],
  );

  const defaultKec = profile.kecamatan || 'Cimaragas';
  const defaultKab = profile.kabKota || 'KAB. CIAMIS';
  const defaultProv = profile.provinsi || 'JAWA BARAT';

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [desa, setDesa] = useState('');
  const [dusun, setDusun] = useState('');
  const [rw, setRw] = useState('');
  const [rt, setRt] = useState('');
  const [kecamatan, setKecamatan] = useState(defaultKec);
  const [kabKota, setKabKota] = useState(defaultKab);
  const [provinsi, setProvinsi] = useState(defaultProv);
  const [catatan, setCatatan] = useState('');
  const [showRegionFields, setShowRegionFields] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterDesa, setFilterDesa] = useState<string>('ALL');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const desaOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const d of OFFICIAL_DESA_NAMES) {
      const k = normalizeVillageKey(d);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(d);
      }
    }
    for (const item of entries) {
      const k = normalizeVillageKey(item.desa);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(item.desa);
      }
    }
    return list;
  }, [entries]);

  const outsideDesaCount = useMemo(
    () =>
      new Set(
        entries
          .filter((e) => !isOfficialDesa(e.desa))
          .map((e) => normalizeVillageKey(e.desa)),
      ).size,
    [entries],
  );

  // Statistik ringkas
  const stats = useMemo(() => {
    const dusunSet = new Set<string>();
    let rtRwCount = 0;
    for (const v of CIMARAGAS_VILLAGE_DIRECTORY) {
      for (const d of v.dusuns) {
        dusunSet.add(`${normalizeVillageKey(v.desa)}|${normalizeVillageKey(d)}`);
      }
    }
    for (const e of entries) {
      dusunSet.add(`${normalizeVillageKey(e.desa)}|${normalizeVillageKey(e.dusun)}`);
      if (e.rt || e.rw) rtRwCount += 1;
    }
    return {
      officialDesaCount: OFFICIAL_DESA_NAMES.length,
      totalDusun: dusunSet.size,
      rtRwCount,
      customCount: entries.length,
    };
  }, [entries]);

  // Daftar gabungan per desa untuk ditampilkan
  const groupedSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<
      string,
      {
        desa: string;
        isOfficial: boolean;
        builtIns: string[];
        customs: CustomDusunItem[];
      }
    >();

    for (const v of CIMARAGAS_VILLAGE_DIRECTORY) {
      map.set(normalizeVillageKey(v.desa), {
        desa: v.desa,
        isOfficial: true,
        builtIns: [...v.dusuns],
        customs: [],
      });
    }

    for (const item of entries) {
      const key = normalizeVillageKey(item.desa);
      const existing = map.get(key);
      if (existing) {
        existing.customs.push(item);
      } else {
        map.set(key, {
          desa: item.desa,
          isOfficial: false,
          builtIns: [],
          customs: [item],
        });
      }
    }

    const sections = Array.from(map.values()).filter((sec) => {
      if (filterDesa === 'OUTSIDE') return !sec.isOfficial;
      if (filterDesa !== 'ALL') {
        return normalizeVillageKey(sec.desa) === normalizeVillageKey(filterDesa);
      }
      return true;
    });

    return sections
      .map((sec) => {
        if (!q) return sec;
        const desaMatches = sec.desa.toLowerCase().includes(q);
        if (desaMatches) return sec;
        const filteredBuiltIns = sec.builtIns.filter((d) => d.toLowerCase().includes(q));
        const filteredCustoms = sec.customs.filter((c) => {
          const hay = [
            c.dusun,
            c.desa,
            c.rw || '',
            c.rt || '',
            c.kecamatan || '',
            c.kabKota || '',
            c.catatan || '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        });
        if (filteredBuiltIns.length === 0 && filteredCustoms.length === 0) return null;
        return { ...sec, builtIns: filteredBuiltIns, customs: filteredCustoms };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => {
        if (a.isOfficial && !b.isOfficial) return -1;
        if (!a.isOfficial && b.isOfficial) return 1;
        return a.desa.localeCompare(b.desa);
      });
  }, [entries, filterDesa, searchQuery]);

  function resetForm() {
    setEditingKey(null);
    setDesa('');
    setDusun('');
    setRw('');
    setRt('');
    setKecamatan(defaultKec);
    setKabKota(defaultKab);
    setProvinsi(defaultProv);
    setCatatan('');
    setShowRegionFields(false);
  }

  function handleDesaChange(val: string) {
    setDesa(val);
    if (isOfficialDesa(val)) {
      setKecamatan(defaultKec);
      setKabKota(defaultKab);
      setProvinsi(defaultProv);
    } else if (val.trim()) {
      setShowRegionFields(true);
    }
  }

  function startEdit(item: CustomDusunItem) {
    const key = getAddressEntryKey(item);
    setEditingKey(key);
    setDesa(item.desa);
    setDusun(item.dusun);
    setRw(item.rw || '');
    setRt(item.rt || '');
    setKecamatan(item.kecamatan || (isOfficialDesa(item.desa) ? defaultKec : ''));
    setKabKota(item.kabKota || (isOfficialDesa(item.desa) ? defaultKab : ''));
    setProvinsi(item.provinsi || (isOfficialDesa(item.desa) ? defaultProv : ''));
    setCatatan(item.catatan || '');
    setShowRegionFields(!isOfficialDesa(item.desa));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startAddRt(targetDesa: string, targetDusun: string) {
    setEditingKey(null);
    setDesa(targetDesa);
    setDusun(targetDusun);
    setRw('');
    setRt('');
    if (isOfficialDesa(targetDesa)) {
      setKecamatan(defaultKec);
      setKabKota(defaultKab);
      setProvinsi(defaultProv);
      setShowRegionFields(false);
    } else {
      setShowRegionFields(true);
    }
    setCatatan('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      const rwInput = document.getElementById('master-addr-rw') as HTMLInputElement | null;
      rwInput?.focus();
    }, 150);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanDesa = desa.trim();
    const cleanDusun = dusun.trim();
    if (!cleanDesa || !cleanDusun) {
      onNotify('Minimal isi Desa dan Dusun terlebih dahulu (RW & RT opsional).', 'err');
      return;
    }

    const formattedRw = formatRtRwLabel(rw, 'RW');
    const formattedRt = formatRtRwLabel(rt, 'RT');
    const nextItem: CustomDusunItem = {
      id: makeAddressId(),
      desa: cleanDesa,
      dusun: cleanDusun,
    };
    if (formattedRw) nextItem.rw = formattedRw;
    if (formattedRt) nextItem.rt = formattedRt;
    if (kecamatan.trim()) nextItem.kecamatan = kecamatan.trim();
    if (kabKota.trim()) nextItem.kabKota = kabKota.trim();
    if (provinsi.trim()) nextItem.provinsi = provinsi.trim();
    if (catatan.trim()) nextItem.catatan = catatan.trim();

    const baseList = editingKey
      ? entries.filter((item) => getAddressEntryKey(item) !== editingKey)
      : [...entries];

    const newKey = getAddressEntryKey(nextItem);
    const deduped = baseList.filter((item) => getAddressEntryKey(item) !== newKey);
    const nextList = normalizeCustomDusuns([...deduped, nextItem]);

    saveCustomDusunMappings(nextList);
    await onSaveAddresses(nextList);
    onNotify(
      editingKey
        ? `Alamat "${cleanDusun}" (${cleanDesa}) berhasil diperbarui.`
        : `Alamat "${cleanDusun}${formattedRt || formattedRw ? ` ${[formattedRt, formattedRw].filter(Boolean).join('/')}` : ''}" (${cleanDesa}) disimpan.`,
      'ok',
    );
    resetForm();
  }

  async function handleDelete(item: CustomDusunItem) {
    const key = getAddressEntryKey(item);
    const nextList = entries.filter((x) => getAddressEntryKey(x) !== key);
    saveCustomDusunMappings(nextList);
    await onSaveAddresses(nextList);
    setConfirmDeleteKey(null);
    if (editingKey === key) resetForm();
    onNotify(`Alamat "${item.dusun}" (${item.desa}) dihapus.`, 'info');
  }

  return (
    <div className="space-y-4">
      {/* Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
            Desa Wilayah Kerja
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
            {stats.officialDesaCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Kec. {defaultKec}
            {outsideDesaCount > 0 ? ` · +${outsideDesaCount} luar wilayah` : ''}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
            Total Dusun Terdaftar
          </div>
          <div className="text-xl font-bold font-mono text-[#0f4c5c] mt-0.5">
            {stats.totalDusun}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Bawaan sistem + tambahan Anda
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
            Rincian RT / RW Tersimpan
          </div>
          <div className="text-xl font-bold font-mono text-[#047857] mt-0.5">
            {stats.rtRwCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Dari {stats.customCount} entri alamat kelolaan
          </div>
        </div>
      </div>

      {/* Form Tambah / Edit Alamat */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#0f4c5c]" />
              <span>{editingKey ? 'Ubah / Lengkapi Data Alamat' : 'Tambah Alamat Baru'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Cukup isi <strong>Desa</strong> dan <strong>Dusun</strong> dulu — kolom{' '}
              <strong>RW / RT</strong> boleh dilengkapi kapan saja. Dusun baru yang diketik manual
              di <strong>2. Tabel Cepat Kasus SKDR</strong> juga otomatis masuk ke sini.
            </p>
          </div>
          {editingKey && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Batal</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label
              htmlFor="master-addr-desa"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Desa / Kelurahan <span className="text-[#b91c1c]">*</span>
            </label>
            <SearchSelect
              id="master-addr-desa"
              value={desa}
              allowCustom
              placeholder="Pilih atau ketik desa..."
              searchPlaceholder="Cari desa resmi atau ketik baru..."
              onValueChange={handleDesaChange}
              options={desaOptions}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-4">
            <label
              htmlFor="master-addr-dusun"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Dusun / Kampung <span className="text-[#b91c1c]">*</span>
            </label>
            <input
              id="master-addr-dusun"
              type="text"
              value={dusun}
              onChange={(e) => setDusun(e.target.value)}
              placeholder="Contoh: Nagrak / Kaso"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="master-addr-rw"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              RW <span className="text-slate-400 font-normal">(opsional)</span>
            </label>
            <input
              id="master-addr-rw"
              type="text"
              inputMode="numeric"
              value={rw}
              onChange={(e) => setRw(e.target.value)}
              placeholder="01"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="master-addr-rt"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              RT <span className="text-slate-400 font-normal">(opsional)</span>
            </label>
            <input
              id="master-addr-rt"
              type="text"
              inputMode="numeric"
              value={rt}
              onChange={(e) => setRt(e.target.value)}
              placeholder="03"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-8">
            <label
              htmlFor="master-addr-note"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Catatan / Singkatan Buku <span className="text-slate-400 font-normal">(opsional)</span>
            </label>
            <input
              id="master-addr-note"
              type="text"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. dekat masjid / singkatan di buku PMB"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
          <div className="sm:col-span-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRegionFields((v) => !v)}
              className="text-xs font-medium text-[#0f4c5c] hover:underline px-2 py-2"
            >
              {showRegionFields ? 'Sembunyikan wilayah' : 'Atur Kec/Kab/Prov'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60 whitespace-nowrap"
            >
              {editingKey ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingKey ? 'Simpan Perubahan' : 'Simpan Alamat'}</span>
            </button>
          </div>
        </div>

        {showRegionFields && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kecamatan
              </label>
              <input
                type="text"
                value={kecamatan}
                onChange={(e) => setKecamatan(e.target.value)}
                placeholder="Cimaragas"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kabupaten / Kota
              </label>
              <input
                type="text"
                value={kabKota}
                onChange={(e) => setKabKota(e.target.value)}
                placeholder="KAB. CIAMIS"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Provinsi
              </label>
              <input
                type="text"
                value={provinsi}
                onChange={(e) => setProvinsi(e.target.value)}
                placeholder="JAWA BARAT"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
          </div>
        )}
      </form>

      {/* Filter & Pencarian Daftar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari dusun, desa, RT/RW, atau catatan..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFilterDesa('ALL')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                filterDesa === 'ALL'
                  ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Semua Desa
            </button>
            {OFFICIAL_DESA_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setFilterDesa(name)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  filterDesa === name
                    ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {name}
              </button>
            ))}
            {outsideDesaCount > 0 && (
              <button
                type="button"
                onClick={() => setFilterDesa('OUTSIDE')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  filterDesa === 'OUTSIDE'
                    ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Luar Wilayah ({outsideDesaCount})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Alamat per Desa */}
      <div className="space-y-3">
        {groupedSections.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-5 py-8 text-center text-xs text-slate-500">
            Tidak ada alamat yang cocok dengan pencarian Anda.
          </div>
        ) : (
          groupedSections.map((sec) => (
            <section
              key={sec.desa}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-xs font-bold text-slate-900">Desa {sec.desa}</h3>
                  <span className="text-[11px] text-slate-500">
                    {sec.isOfficial ? `Wilayah Kerja · Kec. ${defaultKec}` : 'Luar Wilayah / Kustom'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 shrink-0">
                  {sec.builtIns.length + sec.customs.length} entri
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                      <th className="py-2 px-4">Dusun / Kampung</th>
                      <th className="py-2 px-3 w-28">RW / RT</th>
                      <th className="py-2 px-3">Wilayah &amp; Catatan</th>
                      <th className="py-2 px-3 w-36">Sumber</th>
                      <th className="py-2 px-4 w-44 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sec.builtIns.map((dusunName) => (
                      <tr key={`builtin-${sec.desa}-${dusunName}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{dusunName}</td>
                        <td className="py-2.5 px-3 text-slate-400 font-mono">Hanya dusun</td>
                        <td className="py-2.5 px-3 text-slate-500">
                          Kec. {defaultKec}, {defaultKab}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">Bawaan sistem</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => startAddRt(sec.desa, dusunName)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded hover:bg-[#dcecef]"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Tambah RT</span>
                          </button>
                        </td>
                      </tr>
                    ))}

                    {sec.customs.map((item) => {
                      const entryKey = getAddressEntryKey(item);
                      const hasRtRw = Boolean(item.rw || item.rt);
                      const regionLabel = [item.kecamatan, item.kabKota, item.provinsi]
                        .filter(Boolean)
                        .join(', ');
                      return (
                        <tr key={entryKey} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-medium text-slate-900">{item.dusun}</td>
                          <td className="py-2.5 px-3 font-mono">
                            {hasRtRw ? (
                              <span className="text-[#0f4c5c] font-semibold">
                                {[item.rw, item.rt].filter(Boolean).join(' / ')}
                              </span>
                            ) : (
                              <span className="text-slate-400">Hanya dusun</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <div>
                              {regionLabel || `Kec. ${defaultKec}, ${defaultKab}`}
                            </div>
                            {item.catatan && (
                              <div className="text-[11px] text-slate-400 mt-0.5">{item.catatan}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[#047857] font-medium">
                            Data tersimpan
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {confirmDeleteKey === entryKey ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(item)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-[#b91c1c] rounded hover:bg-[#991b1b]"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startAddRt(item.desa, item.dusun)}
                                  title="Tambah RT/RW baru di dusun ini"
                                  className="px-1.5 py-1 text-[11px] font-medium text-[#0f4c5c] hover:bg-[#eef5f7] rounded"
                                >
                                  +RT
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEdit(item)}
                                  title="Ubah atau lengkapi RT/RW"
                                  className="p-1 text-slate-500 hover:text-[#0f4c5c] hover:bg-[#eef5f7] rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(entryKey)}
                                  aria-label={`Hapus alamat ${item.dusun}`}
                                  className="p-1 text-slate-400 hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
