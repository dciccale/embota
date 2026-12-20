import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  transpilePackages: ["@embota/ui"],
  async rewrites() {
    const APP_ORIGIN = process.env.APP_PORT
      ? `http://localhost:${process.env.APP_PORT}`
      : (process.env.APP_ORIGIN ?? "http://localhost:3001");
    return [
      // Rewrite app routes - following Vercel Multi Zones guide pattern
      { source: "/app", destination: `${APP_ORIGIN}/app` },
      { source: "/app/:path*", destination: `${APP_ORIGIN}/app/:path*` },
    ];
  },
};

export default nextConfig;
