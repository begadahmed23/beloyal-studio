import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sharp loads libvips dynamically; include its native files in Wallet functions.
  outputFileTracingIncludes: {
    "/api/pharmacy/**": ["./node_modules/@img/**/*", "./node_modules/sharp/**/*", "./lib/wallet/fonts/**/*"],
    "/api/wallet/**": ["./public/brands/point/*","./public/brands/rony-el-soury/*.png","./public/brands/luxurious-phone/icon.webp","./public/brands/cut-n-shave/logo.webp", "./public/brands/jo/*.png", "./public/brands/bebo/*.png", "./public/brands/oja/logo.jpg", "./node_modules/@img/**/*", "./node_modules/sharp/**/*", "./lib/wallet/fonts/**/*", "./public/brands/mb-vape/logo.png", "./public/brands/mr-louran/*.png", "./public/brand/firey-nash/*.png"],
  },
};

export default nextConfig;
