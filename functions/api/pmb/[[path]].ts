import { normalizeAllowedImageMime } from '../../../shared/aiPrompts';

interface PagesEnv {
  PMB_DRIVE_WEBHOOK_URL?: string;
  PMB_DRIVE_SECRET?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: PagesEnv;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isAllowedAppsScriptUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/pmb\/?/, '').replace(/\/+$/, '');
  const webhookUrl = (env.PMB_DRIVE_WEBHOOK_URL || '').trim();
  const webhookValid = Boolean(webhookUrl && isAllowedAppsScriptUrl(webhookUrl));

  if (subPath === 'config' && request.method === 'GET') {
    return jsonResponse({ driveWebhookConfigured: webhookValid });
  }

  if (subPath === 'upload-photo' && request.method === 'POST') {
    if (!webhookValid) {
      return jsonResponse(
        {
          error:
            'Koneksi upload otomatis Google Drive dari halaman /pmb belum diaktifkan oleh admin (PMB_DRIVE_WEBHOOK_URL belum diisi). Hubungi petugas Puskesmas.',
        },
        503,
      );
    }

    const lenHeader = request.headers.get('content-length');
    if (lenHeader && Number(lenHeader) > 5_200_000) {
      return jsonResponse({ error: 'Ukuran foto terlalu besar (maksimal 3,5 MB per foto).' }, 413);
    }

    const rawText = await request.text();
    if (rawText.length > 5_200_000) {
      return jsonResponse({ error: 'Ukuran foto terlalu besar (maksimal 3,5 MB per foto).' }, 413);
    }

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'Payload tidak valid.' }, 400);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Format JSON tidak valid.' }, 400);
    }

    const mimeType = normalizeAllowedImageMime(body.mimeType);
    const imageBase64 =
      typeof body.imageBase64 === 'string'
        ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim()
        : '';
    const namaPmb =
      typeof body.namaPmb === 'string' ? body.namaPmb.trim().slice(0, 100) : '';
    const driveFolderId =
      typeof body.driveFolderId === 'string' && /^[a-zA-Z0-9_-]{0,128}$/.test(body.driveFolderId.trim())
        ? body.driveFolderId.trim()
        : '';
    const isoDate =
      typeof body.isoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.isoDate.trim())
        ? body.isoDate.trim()
        : new Date().toISOString().slice(0, 10);

    if (!mimeType || !imageBase64) {
      return jsonResponse({ error: 'Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.' }, 400);
    }
    if (imageBase64.length > 4_800_000) {
      return jsonResponse({ error: 'Ukuran foto terlalu besar. Gunakan foto < 3,5 MB.' }, 413);
    }
    if (!namaPmb) {
      return jsonResponse({ error: 'Nama PMB wajib dipilih terlebih dahulu.' }, 400);
    }

    try {
      const upstream = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: (env.PMB_DRIVE_SECRET || '').trim(),
          namaPmb,
          driveFolderId,
          isoDate,
          mimeType,
          imageBase64,
        }),
      });
      const text = await upstream.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: 'Respons Google Drive tidak valid. Periksa deployment Apps Script.' }, 502);
      }
      if (!upstream.ok || data.error || !data.photo) {
        return jsonResponse(
          { error: typeof data.error === 'string' ? data.error : 'Gagal menyimpan foto ke Google Drive.' },
          upstream.ok ? 502 : upstream.status,
        );
      }
      return jsonResponse({ photo: data.photo, driveFolderId: data.driveFolderId || driveFolderId });
    } catch {
      return jsonResponse({ error: 'Gagal menghubungi jembatan Google Drive. Coba beberapa saat lagi.' }, 502);
    }
  }

  return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
}
