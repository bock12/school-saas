import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function extractHostname(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const host = new URL(withScheme).hostname.toLowerCase();
    return host && host !== "*" ? host : null;
  } catch {
    return null;
  }
}

function getAllowedDevOrigins(): string[] {
  const origins = new Set<string>(["localhost", "127.0.0.1"]);
  const rawSources = [
    process.env.NG_ALLOWED_HOSTS,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_DOMAIN,
  ];

  for (const source of rawSources) {
    if (!source) continue;
    for (const entry of source.split(",")) {
      const host = extractHostname(entry);
      if (host) origins.add(host);
    }
  }

  return Array.from(origins);
}

const parentDir = path.resolve(__dirname, "..");
const turbopackRoot = fs.existsSync(path.join(parentDir, "node_modules", "next"))
  ? parentDir
  : __dirname;

const nextConfig: NextConfig = {
  allowedDevOrigins: getAllowedDevOrigins(),
  turbopack: {
    root: turbopackRoot,
  },
  experimental: {
    reactDebugChannel: false,
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  typescript: {
    // Type verification is enforced independently via `npx tsc --noEmit`
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
