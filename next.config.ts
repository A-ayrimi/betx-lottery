import type { NextConfig } from "next";

const frameAncestors = process.env.FRAME_ANCESTORS?.trim();

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  // Allow embedding in preview iframes (Arena/E2B) and Telegram Mini App by default;
  // set FRAME_ANCESTORS in production if you want to restrict framing to specific origins.
  ...(frameAncestors
    ? [
        {
          key: "Content-Security-Policy",
          value: `frame-ancestors ${frameAncestors}; object-src 'none'; base-uri 'self'`,
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  // Next.js 16 blocks dev-only assets/endpoints from non-localhost origins by default.
  // Allow the IPv4 loopback host used by local browsers and test harnesses so the
  // client bundle hydrates (otherwise the server-rendered age gate never closes
  // and its full-screen overlay swallows sidebar clicks).
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    agentUpgrade: "security",
  },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // self-hosted media (promo video/poster/captions) is content-hashed by filename — cache immutably
      { source: "/media/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // the service worker must always be revalidated so new deploys take effect
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

export default nextConfig;
