import {
  ALERT_NARRATIVE_SCHEMA,
  ANALYSIS_RESPONSE_SCHEMA,
  ANALYSIS_SYSTEM_INSTRUCTION,
  EBS_NARRATIVE_SCHEMA,
  GEMINI_TEXT_MODEL,
  GEMINI_TTS_MODEL,
  NARRATION_SYSTEM_INSTRUCTION,
  STAFF_FORM_NARRATIVE_SYSTEM_INSTRUCTION,
  buildAnalysisUserPrompt,
  buildFormNarrativePrompt,
  buildNarrationUserPrompt,
  cleanOptionalText,
  formatGeminiErrorMessage,
  normalizeTone,
  normalizeVoice,
  sanitizeDataset,
  scanPotentialPiiServer,
  verifyFirebaseBearerToken,
} from '../../../shared/aiPrompts';

interface PagesEnv {
  GEMINI_API_KEY?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: PagesEnv;
}

interface InteractionStepContent {
  type?: string;
  text?: string;
  data?: string;
  mime_type?: string;
}

interface InteractionApiResponse {
  output_text?: string;
  output_audio?: { data?: string; mime_type?: string };
  steps?: Array<{
    type?: string;
    content?: InteractionStepContent[];
  }>;
  error?: { message?: string; status?: string };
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

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > 165000) {
    return null;
  }
  const rawText = await request.text();
  if (rawText.length > 165000) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callGeminiInteractions(
  apiKey: string,
  apiVersion: 'v1' | 'v1beta',
  payload: Record<string, unknown>,
): Promise<InteractionApiResponse> {
  const url = `https://generativelanguage.googleapis.com/${apiVersion}/interactions`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as InteractionApiResponse;
  if (!resp.ok) {
    const errMsg = data?.error?.message || `Gemini API error (${resp.status})`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data;
}

function extractOutputText(data: InteractionApiResponse): string {
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const parts: string[] = [];
  for (const step of data.steps || []) {
    if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const c of step.content) {
      if (c.type === 'text' && typeof c.text === 'string') {
        parts.push(c.text);
      }
    }
  }
  return parts.join('').trim();
}

function extractOutputAudio(
  data: InteractionApiResponse,
): { data: string; mimeType: string } | null {
  if (data.output_audio?.data) {
    return {
      data: data.output_audio.data,
      mimeType: data.output_audio.mime_type || 'audio/wav',
    };
  }
  for (let i = (data.steps || []).length - 1; i >= 0; i -= 1) {
    const step = data.steps![i];
    if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (let j = step.content.length - 1; j >= 0; j -= 1) {
      const c = step.content[j];
      if (c.type === 'audio' && typeof c.data === 'string' && c.data) {
        return { data: c.data, mimeType: c.mime_type || 'audio/wav' };
      }
    }
  }
  return null;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/ai/status' && request.method === 'GET') {
    return jsonResponse({ configured: Boolean(env.GEMINI_API_KEY) });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode tidak didukung.' }, 405);
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'GEMINI_API_KEY belum dipasang di Cloudflare Pages (Settings > Environment variables / Secrets).',
      },
      503,
    );
  }

  const caller = await verifyFirebaseBearerToken(request.headers.get('authorization'));
  if (!caller) {
    return jsonResponse(
      { error: 'Sesi login tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.' },
      401,
    );
  }

  const body = await readJsonBody(request);
  if (!body) {
    return jsonResponse({ error: 'Format data permintaan tidak valid atau terlalu besar.' }, 400);
  }

  try {
    if (path === '/api/ai/narration') {
      const dataset = sanitizeDataset(body.dataset);
      if (!dataset) {
        return jsonResponse({ error: 'Data agregat surveilans tidak valid.' }, 400);
      }
      const tone = normalizeTone(body.tone);
      const mode: 'generate' | 'polish' = body.mode === 'polish' ? 'polish' : 'generate';
      const currentDraft = cleanOptionalText(body.currentDraft, 6000);
      const instruction = cleanOptionalText(body.instruction, 800);

      const piiHits = scanPotentialPiiServer(`${currentDraft}\n${instruction}`);
      if (piiHits.length > 0) {
        return jsonResponse(
          {
            error: `Draf mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu sebelum memproses dengan AI.`,
          },
          400,
        );
      }

      const data = await callGeminiInteractions(apiKey, 'v1beta', {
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

      const text = extractOutputText(data);
      if (!text) {
        return jsonResponse({ error: 'Model AI mengembalikan teks kosong. Silakan coba ulang.' }, 502);
      }
      return jsonResponse({ narration: text });
    }

    if (path === '/api/ai/analysis') {
      const dataset = sanitizeDataset(body.dataset);
      if (!dataset) {
        return jsonResponse({ error: 'Data agregat surveilans tidak valid.' }, 400);
      }
      const focus = cleanOptionalText(body.focus, 500);
      const piiHits = scanPotentialPiiServer(focus);
      if (piiHits.length > 0) {
        return jsonResponse(
          {
            error: `Catatan fokus mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu.`,
          },
          400,
        );
      }

      const data = await callGeminiInteractions(apiKey, 'v1beta', {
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

      const rawJson = extractOutputText(data);
      if (!rawJson) {
        return jsonResponse({ error: 'Model AI mengembalikan hasil kosong. Silakan coba ulang.' }, 502);
      }
      return jsonResponse({ analysis: JSON.parse(rawJson) });
    }

    if (path === '/api/ai/tts') {
      const text = cleanOptionalText(body.text, 6000);
      if (!text) {
        return jsonResponse(
          { error: 'Naskah narasi kosong. Tulis atau buat narasi terlebih dahulu.' },
          400,
        );
      }
      const piiHits = scanPotentialPiiServer(text);
      if (piiHits.length > 0) {
        return jsonResponse(
          {
            error: `Naskah mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus sebelum diubah menjadi audio.`,
          },
          400,
        );
      }

      const voice = normalizeVoice(body.voice);
      const style =
        cleanOptionalText(body.style, 200) ||
        'Hangat, tenang, artikulasi jelas seperti penyiar edukasi kesehatan masyarakat Indonesia';

      const data = await callGeminiInteractions(apiKey, 'v1beta', {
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

      const audio = extractOutputAudio(data);
      if (!audio) {
        return jsonResponse(
          { error: 'Layanan suara AI belum mengembalikan audio. Silakan coba ulang.' },
          502,
        );
      }
      return jsonResponse({
        audioBase64: audio.data,
        mimeType: audio.mimeType,
      });
    }

    if (path === '/api/ai/form-narrative') {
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
        return jsonResponse(
          {
            error: `Isian mengandung pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu sebelum dikirim ke AI.`,
          },
          400,
        );
      }

      const data = await callGeminiInteractions(apiKey, 'v1beta', {
        model: GEMINI_TEXT_MODEL,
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
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const rawJson = extractOutputText(data);
      if (!rawJson) {
        return jsonResponse({ error: 'Model AI mengembalikan hasil kosong. Silakan coba ulang.' }, 502);
      }
      return jsonResponse({ narrative: JSON.parse(rawJson) });
    }

    return jsonResponse({ error: 'Endpoint AI tidak ditemukan.' }, 404);
  } catch (err) {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 502;
    const rawMessage = err instanceof Error ? err.message : String(err || 'Upstream error');
    const formatted = formatGeminiErrorMessage(status, rawMessage);
    return jsonResponse({ error: formatted.message }, formatted.httpStatus);
  }
}
