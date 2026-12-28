import type { NextConfig } from "next";
const config: NextConfig = {
  // Only the Dockerfile needs the standalone server; "next start" does not support it.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined
};
export default config;
