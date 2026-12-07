// Where the browser may talk to. The API origin comes from the same env var the
// app itself uses, so the policy follows whatever the app is deployed against.
// `.origin` drops any path or trailing slash, which would narrow the CSP rule.
const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").origin;
const wsOrigin = apiOrigin.replace(/^http/, "ws"); // Socket.IO may use websockets

/**
 * Content-Security-Policy: a second line of defence behind output escaping.
 * If an XSS bug ever slips through, the browser still refuses to load scripts
 * or send data to origins not listed here.
 *
 * It is ENFORCED: anything not listed is blocked. If a new feature loads from
 * another website and silently fails, the browser console names the rule — add
 * the origin here. The e2e tests (e2e/fixtures.ts) fail on any such refusal.
 *
 *  - script-src 'unsafe-inline': Next.js injects inline bootstrap scripts.
 *    Removing it needs per-request nonces, which is a bigger change.
 *  - 'unsafe-eval' only in development: React's dev tooling needs it.
 *  - Cloudinary: uploaded images and the 3D (GLB) kit models.
 *  - OpenStreetMap: Leaflet map tiles.
 *  - raw.githubusercontent.com: the sample 3D model added by seed-demo-model.
 *  - blob:/data: : canvas screenshots, object URLs, WebRTC video.
 */
const isDev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org",
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin} ${wsOrigin} https://res.cloudinary.com https://raw.githubusercontent.com blob: data:`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@buildora/shared", "socket.io-client"],

  /**
   * Response headers, set here rather than in a host's config so they travel
   * with the app whether it is on Vercel, a container, or a laptop.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Nothing here is meant to be framed, and the Design Studio is
          // exactly the kind of full-screen canvas a clickjacking overlay
          // would target.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: csp },
          // Send the origin to other sites but never the path. A share link
          // like /p/<token> is only secret because it is unguessable, and a
          // full Referer would hand it to whatever the page links out to.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            /**
             * Deny by default, allow only what the app genuinely uses:
             *
             *  - camera and microphone: the 1:1 WebRTC calls
             *  - geolocation: the geofenced site check-in
             *
             * Getting this wrong is silent in the worst way — the browser
             * simply refuses the permission and the feature looks broken with
             * no error to search for. Removing `self` from any of the three
             * disables a working feature.
             */
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(self), payment=()",
          },
        ],
      },
      {
        // The generated icons never change without changing their filename's
        // meaning, so they can be cached hard.
        source: "/:file(icon-192.png|icon-512.png|icon-maskable-512.png|badge-72.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The service worker must not be cached, or a browser will keep
        // running last month's copy after a deploy.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
