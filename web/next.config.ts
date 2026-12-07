import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    "pg",
    "@prisma/orm-postgres",
    "@prisma/orm-extension-supabase",
  ],
};

export default nextConfig;
