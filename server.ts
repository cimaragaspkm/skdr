import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  ALERT_NARRATIVE_SCHEMA,
  ANALYSIS_RESPONSE_SCHEMA,
  ANALYSIS_SYSTEM_INSTRUCTION,
  EBS_NARRATIVE_SCHEMA,
  GEMINI_TEXT_FALLBACK_MODEL,
  GEMINI_TEXT_MODEL,
  GEMINI_TTS_MODEL,
  GEMINI_VISION_FALLBACK_MODEL,
  GEMINI_VISION_MODEL,
  NARRATION_SYSTEM_INSTRUCTION,
  STAFF_FORM_NARRATIVE_SYSTEM_INSTRUCTION,
  VISIT_BOOK_SCHEMA,
  VISIT_BOOK_SYSTEM_INSTRUCTION,
  buildAnalysisUserPrompt,
  buildFormNarrativePrompt,
  buildNarrationUserPrompt,
  buildVisitBookUserPrompt,
  cleanOptionalText,
  formatGeminiErrorMessage,
  normalizeAllowedImageMime,
  normalizeTone,
  normalizeVoice,
  parseJsonResponseSafely,
  sanitizeDataset,
  scanPotentialPiiServer,
  shouldRetryWithFallback,
  thinkingLevelForModel,
  verifyFirebaseBearerToken,
} from './shared/aiPrompts';

const apiKey = process.env.GEMINI_API_KEY || '';

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// TTS models require v1beta endpoint per @google/genai guidance
const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY belum tersedia di server. Silakan tambahkan di Settings > Secrets pada AI Studio atau di Secrets Cloudflare Workers.',
    });
    return false;
  }
  return true;
}

async function requireAuth(req: Request, res: Response): Promise<boolean> {
  const caller = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!caller) {
    res.status(401).json({
      error: 'Sesi login tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.',
    });
    return false;
  }
  return true;
}

