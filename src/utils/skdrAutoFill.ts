import type { AgeSexBuckets, EbsFormPayload, UnitProfile } from '../types';
import { AGE_BUCKET_KEYS } from '../data/skdrCatalog';
import { buildStandardKlbAndActions, resolvePelaporAndSource } from './faskesDirectory';

export type YaTidakEmpty = '' | 'Tidak' | 'Ya';

export interface SkdrAutoFillPayload {
  meta: {
    app: string;
    version: number;
    generatedAt: string;
    nomorEbsArsip: string;
  };
  tab1: {
    jenisUnitPelapor: string;
    provinsi: string;
    kabKota: string;
    kecamatan: string;
    unitPelapor: string;
    namaPelapor: string;
    noHpPelapor: string;
    statusKejadian: string;
    tglDiketahui: string; // DD-MM-YYYY
    sumberInformasi: string;
    sumberVerifikasi: string;
    provinsiDomisili: string;
    kabKotaDomisili: string;
    kecamatanDomisili: string;
    alamatDomisiliKasus: string;
  };
  tab2: {
    penyakitRumor: string;
    penyakitTerverifikasi: string;
    jumlahKasus: number;
    jumlahKematian: number;
    pria: AgeSexBuckets;
    wanita: AgeSexBuckets;
    gejala: string;
    tglBergejala: string;
    tglMeninggal: string;
    tglDatangFaskes: string;
    informasiKronologi: string;
    lab: {
      status: YaTidakEmpty;
      jmlPeriksa: string;
      tglAmbil: string;
      tglKirim: string;
      tglHasil: string;
      hasilLab: string;
      jmlHasilPositif: string;
    };
    tataLaksana: {
      status: YaTidakEmpty;
      tgl: string;
      jenis: string;
    };
    klb: {
      memenuhiKriteria: YaTidakEmpty;
      formW1: YaTidakEmpty;
      sumberW1: string;
      tglW1: string;
      skKlb: YaTidakEmpty;
      tglMulai: string;
      tglPe: string;
      skTgc: YaTidakEmpty;
      tglTgc: string;
      statusKlb: string;
      tglAkhir: string;
      idKlb: string;
    };
    tindakan: {
      faktorRisikoStatus: YaTidakEmpty;
      tglFaktorRisiko: string;
      uraianFaktorRisiko: string;
      komunikasiRisikoStatus: YaTidakEmpty;
      tglPenyuluhan: string;
      koordinasiLintasStatus: YaTidakEmpty;
      tglKoordLp: string;
    };
  };
}

export interface SkdrValidationIssue {
  level: 'error' | 'warn';
  message: string;
}

export function buildSkdrAutoFillPayload(
  payload: EbsFormPayload,
  nomorEbsArsip = '',
  profile?: UnitProfile,
): SkdrAutoFillPayload {
  const baseDate = (payload.tanggalLaporan || payload.tanggalRumorDiketahui || '').trim();
  const std = buildStandardKlbAndActions(baseDate, payload.uraianPengendalianRisiko || '');
  const formW1 = payload.formulirW1 || std.formulirW1;
  const skKlb = payload.skKlb || std.skKlb;
  const skTgc = payload.mobilisasiTgc || std.mobilisasiTgc;
  const faktorStatus = payload.pengendalianFaktorRisiko || std.pengendalianFaktorRisiko;
  const komStatus = payload.komunikasiRisiko || std.komunikasiRisiko;
  const lpStatus = payload.koordinasiLintasSektor || std.koordinasiLintasSektor;

  let resolvedNoHp = (payload.noHpPelapor || '').trim();
  if (!resolvedNoHp && profile) {
    const faskesHint = (payload.namaInstitusiPelapor || payload.unitPelapor || '').trim();
    const resolved = resolvePelaporAndSource(faskesHint, profile);
    resolvedNoHp = resolved.noHpPelapor || profile.noHpPelapor || '';
  }

  return {
    meta: {
      app: 'Surveilans EBS Puskesmas',
      version: 2,
      generatedAt: new Date().toISOString(),
      nomorEbsArsip: (nomorEbsArsip || '').trim(),
    },
    tab1: {
      jenisUnitPelapor: payload.jenisUnitPelapor || 'Puskesmas',
      provinsi: payload.provinsi || '',
      kabKota: payload.kabKota || '',
      kecamatan: payload.kecamatan || '',
      unitPelapor: payload.unitPelapor || '',
      namaPelapor: payload.namaInstitusiPelapor || '',
      noHpPelapor: resolvedNoHp,
      statusKejadian: payload.statusKejadian || '',
      tglDiketahui: payload.tanggalRumorDiketahui || '',
      sumberInformasi: payload.sumberInformasi || '',
      sumberVerifikasi: payload.sumberVerifikasi || '',
      provinsiDomisili: payload.provinsiDomisili || '',
      kabKotaDomisili: payload.kabKotaDomisili || '',
      kecamatanDomisili: payload.kecamatanDomisili || '',
      alamatDomisiliKasus: payload.alamatDomisiliKasus || '',
    },
    tab2: {
      penyakitRumor: payload.penyakitRumor || '',
      penyakitTerverifikasi: payload.penyakitTerverifikasi || '',
      jumlahKasus: Number(payload.jumlahKasus || 0),
      jumlahKematian: Number(payload.jumlahKematian || 0),
      pria: { ...payload.pria },
      wanita: { ...payload.wanita },
      gejala: payload.gejala || '',
      tglBergejala: payload.tanggalMulaiBergejala || '',
      tglMeninggal: payload.tanggalMeninggal || '',
      tglDatangFaskes: payload.tanggalDatangFaskes || '',
      informasiKronologi: payload.informasiKronologi || '',
      lab: {
        status: payload.pengambilanSpesimen || 'Tidak',
        jmlPeriksa: payload.jumlahOrangDiperiksa || '',
        tglAmbil: payload.tanggalPengambilanSpesimen || '',
        tglKirim: payload.tanggalPengirimanSpesimen || '',
        tglHasil: payload.tanggalHasilLab || '',
        hasilLab: payload.hasilLaboratorium || '',
        jmlHasilPositif: payload.jumlahPositifLab || '',
      },
      tataLaksana: {
        status: payload.dilakukanTatalaksana || 'Ya',
        tgl: payload.tanggalTatalaksana || baseDate,
        jenis: payload.jenisTatalaksana || 'Pengobatan',
      },
      klb: {
        memenuhiKriteria: payload.memenuhiKriteriaKlb || std.memenuhiKriteriaKlb,
        formW1,
        sumberW1: formW1 === 'Ya' ? payload.sumberW1 || '' : '',
        tglW1: formW1 === 'Ya' ? payload.tanggalFormulirW1 || '' : '',
        skKlb,
        tglMulai: skKlb === 'Ya' ? payload.tanggalKlbDimulai || '' : '',
        tglPe: payload.tanggalPe || std.tanggalPe,
        skTgc,
        tglTgc: skTgc === 'Ya' ? payload.tanggalMobilisasiTgc || std.tanggalMobilisasiTgc : '',
        statusKlb: payload.statusKlbSaatIni || '',
        tglAkhir: payload.tanggalKlbBerakhir || '',
        idKlb: payload.noIdKlb || '',
      },
      tindakan: {
        faktorRisikoStatus: faktorStatus,
        tglFaktorRisiko:
          faktorStatus === 'Ya'
            ? payload.tanggalPengendalianRisiko || std.tanggalPengendalianRisiko
            : '',
        uraianFaktorRisiko:
          faktorStatus === 'Ya'
            ? payload.uraianPengendalianRisiko || std.uraianPengendalianRisiko
            : '',
        komunikasiRisikoStatus: komStatus,
        tglPenyuluhan:
          komStatus === 'Ya' ? payload.tanggalPenyuluhan || std.tanggalPenyuluhan : '',
        koordinasiLintasStatus: lpStatus,
        tglKoordLp:
          lpStatus === 'Ya'
            ? payload.tanggalKoordinasiLpLs || std.tanggalKoordinasiLpLs
            : '',
      },
    },
  };
}

