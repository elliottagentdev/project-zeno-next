import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["devnuts-app3000.powerrhei.com"],

  // Force INTERNAL_API_URL at build time so all server-side route handlers
  // always resolve to localhost rather than falling back to the staging URL.
  env: {
    INTERNAL_API_URL: process.env.INTERNAL_API_URL ?? "http://localhost:8000",
  },

  // Turbopack configuration (stable in Next.js 15)
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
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
    optimizePackageImports: ["@chakra-ui/react"],
  },
};

export default nextConfig;
