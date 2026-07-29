# Faceless Studio

Web app: dari satu topik → naskah → voiceover → footage gratis → editor timeline
(trim + Ken Burns pan/zoom) → export MP4.

Next.js (App Router) + TypeScript. Semua langkah AI berjalan di server route.

## Yang dipakai (semua free tier)
- **Naskah**: OpenRouter (`:free`, OpenAI-compatible)
- **Voiceover + timing kata**: Microsoft Edge TTS (gratis, no key, suara Indonesia)
- **Footage**: Pexels + Pixabay (gratis, butuh API key masing-masing)
- **Export MP4**: Remotion (render dari EDL)

## Setup
```bash
npm install
cp .env.example .env.local
# isi minimal: OPENROUTER_API_KEY, lalu PEXELS_API_KEY dan/atau PIXABAY_API_KEY
npm run dev
```
Buka http://localhost:3000, ketik topik, klik Bikin.

Ambil key gratis:
- OpenRouter: https://openrouter.ai/keys
- Pexels: https://www.pexels.com/api/
- Pixabay: https://pixabay.com/api/docs/

## Alur di app
1. Ketik topik → app menulis naskah, membacakannya, lalu menarik footage per adegan.
2. Masuk editor: preview di kiri, timeline berwarna per tipe klip di bawah, inspector di kanan.
3. Klik segmen di timeline untuk memilih. Di inspector: ganti footage, atur trim,
   pilih gerakan (zoom in/out, pan). Preview mengikuti voiceover sebagai patokan waktu.
4. Tombol atas: unduh SRT, unduh voiceover, atau **Export EDL** (`project.json`).

Warna klip di timeline = sumbernya: biru stock, amber AI video, violet gambar, pink data.

## Export ke MP4
Editor mengekspor `project.json` (EDL: audio + daftar klip + trim + gerakan).
Render dengan Remotion:
```bash
# taruh project.json di root, lalu:
npm run render
# hasil: out/video.mp4  (1920x1080, 30fps)
```
Komposisi Remotion (`remotion/Video.tsx`) memakai helper Ken Burns yang sama dengan
preview, jadi hasil render sama dengan yang kamu lihat di editor.

> Catatan lisensi: Remotion gratis untuk individu dan perusahaan kecil. Cek
> https://remotion.dev/license kalau dipakai di perusahaan besar.

## Catatan
- Slug model free OpenRouter sering dirotasi. App pasang fallback `openrouter/free`
  otomatis; kalau perlu, ganti `OPENROUTER_MODEL` di `.env.local`.
- Free tier: OpenRouter ~50 request/hari, Pexels 200/jam, Pixabay 100/menit. Cukup
  untuk beberapa video per hari.
- Attribution: Pexels & Pixabay tidak mewajibkan, tapi mencantumkan kreator itu sopan.
  Link kreator ada di inspector tiap klip.
- Struktur: `lib/` logika inti, `app/api/` route server, `components/` UI editor,
  `remotion/` komposisi render.
```
faceless-studio/
  app/           layout, page, globals.css, api/{generate,tts,footage}
  components/    Editor.tsx, Inspector.tsx
  hooks/         useProject.ts
  lib/           openrouter, tts, footage, timing, kenburns, util, palette, types
  remotion/      index, Root, Video   (export MP4)
```
