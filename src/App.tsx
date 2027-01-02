/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { splitEbsDraftByFaskes, stripUpdateSkdrTag } from './utils/ebsSyncCheck';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Stethoscope,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertRulesView } from './components/AlertRulesView';
import {
  AlertVerificationView,
  type AlertDraft,
  type DetectedAlertItem,
} from './components/AlertVerificationView';
import { AddressManagerView } from './components/AddressManagerView';
import { DashboardView } from './components/DashboardView';
import { DataAddressExportView } from './components/DataAddressExportView';
import { EbsView } from './components/EbsView';
import { EpiCalendarView } from './components/EpiCalendarView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PmbQuickEntryView } from './components/PmbQuickEntryView';
import { PublicPmbPage } from './components/PublicPmbPage';
import { PublicSbmPage } from './components/PublicSbmPage';
import { SbmInboxView } from './components/SbmInboxView';
import { SettingsView } from './components/SettingsView';
import { UploadCasesView } from './components/UploadCasesView';
import { VideoBulletinView } from './components/VideoBulletinView';
import { W2ReportView, type W2DraftState } from './components/W2ReportView';
import { auth, testConnection } from './firebase';
import {
  deleteAlertRule,
  deleteAlertVerification,
  deleteEbsReport,
  deleteSkdrCase,
  deleteSkdrCasesBatch,
  deleteW2Report,
  loadAlertRules,
  loadAlertVerifications,
  loadEbsReports,
  loadSkdrCases,
  loadUserProfile,
  loadW2Reports,
  makeDefaultProfile,
  saveAlertRule,
  saveAlertVerification,
  saveEbsReport,
  saveUserProfile,
  saveW2Report,
  syncW2TotalKunjunganFromErm,
  updateCaseEbsStatus,
  updateEbsSkdrStatus,
  updateSkdrCasesAddressBatch,
  upsertSkdrCasesBatch,
  type CaseAddressPatch,
} from './services/firestoreService';
import {
  clearDriveToken,
  connectGoogleDrive,
  subscribeDriveToken,
} from './services/driveService';
import {
  deletePmbReport,
  loadPmbFacilities,
  loadPmbReports,
  updatePmbReportStatus,
} from './services/pmbService';
import {
  deleteSbmReport,
  loadSbmReports,
  updateSbmReportStatus,
} from './services/sbmService';
import type {
  ActiveTab,
  AlertRuleDoc,
  AlertVerificationDoc,
  CustomDusunItem,
  EbsFormPayload,
  EbsReportDoc,
  PmbFacilityDoc,
  PmbPhotoItem,
  PmbReportDoc,
  PmbStatus,
  SbmReportDoc,
  SbmStatus,
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
  W2ReportDoc,
} from './types';
import {
  buildErmVisitSummaryForFaskes,
  buildSkdrCasesFromPmbReport,
} from './utils/pmbHelpers';
import { generateEbsPayloadFromSbm } from './utils/sbmToEbs';
import {
  generateAlertVerificationPayload,
  generateEbsPayloadFromCases,
} from './utils/surveillanceCopy';
import { getEpiWeekFromDmy, getEpiWeekSunSat, type ErmWeekVisitSummary } from './utils/w2Report';

interface EbsDraftState {
  id?: string;
  nomorEbsResmi: string;
  tahun: number;
  minggu: number;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: EbsFormPayload;
  linkedCaseIds: string[];
}

interface NavLeafItem {
  id: ActiveTab;
  label: string;
  icon: React.ElementType;
}

type NavEntry =
  | { kind: 'link'; id: ActiveTab; label: string; icon: React.ElementType }
  | { kind: 'group'; key: string; label: string; icon: React.ElementType; items: NavLeafItem[] };

const NAV_TREE: ReadonlyArray<NavEntry> = [
  { kind: 'link', id: 'ringkasan', label: 'Ringkasan', icon: BarChart3 },
  {
    kind: 'group',
    key: 'sumber-data',
    label: 'Sumber Data',
    icon: Database,
    items: [
      { id: 'sbm', label: 'Laporan SBM', icon: Megaphone },
      { id: 'pmb', label: 'PMB & Input Cepat', icon: Stethoscope },
      { id: 'upload', label: 'Upload & Kasus', icon: Upload },
    ],
  },
  {
    kind: 'group',
    key: 'pelaporan',
    label: 'Pelaporan SKDR',
    icon: FolderKanban,
    items: [
      { id: 'ebs', label: 'Formulir EBS', icon: FileText },
      { id: 'alert', label: 'Verifikasi Alert', icon: ShieldAlert },
      { id: 'w2', label: 'Laporan W2', icon: CalendarRange },
      { id: 'kalender-epi', label: 'Kalender Epi', icon: CalendarDays },
      { id: 'data-export', label: 'Alamat & Excel', icon: FileSpreadsheet },
    ],
  },
  { kind: 'link', id: 'buletin-video', label: 'Buletin Video', icon: Clapperboard },
  {
    kind: 'group',
    key: 'pengaturan-group',
    label: 'Pengaturan',
    icon: Settings,
    items: [
      { id: 'atur-alert', label: 'Atur Alert', icon: SlidersHorizontal },
      { id: 'master-alamat', label: 'Master Alamat', icon: MapPin },
      { id: 'pengaturan', label: 'Identitas & Profil', icon: Settings },
    ],
  },
];

function findNavGroupKeyForTab(tab: ActiveTab): string | null {
  for (const entry of NAV_TREE) {
    if (entry.kind === 'group' && entry.items.some((i) => i.id === tab)) {
      return entry.key;
    }
  }
  return null;
}

const TAB_PATHS: Record<ActiveTab, string> = {
  ringkasan: '/ringkasan',
  sbm: '/laporan-sbm',
  pmb: '/data-pmb',
  upload: '/upload',
  ebs: '/ebs',
  alert: '/alert',
  w2: '/w2',
  'kalender-epi': '/kalender-epi',
  'data-export': '/alamat-excel',
  'buletin-video': '/buletin-video',
  'atur-alert': '/atur-alert',
  'master-alamat': '/master-alamat',
  pengaturan: '/pengaturan',
};

const PATH_TO_TAB: Record<string, ActiveTab> = {
  '/': 'ringkasan',
  '/ringkasan': 'ringkasan',
  '/dashboard': 'ringkasan',
  '/laporan-sbm': 'sbm',
  '/sbm-masuk': 'sbm',
  '/data-pmb': 'pmb',
  '/pmb-input': 'pmb',
  '/upload': 'upload',
  '/upload-kasus': 'upload',
  '/ebs': 'ebs',
  '/formulir-ebs': 'ebs',
  '/alert': 'alert',
  '/verifikasi-alert': 'alert',
  '/w2': 'w2',
  '/laporan-w2': 'w2',
  '/kalender-epi': 'kalender-epi',
  '/alamat-excel': 'data-export',
  '/data-export': 'data-export',
  '/buletin-video': 'buletin-video',
  '/atur-alert': 'atur-alert',
  '/master-alamat': 'master-alamat',
  '/pengaturan': 'pengaturan',
};

