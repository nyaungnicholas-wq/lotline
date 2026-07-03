import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Content-Security-Policy. next/font self-hosts fonts (served from 'self'),
// charts/motion inject inline styles (style 'unsafe-inline'), and the only
// outbound connection is the server→Places proxy. Dev needs eval for HMR.
const csp = [
  "default-src 'self'",
  // https: for listing photos — MLS/agent feeds serve from arbitrary CDNs
  // (SimplyRETS uses cloudfront.net; a real feed will differ). Images are a
  // low-risk fetch; scripts/connect stay locked to 'self'.
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // Places is called server-side only; the browser never connects to it.
  "connect-src 'self'" + (isDev ? " ws: http://localhost:*" : ""),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ];
  },
};

export default nextConfig;
