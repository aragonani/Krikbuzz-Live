import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const api = process.env.API_ORIGIN || "http://localhost:4000";
    return [
      {
        source: "/api/:path*",
        destination: `${api}/api/:path*`,
      },
      { source: "/ws", destination: `${api}/ws` },
    ];
  },
};

export default nextConfig;
