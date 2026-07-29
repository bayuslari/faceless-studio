# AGENT.md

Panduan buat AI agent (atau developer baru) yang kerja di repo ini. Baca ini dulu
sebelum ngoding.

## Apa ini

Faceless Studio: web app Next.js (App Router + TypeScript) buat produksi video
faceless "kamu harus tau". Alur: topik → naskah → voiceover → footage → editor
timeline (trim + Ken Burns) → export MP4.

Prinsip produk: semua langkah AI ada versi gratisnya, dengan switch ke versi
berbayar. Hemat biaya itu tujuan utama, jangan kunci user ke provider mahal.

## Cara jalan

```bash
npm install
cp .env.example .env.local     # isi minimal OPENROUTER_API_KEY + PEXELS/PIXABAY
npm run dev                    # http://localhost:3000
npm run typecheck              # tsc --noEmit untuk app
npx tsc -p tsconfig.remotion.json   # typecheck komposisi Remotion (terpisah)
npm run render                 # render MP4 dari project.json via Remotion
```

## Aturan arsitektur

- **Semua panggilan berkunci key jalan di server**, di `app/api/*/route.ts`, pakai
  `export const runtime = 'nodejs'`. Jangan pernah taruh API key atau panggil
  provider dari komponen client. `msedge-tts` khususnya WAJIB Node runtime dan
  sudah didaftarkan di `serverExternalPackages` (next.config.mjs).
- **`lib/` = logika murni + integrasi provider.** Tiap provider satu file:
  `openrouter.ts`, `anthropic.ts`, `tts.ts` (Edge), `elevenlabs.ts`, `footage.ts`
  (Pexels+Pixabay), `replicate.ts` (gambar). Route tinggal manggil lib, tipis saja.
- **Tipe terpusat di `lib/types.ts`.** Kalau nambah field, ubah di sini dulu, biar
  Editor, hook, dan Remotion ikut ketahuan kalau ada yang belum disesuaikan.
- **Provider dipilih di client, dikirim sebagai param** ke route (`provider: 'free'
  | 'claude'`, dst). `app/api/config` cuma balikin boolean provider mana yang
  tersedia (JANGAN pernah balikin nilai key-nya).
- **State proyek di `hooks/useProject.ts`.** Satu sumber kebenaran. Autosave ke
  IndexedDB (`lib/draft.ts`), bukan localStorage, karena audio base64 bisa 3-4 MB.

## Timing itu tulang punggung

`lib/tts.ts` dan `lib/elevenlabs.ts` mengembalikan `WordBoundary[]` (timing per
kata). Dari situ:
- `segmentTimeRanges()` memetakan tiap segmen naskah ke rentang waktu di voiceover
  (dengan menghitung kata, BUKAN menebak).
- `groupCues()` memecah kata jadi caption pendek berbasis jumlah kata / durasi /
  jeda antar-kata. JANGAN balik ke deteksi tanda baca: Edge TTS Indonesia tidak
  menyertakan tanda baca di token kata, itu penyebab bug "caption raksasa" dulu.

Voiceover (`<audio>`) adalah master clock editor. Semua visual dan caption ikut
`audio.currentTime`, bukan clock sendiri.

## Konvensi

- Bahasa UI dan komentar: Indonesia. Nama variabel/tipe: Inggris.
- CSS di `app/globals.css` pakai CSS variables + className semantik (bukan utility
  Tailwind). Tetap konsisten dengan itu.
- Warna klip di timeline = INFORMASI (sumber klip), bukan dekorasi. Lihat
  `lib/palette.ts`.
- Ken Burns (`lib/kenburns.ts`) dipakai bareng preview DAN Remotion. Kalau ubah,
  cek dua-duanya biar hasil render = preview.

## Sebelum bilang "selesai"

Jalankan kedua typecheck di atas. Kode saat ini lolos dua-duanya. Yang belum
pernah diuji end-to-end: tampilan visual editor dan panggilan API live (butuh
browser + key asli). Kalau nyentuh area itu, uji manual di `npm run dev`.
