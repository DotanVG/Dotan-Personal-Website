import type { NextConfig } from "next";
import { dotkemonStagingParent, roomFrameOrigins } from "./content/room-embed";
import { extendedRoomParent } from "./content/poseidon-stage";

// One authoritative build value for both CSP and the browser bundle.
const buildEnvironment = process.env.VERCEL_ENV ?? "development";

const roomParent = extendedRoomParent(buildEnvironment, process.env.VERCEL_GIT_COMMIT_REF, process.env.ROOM_POSEIDON_STAGING);

const dotkemonParent = dotkemonStagingParent(buildEnvironment, process.env.VERCEL_GIT_COMMIT_REF);
const arcadeParents = [...new Set([roomParent, dotkemonParent].filter(Boolean))];

const contentSecurityPolicy = (allowPoseidon = false, allowDotkemonStage = false, frameMode: "normal" | "host" | "inception" = "normal") => [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://cdn.provesrc.com",
  "connect-src 'self' https://formspree.io https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.provesrc.com",
  "img-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "base-uri 'self'",
  "form-action 'self' https://formspree.io",
  // Restrict iframes to the room projects and their exact Preview overrides.
  "frame-src " + roomFrameOrigins(buildEnvironment, allowPoseidon, allowDotkemonStage).join(" ") + (frameMode !== "normal" ? " 'self'" : ""),
  frameMode === "inception" ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");

// Only features nothing on the site (or GTM / ProveSource) uses. Fullscreen,
// gamepad, XR and autoplay are deliberately left at browser defaults.
const permissionsPolicy = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "hid=()",
  "bluetooth=()",
  "midi=()",
  "display-capture=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
].join(", ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_VERCEL_ENV: buildEnvironment,
    NEXT_PUBLIC_EXTENDED_ROOM_PARENT: roomParent,
    NEXT_PUBLIC_DOTKEMON_STAGING_PARENT: dotkemonParent,
    // Mini Dotan's ?mini-debug panel: local, staging and previews only.
    MINI_DEBUG: process.env.VERCEL_ENV === "production" ? "0" : "1",
  },
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  transpilePackages: ["three"],
  experimental: {
    optimizePackageImports: ["framer-motion", "@react-three/drei", "@react-three/fiber"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: permissionsPolicy },
          // Not "same-origin": keeps opener links / OAuth-style popups working.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ],
      },
      { source: "/", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy(false, false, "host") }] },
      {
        source: "/inception",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy(false, false, "inception") },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      ...arcadeParents.flatMap((parent) => (["/", "/inception"] as const).map((source) => ({
        source,
        has: [{ type: "host" as const, value: new URL(parent).hostname.split(".").join("[.]") }],
        headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy(parent === roomParent, parent === dotkemonParent, source === "/inception" ? "inception" : "host") }],
      }))),
    ];
  },
};

export default nextConfig;
