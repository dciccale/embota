import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: process.env.EMBOTA_DEV_HOST
    ? [process.env.EMBOTA_DEV_HOST]
    : [],
  transpilePackages: ["@embota/ui"],
  async redirects() {
    // A stale Clerk session can send the browser to the marketing site
    // for a handshake. The Studio handles server-side Clerk callbacks.
    return [
      { source: "/__clerk/:path*", destination: "/app", permanent: false },
    ];
  },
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
