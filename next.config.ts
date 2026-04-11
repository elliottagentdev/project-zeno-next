import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Inject INTERNAL_API_URL at build time so server-side route handlers always
  // resolve to the direct backend address. Without this, process.env.INTERNAL_API_URL
  // is not reliably available in route handler module scope in all Next.js versions.
  // The default falls back to localhost:8000 if not set in the environment.
  env: {
    INTERNAL_API_URL: process.env.INTERNAL_API_URL ?? "http://localhost:8000",
  },

  // Turbopack configuration (stable in Next.js 15)
  turbopack: {
    rules: {
      // Additional optimizations for SVG handling
      '*.svg': {
        loaders: ['@svgr/webpack'],
        as: '*.js',
      },
    },
  },
  
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "placehold.co",
        port: "",
        pathname: "/**",
      },
    ],
  },

  // Experimental features - @phosphor-icons/react is optimized by default
  experimental: {
    optimizePackageImports: ['@chakra-ui/react'],
  },
};

export default nextConfig;
