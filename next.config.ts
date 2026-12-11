import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Posters and cast photos are plain <img> tags pointing at TMDB / MAL / AniList CDNs,
  // so no image domain config is needed.
  poweredByHeader: false,
};

export default nextConfig;
