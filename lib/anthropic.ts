import type { VideoScript } from './types.js';

const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-haiku-4-5';

const SYSTEM = `Kamu penulis naskah channel YouTube faceless "kamu harus tau" berbahasa Indonesia.
Gaya: percakapan, hangat, hook kuat di 5 detik pertama, ritme bervariasi, tanpa kalimat pembuka basi, tanpa klise.
Balas HANYA objek JSON valid (tanpa teks lain, tanpa markdown fence) berbentuk:
{"title":string,"hook":string,"segments":[{"narration":string,"visual":string,"type":"stock"|"ai_video"|"image"|"motion_graphic","keywords":string[]}],"outro":string}
Aturan "type": "stock" = visual umum dari footage gratis (pakai sebanyak mungkin); "ai_video" = visual imajinatif yang mustahil dari stock (maks 6); "image" = gambar diam untuk pan-zoom; "motion_graphic" = angka/statistik.
"keywords": 2-4 kata kunci bahasa Inggris untuk cari stock.`;

function extractJson(raw: string): string {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a !== -1 && b !== -1) s = s.slice(a, b + 1);
  return s;
}

export async function generateScriptClaude(topic: string, targetWords = 1500): Promise<VideoScript> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY belum di-set di .env.local');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Topik: "${topic}".
Buat naskah utuh ~${targetWords} kata total (hook + semua narration + outro).
Pecah isi jadi 10-16 segment, tiap segment 1-3 kalimat yang mengalir natural saat dibacakan.
Outro wajib ajak subscribe dan pancing komentar.`,
        },
        // priming agar output langsung JSON
        { role: 'assistant', content: '{' },
      ],
    }),
  });

  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  const text: string = data?.content?.map((b: any) => b.text ?? '').join('') ?? '';
  // karena kita prime dengan '{', tambahkan kembali di depan
  const json = extractJson(text.trim().startsWith('{') ? text : `{${text}`);
  return JSON.parse(json) as VideoScript;
}
