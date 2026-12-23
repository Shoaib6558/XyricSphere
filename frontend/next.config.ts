import type { NextConfig } from "next";

const origin = new URL(process.env.XYRIC_API_ORIGIN ?? "http://127.0.0.1:4100").origin;

const config: NextConfig = {
  async rewrites() {
    return [{ source: "/api/v1/live/:path*", destination: origin + "/api/v1/live/:path*" }];
  },
};

export default config;
