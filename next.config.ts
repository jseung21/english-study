import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 암호화된 교재 설명 이미지를 서버리스 함수에 포함
  outputFileTracingIncludes: {
    "/api/lesson-image": ["./private-assets/lessons/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
