# HANDOFF.md

Status proyek per handoff terakhir. Buat melanjutkan tanpa mulai dari nol.

## Ringkas

Faceless Studio: app Next.js buat produksi video faceless "kamu harus tau".
Topik → naskah → voiceover → footage → editor timeline → export MP4. Lihat
`AGENT.md` (aturan kerja) dan `SKILLS.md` (blok kemampuan).

## Perjalanan

1. Mulai sebagai CLI (`faceless-pipeline`).
2. Naskah awalnya Gemini, tapi `gemini-2.0-flash` dimatikan Google 1 Juni 2026 →
   pindah ke OpenRouter free.
3. Naik jadi web app Next.js penuh dengan editor.
4. Sesi terakhir: 5 penambahan (lihat di bawah).

## Yang sudah jadi & terverifikasi

- Alur penuh: generate → tts → footage → editor → export.
- **Fix bug caption "teks raksasa":** dulu deteksi kalimat pakai tanda baca, tapi
  Edge TTS ID tak menyertakannya. Sekarang cue berbasis jumlah kata/durasi/jeda.
  Diuji: 46 kata tanpa tanda baca → 7 cue pendek. **Caption juga bisa diedit** (klik
  dua kali di preview).
- **Switch provider naskah:** Gratis (OpenRouter) vs Claude Haiku 4.5. Auto-pilih
  Claude kalau `ANTHROPIC_API_KEY` ada.
- **Switch suara:** Edge (gratis) vs ElevenLabs.
- **Gambar AI via Replicate** (`prunaai/p-image`) di inspector tiap segmen; render
  sebagai `<img>` + Ken Burns; Remotion ikut render gambar & membakar caption.
- **Draft memory (IndexedDB):** autosave + banner "Lanjutkan draft"; tombol "Baru"
  menghapus draft.
- Typecheck bersih: `npm run typecheck` DAN `npx tsc -p tsconfig.remotion.json`.

## Belum diuji

- Tampilan visual editor dan playback (butuh browser).
- Panggilan API live: OpenRouter/Claude/Edge/ElevenLabs/Pexels/Pixabay/Replicate
  (butuh key asli di `.env.local`). Uji manual via `npm run dev`.

## Langkah berikutnya (usulan, belum dikerjakan)

- Tombol render Remotion langsung dari UI (sekarang masih lewat terminal).
- Drag untuk reorder / split klip dalam satu segmen.
- Pembedaan slot `image` vs `ai_video` yang lebih rapi di UI.
- Panjang caption 2 baris ideal + kontrol posisi.

## Catatan penting

- **Keamanan:** API key Gemini pernah terlihat di screenshot di sesi lampau. Kalau
  belum di-revoke, revoke dan buat baru.
- **Slug model free OpenRouter sering dirotasi.** Fallback `openrouter/free` sudah
  dipasang; kalau tetap error, ganti `OPENROUTER_MODEL` di `.env.local`.
- **Biaya kombinasi hemat** (Claude + Edge + gambar secukupnya): < 20 sen/video.
