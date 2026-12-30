import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';
import type { PmbPhotoItem } from '../types';

/**
 * Folder induk SKDR milik UPTD Puskesmas Cimaragas di Google Drive.
 * https://drive.google.com/drive/folders/1cJtJy3wcvjjXGyxP7d1M8TZL621ldQrT
 */
export const SKDR_DRIVE_ROOT_FOLDER_ID = '1cJtJy3wcvjjXGyxP7d1M8TZL621ldQrT';
export const SKDR_DRIVE_ROOT_FOLDER_URL = `https://drive.google.com/drive/folders/${SKDR_DRIVE_ROOT_FOLDER_ID}`;

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'] as const;

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

// Cache token OAuth Google Drive hanya di memori (tidak pernah disimpan di localStorage / sessionStorage)
let cachedDriveToken: string | null = null;
let cachedDriveEmail: string | null = null;
let authWatcherInitialized = false;
let listeners: Array<(state: { token: string | null; email: string | null }) => void> = [];

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn({ token: cachedDriveToken, email: cachedDriveEmail });
    } catch {
      // abaikan error listener
    }
  }
}

export function initDriveAuthWatcher() {
  if (authWatcherInitialized) return;
  authWatcherInitialized = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveToken = null;
      cachedDriveEmail = null;
      notifyListeners();
    }
  });
}

export function subscribeDriveToken(
  cb: (state: { token: string | null; email: string | null }) => void,
): () => void {
  initDriveAuthWatcher();
  listeners.push(cb);
  cb({ token: cachedDriveToken, email: cachedDriveEmail });
  return () => {
    listeners = listeners.filter((fn) => fn !== cb);
  };
}

export function getCachedDriveToken(): string | null {
  return cachedDriveToken;
}

export function clearDriveToken(): void {
  cachedDriveToken = null;
  cachedDriveEmail = null;
  notifyListeners();
}

function buildDriveProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/**
 * Menghubungkan Google Drive lewat popup Google Sign-In.
 * Bila petugas sudah login dengan email/password di aplikasi, gunakan reauthenticateWithPopup
 * jika akun yang sama, atau signInWithPopup bila belum ada sesi Google.
 */
export async function connectGoogleDrive(): Promise<{
  accessToken: string;
  email: string;
  user: User;
}> {
  initDriveAuthWatcher();
  const provider = buildDriveProvider();

  let result;
  if (auth.currentUser && auth.currentUser.providerData.some((p) => p.providerId === 'google.com')) {
    result = await reauthenticateWithPopup(auth.currentUser, provider);
  } else {
    result = await signInWithPopup(auth, provider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Tidak mendapatkan izin akses Google Drive. Silakan coba klik Hubungkan lagi.');
  }

  cachedDriveToken = credential.accessToken;
  cachedDriveEmail = result.user.email || '';
  notifyListeners();

  return {
    accessToken: credential.accessToken,
    email: cachedDriveEmail,
    user: result.user,
  };
}

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearDriveToken();
    throw new DriveAuthError(
      'Sesi Google Drive sudah kedaluwarsa. Klik "Hubungkan Google Drive" kembali.',
      401,
    );
  }
  return res;
}

async function parseDriveJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      detail = errBody?.error?.message || '';
    } catch {
      detail = await res.text().catch(() => '');
    }
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        detail
          ? `${fallbackMsg}: ${detail}`
          : `${fallbackMsg}. Pastikan akun Google yang terhubung memiliki akses ke folder SKDR.`,
      );
    }
    throw new Error(detail ? `${fallbackMsg}: ${detail}` : fallbackMsg);
  }
  return (await res.json()) as T;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function sanitizeDriveName(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

/**
 * Format path subfolder: tahun (mis. "2026") & bulan (mis. "01. Jan").
 */
export function buildYearMonthSegments(isoDate: string): { year: string; monthLabel: string; folderPath: string } {
  const m = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  const year = String(d.getFullYear());
  const monthIdx = d.getMonth();
  const monthNum = String(monthIdx + 1).padStart(2, '0');
  const monthLabel = `${monthNum}. ${MONTH_SHORT_ID[monthIdx] || 'Bulan'}`;
  return { year, monthLabel, folderPath: `${year}/${monthLabel}` };
}

export interface DriveFolderItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
}