function getInitialTabFromLocation(): ActiveTab {
  if (typeof window === 'undefined') return 'ringkasan';
  const clean = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return PATH_TO_TAB[clean] || 'ringkasan';
}

const TAB_TITLES: Record<ActiveTab, { title: string; subtitle: string }> = {
  ringkasan: {
    title: 'Ringkasan Surveilans',
    subtitle: 'Pantau grafik mingguan, penyakit berstatus alert, dan laporan yang belum diinput ke SKDR.',
  },
  sbm: {
    title: 'Laporan Surveilans Berbasis Masyarakat (SBM)',
    subtitle: 'Tinjau laporan masuk dari warga/kader, bagikan tautan /sbm, dan ubah menjadi Formulir EBS.',
  },
  pmb: {
    title: 'PMB, Arsip Google Drive & Input Pasien',
    subtitle: 'Kelola folder PMB otomatis di Google Drive, lihat foto buku kunjungan /pmb, dan input pasien berulang dengan alamat lengkap.',
  },
  upload: {
    title: 'Upload & Pencocokan Kasus',
    subtitle: 'Unggah file SKDR dan Laporan Harian eRM untuk melengkapi data otomatis.',
  },
  ebs: {
    title: 'Formulir Surveilans Berbasis Kejadian (EBS)',
    subtitle: 'Sunting, salin per kolom ke web SKDR resmi, beri penanda input, dan cetak hitam-putih.',
  },
  alert: {
    title: 'Verifikasi Alert (Peringatan Dini)',
    subtitle: 'Tindak lanjut alert mingguan berdasarkan kriteria penyakit yang Anda tentukan sendiri.',
  },
  w2: {
    title: 'Laporan Mingguan (W2) SKDR',
    subtitle: 'Kelompokkan Minggu s.d. Sabtu, hitung total kunjungan (X), filter per faskes atau seluruhnya, simpan & cetak PDF.',
  },
  'kalender-epi': {
    title: 'Kalender Epidemiologi SKDR',
    subtitle: 'Pantau minggu epidemiologi aktif saat ini (Minggu–Sabtu), daftar 52/53 minggu setahun, dan cek tanggal cepat.',
  },
  'data-export': {
    title: 'Rapikan Alamat & Download Excel',
    subtitle: 'Croscek ejaan desa dari ePus/SKDR (mis. Bojong Malang → Bojongmalang) dan unduh BNBA lengkap dengan kolom Desa terpisah.',
  },
  'buletin-video': {
    title: 'Buletin Video Edukasi (Aman Publik)',
    subtitle: 'Salin narasi TTS & prompt motion graphic untuk claude.ai + SRT tanpa identitas pasien.',
  },
  'atur-alert': {
    title: 'Pengaturan Penyakit Alert',
    subtitle: 'Tentukan penyakit mana yang memunculkan alert, ambang batas mingguan, atau tandai manual.',
  },
  'master-alamat': {
    title: 'Master Alamat & Wilayah',
    subtitle: 'Kelola daftar resmi Desa, Dusun, hingga RW/RT (boleh isi sampai dusun dulu). Alamat baru dari Tabel Cepat otomatis masuk ke sini.',
  },
  pengaturan: {
    title: 'Identitas Puskesmas & Petugas',
    subtitle: 'Atur kop surat kedinasan, nama pelapor, dan tanda tangan cetak.',
  },
};

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => getInitialTabFromLocation());
  const isPopStateRef = useRef(false);
  const [openNavGroups, setOpenNavGroups] = useState<Record<string, boolean>>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      isPopStateRef.current = true;
      setActiveTab(getInitialTabFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const groupKey = findNavGroupKeyForTab(activeTab);
    if (groupKey) {
      setOpenNavGroups((prev) => (prev[groupKey] ? prev : { ...prev, [groupKey]: true }));
    }
    const targetPath = TAB_PATHS[activeTab];
    const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    if (isPopStateRef.current) {
      isPopStateRef.current = false;
      return;
    }
    if (currentPath !== targetPath) {
      if (currentPath === '/' || !PATH_TO_TAB[currentPath]) {
        window.history.replaceState({ tab: activeTab }, '', targetPath);
      } else {
        window.history.pushState({ tab: activeTab }, '', targetPath);
      }
    }
  }, [activeTab]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const [profile, setProfile] = useState<UnitProfile>(() => makeDefaultProfile('local'));
  const [cases, setCases] = useState<SkdrCaseRecord[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRuleDoc[]>([]);
  const [ebsReports, setEbsReports] = useState<EbsReportDoc[]>([]);
  const [alertVerifications, setAlertVerifications] = useState<AlertVerificationDoc[]>([]);
  const [w2Reports, setW2Reports] = useState<W2ReportDoc[]>([]);
  const [sbmReports, setSbmReports] = useState<SbmReportDoc[]>([]);
  const [pmbReports, setPmbReports] = useState<PmbReportDoc[]>([]);
  const [pmbFacilities, setPmbFacilities] = useState<PmbFacilityDoc[]>([]);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [connectingDrive, setConnectingDrive] = useState(false);

  const [ebsDraft, setEbsDraft] = useState<EbsDraftState | null>(null);
  const [alertDraft, setAlertDraft] = useState<AlertDraft | null>(null);

  const flash = useCallback((text: string, kind: 'ok' | 'err' | 'info' = 'ok') => {
    setNotice({ kind, text });
    if (kind === 'ok') {
      window.setTimeout(() => {
        setNotice((prev) => (prev?.text === text ? null : prev));
      }, 3200);
    }
  }, []);

  function formatFriendlyError(err: unknown, fallback: string): string {
    const raw = err instanceof Error ? err.message : String(err || fallback);
    if (raw.startsWith('{') && raw.includes('"error"')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; path?: string; operationType?: string };
        const loc = parsed.path ? ` (${parsed.operationType || 'akses'} ${parsed.path})` : '';
        return `${fallback}${loc}: ${parsed.error || raw}`;
      } catch {
        return raw;
      }
    }
    return raw || fallback;
  }

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    return subscribeDriveToken(({ token, email }) => {
      setDriveToken(token);
      setDriveEmail(email);
    });
  }, []);

  const refreshAllData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [
        prof,
        caseList,
        ruleList,
        ebsList,
        alertList,
        w2List,
        sbmList,
        pmbList,
        facilityList,
      ] = await Promise.all([
        loadUserProfile(uid),
        loadSkdrCases(uid),
        loadAlertRules(uid),
        loadEbsReports(uid),
        loadAlertVerifications(uid),
        loadW2Reports(uid),
        loadSbmReports().catch(() => [] as SbmReportDoc[]),
        loadPmbReports().catch(() => [] as PmbReportDoc[]),
        loadPmbFacilities().catch(() => [] as PmbFacilityDoc[]),
      ]);
      setProfile(prof);
      setCases(caseList);
      setAlertRules(ruleList);
      setEbsReports(ebsList);
      setAlertVerifications(alertList);
      setW2Reports(w2List);
      setSbmReports(sbmList);
      setPmbReports(pmbList);
      setPmbFacilities(facilityList);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal memuat data dari database.', 'err');
    } finally {
      setLoadingData(false);
    }
  }, [flash]);

  useEffect(() => {
    if (!authReady || !user) return;
    refreshAllData(user.uid);
  }, [authReady, user, refreshAllData]);

  function resolveLoginEmail(raw: string): string {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned) return '';
    if (cleaned === 'pkm.cimaragas' || cleaned === 'pkm_cimaragas') {
      return 'cimaragaspkm@gmail.com';
    }
    return cleaned.includes('@') ? cleaned : `${cleaned}@skdr.cimaragaspkm.id`;
  }

  function formatAuthError(err: unknown): string {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Username atau password salah. Pastikan akun sudah dibuat di Firebase Authentication.';
    }
    if (code === 'auth/invalid-email') {
      return 'Format username tidak valid. Gunakan huruf, angka, titik, atau alamat email.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Metode login Email/Password belum diaktifkan di Firebase Console (Authentication → Sign-in method).';
    }
    if (code === 'auth/too-many-requests') {
      return 'Terlalu banyak percobaan gagal. Tunggu beberapa saat lalu coba lagi.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Koneksi jaringan bermasalah. Periksa internet Anda lalu coba lagi.';
    }
    return err instanceof Error
      ? err.message
      : 'Gagal masuk. Periksa username dan password Anda.';
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    const email = resolveLoginEmail(loginUsername);
    if (!email || !loginPassword) {
      setAuthError('Username dan password wajib diisi.');
      return;
    }
    setSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email, loginPassword);
      setLoginPassword('');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    clearDriveToken();
    await signOut(auth);
    setCases([]);
    setEbsReports([]);
    setAlertVerifications([]);
    setAlertRules([]);
    setSbmReports([]);
    setPmbReports([]);
    setPmbFacilities([]);
    setEbsDraft(null);
    setAlertDraft(null);
  }

  async function handleConnectDrive() {
    setConnectingDrive(true);
    try {
      const res = await connectGoogleDrive();
      flash(
        `Google Drive terhubung (${res.email || 'akun Google admin'}). Folder & foto PMB siap dikelola.`,
        'ok',
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        flash('Koneksi Google Drive dibatalkan.', 'info');
      } else {
        flash(
          err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive.',
          'err',
        );
      }
    } finally {
      setConnectingDrive(false);
    }
  }

  function handleDisconnectDrive() {
    clearDriveToken();
    flash('Akses Google Drive di sesi browser ini diputuskan.', 'info');
  }

  // Evaluate user-defined alert rules dynamically against stored cases
  const detectedAlerts = useMemo<DetectedAlertItem[]>(() => {
    const groups = new Map<
      string,
      { tahun: number; minggu: number; penyakit: string; cases: SkdrCaseRecord[] }
    >();
    for (const c of cases) {
      const key = `${c.tahun}-W${c.minggu}|${c.kasus.toLowerCase()}`;
      const existing = groups.get(key);
      if (existing) {
        existing.cases.push(c);
      } else {
        groups.set(key, {
          tahun: c.tahun,
          minggu: c.minggu,
          penyakit: c.kasus,
          cases: [c],
        });
      }
    }

    const activeRules = alertRules.filter((r) => r.active);
    const items: DetectedAlertItem[] = [];

    for (const [key, g] of groups.entries()) {
      const weekKey = `${g.tahun}-W${g.minggu}`;
      const matchingRule = activeRules.find(
        (r) =>
          r.penyakit.toLowerCase() === g.penyakit.toLowerCase() ||
          g.penyakit.toLowerCase().includes(r.penyakit.toLowerCase()),
      );
      if (!matchingRule) continue;

      const isManual = (matchingRule.manualWeeks || []).includes(weekKey);
      let alasan = '';
      if (isManual) {
        alasan = 'Ditandai manual sebagai alert oleh petugas';
      } else if (matchingRule.mode === 'always' && g.cases.length >= 1) {
        alasan = 'Aturan selalu alert bila ditemukan minimal 1 kasus';
      } else if (
        matchingRule.mode === 'threshold' &&
        g.cases.length >= matchingRule.thresholdPerMinggu
      ) {
        alasan = `Melewati batas ${matchingRule.thresholdPerMinggu} kasus/minggu (${g.cases.length} kasus)`;
      }

      if (alasan) {
        items.push({
          key,
          tahun: g.tahun,
          minggu: g.minggu,
          penyakit: g.penyakit,
          jumlahKasus: g.cases.length,
          alasan,
          cases: g.cases,
        });
      }
    }

    return items.sort(
      (a, b) => b.tahun * 100 + b.minggu - (a.tahun * 100 + a.minggu) || b.jumlahKasus - a.jumlahKasus,
    );
  }, [cases, alertRules]);

  const existingFaskesNames = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) if (c.namaFaskes?.trim()) set.add(c.namaFaskes.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cases]);

  async function handleSaveMergedCases(
    merged: Omit<SkdrCaseRecord, 'ebsStatus'>[],
    _label: string,
    ermVisitUpdates?: ErmWeekVisitSummary[],
    ermSourceFile?: string,
  ): Promise<{
    ok: boolean;
    count: number;
    created?: number;
    updated?: number;
    w2Created?: number;
    w2Updated?: number;
    error?: string;
  }> {
    if (!user) return { ok: false, count: 0, error: 'Akun belum masuk.' };
    setSaving(true);
    try {
      const freshExisting = await loadSkdrCases(user.uid);
      const existingMap = new Map(freshExisting.map((c) => [c.id, c]));
      const result = await upsertSkdrCasesBatch(user.uid, merged, existingMap);
      const updatedCases = await loadSkdrCases(user.uid);
      setCases(updatedCases);
      if (result.total > 0 && updatedCases.length === 0) {
        const msg =
          'Data telah dikirim tetapi belum terbaca kembali dari database. Silakan klik muat ulang atau periksa koneksi.';
        flash(msg, 'err');
        return { ok: false, count: 0, error: msg };
      }

      let w2Created = 0;
      let w2Updated = 0;
      if (ermVisitUpdates && ermVisitUpdates.length > 0) {
        const w2Res = await syncW2TotalKunjunganFromErm(
          user.uid,
          ermVisitUpdates,
          updatedCases,
          profile.unitPelapor,
          ermSourceFile || 'upload-erm',
        );
        w2Created = w2Res.created;
        w2Updated = w2Res.updated;
        const freshW2 = await loadW2Reports(user.uid);
        setW2Reports(freshW2);
      }

      const w2Note =
        w2Created + w2Updated > 0 ? ' Total Kunjungan (X) Laporan W2 ikut diperbarui.' : '';
      flash(
        `${result.total} kasus diproses (${result.created} baru, ${result.updated} sudah ada tanpa duplikat).${w2Note} Status EBS & Alert tetap aman.`,
      );
      return {
        ok: true,
        count: result.total,
        created: result.created,
        updated: result.updated,
        w2Created,
        w2Updated,
      };
    } catch (err) {
      const msg = formatFriendlyError(err, 'Gagal menyimpan kasus ke database');
      flash(msg, 'err');
      return { ok: false, count: 0, error: msg };
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncErmVisitsOnly(
    entries: ErmWeekVisitSummary[],
    sourceFileName: string,
  ): Promise<{ ok: boolean; created: number; updated: number; totalX: number; error?: string }> {
    if (!user) return { ok: false, created: 0, updated: 0, totalX: 0, error: 'Akun belum masuk.' };
    setSaving(true);
    try {
      const w2Res = await syncW2TotalKunjunganFromErm(
        user.uid,
        entries,
        cases,
        profile.unitPelapor,
        sourceFileName,
      );
      const freshW2 = await loadW2Reports(user.uid);
      setW2Reports(freshW2);
      flash(
        `Total Kunjungan (X = ${w2Res.totalX}) tersinkron ke Laporan W2 tanpa menambah duplikat dan tanpa mengubah status EBS / Verifikasi Alert.`,
      );
      return { ok: true, ...w2Res };
    } catch (err) {
      const msg = formatFriendlyError(err, 'Gagal menyinkronkan Total Kunjungan (X) ke W2');
      flash(msg, 'err');
      return { ok: false, created: 0, updated: 0, totalX: 0, error: msg };
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCase(id: string) {
    if (!user) return;
    try {
      await deleteSkdrCase(id);
      setCases((prev) => prev.filter((c) => c.id !== id));
      flash('Kasus dihapus.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menghapus kasus.', 'err');
    }
  }

  async function handleDeleteCasesBulk(ids: string[]) {
    if (!user || ids.length === 0) return;
    setSaving(true);
    try {
      const removed = await deleteSkdrCasesBatch(ids);
      const removeSet = new Set(ids);
      setCases((prev) => prev.filter((c) => !removeSet.has(c.id)));
      flash(`${removed} kasus di luar rentang berhasil dibuang.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menghapus kasus di luar rentang.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateCaseAddresses(updates: CaseAddressPatch[], successMsg: string) {
    if (!user || updates.length === 0) return;
    setSaving(true);
    try {
      await updateSkdrCasesAddressBatch(updates);
      const patchMap = new Map(updates.map((u) => [u.id, u]));
      setCases((prev) =>
        prev.map((c) => {
          const patch = patchMap.get(c.id);
          if (!patch) return c;
          return {
            ...c,
            kelurahan: patch.kelurahan.trim().slice(0, 80),
            ...(patch.alamat !== undefined ? { alamat: patch.alamat.trim().slice(0, 300) } : {}),
            ...(patch.rt !== undefined ? { rt: patch.rt.trim().slice(0, 16) } : {}),
            ...(patch.rw !== undefined ? { rw: patch.rw.trim().slice(0, 16) } : {}),
          };
        }),
      );
      flash(successMsg, 'ok');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal memperbarui alamat kasus'), 'err');
    } finally {
      setSaving(false);
    }
  }

  function handleCreateEbsFromCases(selected: SkdrCaseRecord[]) {
    if (selected.length === 0) return;
    const payload = generateEbsPayloadFromCases(selected, profile, cases);
    const first = selected[0];
    setEbsDraft({
      nomorEbsResmi: first.noEbsSkdr || '',
      tahun: first.tahun,
      minggu: first.minggu,
      skdrStatus: 'belum_diinput',
      skdrInputTanggal: '',
      catatanPetugas: '',
      payload,
      linkedCaseIds: selected.map((c) => c.id),
    });
    setActiveTab('ebs');
    flash(`Formulir EBS terisi otomatis dari ${selected.length} kasus.`);
  }

  async function handleSaveEbsDraft(draft: EbsDraftState) {
    if (!user) return;
    setSaving(true);
    try {
      const id = await saveEbsReport(user.uid, draft);
      const nextCaseStatus =
        draft.skdrStatus === 'belum_diinput' ? 'dibuat' : 'sudah_diinput';
      for (const caseId of draft.linkedCaseIds.slice(0, 50)) {
        await updateCaseEbsStatus(caseId, nextCaseStatus, draft.nomorEbsResmi || undefined);
      }
      const [newReports, newCases] = await Promise.all([
        loadEbsReports(user.uid),
        loadSkdrCases(user.uid),
      ]);
      setEbsReports(newReports);
      setCases(newCases);
      setEbsDraft({ ...draft, id });
      flash('Formulir EBS tersimpan.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyimpan formulir EBS.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickEbsStatus(
    report: EbsReportDoc,
    nextStatus: SkdrSyncStatus,
    nomorEbsResmi: string,
  ) {
    if (!user) return;
    const today = new Date();
    const dmy = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
    const nextNote =
      nextStatus === 'belum_diinput'
        ? report.catatanPetugas
        : stripUpdateSkdrTag(report.catatanPetugas);
    const nextDate =
      nextStatus === 'belum_diinput' ? report.skdrInputTanggal : dmy;
    try {
      await updateEbsSkdrStatus(
        report.id,
        nextStatus,
        nextDate,
        nomorEbsResmi,
        nextNote,
      );
      if (nextStatus !== 'belum_diinput') {
        for (const caseId of (report.linkedCaseIds || []).slice(0, 50)) {
          await updateCaseEbsStatus(caseId, 'sudah_diinput', nomorEbsResmi || undefined);
        }
      }
      const [list, newCases] = await Promise.all([
        loadEbsReports(user.uid),
        loadSkdrCases(user.uid),
      ]);
      setEbsReports(list);
      setCases(newCases);
      if (ebsDraft?.id === report.id) {
        setEbsDraft({
          ...ebsDraft,
          skdrStatus: nextStatus,
          skdrInputTanggal: nextDate,
          catatanPetugas: nextNote,
        });
      }
      flash('Status input SKDR diperbarui.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'err');
    }
  }

  async function handleSplitEbsByFaskes(draft: EbsDraftState) {
    if (!user) return;
    const parts = splitEbsDraftByFaskes(draft, cases, profile);
    if (parts.length < 2) {
      flash('Formulir EBS ini hanya memiliki 1 faskes, tidak perlu dipisahkan.', 'err');
      return;
    }
    setSaving(true);
    try {
      // Simpan seluruh formulir hasil pemisahan terlebih dahulu sebelum menghapus arsip gabungan
      const savedIds: string[] = [];
      for (const part of parts) {
        const newId = await saveEbsReport(user.uid, part.draft);
        savedIds.push(newId);
      }
      for (const part of parts) {
        const nextCaseStatus =
          part.draft.skdrStatus === 'belum_diinput' ? 'dibuat' : 'sudah_diinput';
        for (const caseId of part.draft.linkedCaseIds.slice(0, 50)) {
          await updateCaseEbsStatus(
            caseId,
            nextCaseStatus,
            part.draft.nomorEbsResmi || undefined,
          );
        }
      }
      if (draft.id) {
        await deleteEbsReport(draft.id);
      }
      const [newReports, newCases] = await Promise.all([
        loadEbsReports(user.uid),
        loadSkdrCases(user.uid),
      ]);
      setEbsReports(newReports);
      setCases(newCases);
      const firstPart = parts[0];
      setEbsDraft({ ...firstPart.draft, id: savedIds[0] });
      const summary = parts
        .map((p) => `${p.faskesLabel} (${p.draft.payload.jumlahKasus})`)
        .join(', ');
      flash(`Berhasil dipisahkan menjadi ${parts.length} formulir EBS: ${summary}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal memisahkan formulir EBS.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEbsReport(id: string) {
    if (!user) return;
    try {
      await deleteEbsReport(id);
      setEbsReports((prev) => prev.filter((r) => r.id !== id));
      if (ebsDraft?.id === id) setEbsDraft(null);
      flash('Formulir EBS dihapus.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menghapus formulir EBS.', 'err');
    }
  }

  function handleSelectEbsReport(r: EbsReportDoc) {
    setEbsDraft({
      id: r.id,
      nomorEbsResmi: r.nomorEbsResmi,
      tahun: r.tahun,
      minggu: r.minggu,
      skdrStatus: r.skdrStatus,
      skdrInputTanggal: r.skdrInputTanggal,
      catatanPetugas: r.catatanPetugas,
      payload: r.payload,
      linkedCaseIds: r.linkedCaseIds || [],
    });
  }

  async function handleCreateEbsFromSbm(sbm: SbmReportDoc) {
    if (!user) return;
    setSaving(true);
    try {
      const payload = generateEbsPayloadFromSbm(sbm, profile);
      const epi = getEpiWeekFromDmy(sbm.tanggalLapor) || getEpiWeekSunSat(new Date());
      const draft: EbsDraftState = {
        nomorEbsResmi: '',
        tahun: epi.tahun,
        minggu: epi.minggu,
        skdrStatus: 'belum_diinput',
        skdrInputTanggal: '',
        catatanPetugas: `Dari laporan masyarakat (SBM) tiket ${sbm.tiketKode}`,
        payload,
        linkedCaseIds: [],
      };
      const newEbsId = await saveEbsReport(user.uid, draft);
      await updateSbmReportStatus(sbm.id, {
        status: 'masuk_ebs',
        linkedEbsId: newEbsId,
      });
      const [newEbsList, newSbmList] = await Promise.all([
        loadEbsReports(user.uid),
        loadSbmReports().catch(() => [] as SbmReportDoc[]),
      ]);
      setEbsReports(newEbsList);
      setSbmReports(newSbmList);
      setEbsDraft({ ...draft, id: newEbsId });
      setActiveTab('ebs');
      flash(
        `Laporan SBM ${sbm.tiketKode} berhasil dijadikan Formulir EBS (Bagian 12 otomatis: Surveilans Berbasis Masyarakat (SBM)).`,
      );
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal membuat Formulir EBS dari laporan SBM'), 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateSbmStatus(
    id: string,
    updates: { status: SbmStatus; catatanPetugas?: string },
  ) {
    if (!user) return;
    setSaving(true);
    try {
      await updateSbmReportStatus(id, updates);
      const list = await loadSbmReports().catch(() => [] as SbmReportDoc[]);
      setSbmReports(list);
      flash('Status laporan SBM diperbarui.');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal memperbarui laporan SBM'), 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSbm(id: string) {
    if (!user) return;
    setSaving(true);
    try {
      await deleteSbmReport(id);
      setSbmReports((prev) => prev.filter((r) => r.id !== id));
      flash('Laporan SBM dihapus.');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal menghapus laporan SBM'), 'err');
    } finally {
      setSaving(false);
    }
  }

  function handleOpenLinkedEbs(ebsId: string) {
    const found = ebsReports.find((r) => r.id === ebsId);
    if (!found) {
      flash('Formulir EBS terkait tidak ditemukan (mungkin sudah dihapus).', 'err');
      return;
    }
    handleSelectEbsReport(found);
    setActiveTab('ebs');
  }

  async function handleSavePmbBatch(
    casesToSave: Omit<SkdrCaseRecord, 'ebsStatus'>[],
    label: string,
    w2Visit?: ErmWeekVisitSummary | ErmWeekVisitSummary[] | null,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!user) return { ok: false, error: 'Akun belum masuk.' };
    const visitList = Array.isArray(w2Visit)
      ? w2Visit
      : w2Visit
        ? [w2Visit]
        : [];
    if (casesToSave.length > 0) {
      const res = await handleSaveMergedCases(
        casesToSave,
        label,
        visitList.length > 0 ? visitList : undefined,
        label,
      );
      return { ok: res.ok, error: res.error };
    }
    if (visitList.length > 0) {
      const res = await handleSyncErmVisitsOnly(visitList, label);
      return { ok: res.ok, error: res.error };
    }
    return { ok: false, error: 'Tidak ada data untuk disimpan.' };
  }

  async function handleAcceptPmbReport(report: PmbReportDoc) {
    if (!user) return;
    setSaving(true);
    try {
      const casesToSave = buildSkdrCasesFromPmbReport(user.uid, report);
      const w2Visit = buildErmVisitSummaryForFaskes(
        report.namaPmb,
        report.tanggalLaporan,
        report.totalKunjungan,
      );
      if (casesToSave.length > 0) {
        const res = await handleSaveMergedCases(
          casesToSave,
          `PMB ${report.tiketKode}`,
          w2Visit ? [w2Visit] : undefined,
          `pmb-${report.tiketKode}`,
        );
        if (!res.ok) return;
      } else if (w2Visit) {
        const res = await handleSyncErmVisitsOnly([w2Visit], `pmb-${report.tiketKode}`);
        if (!res.ok) return;
      }
      await updatePmbReportStatus(report.id, { status: 'diterima' });
      const freshPmb = await loadPmbReports().catch(() => [] as PmbReportDoc[]);
      setPmbReports(freshPmb);
      flash(`Laporan ${report.namaPmb} (${report.tiketKode}) sudah disinkronkan ke SKDR & W2.`);
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal menerima laporan PMB'), 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdatePmbStatus(
    id: string,
    updates: { status: PmbStatus; catatanPetugas?: string; photos?: PmbPhotoItem[] },
  ) {
    if (!user) return;
    setSaving(true);
    try {
      await updatePmbReportStatus(id, updates);
      const list = await loadPmbReports().catch(() => [] as PmbReportDoc[]);
      setPmbReports(list);
      flash(updates.photos ? 'Foto & laporan PMB diperbarui.' : 'Status laporan PMB diperbarui.');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal memperbarui status laporan PMB'), 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePmb(id: string) {
    if (!user) return;
    setSaving(true);
    try {
      await deletePmbReport(id);
      setPmbReports((prev) => prev.filter((r) => r.id !== id));
      flash('Laporan PMB dihapus.');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal menghapus laporan PMB'), 'err');
    } finally {
      setSaving(false);
    }
  }

  function handleCreateAlertFromDetected(item: DetectedAlertItem) {
    const payload = generateAlertVerificationPayload(
      item.cases,
      profile,
      item.tahun,
      item.minggu,
      item.penyakit,
    );
    setAlertDraft({
      tahun: item.tahun,
      minggu: item.minggu,
      penyakit: item.penyakit,
      noReferensiSkdr: '',
      skdrStatus: 'belum_diinput',
      skdrInputTanggal: '',
      catatanPetugas: '',
      payload,
    });
    setActiveTab('alert');
    flash(`Formulir verifikasi ${item.penyakit} Minggu ${item.minggu} siap disunting.`);
  }

  function handleSelectAlertVerification(v: AlertVerificationDoc) {
    setAlertDraft({
      id: v.id,
      tahun: v.tahun,
      minggu: v.minggu,
      penyakit: v.penyakit,
      noReferensiSkdr: v.noReferensiSkdr,
      skdrStatus: v.skdrStatus,
      skdrInputTanggal: v.skdrInputTanggal,
      catatanPetugas: v.catatanPetugas,
      payload: v.payload,
    });
    setActiveTab('alert');
  }

  async function handleSaveAlertDraft(draft: AlertDraft) {
    if (!user) return;
    setSaving(true);
    try {
      const id = await saveAlertVerification(user.uid, draft);
      const list = await loadAlertVerifications(user.uid);
      setAlertVerifications(list);
      setAlertDraft({ ...draft, id });
      flash('Formulir verifikasi alert tersimpan.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyimpan verifikasi alert.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAlertVerification(id: string) {
    if (!user) return;
    try {
      await deleteAlertVerification(id);
      setAlertVerifications((prev) => prev.filter((v) => v.id !== id));
      if (alertDraft?.id === id) setAlertDraft(null);
      flash('Formulir verifikasi alert dihapus.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menghapus verifikasi alert.', 'err');
    }
  }

  async function handleSaveW2Report(draft: W2DraftState): Promise<string | null> {
    if (!user) return null;
    setSaving(true);
    try {
      const id = await saveW2Report(user.uid, draft);
      const list = await loadW2Reports(user.uid);
      setW2Reports(list);
      flash(`Laporan W2 ${draft.namaFaskes} Minggu ke-${draft.minggu} tersimpan.`);
      return id;
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal menyimpan laporan W2'), 'err');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteW2Report(id: string) {
    if (!user) return;
    try {
      await deleteW2Report(id);
      setW2Reports((prev) => prev.filter((r) => r.id !== id));
      flash('Laporan W2 dihapus.');
    } catch (err) {
      flash(formatFriendlyError(err, 'Gagal menghapus laporan W2'), 'err');
    }
  }

  async function handleSaveRule(
    rule: Omit<AlertRuleDoc, 'id' | 'ownerId'> & { id?: string },
  ) {
    if (!user) return;
    try {
      await saveAlertRule(user.uid, rule);
      const list = await loadAlertRules(user.uid);
      setAlertRules(list);
      flash(`Aturan alert ${rule.penyakit} diperbarui.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyimpan aturan alert.', 'err');
    }
  }

  async function handleDeleteRule(id: string) {
    if (!user) return;
    try {
      await deleteAlertRule(id);
      setAlertRules((prev) => prev.filter((r) => r.id !== id));
      flash('Aturan alert dihapus.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menghapus aturan alert.', 'err');
    }
  }

  async function handleSaveProfile(next: UnitProfile) {
    if (!user) return;
    setSaving(true);
    try {
      await saveUserProfile(user.uid, next);
      setProfile(next);
      flash('Identitas Puskesmas tersimpan.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCustomDusuns(nextDusuns: CustomDusunItem[]) {
    if (!user) return;
    const nextProfile: UnitProfile = { ...profile, customDusuns: nextDusuns };
    try {
      await saveUserProfile(user.uid, nextProfile);
      setProfile(nextProfile);
    } catch (err) {
      flash(
        err instanceof Error ? err.message : 'Gagal menyinkronkan data alamat ke database.',
        'err',
      );
    }
  }

  function handlePrint() {
    try {
      window.print();
    } catch {
      // Abaikan jika browser/iframe membatasi dialog cetak
    }
    flash(
      'Perintah cetak dikirim. Jika jendela print tidak muncul di tampilan pratinjau ini, silakan klik tombol "Unduh PDF" untuk menyimpan dokumen hitam-putih A4 atau buka aplikasi di tab baru.',
      'info',
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <div className="text-sm text-slate-500">Memuat aplikasi surveilans...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-8 shadow-xs">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/aistudio/images_50c233df.png"
              alt="Logo Surveilans Epidemiologi"
              className="w-12 h-12 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#0f4c5c] tracking-wide">
                UPTD Puskesmas · Surveilans SKDR
              </div>
              <h1 className="mt-0.5 text-xl font-bold text-slate-900 leading-tight">
                Surveilans EBS &amp; Verifikasi Alert
              </h1>
            </div>
          </div>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Masuk dengan username dan password petugas untuk mengelola data SKDR, formulir EBS,
            verifikasi alert, dan laporan mingguan W2.
          </p>

          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Username / Email
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Contoh: pkm.cimaragas"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] focus:border-[#0f4c5c]"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] focus:border-[#0f4c5c]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <div className="px-3 py-2 text-xs text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-md">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-60"
            >
              {signingIn ? 'Memeriksa akun...' : 'Masuk'}
            </button>
          </form>

          <p className="mt-4 text-xs text-slate-500 leading-relaxed">
            Data pasien tersimpan privat dan terlindungi oleh autentikasi akun petugas.
          </p>
        </div>
      </div>
    );
  }

  const pendingEbsCount = ebsReports.filter((r) => r.skdrStatus === 'belum_diinput').length;
  const pendingSbmCount = sbmReports.filter((r) => r.status === 'baru').length;
  const pendingPmbCount = pmbReports.filter((r) => r.status === 'baru').length;
  const tabMeta = TAB_TITLES[activeTab];

  return (
    <div className="min-h-screen bg-[#f8fafc] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          <img
            src="/assets/aistudio/images_50c233df.png"
            alt="Logo Surveilans Epidemiologi"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-base font-bold text-slate-900 tracking-tight truncate">
              Surveilans EBS
            </div>
            <div className="text-xs text-slate-500 mt-0.5 truncate">{profile.unitPelapor}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_TREE.map((entry) => {
            const getTabBadge = (tabId: ActiveTab): { count: number; isAlert: boolean } => {
              if (tabId === 'sbm' && pendingSbmCount > 0) return { count: pendingSbmCount, isAlert: false };
              if (tabId === 'pmb' && pendingPmbCount > 0) return { count: pendingPmbCount, isAlert: false };
              if (tabId === 'ebs' && pendingEbsCount > 0) return { count: pendingEbsCount, isAlert: false };
              if (tabId === 'alert' && detectedAlerts.length > 0) return { count: detectedAlerts.length, isAlert: true };
              return { count: 0, isAlert: false };
            };

            if (entry.kind === 'link') {
              const Icon = entry.icon;
              const active = activeTab === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setActiveTab(entry.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#eef5f7] text-[#0f4c5c]'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{entry.label}</span>
                  </span>
                </button>
              );
            }

            const GroupIcon = entry.icon;
            const isOpen = Boolean(openNavGroups[entry.key]);
            const hasActiveChild = entry.items.some((i) => i.id === activeTab);
            const groupAlertTotal = entry.items.reduce((sum, i) => sum + getTabBadge(i.id).count, 0);
            const groupHasAlert = entry.items.some((i) => getTabBadge(i.id).isAlert);

            return (
              <div key={entry.key} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setOpenNavGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }))
                  }
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    hasActiveChild && !isOpen
                      ? 'bg-[#eef5f7] text-[#0f4c5c]'
                      : hasActiveChild
                        ? 'text-[#0f4c5c] hover:bg-slate-50'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <GroupIcon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isOpen && groupAlertTotal > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold ${
                          groupHasAlert ? 'text-[#b91c1c]' : 'text-[#b45309]'
                        }`}
                      >
                        {groupAlertTotal}
                      </span>
                    )}
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div className="ml-4 pl-2.5 border-l border-slate-200 space-y-0.5">
                    {entry.items.map((child) => {
                      const ChildIcon = child.icon;
                      const active = activeTab === child.id;
                      const badge = getTabBadge(child.id);
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setActiveTab(child.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#eef5f7] text-[#0f4c5c]'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <ChildIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{child.label}</span>
                          </span>
                          {badge.count > 0 && (
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                badge.isAlert ? 'text-[#b91c1c]' : 'text-[#b45309]'
                              }`}
                            >
                              {badge.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-slate-200">
          <div className="text-xs font-medium text-slate-800 truncate">
            {profile.namaPelapor || user.displayName || 'Petugas'}
          </div>
          <div className="text-xs text-slate-500 truncate">
            {user.email?.endsWith('@skdr.cimaragaspkm.id')
              ? user.email.replace('@skdr.cimaragaspkm.id', '')
              : user.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-[#b91c1c] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/images_50c233df.png"
                  alt="Logo Surveilans Epidemiologi"
                  className="w-8 h-8 object-contain shrink-0"
                />
                <span className="text-sm font-bold text-slate-900 truncate">Surveilans EBS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_TREE.map((entry) => {
                if (entry.kind === 'link') {
                  const Icon = entry.icon;
                  const active = activeTab === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(entry.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md ${
                        active ? 'bg-[#eef5f7] text-[#0f4c5c]' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{entry.label}</span>
                    </button>
                  );
                }

                const GroupIcon = entry.icon;
                const isOpen = Boolean(openNavGroups[entry.key]);
                return (
                  <div key={entry.key} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenNavGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }))
                      }
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md text-slate-700 hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2.5">
                        <GroupIcon className="w-4 h-4 shrink-0" />
                        <span>{entry.label}</span>
                      </span>
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="ml-4 pl-2.5 border-l border-slate-200 space-y-0.5">
                        {entry.items.map((child) => {
                          const ChildIcon = child.icon;
                          const active = activeTab === child.id;
                          return (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => {
                                setActiveTab(child.id);
                                setMobileMenuOpen(false);
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-[13px] font-medium rounded-md ${
                                active
                                  ? 'bg-[#eef5f7] text-[#0f4c5c]'
                                  : 'text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <ChildIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>{child.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 text-xs text-slate-600"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print bg-white border-b border-slate-200 px-4 lg:px-8 py-4 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka navigasi"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 truncate">{tabMeta.title}</h1>
              <p className="text-xs text-slate-500 hidden sm:block truncate">{tabMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {detectedAlerts.length > 0 && activeTab !== 'alert' && (
              <button
                type="button"
                onClick={() => setActiveTab('alert')}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#b91c1c] hover:underline whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{detectedAlerts.length} Alert Aktif</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap shrink-0"
            >
              Upload Data Baru
            </button>
          </div>
        </header>

        {notice && (
          <div
            className={`no-print mx-4 lg:mx-8 mt-4 px-4 py-2.5 text-sm rounded-md border flex items-start justify-between gap-3 ${
              notice.kind === 'err'
                ? 'bg-[#fef2f2] border-[#fecaca] text-[#b91c1c]'
                : notice.kind === 'info'
                  ? 'bg-[#eef5f7] border-[#b7d3da] text-[#0f4c5c]'
                  : 'bg-[#f0fdf4] border-[#bbf7d0] text-[#15803d]'
            }`}
          >
            <span className="break-words min-w-0">{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Tutup pesan"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-8 max-w-[1320px] w-full mx-auto">
          {loadingData ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
              Memuat data tersimpan dari Firebase...
            </div>
          ) : activeTab === 'ringkasan' ? (
            <DashboardView
              cases={cases}
              w2Reports={w2Reports}
              profile={profile}
              ebsReports={ebsReports}
              sbmReports={sbmReports}
              alertVerifications={alertVerifications}
              detectedAlerts={detectedAlerts}
              onGoToUpload={() => setActiveTab('upload')}
              onGoToSbm={() => setActiveTab('sbm')}
              onGoToEbs={(r) => {
                if (r) handleSelectEbsReport(r);
                setActiveTab('ebs');
              }}
              onGoToAlert={(item) => {
                if (item) {
                  const existing = alertVerifications.find(
                    (v) =>
                      v.tahun === item.tahun &&
                      v.minggu === item.minggu &&
                      v.penyakit.toLowerCase() === item.penyakit.toLowerCase(),
                  );
                  if (existing) handleSelectAlertVerification(existing);
                  else handleCreateAlertFromDetected(item);
                } else {
                  setActiveTab('alert');
                }
              }}
              onGoToCalendar={() => setActiveTab('kalender-epi')}
              onGoToDataExport={() => setActiveTab('data-export')}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'sbm' ? (
            <SbmInboxView
              reports={sbmReports}
              saving={saving}
              onCreateEbsFromSbm={handleCreateEbsFromSbm}
              onOpenLinkedEbs={handleOpenLinkedEbs}
              onUpdateStatus={handleUpdateSbmStatus}
              onDeleteReport={handleDeleteSbm}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'pmb' ? (
            <PmbQuickEntryView
              uid={user.uid}
              cases={cases}
              w2Reports={w2Reports}
              profile={profile}
              onSaveCustomDusuns={handleSaveCustomDusuns}
              facilities={pmbFacilities}
              existingFaskesNames={existingFaskesNames}
              pmbReports={pmbReports}
              saving={saving}
              driveToken={driveToken}
              driveEmail={driveEmail}
              connectingDrive={connectingDrive}
              onConnectDrive={handleConnectDrive}
              onDisconnectDrive={handleDisconnectDrive}
              onFacilitiesChanged={setPmbFacilities}
              onSaveBatch={handleSavePmbBatch}
              onCreateEbsFromSavedBatch={handleCreateEbsFromCases}
              onAcceptPmbReport={handleAcceptPmbReport}
              onUpdatePmbStatus={handleUpdatePmbStatus}
              onDeletePmbReport={handleDeletePmb}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'upload' ? (
            <UploadCasesView
              uid={user.uid}
              defaultFaskes={profile.unitPelapor}
              faskesNames={Array.from(
                new Set(
                  [
                    profile.unitPelapor,
                    ...(profile.faskesContacts || []).map((f) => f.namaFaskes),
                    ...w2Reports.map((r) => r.namaFaskes),
                    ...cases.map((c) => c.namaFaskes || ''),
                  ]
                    .map((s) => (s || '').trim())
                    .filter((s) => s && s.toLowerCase() !== 'seluruh faskes (gabungan)'),
                ),
              )}
              cases={cases}
              ebsReports={ebsReports}
              onGoToEbsReport={handleSelectEbsReport}
              onSaveMergedCases={handleSaveMergedCases}
              onSyncErmVisitsOnly={handleSyncErmVisitsOnly}
              onCreateEbsFromCases={handleCreateEbsFromCases}
              onDeleteCase={handleDeleteCase}
              onDeleteCasesBulk={handleDeleteCasesBulk}
              saving={saving}
            />
          ) : activeTab === 'ebs' ? (
            <EbsView
              reports={ebsReports}
              cases={cases}
              draft={ebsDraft}
              profile={profile}
              onSelectReport={handleSelectEbsReport}
              onUpdateDraft={setEbsDraft}
              onSaveDraft={handleSaveEbsDraft}
              onQuickStatus={handleQuickEbsStatus}
              onDeleteReport={handleDeleteEbsReport}
              onSplitByFaskes={handleSplitEbsByFaskes}
              onPrint={handlePrint}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
              onGoToUpload={() => setActiveTab('upload')}
              onGoToSettings={() => setActiveTab('pengaturan')}
              onSaveProfile={handleSaveProfile}
              saving={saving}
            />
          ) : activeTab === 'alert' ? (
            <AlertVerificationView
              detectedAlerts={detectedAlerts}
              verifications={alertVerifications}
              draft={alertDraft}
              profile={profile}
              onCreateFromDetected={handleCreateAlertFromDetected}
              onSelectVerification={handleSelectAlertVerification}
              onUpdateDraft={setAlertDraft}
              onSaveDraft={handleSaveAlertDraft}
              onDeleteVerification={handleDeleteAlertVerification}
              onPrint={handlePrint}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
              onGoToRules={() => setActiveTab('atur-alert')}
              saving={saving}
            />
          ) : activeTab === 'w2' ? (
            <W2ReportView
              reports={w2Reports}
              cases={cases}
              profile={profile}
              saving={saving}
              onSaveReport={handleSaveW2Report}
              onDeleteReport={handleDeleteW2Report}
              onSyncErmVisitsOnly={handleSyncErmVisitsOnly}
              onPrint={handlePrint}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'kalender-epi' ? (
            <EpiCalendarView
              cases={cases}
              w2Reports={w2Reports}
              detectedAlerts={detectedAlerts}
              onGoToW2={() => setActiveTab('w2')}
              onGoToDataExport={() => setActiveTab('data-export')}
            />
          ) : activeTab === 'data-export' ? (
            <DataAddressExportView
              cases={cases}
              unitPelapor={profile.unitPelapor}
              pmbFacilityNames={pmbFacilities.map((f) => f.namaPmb)}
              pmbPicByName={Object.fromEntries([
                ...(profile.faskesContacts || [])
                  .filter((c) => c.namaFaskes.trim() && c.namaKontak.trim())
                  .map((c) => [c.namaFaskes.trim().toLowerCase(), c.namaKontak.trim()] as const),
                ...pmbFacilities
                  .filter((f) => f.namaPmb.trim() && f.namaBidan.trim())
                  .map((f) => [f.namaPmb.trim().toLowerCase(), f.namaBidan.trim()] as const),
              ])}
              saving={saving}
              onUpdateAddresses={handleUpdateCaseAddresses}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'buletin-video' ? (
            <VideoBulletinView
              cases={cases}
              w2Reports={w2Reports}
              profile={profile}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : activeTab === 'atur-alert' ? (
            <AlertRulesView
              rules={alertRules}
              cases={cases}
              onSaveRule={handleSaveRule}
              onDeleteRule={handleDeleteRule}
            />
          ) : activeTab === 'master-alamat' ? (
            <AddressManagerView
              profile={profile}
              saving={saving}
              onSaveAddresses={handleSaveCustomDusuns}
              onNotify={(msg, kind) => flash(msg, kind ?? 'ok')}
            />
          ) : (
            <SettingsView
              profile={profile}
              userEmail={
                user.email?.endsWith('@skdr.cimaragaspkm.id')
                  ? user.email.replace('@skdr.cimaragaspkm.id', '')
                  : user.email || ''
              }
              detectedFaskesNames={Array.from(
                new Set(
                  [
                    profile.unitPelapor,
                    ...cases.map((c) => (c.namaFaskes || '').trim()),
                  ].filter(Boolean),
                ),
              ).sort((a, b) => a.localeCompare(b))}
              onSaveProfile={handleSaveProfile}
              saving={saving}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const pathClean =
    typeof window !== 'undefined'
      ? window.location.pathname.replace(/\/+$/, '').toLowerCase()
      : '';

  return (
    <ErrorBoundary>
      {pathClean === '/sbm' ? (
        <PublicSbmPage />
      ) : pathClean === '/pmb' ? (
        <PublicPmbPage />
      ) : (
        <AppShell />
      )}
    </ErrorBoundary>
  );
}
