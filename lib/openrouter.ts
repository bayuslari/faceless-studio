import type { VideoScript } from './types.js';

const MODEL = process.env.OPENROUTER_MODEL ?? 'openai/gpt-oss-20b:free';
const FALLBACK = 'openrouter/free';

const SYSTEM = `Kamu penulis naskah channel YouTube faceless berformat "kamu harus tau" berbahasa Indonesia.
Gaya: percakapan, hangat, hook kuat di 5 detik pertama, tanpa kalimat pembuka basi.

Balas HANYA dengan objek JSON valid (tanpa teks lain, tanpa markdown fence):
{
  "title": string,
  "hook": string,
  "segments": [
    { "narration": string, "visual": string, "type": "stock"|"ai_video"|"image"|"motion_graphic", "keywords": string[] }
  ],
  "outro": string
}

Aturan "type" (untuk menekan biaya produksi):
- "stock": visual umum yang gampang dicari di footage gratis. PAKAI SEBANYAK MUNGKIN.
- "ai_video": HANYA visual spesifik/imajinatif yang mustahil dari stock. Maksimal 6.
- "image": foto/ilustrasi diam untuk efek pan-zoom.
- "motion_graphic": untuk angka, statistik, atau perbandingan data.
"keywords": 2-4 kata kunci bahasa Inggris untuk cari stock, contoh ["deep ocean","bioluminescence"].`;

function extractJson(raw: string): string {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first !== -1 && last !== -1) s = s.slice(first, last + 1);
  return s;
}

export async function generateScript(topic: string, targetWords = 1500): Promise<VideoScript> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY belum di-set di .env.local');

  const prompt = `Topik: "${topic}".
Buat naskah utuh sekitar ${targetWords} kata total (hook + semua narration + outro).
Pecah isi jadi 10-16 segment, tiap segment 1-3 kalimat yang mengalir natural saat dibacakan.
Outro wajib ajak subscribe dan pancing komentar.`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'faceless-studio',
    },
    body: JSON.stringify({
      model: MODEL,
      models: [MODEL, FALLBACK],
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.9,
    }),
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  if (!content) throw new Error('OpenRouter: respons kosong (cek slug model / rate limit)');
  return JSON.parse(extractJson(content)) as VideoScript;
}

export function fullNarration(script: VideoScript): string {
  return [script.hook, ...script.segments.map((s) => s.narration), script.outro]
    .map((t) => t.trim())
    .filter(Boolean)
    .join('\n\n');
}