function parseDmyToDate(dmy: string): Date | null {
  const m = (dmy || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const y = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

export function sumSkdrAgeBuckets(data: SkdrAutoFillPayload): {
  pria: number;
  wanita: number;
  total: number;
} {
  let pria = 0;
  let wanita = 0;
  for (const key of AGE_BUCKET_KEYS) {
    pria += Number(data.tab2.pria?.[key] || 0);
    wanita += Number(data.tab2.wanita?.[key] || 0);
  }
  return { pria, wanita, total: pria + wanita };
}

export function validateSkdrAutoFillPayload(
  data: SkdrAutoFillPayload,
): SkdrValidationIssue[] {
  const issues: SkdrValidationIssue[] = [];
  const ageSums = sumSkdrAgeBuckets(data);

  if (!data.tab1.namaPelapor.trim()) {
    issues.push({ level: 'error', message: 'Nama dan Institusi Pelapor masih kosong.' });
  }
  if (!data.tab1.tglDiketahui.trim()) {
    issues.push({
      level: 'error',
      message: 'Tanggal Rumor Diketahui (#11) wajib diisi di SKDR.',
    });
  }
  if (!data.tab2.penyakitRumor.trim()) {
    issues.push({ level: 'error', message: 'Penyakit Rumor (#1 Tab 2) masih kosong.' });
  }
  if (data.tab2.jumlahKasus <= 0) {
    issues.push({
      level: 'warn',
      message: 'Jumlah Kasus bernilai 0. SKDR biasanya mewajibkan Jumlah Kasus > 0.',
    });
  }
  if (ageSums.total !== data.tab2.jumlahKasus) {
    issues.push({
      level: 'error',
      message: `Total tabel Umur (${ageSums.total}: L ${ageSums.pria} + P ${ageSums.wanita}) belum sama dengan Jumlah Kasus (${data.tab2.jumlahKasus}).`,
    });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dtDiketahui = parseDmyToDate(data.tab1.tglDiketahui);
  const dtBergejala = parseDmyToDate(data.tab2.tglBergejala);

  if (data.tab1.tglDiketahui.trim() && !dtDiketahui) {
    issues.push({
      level: 'error',
      message: `Format Tanggal Rumor Diketahui "${data.tab1.tglDiketahui}" harus DD-MM-YYYY.`,
    });
  }
  if (dtDiketahui) {
    const diffDays = Math.floor((today.getTime() - dtDiketahui.getTime()) / 86400000);
    if (diffDays < 0) {
      issues.push({
        level: 'warn',
        message: 'Tanggal Rumor Diketahui melebihi tanggal hari ini — SKDR menolak tanggal di masa depan.',
      });
    } else if (diffDays > 30) {
      issues.push({
        level: 'warn',
        message: `Tanggal Rumor Diketahui sudah ${diffDays} hari yang lalu (>30 hari). Web SKDR membatasi maksimal 30 hari dari tanggal input hari ini.`,
      });
    }
  }
  if (dtBergejala && dtDiketahui && dtBergejala.getTime() > dtDiketahui.getTime()) {
    issues.push({
      level: 'warn',
      message:
        'Tanggal Mulai Bergejala lebih baru daripada Tanggal Rumor Diketahui. Cek aturan tanggal di SKDR.',
    });
  }
  if (
    !data.tab1.provinsiDomisili &&
    !data.tab1.kabKotaDomisili &&
    data.tab1.alamatDomisiliKasus.trim()
  ) {
    issues.push({
      level: 'warn',
      message:
        'Domisili campuran / luar wilayah terdeteksi: kolom 14–16 (Prov/Kab/Kec) akan dikosongkan dan hanya kolom 17 (Alamat Domisili Kasus) yang diisi.',
    });
  }

  return issues;
}

/**
 * Pure ES2019 filler script executed in the MAIN world of
 * https://skdr.kemkes.go.id/form-ebs-new/add.
 * Shared verbatim by both the Console Script and the Chrome Extension.
 * SAFETY: Never clicks Simpan / Simpan Dan Keluar.
 */
const SKDR_AUTOFILL_RUNNER_FN = String.raw`async function runSkdrEbsAutoFill(data) {
  var result = { ok: false, filled: 0, skipped: 0, warnings: [], errors: [] };
  if (!data || !data.tab1 || !data.tab2) {
    result.errors.push('Format data JSON tidak valid. Salin ulang dari web Surveilans EBS.');
    return result;
  }

  var isAddPage =
    location.hostname.indexOf('skdr.kemkes.go.id') !== -1 &&
    (document.getElementById('l_nama_pelapor') || document.querySelector('[name="l_nama_pelapor"]'));

  if (!isAddPage) {
    result.errors.push(
      'Buka dulu halaman https://skdr.kemkes.go.id/form-ebs-new/add (klik "+ Tambah" di Daftar Form EBS) sebelum menjalankan auto-isi.'
    );
    return result;
  }

  var $jq = typeof window.jQuery === 'function' ? window.jQuery : null;

  function byKey(key) {
    return document.getElementById(key) || document.querySelector('[name="' + key + '"]');
  }

  function norm(str) {
    return String(str == null ? '' : str)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[^a-z0-9 ]/gi, '')
      .trim()
      .toLowerCase();
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function fire(el, names) {
    if (!el) return;
    for (var i = 0; i < names.length; i++) {
      try {
        el.dispatchEvent(new Event(names[i], { bubbles: true }));
      } catch (e) {}
    }
    if ($jq) {
      try {
        var $el = $jq(el);
        for (var j = 0; j < names.length; j++) {
          $el.trigger(names[j]);
        }
      } catch (e) {}
    }
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function setInput(key, value, opts) {
    opts = opts || {};
    var el = byKey(key);
    if (!el) {
      result.warnings.push('Elemen tidak ditemukan: ' + key);
      return false;
    }
    if (el.readOnly && !opts.allowReadOnly) {
      result.skipped++;
      return false;
    }
    var valStr = value == null ? '' : String(value);
    if (!opts.allowEmpty && valStr === '') {
      result.skipped++;
      return false;
    }
    el.value = valStr;
    fire(el, opts.events || ['input', 'keyup', 'change', 'blur']);
    result.filled++;
    return true;
  }

  function findMatchingOption(selectEl, targetText, exactValue) {
    if (!selectEl || !selectEl.options) return null;
    if (exactValue != null && String(exactValue) !== '') {
      for (var v = 0; v < selectEl.options.length; v++) {
        if (String(selectEl.options[v].value) === String(exactValue)) {
          return selectEl.options[v];
        }
      }
    }
    var tNorm = norm(targetText);
    if (!tNorm) return null;

    var i, optNorm;
    // 1. Exact normalized match
    for (i = 0; i < selectEl.options.length; i++) {
      optNorm = norm(selectEl.options[i].text);
      if (optNorm === tNorm) return selectEl.options[i];
    }
    // 2. Strip common prefixes like "kab ", "kec ", "ds "
    var tStrip = tNorm.replace(/^(kabupaten|kab|kota|kecamatan|kec|pkm|puskesmas)\s+/i, '');
    for (i = 0; i < selectEl.options.length; i++) {
      optNorm = norm(selectEl.options[i].text).replace(
        /^(kabupaten|kab|kota|kecamatan|kec|pkm|puskesmas)\s+/i,
        ''
      );
      if (tStrip && optNorm === tStrip) return selectEl.options[i];
    }
    // 3. Contains match (pick shortest closest option)
    var best = null;
    var bestLen = 999999;
    for (i = 0; i < selectEl.options.length; i++) {
      var opt = selectEl.options[i];
      if (!opt.value && opt.value !== '0') continue;
      optNorm = norm(opt.text);
      if (!optNorm) continue;
      if (optNorm.indexOf(tNorm) !== -1 || tNorm.indexOf(optNorm) !== -1) {
        if (Math.abs(optNorm.length - tNorm.length) < bestLen) {
          bestLen = Math.abs(optNorm.length - tNorm.length);
          best = opt;
        }
      }
    }
    return best;
  }

  function setSelectByText(key, labelText, opts) {
    opts = opts || {};
    var el = byKey(key);
    if (!el) {
      result.warnings.push('Dropdown tidak ditemukan: ' + key);
      return false;
    }
    if (opts.clearIfEmpty && !String(labelText || '').trim()) {
      el.value = '';
      if ($jq) {
        try {
          $jq(el).val('').trigger('change');
          if ($jq(el).data('select2')) $jq(el).trigger('change.select2');
        } catch (e) {}
      } else {
        fire(el, ['change']);
      }
      result.filled++;
      return true;
    }
    if (!String(labelText || '').trim()) {
      result.skipped++;
      return false;
    }
    var opt = findMatchingOption(el, labelText, opts.exactValue);
    if (!opt) {
      result.warnings.push('Opsi "' + labelText + '" tidak cocok di ' + (opts.label || key));
      return false;
    }
    el.value = opt.value;
    if ($jq) {
      try {
        $jq(el).val(opt.value).trigger('change');
        if ($jq(el).data('select2')) $jq(el).trigger('change.select2');
      } catch (e) {
        fire(el, ['change']);
      }
    } else {
      fire(el, ['change']);
    }
    result.filled++;
    return true;
  }

  function setYaTidak(key, valStr) {
    var mapped = '';
    var n = norm(valStr);
    if (n === 'ya' || n === '1' || n === 'true') mapped = '1';
    else if (n === 'tidak' || n === '0' || n === 'false') mapped = '0';
    else mapped = '-1';
    var el = byKey(key);
    if (!el) {
      result.warnings.push('Dropdown Ya/Tidak tidak ditemukan: ' + key);
      return '';
    }
    el.value = mapped;
    if ($jq) {
      try {
        $jq(el).val(mapped).trigger('change');
      } catch (e) {
        fire(el, ['change']);
      }
    } else {
      fire(el, ['change']);
    }
    if (mapped !== '-1') result.filled++;
    else result.skipped++;
    return mapped;
  }

  function setCkEditorOrTextarea(key, text) {
    var valStr = String(text == null ? '' : text);
    var el = byKey(key);
    if (el) el.value = valStr;
    var ckDone = false;
    try {
      if (window.CKEDITOR && window.CKEDITOR.instances && window.CKEDITOR.instances[key]) {
        var html = escapeHtml(valStr).replace(/\r?\n/g, '<br>\n');
        window.CKEDITOR.instances[key].setData(html);
        ckDone = true;
      }
    } catch (e) {
      result.warnings.push('Gagal isi CKEditor ' + key + ': ' + e.message);
    }
    if (el || ckDone) {
      if (el) fire(el, ['input', 'change']);
      result.filled++;
      return true;
    }
    result.warnings.push('Area teks tidak ditemukan: ' + key);
    return false;
  }

  function parseDmy(str) {
    var m = String(str || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!m) return null;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }

  var t1 = data.tab1;
  var t2 = data.tab2;

  // === TAB 1: INFORMASI DASAR ===
  // Hanya isi field pelapor bila belum terisi / cocok (jaga-jaga tidak merusak default akun SKDR)
  setSelectByText('l_id_unit', t1.jenisUnitPelapor || 'Puskesmas', { label: 'Jenis Unit Pelapor' });
  setInput('l_nama_pelapor', t1.namaPelapor);
  setInput('l_telp_pelapor', t1.noHpPelapor);
  setSelectByText('l_sts_rumor_no', t1.statusKejadian, { label: 'Status Kejadian' });
  setInput('l_tgl_diketahui', t1.tglDiketahui);
  setSelectByText('l_sumber_laporan_no', t1.sumberInformasi, { label: 'Sumber Informasi' });
  setSelectByText('l_sumber_verifikasi_no', t1.sumberVerifikasi, { label: 'Sumber Verifikasi' });

  // Domisili Kasus: 14. Provinsi, 15. Kab/Kota, 16. Kecamatan (AJAX), 17. Alamat
  var hasProv = Boolean(String(t1.provinsiDomisili || '').trim());
  var hasKab = Boolean(String(t1.kabKotaDomisili || '').trim());
  if (!hasProv && !hasKab) {
    setSelectByText('l_kd_prop_kasus', '', { clearIfEmpty: true, label: 'Provinsi Domisili' });
    setSelectByText('l_kd_kota_kasus', '', { clearIfEmpty: true, label: 'Kab/Kota Domisili' });
    setSelectByText('l_id_kecamatan_kasus', '', { clearIfEmpty: true, label: 'Kecamatan Domisili' });
  } else {
    setSelectByText('l_kd_prop_kasus', t1.provinsiDomisili, { label: 'Provinsi Domisili' });
    setSelectByText('l_kd_kota_kasus', t1.kabKotaDomisili, { label: 'Kab/Kota Domisili' });

    if (String(t1.kecamatanDomisili || '').trim()) {
      var kecSelect = byKey('l_id_kecamatan_kasus');
      if (kecSelect) {
        // Tunggu AJAX /ajax/get_distrik_bebas mengisi daftar kecamatan
        var matched = null;
        for (var attempt = 0; attempt < 20; attempt++) {
          matched = findMatchingOption(kecSelect, t1.kecamatanDomisili);
          if (matched) break;
          await sleep(200);
        }
        if (matched) {
          kecSelect.value = matched.value;
          if ($jq) {
            try {
              $jq(kecSelect).val(matched.value).trigger('change');
            } catch (e) {
              fire(kecSelect, ['change']);
            }
          } else {
            fire(kecSelect, ['change']);
          }
          result.filled++;
        } else {
          result.warnings.push(
            'Kecamatan Domisili "' + t1.kecamatanDomisili + '" belum muncul di dropdown — silakan pilih manual.'
          );
        }
      }
    }
  }
  setInput('l_alamat_kasus', t1.alamatDomisiliKasus, { allowEmpty: true });

  // Cek peringatan tanggal SKDR vs l_tgl_entri_laporan
  var entriEl = byKey('l_tgl_entri_laporan');
  var dtEntri = entriEl ? parseDmy(entriEl.value) : null;
  var dtDiket = parseDmy(t1.tglDiketahui);
  var dtGejala = parseDmy(t2.tglBergejala);
  if (dtEntri && dtDiket) {
    var diffDays = Math.floor((dtEntri.getTime() - dtDiket.getTime()) / 86400000);
    if (diffDays < 0) {
      result.warnings.push(
        'Tanggal Rumor Diketahui (' + t1.tglDiketahui + ') lebih baru dari Tanggal Laporan (' + entriEl.value + ').'
      );
    } else if (diffDays > 30) {
      result.warnings.push(
        'Tanggal Rumor Diketahui (' + t1.tglDiketahui + ') lebih dari 30 hari lalu — SKDR mungkin meminta penyesuaian tanggal.'
      );
    }
  }
  if (dtGejala && dtDiket && dtGejala.getTime() > dtDiket.getTime()) {
    result.warnings.push(
      'Tanggal Mulai Bergejala (' + t2.tglBergejala + ') melebihi Tanggal Rumor Diketahui (' + t1.tglDiketahui + ').'
    );
  }

  // === TAB 2: INFORMASI PENYAKIT ===
  setSelectByText('l_diagnosa_no', t2.penyakitRumor, { label: 'Penyakit Rumor' });
  setSelectByText('l_verifikasi_no', t2.penyakitTerverifikasi, { label: 'Penyakit Terverifikasi' });
  setInput('l_jml_kasus', t2.jumlahKasus, { allowEmpty: true });
  setInput('l_jml_kematian', t2.jumlahKematian, { allowEmpty: true });

  // 22 Kolom Distribusi Umur Pria & Wanita
  var bucketMap = [
    ['0-7 hr', 'l_umur7', 'l_umur7w'],
    ['8-28 hr', 'l_umur28', 'l_umur28w'],
    ['< 1 th', 'l_umur1', 'l_umur1w'],
    ['1-4 th', 'l_umur4', 'l_umur4w'],
    ['5-9 th', 'l_umur9', 'l_umur9w'],
    ['10-14 th', 'l_umur14', 'l_umur14w'],
    ['15-19 th', 'l_umur19', 'l_umur19w'],
    ['20-44 th', 'l_umur44', 'l_umur44w'],
    ['45-54 th', 'l_umur54', 'l_umur54w'],
    ['55-69 th', 'l_umur69', 'l_umur69w'],
    ['> 70 th', 'l_umur70', 'l_umur70w']
  ];
  var sumAge = 0;
  for (var b = 0; b < bucketMap.length; b++) {
    var keyLabel = bucketMap[b][0];
    var pVal = Number((t2.pria && t2.pria[keyLabel]) || 0);
    var wVal = Number((t2.wanita && t2.wanita[keyLabel]) || 0);
    sumAge += pVal + wVal;
    setInput(bucketMap[b][1], pVal, { allowEmpty: true, events: ['input', 'keyup', 'change'] });
    setInput(bucketMap[b][2], wVal, { allowEmpty: true, events: ['input', 'keyup', 'change'] });
  }
  if (sumAge !== Number(t2.jumlahKasus || 0)) {
    result.warnings.push(
      'Jumlah Umur (' + sumAge + ') berbeda dari Jumlah Kasus (' + Number(t2.jumlahKasus || 0) + ') — cek kembali sebelum Simpan.'
    );
  }

  setInput('l_gejala', t2.gejala, { allowEmpty: true, events: ['input', 'change'] });
  setInput('l_tgl_bergejala', t2.tglBergejala);
  setInput('l_tgl_meninggal', t2.tglMeninggal);
  setInput('l_tgl_datang_faskes', t2.tglDatangFaskes);
  setCkEditorOrTextarea('l_informasi', t2.informasiKronologi);

  // A. Dukungan Laboratorium
  var lab = t2.lab || {};
  var labStatusVal = setYaTidak('l_sts_lab_no', lab.status);
  await sleep(120);
  if (labStatusVal === '1') {
    setInput('l_jml_orang_periksa', lab.jmlPeriksa);
    setInput('l_tgl_ambil_hasil_lab', lab.tglAmbil);
    setInput('l_tgl_kirim_lab', lab.tglKirim);
    setInput('l_tgl_hasil_lab', lab.tglHasil);
    setSelectByText('l_hasil_lab_no', lab.hasilLab, { label: 'Hasil Lab' });
    setInput('l_jml_orang_hasil_lab', lab.jmlHasilPositif);
  }

  // B. Tata Laksana Kasus
  var tl = t2.tataLaksana || {};
  var tlStatusVal = setYaTidak('l_sts_tata_laksana_kasus', tl.status);
  await sleep(120);
  if (tlStatusVal === '1') {
    setInput('l_tgl_tata_laksana_kasus', tl.tgl);
    setSelectByText('l_jenis_tata_laksana_kasus', tl.jenis, { label: 'Jenis Tata Laksana' });
  }

  // C. Status KLB
  var klb = t2.klb || {};
  var klbVal = setYaTidak('l_klb', klb.memenuhiKriteria);
  var w1Val = setYaTidak('l_formw1', klb.formW1);
  if (w1Val === '1') {
    setSelectByText('l_sumber_w1', klb.sumberW1, { label: 'Sumber W1' });
    setInput('l_tgl_w1', klb.tglW1, { allowEmpty: true });
  } else {
    setSelectByText('l_sumber_w1', '', { clearIfEmpty: true, label: 'Sumber W1' });
    setInput('l_tgl_w1', '', { allowEmpty: true });
  }
  var skKlbVal = setYaTidak('l_sk_klb', klb.skKlb);
  setInput('l_tgl_mulai', skKlbVal === '1' ? klb.tglMulai : '', { allowEmpty: true });
  setInput('l_tgl_pe', klb.tglPe, { allowEmpty: true });
  var tgcVal = setYaTidak('l_sk_tgc', klb.skTgc);
  await sleep(150);
  if (tgcVal === '1') {
    setInput('l_tgc_id', klb.tglTgc, { allowEmpty: true });
  }
  if (klbVal === '1') {
    setSelectByText('l_sts_klb_ebs', klb.statusKlb, { label: 'Status KLB' });
    setInput('l_tgl_akhir', klb.tglAkhir);
    setInput('l_id_klb', klb.idKlb);
  }

  // D. Tindakan yang Sudah Dilakukan (menggunakan ID asli SKDR termasuk typo bawaan web)
  var td = t2.tindakan || {};
  var frVal = setYaTidak('l_sts_faktor_resiko', td.faktorRisikoStatus);
  await sleep(150);
  if (frVal === '1') {
    setInput('l_tgl_faktor_resiko', td.tglFaktorRisiko, { allowEmpty: true });
    setInput('l_faktor_resiko', td.uraianFaktorRisiko, { allowEmpty: true });
  }
  var komVal = setYaTidak('l_sts_kominikasi_resiko', td.komunikasiRisikoStatus);
  await sleep(150);
  if (komVal === '1') {
    setInput('l_tgl_penyuluhan', td.tglPenyuluhan, { allowEmpty: true });
  }
  var lpVal = setYaTidak('l_sts_kood_lintas', td.koordinasiLintasStatus);
  await sleep(150);
  if (lpVal === '1') {
    setInput('l_tgl_koord_lp', td.tglKoordLp, { allowEmpty: true });
  }

  result.ok = true;

  // Banner status di pojok kanan bawah halaman SKDR (tidak pernah auto-klik Simpan!)
  try {
    var oldBanner = document.getElementById('skdr-ebs-autofill-banner');
    if (oldBanner) oldBanner.remove();
    var banner = document.createElement('div');
    banner.id = 'skdr-ebs-autofill-banner';
    banner.style.cssText =
      'position:fixed;right:18px;bottom:18px;z-index:999999;max-width:390px;' +
      'background:#0f4c5c;color:#fff;padding:14px 16px;border-radius:10px;' +
      'box-shadow:0 12px 30px rgba(0,0,0,0.28);font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.45;';
    var warnHtml = '';
    if (result.warnings.length > 0) {
      warnHtml =
        '<div style="margin-top:8px;padding:8px 10px;background:rgba(251,191,36,0.2);border:1px solid rgba(251,191,36,0.6);border-radius:6px;color:#fef3c7;">' +
        '<strong>Perlu dicek (' + result.warnings.length + '):</strong><ul style="margin:4px 0 0 16px;padding:0;">' +
        result.warnings.slice(0, 5).map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('') +
        (result.warnings.length > 5 ? '<li>...dan ' + (result.warnings.length - 5) + ' lainnya</li>' : '') +
        '</ul></div>';
    }
    banner.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">' +
      '<strong style="font-size:13px;">Auto-Isi EBS Selesai</strong>' +
      '<button type="button" id="skdr-ebs-autofill-close" style="background:rgba(255,255,255,0.2);border:none;color:#fff;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:11px;">Tutup</button>' +
      '</div>' +
      '<div style="margin-top:6px;">Berhasil mengisi <strong>' + result.filled + ' kolom</strong> (Tab 1 &amp; Tab 2). ' +
      'Tidak klik <strong>Simpan</strong> otomatis — silakan cek Tab 1 &amp; Tab 2 dulu lalu klik Simpan sendiri.</div>' +
      warnHtml;
    document.body.appendChild(banner);
    var closeBtn = document.getElementById('skdr-ebs-autofill-close');
    if (closeBtn) closeBtn.onclick = function () { banner.remove(); };
  } catch (e) {}

  return result;
}`;

export function buildSkdrConsoleScript(
  payload: EbsFormPayload,
  nomorEbsArsip = '',
  profile?: UnitProfile,
): string {
  const data = buildSkdrAutoFillPayload(payload, nomorEbsArsip, profile);
  const safeJson = JSON.stringify(data, null, 2).replace(/<\//g, '<\\/');
  return `// Semi Auto-Isi Formulir EBS SKDR (${data.tab2.penyakitRumor || 'EBS'} — ${data.tab1.tglDiketahui || '-'})
// Cara pakai: Buka https://skdr.kemkes.go.id/form-ebs-new/add -> F12 -> Tab Console -> Paste -> Enter
// AMAN: Script ini TIDAK PERNAH mengklik tombol Simpan / Simpan Dan Keluar.
(async function () {
  var data = ${safeJson};
  var run = ${SKDR_AUTOFILL_RUNNER_FN};
  var res = await run(data);
  if (res.ok) {
    console.log('%c[Auto-Isi SKDR] Selesai! Kolom terisi: ' + res.filled, 'color:#0f4c5c;font-weight:bold;', res);
  } else {
    console.error('[Auto-Isi SKDR] Gagal:', res.errors);
  }
})();`;
}

// --- Script Panel "Ganti Minggu Otomatis" (dijalankan di world MAIN pada tabel SKDR) ---
const SKDR_WEEK_SYNC_RUNNER_FN = String.raw`function runSkdrWeekSyncPanel(initialConfig) {
  var cfg = initialConfig || {};
  var oldPanel = document.getElementById('skdr-panel-ui');
  if (oldPanel) oldPanel.remove();
  var oldBox = document.getElementById('skdr-live-box');
  if (oldBox) oldBox.remove();

  var stopFlag = false;

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getWeek1StartUtc(year) {
    var jan1 = new Date(Date.UTC(year, 0, 1));
    var jan1Day = jan1.getUTCDay(); // 0 = Minggu, 6 = Sabtu
    var firstSundayOffset = jan1Day <= 3 ? -jan1Day : (7 - jan1Day);
    return new Date(Date.UTC(year, 0, 1 + firstSundayOffset));
  }

  // Hitung Minggu Epidemiologi standar SKDR (Minggu - Sabtu) dari Tgl Periksa
  function getMingguEpi(tglPeriksaStr) {
    if (!tglPeriksaStr) return null;
    var clean = String(tglPeriksaStr).replace(/\s+/g, '');
    var y = 0, mo = 0, d = 0;
    var iso = clean.match(/(\d{4})-(\d{2})-(\d{2})/);
    var dmy = clean.match(/(\d{2})-(\d{2})-(\d{4})/);
    if (iso) {
      y = Number(iso[1]);
      mo = Number(iso[2]);
      d = Number(iso[3]);
    } else if (dmy) {
      d = Number(dmy[1]);
      mo = Number(dmy[2]);
      y = Number(dmy[3]);
    } else {
      return null;
    }

    // Pemetaan pasti kalender SKDR Desember 2026 & 1-2 Jan 2027
    if (y === 2026 && mo === 12) {
      if (d >= 6 && d <= 12) return '49';
      if (d >= 13 && d <= 19) return '50';
      if (d >= 20 && d <= 26) return '51';
      if (d >= 27 && d <= 31) return '52';
    }
    if (y === 2027 && mo === 1 && (d === 1 || d === 2)) return '52';

    var target = new Date(Date.UTC(y, mo - 1, d));
    var week1Start = getWeek1StartUtc(y);
    var diffDays = Math.floor((target - week1Start) / 86400000);
    if (diffDays < 0) {
      var prevStart = getWeek1StartUtc(y - 1);
      var prevDiff = Math.floor((target - prevStart) / 86400000);
      return String(Math.floor(prevDiff / 7) + 1);
    }
    return String(Math.floor(diffDays / 7) + 1);
  }

  // Pilih tabel data utama (yang punya baris tbody terbanyak)
  function getMainTable() {
    var tables = Array.from(document.querySelectorAll('table'));
    var best = null;
    var bestCount = -1;
    for (var i = 0; i < tables.length; i++) {
      var cnt = tables[i].querySelectorAll('tbody tr').length;
      if (cnt > bestCount) {
        bestCount = cnt;
        best = tables[i];
      }
    }
    return best;
  }

  // Deteksi indeks kolom otomatis dari header tabel utama (fallback ke indeks baku SKDR: 1, 3, 7, 23)
  function detectColIndexes(table) {
    var idx = { id: 1, minggu: 3, tglPeriksa: 7, tglUpload: 23, foundUpload: false, foundPeriksa: false };
    if (!table) return idx;
    var ths = Array.from(table.querySelectorAll('thead th'));
    if (ths.length === 0) return idx;
    var foundMinggu = false;
    var foundId = false;
    for (var i = 0; i < ths.length; i++) {
      var h = (ths[i].textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!foundId && (h === 'id' || h === 'no id' || h === 'id skdr')) {
        idx.id = i;
        foundId = true;
      } else if (!foundMinggu && (h === 'minggu' || h === 'mgg' || (h.indexOf('minggu') !== -1 && h.indexOf('tgl') === -1 && h.indexOf('tanggal') === -1))) {
        idx.minggu = i;
        foundMinggu = true;
      } else if (!idx.foundPeriksa && h.indexOf('periksa') !== -1) {
        idx.tglPeriksa = i;
        idx.foundPeriksa = true;
      } else if (
        !idx.foundUpload &&
        (h.indexOf('upload') !== -1 || h.indexOf('unggah') !== -1) &&
        h.indexOf('oleh') === -1 &&
        h.indexOf('user') === -1 &&
        h.indexOf('petugas') === -1 &&
        h.indexOf('by') === -1
      ) {
        idx.tglUpload = i;
        idx.foundUpload = true;
      }
    }
    return idx;
  }

  var savedUpload = (cfg.uploadDate || localStorage.getItem('skdr_cfg_upload') || '').trim();
  var savedNama = cfg.namaPetugas !== undefined && cfg.namaPetugas !== null && String(cfg.namaPetugas).trim() !== ''
    ? String(cfg.namaPetugas).trim()
    : (localStorage.getItem('skdr_cfg_nama') || '');
  var savedTelp = cfg.telpPetugas !== undefined && cfg.telpPetugas !== null && String(cfg.telpPetugas).trim() !== ''
    ? String(cfg.telpPetugas).trim()
    : (localStorage.getItem('skdr_cfg_telp') || '');

  var panel = document.createElement('div');
  panel.id = 'skdr-panel-ui';
  panel.style.cssText = 'position:fixed; bottom:20px; right:20px; z-index:999999; background:#0f172a; color:#f8fafc; padding:14px 16px; border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,0.5); font-family:system-ui,-apple-system,sans-serif; font-size:12px; width:330px; border:1px solid #334155;';

  panel.innerHTML =
    '<div style="font-weight:bold; font-size:14px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">' +
      '<span>Autopilot Ganti Minggu SKDR</span>' +
      '<button id="btn-skdr-close" type="button" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:14px;">&#x2715;</button>' +
    '</div>' +
    '<div style="margin-bottom:6px;">' +
      '<label style="display:block; color:#cbd5e1; margin-bottom:2px; font-weight:600;">Filter Tgl Upload (Wajib, YYYY-MM-DD):</label>' +
      '<input id="inp-skdr-upload" type="text" placeholder="Contoh: 2026-12-29" value="' + escHtml(savedUpload) + '" style="width:100%; box-sizing:border-box; padding:6px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px; font-family:monospace;" />' +
    '</div>' +
    '<div style="margin-bottom:6px;">' +
      '<label style="display:block; color:#94a3b8; margin-bottom:2px;">Nama Petugas (opsional, kosong = tetap):</label>' +
      '<input id="inp-skdr-nama" type="text" value="' + escHtml(savedNama) + '" placeholder="Mis: Demmy - Klinik Assyifa" style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px;" />' +
    '</div>' +
    '<div style="margin-bottom:10px;">' +
      '<label style="display:block; color:#94a3b8; margin-bottom:2px;">Telp Petugas (opsional, kosong = tetap):</label>' +
      '<input id="inp-skdr-telp" type="text" value="' + escHtml(savedTelp) + '" placeholder="Mis: 6282316972554" style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px;" />' +
    '</div>' +
    '<div id="skdr-status" style="font-size:12px; color:#cbd5e1; margin-bottom:8px; background:#1e293b; padding:7px 8px; border-radius:6px; line-height:1.4;">Memuat data...</div>' +
    '<div style="display:flex; gap:5px; margin-bottom:8px;">' +
      '<button id="btn-skdr-test" type="button" style="flex:1; background:#0284c7; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:11px;">Test 1</button>' +
      '<button id="btn-skdr-mismatch" type="button" style="flex:1; background:#d97706; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:11px;">Yang Beda</button>' +
      '<button id="btn-skdr-start" type="button" style="flex:1; background:#059669; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:11px;">Semua</button>' +
      '<button id="btn-skdr-stop" type="button" style="background:#dc2626; color:#fff; border:none; padding:7px 8px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:11px;">Stop</button>' +
    '</div>' +
    '<div id="skdr-log" style="font-size:11px; color:#cbd5e1; max-height:95px; overflow-y:auto; background:#1e293b; padding:6px 8px; border-radius:6px; line-height:1.45;">Hanya data dengan <b>Tgl Upload</b> di atas yang diproses. Minggu dihitung dari <b>Tgl Periksa</b>.</div>';
  document.body.appendChild(panel);

  var inpUpload = document.getElementById('inp-skdr-upload');
  var inpNamaCfg = document.getElementById('inp-skdr-nama');
  var inpTelpCfg = document.getElementById('inp-skdr-telp');
  var statusEl = document.getElementById('skdr-status');
  var logEl = document.getElementById('skdr-log');

  function isValidIsoDate(val) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(val || '').trim());
  }

  function getTargets() {
    var targetUpload = inpUpload.value.trim();
    // Pengaman wajib: jangan pernah memproses semua baris bila Tgl Upload belum diisi valid
    if (!isValidIsoDate(targetUpload)) return [];

    var table = getMainTable();
    if (!table) return [];
    var col = detectColIndexes(table);
    var rows = Array.from(table.querySelectorAll('tbody tr'));
    var targets = [];

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var cells = row.querySelectorAll('td');
      var minNeed = Math.max(col.id, col.minggu, col.tglPeriksa, col.tglUpload) + 1;
      if (cells.length < minNeed) continue;

      var tglUpload = (cells[col.tglUpload] ? cells[col.tglUpload].textContent : '').replace(/\s+/g, '');
      // Cadangan bila header terpisah (mis. sticky header): cari sel terakhir yang berbentuk YYYY-MM-DD HH:MM
      if (!/\d{4}-\d{2}-\d{2}/.test(tglUpload)) {
        var foundDt = '';
        for (var c = cells.length - 1; c >= Math.max(0, cells.length - 5); c--) {
          var txt = (cells[c].textContent || '').replace(/\s+/g, '');
          if (/\d{4}-\d{2}-\d{2}/.test(txt)) {
            foundDt = txt;
            break;
          }
        }
        tglUpload = foundDt;
      }
      if (!tglUpload || tglUpload.indexOf(targetUpload) === -1) continue;

      var id = (cells[col.id] ? cells[col.id].textContent : '').trim();
      var mingguRaw = (cells[col.minggu] ? cells[col.minggu].textContent : '').trim();
      var mingguSekarang = mingguRaw.replace(/[^\d]/g, '') || mingguRaw;
      var tglPeriksa = (cells[col.tglPeriksa] ? cells[col.tglPeriksa].textContent : '').trim();
      var editBtn = row.querySelector('a[href*="/edit/"]');
      var mingguTarget = getMingguEpi(tglPeriksa);

      if (id && editBtn && mingguTarget) {
        targets.push({
          id: id,
          url: editBtn.href,
          tglPeriksa: tglPeriksa.replace(/\s+/g, ''),
          mingguSekarang: mingguSekarang,
          mingguTarget: mingguTarget
        });
      }
    }
    return targets;
  }

  function updateSummary() {
    var upVal = inpUpload.value.trim();
    localStorage.setItem('skdr_cfg_upload', upVal);
    localStorage.setItem('skdr_cfg_nama', inpNamaCfg.value.trim());
    localStorage.setItem('skdr_cfg_telp', inpTelpCfg.value.trim());

    if (!isValidIsoDate(upVal)) {
      statusEl.innerHTML = '<span style="color:#fcd34d;">Isi <b>Filter Tgl Upload</b> (YYYY-MM-DD) dulu agar aman.</span>';
      return;
    }

    var all = getTargets();
    var diff = all.filter(function (d) { return d.mingguSekarang !== d.mingguTarget; });
    statusEl.innerHTML =
      'Tgl Upload <b>' + escHtml(upVal) + '</b><br>' +
      'Terdeteksi: <b style="color:#38bdf8;">' + all.length + '</b> data &nbsp;|&nbsp; Beda Minggu: <b style="color:#facc15;">' + diff.length + '</b>';
  }

  inpUpload.addEventListener('input', updateSummary);
  inpNamaCfg.addEventListener('input', updateSummary);
  inpTelpCfg.addEventListener('input', updateSummary);
  updateSummary();

  function addLog(msg) {
    console.log('[SKDR-GantiMinggu]', msg);
    logEl.innerHTML = msg + '<br>' + logEl.innerHTML;
  }

  function findTextInput(doc, labelText) {
    var els = Array.from(doc.querySelectorAll('label, td, th, div'));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var txt = (el.textContent || '').replace(/\*/g, '').replace(/:/g, '').trim();
      if (txt.toLowerCase() === labelText.toLowerCase()) {
        var container = el.closest('tr, .form-group, .row');
        if (container) {
          var inp = container.querySelector('input[type="text"], input:not([type="hidden"]):not([readonly]):not([disabled])');
          if (inp) return inp;
        }
      }
    }
    return null;
  }

  async function runBatch(list) {
    var targetUpload = inpUpload.value.trim();
    if (!isValidIsoDate(targetUpload)) {
      addLog('&#9888;&#65039; Isi Filter Tgl Upload format YYYY-MM-DD terlebih dahulu.');
      return;
    }
    var NAMA_PETUGAS = inpNamaCfg.value.trim();
    var TELP_PETUGAS = inpTelpCfg.value.trim();
    stopFlag = false;

    if (list.length === 0) {
      addLog('&#9888;&#65039; Tidak ada data dengan Tgl Upload ' + escHtml(targetUpload) + '.');
      return;
    }

    var box = document.getElementById('skdr-live-box');
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'skdr-live-box';
    box.style.cssText = 'position:fixed; top:15px; left:15px; width:72%; height:75%; z-index:999998; background:#fff; border:3px solid #0f4c5c; border-radius:10px; box-shadow:0 10px 40px rgba(0,0,0,0.5); display:flex; flex-direction:column; overflow:hidden;';
    box.innerHTML = '<div style="background:#0f4c5c; color:#fff; padding:6px 12px; font-family:system-ui,-apple-system,sans-serif; font-size:12px; font-weight:bold;">Live Preview Ganti Minggu SKDR (Tgl Upload: ' + escHtml(targetUpload) + ')</div>';
    var iframe = document.createElement('iframe');
    iframe.style.cssText = 'flex:1; width:100%; border:none;';
    box.appendChild(iframe);
    document.body.appendChild(box);

    var waitForLoad = function () {
      return new Promise(function (res) {
        var timer = setTimeout(res, 6000);
        iframe.onload = function () {
          clearTimeout(timer);
          setTimeout(res, 1000);
        };
      });
    };

    var updatedCount = 0;
    var skippedCount = 0;

    for (var i = 0; i < list.length; i++) {
      if (stopFlag) {
        addLog('&#9209; Dihentikan.');
        break;
      }
      var t = list[i];
      statusEl.innerHTML = 'Memproses: <b style="color:#facc15;">' + (i + 1) + ' / ' + list.length + '</b> (ID ' + escHtml(t.id) + ')';
      addLog('[' + (i + 1) + '/' + list.length + '] ID ' + escHtml(t.id) + ' (' + escHtml(t.tglPeriksa) + ' &rarr; M' + escHtml(t.mingguTarget) + ')');

      iframe.src = t.url;
      await waitForLoad();

      try {
        var doc = iframe.contentDocument || iframe.contentWindow.document;
        var inpNama = findTextInput(doc, 'Nama Petugas');
        var inpTelp = findTextInput(doc, 'Telp Petugas');
        var selMinggu = doc.getElementById('l_minggu') || doc.querySelector('select[name="l_minggu"]');

        var curMingguRaw = selMinggu ? String(selMinggu.value || '').trim() : '';
        var curMingguNum = curMingguRaw.replace(/[^\d]/g, '') || curMingguRaw;
        var targetMingguNum = String(t.mingguTarget || '').replace(/[^\d]/g, '') || String(t.mingguTarget || '');

        var mingguNeedsChange = selMinggu ? (curMingguNum !== targetMingguNum) : false;
        var namaNeedsChange = Boolean(inpNama && NAMA_PETUGAS !== '' && String(inpNama.value || '').trim() !== NAMA_PETUGAS);
        var telpNeedsChange = Boolean(inpTelp && TELP_PETUGAS !== '' && String(inpTelp.value || '').trim() !== TELP_PETUGAS);

        if (!selMinggu && !namaNeedsChange && !telpNeedsChange) {
          addLog('&#9888;&#65039; ID ' + escHtml(t.id) + ': Kolom #l_minggu tidak ketemu, dilewati.');
          skippedCount += 1;
          continue;
        }

        if (selMinggu && !mingguNeedsChange && !namaNeedsChange && !telpNeedsChange) {
          skippedCount += 1;
          addLog('&#9197; ID ' + escHtml(t.id) + ' dilewati (sudah M' + escHtml(curMingguNum) + ' &amp; sesuai).');
          continue;
        }

        if (namaNeedsChange) {
          inpNama.value = NAMA_PETUGAS;
          inpNama.dispatchEvent(new Event('input', { bubbles: true }));
          inpNama.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (telpNeedsChange) {
          inpTelp.value = TELP_PETUGAS;
          inpTelp.dispatchEvent(new Event('input', { bubbles: true }));
          inpTelp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (selMinggu && mingguNeedsChange) {
          selMinggu.value = t.mingguTarget;
          selMinggu.dispatchEvent(new Event('input', { bubbles: true }));
          selMinggu.dispatchEvent(new Event('change', { bubbles: true }));
          if (doc.defaultView && doc.defaultView.jQuery) {
            doc.defaultView.jQuery(selMinggu).val(t.mingguTarget).trigger('change');
          }
          addLog('&#8627; ID ' + escHtml(t.id) + ': #l_minggu M' + escHtml(curMingguNum || '-') + ' &rarr; M' + escHtml(selMinggu.value));
        }

        await new Promise(function (r) { setTimeout(r, 800); });

        var btns = Array.from(doc.querySelectorAll('button, a, input[type="submit"]'));
        var btnSave = btns.find(function (b) {
          return (b.textContent || b.value || '').trim().toLowerCase().indexOf('simpan dan keluar') !== -1;
        }) || btns.find(function (b) {
          return (b.textContent || b.value || '').trim().toLowerCase() === 'simpan';
        });

        if (btnSave) {
          btnSave.click();
          await waitForLoad();
          updatedCount += 1;
          addLog('&#9989; ID ' + escHtml(t.id) + ' tersimpan!');
        } else {
          addLog('&#9888;&#65039; ID ' + escHtml(t.id) + ': Tombol Simpan tidak ketemu.');
        }
      } catch (err) {
        addLog('&#10060; Error ID ' + escHtml(t.id) + ': ' + escHtml(err && err.message ? err.message : String(err)));
      }
    }

    if (!stopFlag) {
      statusEl.innerHTML = '<b style="color:#34d399;">Selesai!</b> Diubah: <b>' + updatedCount + '</b> &nbsp;|&nbsp; Dilewati: <b>' + skippedCount + '</b>. Tekan F5 untuk cek.';
      addLog('&#127881; Selesai! Diubah: ' + updatedCount + ', Dilewati (sudah sesuai): ' + skippedCount + '.');
    }
    setTimeout(function () { if (box && box.parentNode) box.remove(); }, 2000);
  }

  document.getElementById('btn-skdr-close').onclick = function () {
    stopFlag = true;
    panel.remove();
    var b = document.getElementById('skdr-live-box');
    if (b) b.remove();
  };
  document.getElementById('btn-skdr-test').onclick = function () {
    var all = getTargets();
    var diff = all.filter(function (d) { return d.mingguSekarang !== d.mingguTarget; });
    runBatch(diff.length ? diff.slice(0, 1) : all.slice(0, 1));
  };
  document.getElementById('btn-skdr-mismatch').onclick = function () {
    runBatch(getTargets().filter(function (d) { return d.mingguSekarang !== d.mingguTarget; }));
  };
  document.getElementById('btn-skdr-start').onclick = function () {
    runBatch(getTargets());
  };
  document.getElementById('btn-skdr-stop').onclick = function () {
    stopFlag = true;
  };
}`;

export function buildChromeExtensionFiles(): { name: string; content: string }[] {
  const manifest = JSON.stringify(
    {
      manifest_version: 3,
      name: 'Auto-Isi EBS SKDR (Puskesmas)',
      version: '1.2.2',
      description:
        'Semi auto-isi formulir EBS, pembersih status "Belum diupdate", dan ganti minggu otomatis berdasarkan Tgl Upload & Tgl Periksa di skdr.kemkes.go.id. Tidak menyimpan kata sandi.',
      permissions: ['activeTab', 'scripting', 'storage'],
      host_permissions: ['https://skdr.kemkes.go.id/*'],
      content_scripts: [
        {
          matches: ['https://skdr.kemkes.go.id/form-ebs-new*'],
          js: ['content.js'],
          run_at: 'document_idle',
        },
      ],
      action: {
        default_popup: 'popup.html',
        default_title: 'Auto-Isi EBS SKDR',
      },
    },
    null,
    2,
  );

  const contentJs = `(function () {
  var STORAGE_KEY = 'ebsBatchUpdate';
  var MAX_RUN_MS = 15 * 60 * 1000;

  function norm(s) {
    return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim();
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isAddPage() {
    return /\\/form-ebs-new\\/add(\\/|\\?|$)/i.test(location.pathname + location.search);
  }

  function isListPage() {
    var p = location.pathname.replace(/\\/+$/, '');
    return /\\/form-ebs-new$/i.test(p);
  }

  function isEditPage() {
    if (isAddPage()) return false;
    return /\\/form-ebs-new\\/edit/i.test(location.pathname) ||
      Boolean(document.querySelector('button[name="l_save"][value="Simpan_Quit"]'));
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function getState() {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.get([STORAGE_KEY], function (res) {
          resolve(res && res[STORAGE_KEY] ? res[STORAGE_KEY] : null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function setState(next) {
    return new Promise(function (resolve) {
      var obj = {};
      obj[STORAGE_KEY] = next;
      try {
        chrome.storage.local.set(obj, function () { resolve(); });
      } catch (e) {
        resolve();
      }
    });
  }

  function clearBar() {
    var el = document.getElementById('skdr-ebs-batch-bar');
    if (el) el.remove();
  }

  function renderBar(state, noteOverride) {
    if (!state) { clearBar(); return; }
    if (!state.active && state.dismissed) { clearBar(); return; }
    var el = document.getElementById('skdr-ebs-batch-bar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'skdr-ebs-batch-bar';
      el.style.cssText =
        'position:fixed;right:18px;bottom:18px;z-index:999999;max-width:390px;min-width:290px;' +
        'background:' + (state.active ? '#0f4c5c' : '#14532d') + ';color:#fff;padding:13px 15px;' +
        'border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,0.28);' +
        'font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.45;';
      document.body.appendChild(el);
    } else {
      el.style.background = state.active ? '#0f4c5c' : '#14532d';
    }

    var totalTarget = state.maxCount >= 999 ? 'Semua' : String(state.maxCount);
    var title = state.active
      ? 'Auto Edit & Simpan Berjalan'
      : (state.stoppedByUser ? 'Auto Edit & Simpan Dihentikan' : 'Auto Edit & Simpan Selesai');
    var detail = noteOverride || (
      'Selesai: <strong>' + (state.done || 0) + '</strong> / ' + totalTarget +
      ' &middot; Dilewati: <strong>' + (state.skipped || 0) + '</strong>' +
      (state.currentLabel ? '<div style="margin-top:4px;opacity:0.9;">' + escapeHtml(state.currentLabel) + '</div>' : '')
    );
    var skippedHtml = '';
    if (!state.active && state.skippedItems && state.skippedItems.length > 0) {
      skippedHtml =
        '<div style="margin-top:6px;padding:6px 8px;background:rgba(251,191,36,0.2);border:1px solid rgba(251,191,36,0.55);border-radius:6px;font-size:11px;color:#fef3c7;">' +
        '<strong>Baris dilewati:</strong><ul style="margin:3px 0 0 14px;padding:0;">' +
        state.skippedItems.slice(0, 4).map(function (it) { return '<li>' + escapeHtml(it) + '</li>'; }).join('') +
        (state.skippedItems.length > 4 ? '<li>...dan ' + (state.skippedItems.length - 4) + ' lainnya</li>' : '') +
        '</ul></div>';
    }
    var actionBtn = state.active
      ? '<button type="button" id="skdr-batch-stop" style="background:#dc2626;border:none;color:#fff;border-radius:5px;padding:4px 10px;cursor:pointer;font-size:11px;font-weight:700;">Hentikan</button>'
      : '<button type="button" id="skdr-batch-close" style="background:rgba(255,255,255,0.2);border:none;color:#fff;border-radius:5px;padding:4px 10px;cursor:pointer;font-size:11px;font-weight:600;">Tutup</button>';

    el.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
      '<strong style="font-size:13px;">' + title + '</strong>' + actionBtn +
      '</div><div style="margin-top:6px;">' + detail + '</div>' + skippedHtml;

    var stopBtn = document.getElementById('skdr-batch-stop');
    if (stopBtn) {
      stopBtn.onclick = async function () {
        var cur = await getState();
        if (cur) {
          cur.active = false;
          cur.stoppedByUser = true;
          cur.currentLabel = '';
          await setState(cur);
          renderBar(cur);
        }
      };
    }
    var closeBtn = document.getElementById('skdr-batch-close');
    if (closeBtn) {
      closeBtn.onclick = async function () {
        var cur = await getState();
        if (cur) {
          cur.dismissed = true;
          await setState(cur);
        }
        clearBar();
      };
    }
  }

  function findEditTrigger(tr) {
    var links = tr.querySelectorAll('a, button');
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      var txt = norm(el.textContent).toLowerCase();
      var href = el.getAttribute('href') || '';
      if (txt === 'edit' || txt.indexOf('edit') === 0 || /\\/form-ebs-new\\/edit/i.test(href)) {
        return el;
      }
    }
    return null;
  }

  function getRowLabel(tr) {
    var tds = tr.querySelectorAll('td');
    var parts = [];
    for (var i = 0; i < tds.length; i++) {
      var t = norm(tds[i].textContent);
      if (/^\\d{4}-\\d{2}-\\d{2}$/.test(t) || /^\\d{2}-\\d{2}-\\d{4}$/.test(t)) {
        if (parts.length < 3) parts.push(t);
      } else if (t.length >= 3 && t.length <= 42 && !/belum diupdate|edit|hapus|terverifikasi/i.test(t) && !/^\\d+$/.test(t)) {
        if (parts.length < 2) parts.push(t);
      }
    }
    return parts.join(' · ') || 'Baris EBS';
  }

  function extractEditUrl(el) {
    if (!el) return '';
    var href = el.getAttribute('href') || '';
    if (href && href !== '#' && !/^javascript:/i.test(href)) {
      try { return new URL(href, location.href).href; } catch (e) {}
    }
    var dataUrl = el.getAttribute('data-url') || el.getAttribute('data-href') || '';
    if (dataUrl) {
      try { return new URL(dataUrl, location.href).href; } catch (e) {}
    }
    var onclk = el.getAttribute('onclick') || '';
    var m = onclk.match(/https?:\\/\\/[^'"\\s)]+|\\/form-ebs-new\\/edit[^'"\\s)]*/i);
    if (m) {
      try { return new URL(m[0], location.href).href; } catch (e) {}
    }
    return '';
  }

  function scanPendingRows(visited) {
    var seen = visited || [];
    var rows = document.querySelectorAll('table tbody tr');
    var found = [];
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      var text = norm(tr.textContent).toLowerCase();
      if (text.indexOf('belum diupdate') === -1) continue;
      var trigger = findEditTrigger(tr);
      if (!trigger) continue;
      var editUrl = extractEditUrl(trigger);
      var key = editUrl || norm(tr.textContent).slice(0, 120);
      if (seen.indexOf(key) !== -1) continue;
      found.push({ tr: tr, trigger: trigger, editUrl: editUrl, key: key, label: getRowLabel(tr) });
    }
    return found;
  }

  // Expose helper for popup scan via scripting
  window.__skdrScanPendingCount = function () {
    return scanPendingRows([]).length;
  };

  async function waitForListRows() {
    for (var i = 0; i < 30; i++) {
      var rows = document.querySelectorAll('table tbody tr');
      if (rows.length > 0 && !/loading|memuat/i.test(norm(rows[0].textContent))) {
        return true;
      }
      await sleep(400);
    }
    return false;
  }

  async function handleBatchTick() {
    if (isAddPage()) return; // Safety: jangan pernah auto-Simpan di halaman Tambah Baru!
    var state = await getState();
    if (!state) return;

    if (!state.active) {
      if (!state.dismissed) renderBar(state);
      return;
    }

    if (Date.now() - (state.startedAt || 0) > MAX_RUN_MS) {
      state.active = false;
      state.currentLabel = 'Batas waktu 15 menit tercapai.';
      await setState(state);
      renderBar(state);
      return;
    }

    // === HALAMAN DAFTAR ===
    if (isListPage()) {
      if (state.phase === 'saving') {
        state.done = (state.done || 0) + 1;
        state.phase = 'list';
        await setState(state);
      }
      renderBar(state, 'Memuat daftar EBS... (Selesai: <strong>' + (state.done || 0) + '</strong>)');
      await waitForListRows();
      await sleep(700);

      // Re-check apakah dihentikan saat menunggu tabel
      state = await getState();
      if (!state || !state.active) { if (state) renderBar(state); return; }

      var processed = (state.done || 0) + (state.skipped || 0);
      if (processed >= (state.maxCount || 10)) {
        state.active = false;
        state.currentLabel = 'Target jumlah baris sudah tercapai.';
        await setState(state);
        renderBar(state);
        return;
      }

      var pending = scanPendingRows(state.visitedUrls || []);
      if (pending.length === 0) {
        state.active = false;
        state.currentLabel = 'Tidak ada lagi baris "Belum diupdate" di halaman ini.';
        await setState(state);
        renderBar(state);
        return;
      }

      var next = pending[0];
      state.visitedUrls = (state.visitedUrls || []).concat([next.key]).slice(-200);
      state.phase = 'editing';
      state.currentLabel = 'Membuka Edit: ' + next.label;
      state.returnUrl = location.href;
      await setState(state);
      renderBar(state);

      await sleep(Math.max(800, Number(state.delayMs || 1500)));
      state = await getState();
      if (!state || !state.active) { if (state) renderBar(state); return; }

      if (next.editUrl) {
        location.href = next.editUrl;
      } else {
        next.trigger.click();
      }
      return;
    }

    // === HALAMAN EDIT ===
    if (isEditPage()) {
      if (state.phase === 'saving') {
        // Reload kembali ke halaman Edit -> kemungkinan validasi SKDR menolak simpan
        state.skipped = (state.skipped || 0) + 1;
        state.skippedItems = (state.skippedItems || []).concat([
          (state.currentLabel || 'Baris EBS') + ' (gagal validasi SKDR)'
        ]);
        state.phase = 'list';
        await setState(state);
        renderBar(state, 'Dilewati karena perlu dicek manual. Kembali ke daftar...');
        await sleep(1200);
        location.href = state.returnUrl || 'https://skdr.kemkes.go.id/form-ebs-new';
        return;
      }

      if (state.phase === 'editing') {
        renderBar(state, 'Menyiapkan Simpan Dan Keluar: ' + escapeHtml(state.currentLabel || ''));
        var saveBtn = null;
        for (var j = 0; j < 25; j++) {
          saveBtn = document.querySelector('button[name="l_save"][value="Simpan_Quit"]');
          if (saveBtn) break;
          await sleep(400);
        }
        // Tunggu jQuery/Select2/CKEditor halaman Edit stabil
        await sleep(1400);

        state = await getState();
        if (!state || !state.active) { if (state) renderBar(state); return; }

        if (!saveBtn) {
          state.skipped = (state.skipped || 0) + 1;
          state.skippedItems = (state.skippedItems || []).concat([
            (state.currentLabel || 'Baris EBS') + ' (tombol Simpan Dan Keluar tidak ditemukan)'
          ]);
          state.phase = 'list';
          await setState(state);
          location.href = state.returnUrl || 'https://skdr.kemkes.go.id/form-ebs-new';
          return;
        }

        state.phase = 'saving';
        state.saveClickedAt = Date.now();
        await setState(state);
        renderBar(state, 'Mengklik <strong>Simpan Dan Keluar</strong>...');
        saveBtn.click();

        // Jaga-jaga bila validasi JS di sisi klien menahan redirect tanpa reload
        setTimeout(async function () {
          var after = await getState();
          if (after && after.active && after.phase === 'saving' && isEditPage()) {
            after.skipped = (after.skipped || 0) + 1;
            after.skippedItems = (after.skippedItems || []).concat([
              (after.currentLabel || 'Baris EBS') + ' (tertahan di halaman Edit)'
            ]);
            after.phase = 'list';
            await setState(after);
            location.href = after.returnUrl || 'https://skdr.kemkes.go.id/form-ebs-new';
          }
        }, 9000);
      }
    }
  }

  // Jalankan saat halaman selesai dimuat & saat pesan start diterima dari popup
  handleBatchTick();
  try {
    chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
      if (msg && msg.type === 'START_BATCH') {
        handleBatchTick();
        sendResponse({ ok: true });
      } else if (msg && msg.type === 'SCAN_PENDING') {
        sendResponse({ count: scanPendingRows([]).length, isList: isListPage() });
      }
    });
  } catch (e) {}
})();
`;

  const popupHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Auto-Isi EBS SKDR</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <div class="header">
    <div class="title">Auto-Isi EBS SKDR <span class="ver">v1.2.2</span></div>
    <div class="sub">Isi form EBS, hapus &ldquo;Belum diupdate&rdquo;, &amp; ganti minggu otomatis</div>
  </div>
  <div class="tabs">
    <button id="tab-fill" type="button" class="tab active">Form Baru</button>
    <button id="tab-batch" type="button" class="tab">Belum diupdate</button>
    <button id="tab-week" type="button" class="tab">Ganti Minggu</button>
  </div>

  <!-- PANEL 1: AUTO-ISI FORM BARU -->
  <div id="panel-fill" class="body">
    <div id="page-check" class="notice">Memeriksa tab aktif...</div>
    <label for="json-input">Tempel Paket JSON dari web Surveilans EBS:</label>
    <textarea id="json-input" placeholder='{"meta":{"app":"Surveilans EBS Puskesmas",...}}'></textarea>
    <div class="row">
      <button id="btn-paste" type="button" class="btn secondary">Tempel Clipboard</button>
      <button id="btn-clear" type="button" class="btn ghost">Hapus</button>
    </div>
    <button id="btn-fill" type="button" class="btn primary">Isi Otomatis Form SKDR</button>
    <div id="status" class="status hidden"></div>
    <div class="foot">
      Pada halaman tambah baru, ekstensi <strong>tidak</strong> mengklik Simpan otomatis. Periksa dulu Tab 1 &amp; Tab 2 lalu klik Simpan sendiri.
    </div>
  </div>

  <!-- PANEL 2: BERSIHKAN BELUM DIUPDATE -->
  <div id="panel-batch" class="body hidden">
    <div id="batch-page-check" class="notice">Memeriksa halaman daftar EBS...</div>
    <div class="card">
      <div class="stat-label">Baris &ldquo;Belum diupdate&rdquo; di halaman ini:</div>
      <div class="stat-row">
        <strong id="pending-count" class="stat-num">-</strong>
        <button id="btn-rescan" type="button" class="btn ghost sm">Pindai Ulang</button>
      </div>
    </div>

    <div>
      <label>Maksimal baris diproses sekali jalan:</label>
      <div class="limit-row">
        <button type="button" class="limit-btn" data-limit="5">5</button>
        <button type="button" class="limit-btn active" data-limit="10">10</button>
        <button type="button" class="limit-btn" data-limit="20">20</button>
        <button type="button" class="limit-btn" data-limit="999">Semua</button>
      </div>
    </div>

    <div class="row">
      <button id="btn-batch-start" type="button" class="btn primary">Mulai Edit &rarr; Simpan &amp; Keluar</button>
    </div>
    <button id="btn-batch-stop" type="button" class="btn danger hidden">Hentikan Proses</button>
    <div id="batch-status" class="status hidden"></div>
    <div class="foot">
      Untuk data yang sudah tersimpan di daftar <code>/form-ebs-new</code>. Baris yang gagal validasi otomatis dilewati dan dicatat agar tidak macet.
    </div>
  </div>

  <!-- PANEL 3: GANTI MINGGU OTOMATIS -->
  <div id="panel-week" class="body hidden">
    <div id="week-page-check" class="notice">Memeriksa halaman tabel SKDR...</div>
    <div class="field">
      <label for="week-upload-date">Filter Tgl Upload (Wajib):</label>
      <input id="week-upload-date" type="date" />
    </div>
    <div class="field">
      <label for="week-nama-petugas">Nama Petugas (opsional, kosong = tidak diubah):</label>
      <input id="week-nama-petugas" type="text" placeholder="Mis: Demmy - Klinik Assyifa" />
    </div>
    <div class="field">
      <label for="week-telp-petugas">Telp Petugas (opsional, kosong = tidak diubah):</label>
      <input id="week-telp-petugas" type="text" placeholder="Mis: 6282316972554" />
    </div>
    <button id="btn-week-open" type="button" class="btn primary">Buka Panel Ganti Minggu</button>
    <div id="week-status" class="status hidden"></div>
    <div class="foot">
      Hanya memproses data yang memiliki <strong>Tgl Upload</strong> sesuai tanggal di atas. Nilai minggu (<code>#l_minggu</code>) otomatis dihitung dari <strong>Tgl Periksa</strong> (standar Minggu&ndash;Sabtu SKDR).
    </div>
  </div>

  <script src="popup.js"></script>
</body>
</html>
`;

  const popupCss = `* { box-sizing: border-box; }
body {
  width: 390px;
  margin: 0;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #f8fafc;
  color: #0f172a;
}
.header {
  background: #0f4c5c;
  color: #fff;
  padding: 12px 14px;
}
.title { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
.ver { font-size: 10px; font-weight: 600; background: rgba(255,255,255,0.2); padding: 1px 6px; border-radius: 4px; }
.sub { font-size: 11px; opacity: 0.88; margin-top: 2px; }
.tabs {
  display: flex;
  background: #e2e8f0;
  padding: 4px;
  gap: 4px;
}
.tab {
  flex: 1;
  border: none;
  background: transparent;
  padding: 7px 6px;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  border-radius: 5px;
  cursor: pointer;
}
.tab.active {
  background: #fff;
  color: #0f4c5c;
  box-shadow: 0 1px 2px rgba(0,0,0,0.08);
}
.body { padding: 12px 14px; display: flex; flex-direction: column; gap: 9px; }
.hidden { display: none !important; }
.notice {
  font-size: 11px;
  padding: 7px 10px;
  border-radius: 6px;
  background: #eef5f7;
  border: 1px solid #cbdce1;
  color: #0f4c5c;
}
.notice.warn {
  background: #fffbeb;
  border-color: #fcd34d;
  color: #92400e;
}
.card {
  background: #fff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 10px 12px;
}
.stat-label { font-size: 11px; color: #475569; }
.stat-row { display: flex; align-items: center; justify-content: space-between; margin-top: 4px; }
.stat-num { font-size: 22px; color: #0f4c5c; font-variant-numeric: tabular-nums; }
.limit-row { display: flex; gap: 6px; margin-top: 5px; }
.limit-btn {
  flex: 1;
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #334155;
  padding: 6px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.limit-btn.active {
  background: #0f4c5c;
  color: #fff;
  border-color: #0f4c5c;
}
label { font-size: 11px; font-weight: 600; color: #334155; }
.field { display: flex; flex-direction: column; gap: 3px; }
input[type="text"], input[type="date"] {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  background: #fff;
  color: #0f172a;
}
input[type="text"]:focus, input[type="date"]:focus { outline: 2px solid #0f4c5c; border-color: #0f4c5c; }
textarea {
  width: 100%;
  height: 110px;
  padding: 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  resize: vertical;
  background: #fff;
}
textarea:focus { outline: 2px solid #0f4c5c; border-color: #0f4c5c; }
.row { display: flex; gap: 8px; }
.btn {
  border: none;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.btn.sm { padding: 5px 9px; font-size: 11px; }
.btn.primary {
  width: 100%;
  background: #0f4c5c;
  color: #fff;
  padding: 10px;
}
.btn.primary:hover { background: #0a3642; }
.btn.primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn.danger {
  width: 100%;
  background: #dc2626;
  color: #fff;
  padding: 9px;
}
.btn.danger:hover { background: #b91c1c; }
.btn.secondary {
  flex: 1;
  background: #e2e8f0;
  color: #0f172a;
}
.btn.secondary:hover { background: #cbd5e1; }
.btn.ghost {
  background: #fff;
  color: #475569;
  border: 1px solid #cbd5e1;
}
.status {
  font-size: 11px;
  padding: 8px 10px;
  border-radius: 6px;
  line-height: 1.45;
  white-space: pre-wrap;
}
.status.ok { background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; }
.status.err { background: #fef2f2; border: 1px solid #fca5a5; color: #991b1b; }
.foot { font-size: 10.5px; color: #64748b; line-height: 1.4; }
`;

  const popupJs = `var runnerFn = ${SKDR_AUTOFILL_RUNNER_FN};
var weekSyncFn = ${SKDR_WEEK_SYNC_RUNNER_FN};
var STORAGE_KEY = 'ebsBatchUpdate';
var WEEK_CFG_KEY = 'skdrWeekSyncCfg';
var selectedLimit = 10;

function showStatus(msg, kind, elId) {
  var el = document.getElementById(elId || 'status');
  el.textContent = msg;
  el.className = 'status ' + kind;
}

async function getActiveTab() {
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0] : null;
}

function setActiveTabUI(mode) {
  var isFill = mode === 'fill';
  var isBatch = mode === 'batch';
  var isWeek = mode === 'week';
  document.getElementById('tab-fill').classList.toggle('active', isFill);
  document.getElementById('tab-batch').classList.toggle('active', isBatch);
  document.getElementById('tab-week').classList.toggle('active', isWeek);
  document.getElementById('panel-fill').classList.toggle('hidden', !isFill);
  document.getElementById('panel-batch').classList.toggle('hidden', !isBatch);
  document.getElementById('panel-week').classList.toggle('hidden', !isWeek);
}

document.getElementById('tab-fill').addEventListener('click', function () { setActiveTabUI('fill'); });
document.getElementById('tab-batch').addEventListener('click', function () {
  setActiveTabUI('batch');
  scanPending();
});
document.getElementById('tab-week').addEventListener('click', function () {
  setActiveTabUI('week');
  checkWeekTab();
});

var limitBtns = document.querySelectorAll('.limit-btn');
for (var i = 0; i < limitBtns.length; i++) {
  limitBtns[i].addEventListener('click', function () {
    for (var j = 0; j < limitBtns.length; j++) limitBtns[j].classList.remove('active');
    this.classList.add('active');
    selectedLimit = Number(this.getAttribute('data-limit') || 10);
  });
}

async function scanPending() {
  var checkEl = document.getElementById('batch-page-check');
  var countEl = document.getElementById('pending-count');
  var tab = await getActiveTab();
  var url = (tab && tab.url) || '';
  var isList = /^https:\\/\\/skdr\\.kemkes\\.go\\.id\\/form-ebs-new\\/?(\\?.*)?$/i.test(url);
  if (!isList || !tab || !tab.id) {
    checkEl.textContent = 'Buka dulu halaman daftar https://skdr.kemkes.go.id/form-ebs-new.';
    checkEl.className = 'notice warn';
    countEl.textContent = '-';
    return;
  }
  checkEl.textContent = 'Siap! Halaman Daftar Form EBS SKDR terdeteksi.';
  checkEl.className = 'notice';

  try {
    var results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: function () {
        var rows = document.querySelectorAll('table tbody tr');
        var n = 0;
        for (var i = 0; i < rows.length; i++) {
          if ((rows[i].textContent || '').toLowerCase().indexOf('belum diupdate') !== -1) n++;
        }
        return n;
      }
    });
    var cnt = results && results[0] ? results[0].result : 0;
    countEl.textContent = String(cnt);
  } catch (err) {
    countEl.textContent = '?';
  }
}

function renderBatchState(state) {
  var startBtn = document.getElementById('btn-batch-start');
  var stopBtn = document.getElementById('btn-batch-stop');
  if (!state) {
    startBtn.disabled = false;
    stopBtn.classList.add('hidden');
    return;
  }
  if (state.active) {
    startBtn.disabled = true;
    stopBtn.classList.remove('hidden');
    var targetTxt = state.maxCount >= 999 ? 'Semua' : String(state.maxCount);
    showStatus(
      'Sedang berjalan... Selesai: ' + (state.done || 0) + ' / ' + targetTxt +
      ' | Dilewati: ' + (state.skipped || 0) +
      (state.currentLabel ? '\\n' + state.currentLabel : ''),
      'ok',
      'batch-status'
    );
  } else {
    startBtn.disabled = false;
    stopBtn.classList.add('hidden');
    var lines = [
      (state.stoppedByUser ? 'Dihentikan.' : 'Selesai!') +
      ' Berhasil: ' + (state.done || 0) + ' | Dilewati: ' + (state.skipped || 0)
    ];
    if (state.currentLabel) lines.push(state.currentLabel);
    if (state.skippedItems && state.skippedItems.length > 0) {
      lines.push('Dilewati:');
      state.skippedItems.slice(0, 4).forEach(function (it) { lines.push('- ' + it); });
    }
    showStatus(lines.join('\\n'), state.skipped > 0 ? 'err' : 'ok', 'batch-status');
  }
}

function refreshBatchStateFromStorage() {
  chrome.storage.local.get([STORAGE_KEY], function (res) {
    renderBatchState(res && res[STORAGE_KEY] ? res[STORAGE_KEY] : null);
  });
}

async function checkWeekTab() {
  var checkEl = document.getElementById('week-page-check');
  var tab = await getActiveTab();
  var url = (tab && tab.url) || '';
  if (url.indexOf('https://skdr.kemkes.go.id/') === 0) {
    checkEl.textContent = 'Siap! Pastikan tabel data SKDR sudah tampil di halaman ini.';
    checkEl.className = 'notice';
  } else {
    checkEl.textContent = 'Buka dulu halaman tabel data di https://skdr.kemkes.go.id.';
    checkEl.className = 'notice warn';
  }
}

function loadWeekCfg() {
  chrome.storage.local.get([WEEK_CFG_KEY], function (res) {
    var cfg = (res && res[WEEK_CFG_KEY]) || {};
    var upEl = document.getElementById('week-upload-date');
    var nmEl = document.getElementById('week-nama-petugas');
    var tpEl = document.getElementById('week-telp-petugas');
    if (cfg.uploadDate) upEl.value = cfg.uploadDate;
    if (cfg.namaPetugas) nmEl.value = cfg.namaPetugas;
    if (cfg.telpPetugas) tpEl.value = cfg.telpPetugas;
  });
}

function saveWeekCfg() {
  var cfg = {
    uploadDate: document.getElementById('week-upload-date').value.trim(),
    namaPetugas: document.getElementById('week-nama-petugas').value.trim(),
    telpPetugas: document.getElementById('week-telp-petugas').value.trim()
  };
  var obj = {};
  obj[WEEK_CFG_KEY] = cfg;
  chrome.storage.local.set(obj);
  return cfg;
}

document.getElementById('week-upload-date').addEventListener('change', saveWeekCfg);
document.getElementById('week-nama-petugas').addEventListener('input', saveWeekCfg);
document.getElementById('week-telp-petugas').addEventListener('input', saveWeekCfg);

document.getElementById('btn-week-open').addEventListener('click', async function () {
  var cfg = saveWeekCfg();
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(cfg.uploadDate)) {
    showStatus('Pilih dulu Filter Tgl Upload (YYYY-MM-DD) agar hanya data tanggal tersebut yang diubah.', 'err', 'week-status');
    return;
  }
  var tab = await getActiveTab();
  if (!tab || !tab.id || ((tab.url || '').indexOf('https://skdr.kemkes.go.id/') !== 0)) {
    showStatus('Buka halaman tabel data di https://skdr.kemkes.go.id terlebih dahulu.', 'err', 'week-status');
    return;
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: weekSyncFn,
      args: [cfg]
    });
    showStatus('Panel Ganti Minggu dibuka di halaman SKDR. Klik "Test 1" dulu untuk memastikan hasilnya sesuai.', 'ok', 'week-status');
  } catch (err) {
    showStatus('Gagal membuka panel: ' + (err && err.message ? err.message : String(err)), 'err', 'week-status');
  }
});

(async function init() {
  loadWeekCfg();
  var checkEl = document.getElementById('page-check');
  var tab = await getActiveTab();
  var url = (tab && tab.url) || '';
  if (url.indexOf('https://skdr.kemkes.go.id/form-ebs-new/add') === 0) {
    checkEl.textContent = 'Siap! Halaman tambah Form EBS SKDR terdeteksi.';
    checkEl.className = 'notice';
    setActiveTabUI('fill');
  } else if (/^https:\\/\\/skdr\\.kemkes\\.go\\.id\\/form-ebs-new\\/?(\\?.*)?$/i.test(url)) {
    checkEl.textContent = 'Untuk mengisi form baru, buka /form-ebs-new/add dulu.';
    checkEl.className = 'notice warn';
    setActiveTabUI('batch');
    scanPending();
  } else if (url.indexOf('https://skdr.kemkes.go.id/') === 0) {
    checkEl.textContent = 'Halaman SKDR terdeteksi. Gunakan tab "Ganti Minggu" bila ingin memperbaiki minggu upload.';
    checkEl.className = 'notice';
    setActiveTabUI('week');
    checkWeekTab();
  } else {
    checkEl.textContent = 'Buka https://skdr.kemkes.go.id/form-ebs-new/add (atau tabel SKDR).';
    checkEl.className = 'notice warn';
  }
  refreshBatchStateFromStorage();
  setInterval(refreshBatchStateFromStorage, 900);
})();

document.getElementById('btn-rescan').addEventListener('click', scanPending);

document.getElementById('btn-batch-start').addEventListener('click', async function () {
  var tab = await getActiveTab();
  var url = (tab && tab.url) || '';
  if (!tab || !tab.id || !/^https:\\/\\/skdr\\.kemkes\\.go\\.id\\/form-ebs-new\\/?(\\?.*)?$/i.test(url)) {
    showStatus('Buka halaman daftar https://skdr.kemkes.go.id/form-ebs-new dulu.', 'err', 'batch-status');
    return;
  }
  var initialState = {
    active: true,
    phase: 'list',
    maxCount: selectedLimit,
    delayMs: 1500,
    done: 0,
    skipped: 0,
    visitedUrls: [],
    skippedItems: [],
    currentLabel: 'Memulai pemindaian...',
    stoppedByUser: false,
    dismissed: false,
    startedAt: Date.now(),
    returnUrl: url
  };
  var obj = {};
  obj[STORAGE_KEY] = initialState;
  await chrome.storage.local.set(obj);
  renderBatchState(initialState);

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'START_BATCH' });
  } catch (err) {
    // Bila tab dibuka sebelum ekstensi di-reload, refresh agar content.js aktif otomatis
    await chrome.tabs.reload(tab.id);
  }
});

document.getElementById('btn-batch-stop').addEventListener('click', function () {
  chrome.storage.local.get([STORAGE_KEY], function (res) {
    var cur = res && res[STORAGE_KEY];
    if (!cur) return;
    cur.active = false;
    cur.stoppedByUser = true;
    cur.currentLabel = 'Dihentikan oleh pengguna.';
    var obj = {};
    obj[STORAGE_KEY] = cur;
    chrome.storage.local.set(obj, function () { renderBatchState(cur); });
  });
});

document.getElementById('btn-paste').addEventListener('click', async function () {
  try {
    var text = await navigator.clipboard.readText();
    if (!text) {
      showStatus('Clipboard kosong. Klik "Salin Paket Auto-Isi (JSON)" di web Surveilans EBS dulu.', 'err');
      return;
    }
    document.getElementById('json-input').value = text;
    showStatus('JSON ditempel dari clipboard. Klik "Isi Otomatis Form SKDR".', 'ok');
  } catch (err) {
    showStatus('Tidak bisa baca clipboard otomatis. Silakan klik kotak lalu tekan Ctrl+V.', 'err');
  }
});

document.getElementById('btn-clear').addEventListener('click', function () {
  document.getElementById('json-input').value = '';
  document.getElementById('status').className = 'status hidden';
});

document.getElementById('btn-fill').addEventListener('click', async function () {
  var raw = document.getElementById('json-input').value.trim();
  if (!raw) {
    showStatus('Tempel dulu Paket JSON dari web Surveilans EBS.', 'err');
    return;
  }
  var payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    showStatus('JSON tidak valid. Pastikan Anda menyalin seluruh isi dari tombol "Salin Paket Auto-Isi (JSON)".', 'err');
    return;
  }

  var tab = await getActiveTab();
  if (!tab || !tab.id || ((tab.url || '').indexOf('https://skdr.kemkes.go.id/') !== 0)) {
    showStatus('Buka halaman https://skdr.kemkes.go.id/form-ebs-new/add pada tab aktif terlebih dahulu.', 'err');
    return;
  }

  var btn = document.getElementById('btn-fill');
  btn.disabled = true;
  btn.textContent = 'Mengisi formulir...';

  try {
    var results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: runnerFn,
      args: [payload]
    });
    var res = results && results[0] ? results[0].result : null;
    if (!res) {
      showStatus('Tidak ada respons dari halaman SKDR. Coba refresh halaman SKDR lalu ulangi.', 'err');
    } else if (!res.ok) {
      showStatus((res.errors && res.errors.join('\\n')) || 'Gagal mengisi formulir.', 'err');
    } else {
      var lines = ['Berhasil mengisi ' + res.filled + ' kolom (Tab 1 & Tab 2).'];
      if (res.warnings && res.warnings.length > 0) {
        lines.push('Perlu dicek (' + res.warnings.length + '):');
        res.warnings.slice(0, 4).forEach(function (w) { lines.push('- ' + w); });
      }
      lines.push('Silakan periksa kembali lalu klik Simpan sendiri di SKDR.');
      showStatus(lines.join('\\n'), 'ok');
    }
  } catch (err) {
    showStatus('Error ekstensi: ' + (err && err.message ? err.message : String(err)), 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Isi Otomatis Form SKDR';
  }
});
`;

  const readme = `PANDUAN EKSTENSI CHROME "AUTO-ISI EBS SKDR" (v1.2.2)
=====================================================

FITUR:
1. Auto-Isi Form Baru (/form-ebs-new/add) — AMAN, tidak pernah klik Simpan otomatis.
2. Hapus Status "Belum diupdate" (/form-ebs-new) — otomatis klik Edit -> Simpan Dan Keluar
   satu per satu dengan tombol Hentikan & skip otomatis bila ada validasi yang gagal.
3. Ganti Minggu Otomatis (halaman tabel SKDR) — hanya memproses baris dengan Tgl Upload
   yang ditentukan, lalu menghitung nilai #l_minggu otomatis dari Tgl Periksa (Minggu-Sabtu).

KEAMANAN:
- TIDAK menyimpan kata sandi / akun SKDR Anda.
- TIDAK mengirim data ke server mana pun.

CARA PASANG (BARU):
1. Ekstrak file ZIP ini ke folder permanen (misal: Documents\\AutoIsi-SKDR).
2. Buka Chrome -> ketik chrome://extensions -> aktifkan "Mode Developer".
3. Klik "Load unpacked" / "Muat yang belum dibongkar", pilih folder hasil ekstrak.
4. Klik ikon puzzle -> Pin "Auto-Isi EBS SKDR".

CARA UPDATE DARI v1.0 / v1.1:
1. Ekstrak file ZIP v1.2 ini ke folder lama (pilih Replace / Timpa semua file).
2. Buka chrome://extensions -> klik tombol Reload (panah melingkar) pada "Auto-Isi EBS SKDR".
3. Refresh tab skdr.kemkes.go.id Anda.

CARA PAKAI GANTI MINGGU OTOMATIS:
1. Buka halaman tabel data SKDR di https://skdr.kemkes.go.id.
2. Klik ikon ekstensi "Auto-Isi EBS SKDR" -> tab "Ganti Minggu".
3. WAJIB isi "Filter Tgl Upload" (hanya data yang di-upload pada tanggal tersebut yang diproses).
4. Isi Nama & Telp Petugas bila ingin sekalian memperbarui (kosong = tidak diubah).
5. Klik "Buka Panel Ganti Minggu" -> coba tombol "Test 1" dulu -> lalu "Yang Beda" atau "Semua".
`;

  return [
    { name: 'manifest.json', content: manifest },
    { name: 'content.js', content: contentJs },
    { name: 'popup.html', content: popupHtml },
    { name: 'popup.css', content: popupCss },
    { name: 'popup.js', content: popupJs },
    { name: 'BACA_SAYA.txt', content: readme },
  ];
}

// --- Zero-dependency spec-compliant stored ZIP builder ---
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { time, date: dosDate };
}

function buildStoredZipBlob(files: { name: string; content: string }[]): Blob {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(new Date());
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // method 0 = stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // method stored
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(endRecord),
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

export function downloadSkdrExtensionZip(): void {
  const files = buildChromeExtensionFiles();
  const blob = buildStoredZipBlob(files);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'AutoIsi-EBS-SKDR-Chrome.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
