/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Overlay PNG uploads (base64) and URL imports can be large; API routes
  // stream request bodies directly, no body size tuning needed for route handlers.
  experimental: {
    serverComponentsExternalPackages: [],
  },
};

export default nextConfig;
