/** @type {import('next').NextConfig} */
const nextConfig = {
  // Runs src/instrumentation.ts at server start (weekly summary scheduler).
  experimental: { instrumentationHook: true },
  webpack: (config) => {
    config.externals.push({
      'better-sqlite3': 'commonjs better-sqlite3'
    });
    return config;
  },
}

module.exports = nextConfig
