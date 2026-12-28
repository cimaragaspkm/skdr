import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  ANALYSIS_RESPONSE_SCHEMA,
  ANALYSIS_SYSTEM_INSTRUCTION,
  GEMINI_TEXT_MODEL,
  GEMINI_TTS_MODEL,
  NARRATION_SYSTEM_INSTRUCTION,
  buildAnalysisUserPrompt,
  buildNarrationUserPrompt,
  cleanOptionalText,
  formatGeminiErrorMessage,
  normalizeTone,
  normalizeVoice,
  sanitizeDataset,
  scanPotentialPiiServer,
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
      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        system_instruction: NARRATION_SYSTEM_INSTRUCTION,
        input: buildNarrationUserPrompt({
          dataset,
          tone,
          mode,
          currentDraft: mode === 'polish' ? currentDraft : undefined,
          instruction: instruction || undefined,
        }),
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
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
      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        system_instruction: ANALYSIS_SYSTEM_INSTRUCTION,
        input: buildAnalysisUserPrompt(dataset, focus || undefined),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Model AI mengembalikan hasil kosong. Silakan coba ulang.' });
        return;
      }
      const analysis = JSON.parse(rawJson);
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
