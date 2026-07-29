/** @type {import('next').NextConfig} */
const nextConfig = {
  // msedge-tts perlu jalan di Node runtime; jangan di-bundle ke edge.
  serverExternalPackages: ['msedge-tts'],
};
export default nextConfig;
