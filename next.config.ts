import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sharp loads libvips dynamically; include its native files in Wallet functions.
  outputFileTracingIncludes: {
    "/api/pharmacy/**": ["./node_modules/@img/**/*", "./node_modules/sharp/**/*", "./lib/wallet/fonts/**/*"],
    "/api/wallet/**": ["./node_modules/@img/**/*", "./node_modules/sharp/**/*", "./lib/wallet/fonts/**/*", "./public/brands/mb-vape/logo.png", "./public/brands/mr-louran/logo.png", "./public/brand/firey-nash/*.png"],
  },
};

export default nextConfig;