export async function findChildFolder(
  token: string,
  parentId: string,
  folderName: string,
): Promise<DriveFolderItem | null> {
  const safeName = sanitizeDriveName(folderName);
  const q = `'${escapeDriveQuery(parentId)}' in parents and name = '${escapeDriveQuery(safeName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,webViewLink)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(token, url);
  const data = await parseDriveJson<{ files?: DriveFolderItem[] }>(
    res,
    'Gagal memeriksa folder di Google Drive',
  );
  return data.files?.[0] || null;
}

export async function createDriveFolder(
  token: string,
  parentId: string,
  folderName: string,
): Promise<DriveFolderItem> {
  const safeName = sanitizeDriveName(folderName);
  if (!safeName) throw new Error('Nama folder tidak boleh kosong.');
  const res = await driveFetch(
    token,
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: safeName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    },
  );
  return parseDriveJson<DriveFolderItem>(res, `Gagal membuat folder "${safeName}"`);
}

export async function getOrCreateFolder(
  token: string,
  parentId: string,
  folderName: string,
): Promise<DriveFolderItem> {
  const existing = await findChildFolder(token, parentId, folderName);
  if (existing) return existing;
  return createDriveFolder(token, parentId, folderName);
}

export async function createPmbDriveFolder(
  token: string,
  namaPmb: string,
): Promise<DriveFolderItem> {
  return getOrCreateFolder(token, SKDR_DRIVE_ROOT_FOLDER_ID, namaPmb);
}

export async function renameDriveFolder(
  token: string,
  folderId: string,
  newName: string,
): Promise<DriveFolderItem> {
  const safeName = sanitizeDriveName(newName);
  if (!safeName) throw new Error('Nama folder baru tidak boleh kosong.');
  const res = await driveFetch(
    token,
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: safeName }),
    },
  );
  return parseDriveJson<DriveFolderItem>(res, 'Gagal mengganti nama folder di Google Drive');
}

export async function trashDriveFolder(token: string, folderId: string): Promise<void> {
  const res = await driveFetch(
    token,
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    },
  );
  await parseDriveJson(res, 'Gagal memindahkan folder ke sampah Google Drive');
}

export async function deleteDriveFolderPermanently(token: string, folderId: string): Promise<void> {
  const res = await driveFetch(
    token,
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
    },
  );
  if (!res.ok && res.status !== 204) {
    await parseDriveJson(res, 'Gagal menghapus permanen folder di Google Drive');
  }
}

export async function ensureDateFolderPath(
  token: string,
  pmbFolderId: string,
  isoDate: string,
): Promise<{ folderId: string; folderPath: string }> {
  const { year, monthLabel, folderPath } = buildYearMonthSegments(isoDate);
  const yearFolder = await getOrCreateFolder(token, pmbFolderId, year);
  const monthFolder = await getOrCreateFolder(token, yearFolder.id, monthLabel);
  return { folderId: monthFolder.id, folderPath };
}

export async function listDriveFolderContents(
  token: string,
  folderId: string,
): Promise<DriveFolderItem[]> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,webViewLink,createdTime,modifiedTime,size)&orderBy=name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(token, url);
  const data = await parseDriveJson<{ files?: DriveFolderItem[] }>(
    res,
    'Gagal memuat isi folder Google Drive',
  );
  return data.files || [];
}

/**
 * Unggah foto buku kunjungan ke folder YYYY/MM. Mon di dalam folder PMB,
 * dengan nama file otomatis YYYY-MM-DD(.jpg) agar mudah diurutkan.
 */
export async function uploadPhotoToDrive(
  token: string,
  params: {
    pmbFolderId: string;
    isoDate: string; // YYYY-MM-DD
    blob: Blob;
    mimeType?: string;
    indexSuffix?: number; // 1 => YYYY-MM-DD.jpg, 2 => YYYY-MM-DD_02.jpg
  },
): Promise<PmbPhotoItem> {
  const { folderId, folderPath } = await ensureDateFolderPath(
    token,
    params.pmbFolderId,
    params.isoDate,
  );

  const mime = params.mimeType || params.blob.type || 'image/jpeg';
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.isoDate)
    ? params.isoDate
    : new Date().toISOString().slice(0, 10);

  // Cek apakah sudah ada file dengan tanggal yang sama di folder bulan ini agar tidak menimpa nama yang sama
  let existingCount = 0;
  if (!params.indexSuffix) {
    try {
      const files = await listDriveFolderContents(token, folderId);
      existingCount = files.filter((f) => f.name.startsWith(safeDate)).length;
    } catch {
      existingCount = 0;
    }
  }
  const num = params.indexSuffix || existingCount + 1;
  const fileName = num <= 1 ? `${safeDate}.${ext}` : `${safeDate}_${String(num).padStart(2, '0')}.${ext}`;

  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: mime,
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', params.blob, fileName);

  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
    {
      method: 'POST',
      body: form,
    },
  );
  const uploaded = await parseDriveJson<{
    id: string;
    name: string;
    mimeType?: string;
    webViewLink?: string;
  }>(res, 'Gagal mengunggah foto ke Google Drive');

  return {
    fileId: uploaded.id,
    fileName: uploaded.name || fileName,
    mimeType: uploaded.mimeType || mime,
    folderPath,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    uploadedAt: new Date().toISOString(),
  };
}

export async function fetchDriveFileBlob(token: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(
    token,
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
  );
  if (!res.ok) {
    throw new Error('Gagal membuka foto dari Google Drive. Pastikan akun memiliki akses.');
  }
  return res.blob();
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Gagal membaca data gambar.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Skrip Google Apps Script siap salin untuk admin (cimaragaspkm@gmail.com)
 * agar halaman publik /pmb bisa otomatis mengunggah foto ke folder privat
 * SKDR tanpa mewajibkan bidan login ke akun Google.
 */
export function buildGoogleAppsScriptTemplate(rootFolderId = SKDR_DRIVE_ROOT_FOLDER_ID): string {
  return `// Tempel kode ini di https://script.google.com (akun Google admin Puskesmas)
// Lalu Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone
// Salin Web app URL ke Secret "PMB_DRIVE_WEBHOOK_URL" di Cloudflare Pages / AI Studio.
// (Opsional tapi disarankan) Isi SHARED_SECRET yang sama dengan Secret "PMB_DRIVE_SECRET".

var ROOT_FOLDER_ID = '${rootFolderId}';
var SHARED_SECRET = ''; // opsional: isi kata sandi rahasia yang sama dengan PMB_DRIVE_SECRET
var MONTHS_ID = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

function cleanName(str) {
  return String(str || '').replace(/[\\\\/:*?"<>|]+/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, 90);
}

function getOrCreateFolder(parent, name) {
  var safe = cleanName(name);
  var it = parent.getFoldersByName(safe);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  return parent.createFolder(safe);
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    if (SHARED_SECRET && body.secret !== SHARED_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var root = DriveApp.getFolderById(ROOT_FOLDER_ID);
    var pmbFolder = null;
    if (body.driveFolderId) {
      try {
        var candidate = DriveApp.getFolderById(body.driveFolderId);
        if (!candidate.isTrashed()) pmbFolder = candidate;
      } catch (err) {}
    }
    if (!pmbFolder) {
      pmbFolder = getOrCreateFolder(root, body.namaPmb || 'PMB Tanpa Nama');
    }

    var iso = /^\\d{4}-\\d{2}-\\d{2}$/.test(body.isoDate || '')
      ? body.isoDate
      : Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    var parts = iso.split('-');
    var yearStr = parts[0];
    var monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    var monthLabel = parts[1] + '. ' + MONTHS_ID[monthIdx];

    var yearFolder = getOrCreateFolder(pmbFolder, yearStr);
    var monthFolder = getOrCreateFolder(yearFolder, monthLabel);

    var mime = (body.mimeType === 'image/png' || body.mimeType === 'image/webp')
      ? body.mimeType
      : 'image/jpeg';
    var ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';

    var existing = monthFolder.getFiles();
    var count = 0;
    while (existing.hasNext()) {
      var f = existing.next();
      if (!f.isTrashed() && f.getName().indexOf(iso) === 0) count++;
    }
    var seq = count + 1;
    var fileName = seq <= 1 ? (iso + '.' + ext) : (iso + '_' + (seq < 10 ? '0' + seq : seq) + '.' + ext);

    var bytes = Utilities.base64Decode(String(body.imageBase64 || ''));
    var blob = Utilities.newBlob(bytes, mime, fileName);
    var file = monthFolder.createFile(blob);

    return ContentService.createTextOutput(JSON.stringify({
      photo: {
        fileId: file.getId(),
        fileName: file.getName(),
        mimeType: mime,
        folderPath: yearStr + '/' + monthLabel,
        webViewLink: file.getUrl(),
        uploadedAt: new Date().toISOString()
      },
      driveFolderId: pmbFolder.getId()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: String(err && err.message ? err.message : err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
`;
}
