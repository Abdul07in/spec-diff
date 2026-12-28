import type { NextConfig } from 'next';

const envHost = (() => {
  try {
    return process.env.APP_URL ? new URL(process.env.APP_URL).hostname : null;
  } catch {
    return null;
  }
})();

const allowedDevOrigins = Array.from(
  new Set(
    [
      'ais-dev-gwnzsa5ko3pkoiupfrozoh-931482641002.asia-southeast1.run.app',
      'ais-pre-gwnzsa5ko3pkoiupfrozoh-931482641002.asia-southeast1.run.app',
      '*.run.app',
      '*.aistudio.google.com',
      'localhost',
      '127.0.0.1',
      envHost,
    ].filter((v): v is string => Boolean(v)),
  ),
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  allowedDevOrigins,
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  serverExternalPackages: ['node:sqlite'],
  async headers() {
    const rules = [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
    if (process.env.NODE_ENV !== 'production') {
      rules.unshift({
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      });
    }
    return rules;
  },
};

export default nextConfig;
