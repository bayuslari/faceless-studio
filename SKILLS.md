# SKILLS.md

Blok-blok kemampuan inti app ini, plus cara pakai dan biayanya. Anggap ini "kotak
peralatan" yang bisa dirakit ulang.

## 1. Tulis naskah

- **File:** `lib/openrouter.ts` (gratis), `lib/anthropic.ts` (Claude)
- **Route:** `POST /api/generate` — body `{ topic, provider: 'free'|'claude', targetWords? }`
- **Output:** `VideoScript` = `{ title, hook, segments[], outro }`. Tiap segment
  punya `type` (stock/ai_video/image/motion_graphic) dan `keywords[]`.
- **Provider:**
  - `free`: OpenRouter `openai/gpt-oss-20b:free`, fallback `openrouter/free`. Lambat,
    agak flat. Slug free sering dirotasi; fallback nutup itu.
  - `claude`: `claude-haiku-4-5`. Cepat, hidup. ~$1/$5 per juta token → ~1 sen/naskah.
- **Catatan:** output dipaksa JSON. Claude di-prime dengan `{` di turn assistant biar
  langsung JSON. Ada `extractJson()` buat bersihin fence/preamble.

## 2. Voiceover + timing kata

- **File:** `lib/tts.ts` (Edge, gratis), `lib/elevenlabs.ts` (premium)
- **Route:** `POST /api/tts` — body `{ script, provider: 'edge'|'elevenlabs', voice? }`
- **Output:** `{ audioBase64, words: WordBoundary[], durationSec, ranges, cues, srt }`
- **Provider:**
  - `edge`: Microsoft Edge TTS via `msedge-tts`. Gratis, no key, `id-ID-ArdiNeural` /
    `id-ID-GadisNeural`. Word boundary dari metadata stream (satuan 100ns).
  - `elevenlabs`: endpoint `with-timestamps`, timing per-karakter diagregasi jadi
    per-kata. Starter ~$5/bln (~3-6 video), hak komersial. Model `eleven_multilingual_v2`.
- **Kunci:** `WordBoundary[]` inilah yang bikin segmen dan caption presisi.

## 3. Timing & caption

- **File:** `lib/timing.ts`
- `segmentTimeRanges(script, words)` → rentang waktu tiap segmen (hitung kata).
- `groupCues(words)` → caption pendek (maks 7 kata / 3s / jeda >0.45s). Tidak
  bergantung tanda baca (itu penting, lihat AGENT.md).
- `cuesToSrt(cues)` → string SRT (dipakai tombol export SRT; cue bisa sudah diedit user).

## 4. Cari footage stock

- **File:** `lib/footage.ts`
- **Route:** `POST /api/footage` — body `{ keywords[], perPage? }`
- **Output:** `FootageClip[]` (source pexels/pixabay, `kind: 'video'`), dinormalisasi.
- Pexels + Pixabay dicari paralel lalu digabung. Butuh minimal satu key.

## 5. Gambar AI (scene yang tak ada di stock)

- **File:** `lib/replicate.ts`
- **Route:** `POST /api/image` — body `{ prompt, model? }` → `{ url }`
- Default `prunaai/p-image` (Flux-Schnell teroptimasi, ~$0.01/gambar). Lebih murah:
  `black-forest-labs/flux-schnell` (~$0.003). Pakai header `Prefer: wait` biar
  sinkron, dengan fallback polling.
- Hasil jadi `FootageClip` `kind:'image', source:'ai'` → editor render pakai `<img>`.

## 6. Editor (preview + timeline)

- **File:** `components/Editor.tsx`, `components/Inspector.tsx`, `lib/kenburns.ts`
- Voiceover = master clock. Preview render `<video>` atau `<img>` sesuai `kind`,
  dengan transform Ken Burns dari progress segmen.
- Timeline: blok per segmen, warna per tipe. Klik segmen = pilih + seek. Spasi =
  play/pause. Caption bisa diedit (klik dua kali).
- Inspector: ganti footage, trim (video), preset gerakan, generate gambar AI.

## 7. Draft memory

- **File:** `lib/draft.ts` (IndexedDB)
- Autosave state proyek (debounce 800ms) saat fase `ready`. Restore lewat banner
  "Lanjutkan draft". Tombol "Baru" menghapus draft.

## 8. Export MP4

- **File:** `remotion/` (index, Root, Video)
- Editor export `project.json` (EDL: audio + clips + trim + gerakan + cues).
- `npm run render` → `out/video.mp4` (1920x1080, 30fps). Remotion pakai helper
  Ken Burns yang SAMA dengan preview, plus membakar caption dari cues.
