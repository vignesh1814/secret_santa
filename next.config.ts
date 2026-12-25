import type { NextConfig } from "next";

const noStoreNoIndexHeaders = [
  { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
  { key: "Pragma", value: "no-cache" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      { source: "/match", headers: noStoreNoIndexHeaders },
      { source: "/match/:path*", headers: noStoreNoIndexHeaders },
      { source: "/admin", headers: noStoreNoIndexHeaders },
      { source: "/admin/:path*", headers: noStoreNoIndexHeaders },
      { source: "/api/match", headers: noStoreNoIndexHeaders },
      { source: "/api/match/:path*", headers: noStoreNoIndexHeaders },
      { source: "/api/admin/:path*", headers: noStoreNoIndexHeaders },
      { source: "/api/me", headers: noStoreNoIndexHeaders },
    ];
  },
};

export default nextConfig;