async function createTextInteractionWithFallback(
  params: Omit<
    Parameters<typeof ai.interactions.create>[0],
    'model' | 'generation_config' | 'store' | 'stream'
  >,
) {
  const models = [GEMINI_TEXT_MODEL, GEMINI_TEXT_FALLBACK_MODEL];
  let lastErr: unknown = null;
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    try {
      return await Promise.race([
        ai.interactions.create({
          ...params,
          model,
          stream: false,
          generation_config: {
            thinking_level: thinkingLevelForModel(model),
          },
          store: false,
        }),
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => {
            const err = new Error('Permintaan ke layanan AI timeout.') as Error & { status?: number };
            err.status = 504;
            reject(err);
          }, i === 0 ? 22000 : 20000);
        }),
      ]);
    } catch (err) {
      lastErr = err;
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 502;
      const msg = err instanceof Error ? err.message : String(err || '');
      if (i < models.length - 1 && shouldRetryWithFallback(status, msg)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function handleUpstreamError(err: unknown, res: Response) {
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 502;
  const rawMessage = err instanceof Error ? err.message : String(err || 'Upstream error');
  const formatted = formatGeminiErrorMessage(status, rawMessage);
  res.status(formatted.httpStatus).json({ error: formatted.message });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/ai/extract-visit-book', express.json({ limit: '5mb' }));
  app.use('/api/pmb/upload-photo', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '160kb' }));

  app.get('/api/ai/status', (_req, res) => {
    res.json({ configured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/ai/narration', async (req, res) => {
    if (!ensureApiKey(res)) return;
    if (!(await requireAuth(req, res))) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const dataset = sanitizeDataset(body.dataset);
    if (!dataset) {
      res.status(400).json({ error: 'Data agregat surveilans tidak valid.' });
      return;
    }

    const tone = normalizeTone(body.tone);
    const mode: 'generate' | 'polish' = body.mode === 'polish' ? 'polish' : 'generate';
    const currentDraft = cleanOptionalText(body.currentDraft, 6000);
    const instruction = cleanOptionalText(body.instruction, 800);

    const piiHits = scanPotentialPiiServer(`${currentDraft}\n${instruction}`);
    if (piiHits.length > 0) {
      res.status(400).json({
        error: `Draf mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu sebelum memproses dengan AI.`,
      });
      return;
    }

    try {
      const interaction = await createTextInteractionWithFallback({
        system_instruction: NARRATION_SYSTEM_INSTRUCTION,
        input: buildNarrationUserPrompt({
          dataset,
          tone,
          mode,
          currentDraft: mode === 'polish' ? currentDraft : undefined,
          instruction: instruction || undefined,
        }),
      });

      const text = (interaction.output_text || '').trim();
      if (!text) {
        res.status(502).json({ error: 'Model AI mengembalikan teks kosong. Silakan coba ulang.' });
        return;
      }
      res.json({ narration: text });
    } catch (err) {
      handleUpstreamError(err, res);
    }
  });

  app.post('/api/ai/analysis', async (req, res) => {
    if (!ensureApiKey(res)) return;
    if (!(await requireAuth(req, res))) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const dataset = sanitizeDataset(body.dataset);
    if (!dataset) {
      res.status(400).json({ error: 'Data agregat surveilans tidak valid.' });
      return;
    }
    const focus = cleanOptionalText(body.focus, 500);
    const piiHits = scanPotentialPiiServer(focus);
    if (piiHits.length > 0) {
      res.status(400).json({
        error: `Catatan fokus mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu.`,
      });
      return;
    }

    try {
      const interaction = await createTextInteractionWithFallback({
        system_instruction: ANALYSIS_SYSTEM_INSTRUCTION,
        input: buildAnalysisUserPrompt(dataset, focus || undefined),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Model AI mengembalikan hasil kosong. Silakan coba ulang.' });
        return;
      }
      const analysis = parseJsonResponseSafely(rawJson);
      res.json({ analysis });
    } catch (err) {
      handleUpstreamError(err, res);
    }
  });

  app.post('/api/ai/tts', async (req, res) => {
    if (!ensureApiKey(res)) return;
    if (!(await requireAuth(req, res))) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const text = cleanOptionalText(body.text, 6000);
    if (!text) {
      res.status(400).json({ error: 'Naskah narasi kosong. Tulis atau buat narasi terlebih dahulu.' });
      return;
    }
    const piiHits = scanPotentialPiiServer(text);
    if (piiHits.length > 0) {
      res.status(400).json({
        error: `Naskah mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus sebelum diubah menjadi audio.`,
      });
      return;
    }

    const voice = normalizeVoice(body.voice);
    const style =
      cleanOptionalText(body.style, 200) ||
      'Hangat, tenang, artikulasi jelas seperti penyiar edukasi kesehatan masyarakat Indonesia';

    try {
      const interaction = await audioAi.interactions.create({
        model: GEMINI_TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'id-ID',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: 'Layanan suara AI belum mengembalikan audio. Silakan coba ulang.',
        });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      handleUpstreamError(err, res);
    }
  });

  app.post('/api/ai/form-narrative', async (req, res) => {
    if (!ensureApiKey(res)) return;
    if (!(await requireAuth(req, res))) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const formType: 'ebs' | 'alert' = body.formType === 'alert' ? 'alert' : 'ebs';
    const officerNote = cleanOptionalText(body.officerNote, 800);
    const rawContext =
      body.contextData && typeof body.contextData === 'object' && !Array.isArray(body.contextData)
        ? (body.contextData as Record<string, unknown>)
        : {};

    const allowedKeys =
      formType === 'ebs'
        ? [
            'penyakit',
            'jumlahKasus',
            'jumlahKematian',
            'statusKejadian',
            'tanggalMulaiBergejala',
            'tanggalDatangFaskes',
            'ringkasanUmurJk',
            'sumberFaskes',
            'desaTersebar',
            'gejalaSaatIni',
            'kronologiSaatIni',
            'dataPendukungSaatIni',
            'pengendalianSaatIni',
            'jenisTatalaksana',
            'hasilLab',
          ]
        : [
            'penyakit',
            'mingguLabel',
            'jumlahKasus',
            'jumlahKematian',
            'tanggalAlert',
            'deskripsiSaatIni',
            'gejalaSaatIni',
            'kronologiSaatIni',
            'tindakanSaatIni',
            'rencanaSaatIni',
            'statusKlb',
            'kondisiAkhir',
          ];

    const contextData: Record<string, string | number> = {};
    const textToScan: string[] = [officerNote];
    for (const k of allowedKeys) {
      const v = rawContext[k];
      if (typeof v === 'number' && Number.isFinite(v)) {
        contextData[k] = v;
      } else if (typeof v === 'string') {
        const cleaned = cleanOptionalText(v, 1200);
        contextData[k] = cleaned;
        textToScan.push(cleaned);
      }
    }

    const piiHits = scanPotentialPiiServer(textToScan.join('\n'));
    if (piiHits.length > 0) {
      res.status(400).json({
        error: `Isian mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu sebelum dikirim ke AI.`,
      });
      return;
    }

    try {
      const interaction = await createTextInteractionWithFallback({
        system_instruction: STAFF_FORM_NARRATIVE_SYSTEM_INSTRUCTION,
        input: buildFormNarrativePrompt({
          formType,
          contextData,
          officerNote: officerNote || undefined,
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: formType === 'ebs' ? EBS_NARRATIVE_SCHEMA : ALERT_NARRATIVE_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Model AI mengembalikan hasil kosong. Silakan coba ulang.' });
        return;
      }
      res.json({ narrative: parseJsonResponseSafely(rawJson) });
    } catch (err) {
      handleUpstreamError(err, res);
    }
  });

  app.post('/api/ai/extract-visit-book', async (req, res) => {
    if (!ensureApiKey(res)) return;
    if (!(await requireAuth(req, res))) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const mimeType = normalizeAllowedImageMime(body.mimeType);
    const imageBase64 =
      typeof body.imageBase64 === 'string'
        ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim()
        : '';

    if (!mimeType || !imageBase64) {
      res.status(400).json({ error: 'Format gambar tidak didukung. Gunakan foto JPG, PNG, atau WebP.' });
      return;
    }
    if (imageBase64.length > 4_800_000) {
      res.status(413).json({ error: 'Ukuran foto terlalu besar. Gunakan foto yang lebih ringkas (< 3,5 MB).' });
      return;
    }

    const defaultDateDmy = cleanOptionalText(body.defaultDateDmy, 20);
    const defaultDesa = cleanOptionalText(body.defaultDesa, 80);

    const models = [GEMINI_VISION_MODEL, GEMINI_VISION_FALLBACK_MODEL];
    let lastErr: unknown = null;
    for (let i = 0; i < models.length; i += 1) {
      const model = models[i];
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            stream: false,
            system_instruction: VISIT_BOOK_SYSTEM_INSTRUCTION,
            input: [
              {
                type: 'image',
                mime_type: mimeType,
                data: imageBase64,
              },
              {
                type: 'text',
                text: buildVisitBookUserPrompt(defaultDateDmy || undefined, defaultDesa || undefined),
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: VISIT_BOOK_SCHEMA,
            },
            generation_config: {
              thinking_level: thinkingLevelForModel(model),
            },
            store: false,
          }),
          new Promise<never>((_resolve, reject) => {
            setTimeout(() => {
              const err = new Error('Waktu tunggu pembacaan foto habis.') as Error & { status?: number };
              err.status = 504;
              reject(err);
            }, 35000);
          }),
        ]);

        const rawJson = (interaction.output_text || '').trim();
        if (!rawJson) {
          res.status(502).json({ error: 'AI belum berhasil membaca isi foto. Coba foto ulang lebih terang/fokus.' });
          return;
        }
        const extracted = parseJsonResponseSafely(rawJson);
        res.json({ extracted });
        return;
      } catch (err) {
        lastErr = err;
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 502;
        const msg = err instanceof Error ? err.message : String(err || '');
        if (i < models.length - 1 && shouldRetryWithFallback(status, msg)) {
          continue;
        }
        handleUpstreamError(err, res);
        return;
      }
    }
    handleUpstreamError(lastErr, res);
  });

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

  app.get('/api/pmb/config', (_req, res) => {
    const webhookUrl = (process.env.PMB_DRIVE_WEBHOOK_URL || '').trim();
    res.json({ driveWebhookConfigured: Boolean(webhookUrl && isAllowedAppsScriptUrl(webhookUrl)) });
  });

  app.post('/api/pmb/upload-photo', async (req, res) => {
    const webhookUrl = (process.env.PMB_DRIVE_WEBHOOK_URL || '').trim();
    if (!webhookUrl || !isAllowedAppsScriptUrl(webhookUrl)) {
      res.status(503).json({
        error:
          'Koneksi upload otomatis Google Drive dari halaman /pmb belum diaktifkan oleh admin (PMB_DRIVE_WEBHOOK_URL belum diisi). Hubungi petugas Puskesmas.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const mimeType = normalizeAllowedImageMime(body.mimeType);
    const imageBase64 =
      typeof body.imageBase64 === 'string'
        ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim()
        : '';
    const namaPmb = typeof body.namaPmb === 'string' ? body.namaPmb.trim().slice(0, 100) : '';
    const driveFolderId =
      typeof body.driveFolderId === 'string' && /^[a-zA-Z0-9_-]{0,128}$/.test(body.driveFolderId.trim())
        ? body.driveFolderId.trim()
        : '';
    const isoDate =
      typeof body.isoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.isoDate.trim())
        ? body.isoDate.trim()
        : new Date().toISOString().slice(0, 10);

    if (!mimeType || !imageBase64) {
      res.status(400).json({ error: 'Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.' });
      return;
    }
    if (imageBase64.length > 4_800_000) {
      res.status(413).json({ error: 'Ukuran foto terlalu besar. Gunakan foto < 3,5 MB.' });
      return;
    }
    if (!namaPmb) {
      res.status(400).json({ error: 'Nama PMB wajib dipilih terlebih dahulu.' });
      return;
    }

    try {
      const upstream = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: (process.env.PMB_DRIVE_SECRET || '').trim(),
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
        res.status(502).json({ error: 'Respons Google Drive tidak valid. Periksa deployment Apps Script.' });
        return;
      }
      if (!upstream.ok || data.error || !data.photo) {
        res.status(upstream.ok ? 502 : upstream.status).json({
          error: typeof data.error === 'string' ? data.error : 'Gagal menyimpan foto ke Google Drive.',
        });
        return;
      }
      res.json({ photo: data.photo, driveFolderId: data.driveFolderId || driveFolderId });
    } catch {
      res.status(502).json({ error: 'Gagal menghubungi jembatan Google Drive. Coba beberapa saat lagi.' });
    }
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
