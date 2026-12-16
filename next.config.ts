import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // Legacy "Generate" links (?generate=1) now point at the dedicated Recipe Generation page.
    return [
      {
        source: "/recipes",
        has: [{ type: "query", key: "generate", value: "1" }],
        destination: "/generate",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
