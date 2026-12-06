import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev badge sits on top of the tour's controls on phones.
  devIndicators: false,
  // HEIC decoding ships its own WebAssembly; load it as-is on the server.
  serverExternalPackages: ["heic-convert", "libheif-js"],
  async headers() {
    return [
      {
        // The Studio must never be shown inside another site's frame.
        source: "/studio/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        // Embeds exist to be framed by agents' websites.
        source: "/embed/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
    ];
  },
};

export default nextConfig;
