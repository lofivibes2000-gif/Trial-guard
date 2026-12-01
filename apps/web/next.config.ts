import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The shared package ships as ESM TypeScript-free output but is transpiled
  // here so the bundler can tree-shake it.
  transpilePackages: ['@trialguard/shared'],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
