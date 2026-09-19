import type { NextConfig } from "next";

const nextConfig = {
  // ... config เดิม
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  // เพิ่มบรรทัดนี้
  excludeDefaultMomentLocales: true,
}

export default nextConfig;
