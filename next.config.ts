import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['192.168.10.54'],
  experimental: {
    agentUpgrade: 'security',
    // Notice images upload through a server action; allow the 5 MB image limit plus overhead.
    serverActions: { bodySizeLimit: '6mb' },
  },
};

export default nextConfig;
