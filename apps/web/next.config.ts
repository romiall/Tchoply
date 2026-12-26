import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@tchoply/ui', '@tchoply/api-contracts', '@tchoply/config']
};

export default nextConfig;
