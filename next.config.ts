import type { NextConfig } from "next";

/**
 * Headers every response carries, besides the per-request Content-Security-
 * Policy (src/proxy.ts, which needs a fresh nonce each time).
 */
const SECURITY_HEADERS = [
  // HTTPS only, for two years, subdomains included. Not submitted to the
  // browser preload list: that is hard to undo.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Also covered by CSP frame-ancestors; kept for old browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses none of these; keep it that way even if a script is injected.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  // Keep other sites' windows from holding a reference to ours; popups we open
  // (bank sign-in) still work.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  // Don't advertise the framework.
  poweredByHeader: false,
  // unzipper (inside exceljs) has an optional Amazon S3 reader that needs a package we do not install. Keep it
  // out of the bundle so the build does not look for that package; the app never uses the S3 reader.
  serverExternalPackages: ["unzipper"],
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The one page the Documents tab frames from its own origin (the Viewing section).
      { source: "/documents/:documentId/preview", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
  experimental: {
    // Keep a visited page in the browser's router cache for 30 seconds, so
    // switching back to it (or back and forth between two tabs of the app)
    // is instant instead of a fresh server render. Every server action that
    // changes data calls revalidatePath, which clears this cache, so a save
    // is never hidden behind a stale page.
    staleTimes: { dynamic: 30, static: 180 },
    // Safety net only. Files go browser -> Storage directly (docs/specs/foundation-spec.md 6);
    // this covers any form that still posts a file through a Server Action. Vercel caps
    // request bodies at 4.5 MB, so a higher number would only move the failure.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
