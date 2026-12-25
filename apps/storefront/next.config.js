const path = require("path")

const checkEnvVariables = require("./check-env-variables")

checkEnvVariables()

/**
 * Medusa Cloud-related environment variables
 */
const S3_HOSTNAME = process.env.MEDUSA_CLOUD_S3_HOSTNAME
const S3_PATHNAME = process.env.MEDUSA_CLOUD_S3_PATHNAME

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  webpack: (config) => {
    // On the server, atom-cart-line resolves to a build that loads its
    // dependencies with createRequire at runtime. The standalone output doesn't
    // include those, so checkout fails in Docker. Its default build has regular
    // imports, which end up in the bundle.
    config.resolve.alias["@xsite/atom-cart-line$"] = path.join(
      __dirname,
      "node_modules/@xsite/atom-cart-line/dist/index.js"
    )
    return config
  },
  images: {
    // Product photos are uploaded at full size, some of them several MB. A
    // resized copy is kept for a month; a new photo gets a new address.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      // The logo: the header package takes full addresses only.
      ...(process.env.NEXT_PUBLIC_BASE_URL
        ? [new URL("/logo.png", process.env.NEXT_PUBLIC_BASE_URL)]
        : []),
      // Photos stored by Medusa itself.
      ...(process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
        ? [new URL("/static/**", process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL)]
        : []),
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "https",
        hostname: "*.s3.*.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "*.s3.amazonaws.com",
      },
      ...(S3_HOSTNAME && S3_PATHNAME
        ? [
            {
              protocol: "https",
              hostname: S3_HOSTNAME,
              pathname: S3_PATHNAME,
            },
          ]
        : []),
    ],
  },
}

module.exports = nextConfig
