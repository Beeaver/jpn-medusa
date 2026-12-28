import { loadEnv, defineConfig } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

const REDIS_URL = process.env.REDIS_URL;
const S3_BUCKET = process.env.S3_BUCKET;

// Redis-backed infrastructure modules. Without REDIS_URL (local dev) Medusa
// falls back to its in-memory defaults.
const redisModules = REDIS_URL
  ? [
      {
        resolve: "@medusajs/medusa/caching",
        options: {
          providers: [
            {
              resolve: "@medusajs/caching-redis",
              id: "caching-redis",
              is_default: true,
              options: { redisUrl: REDIS_URL },
            },
          ],
        },
      },
      {
        resolve: "@medusajs/medusa/event-bus-redis",
        options: { redisUrl: REDIS_URL },
      },
      {
        resolve: "@medusajs/medusa/workflow-engine-redis",
        options: { redis: { redisUrl: REDIS_URL } },
      },
      {
        resolve: "@medusajs/medusa/locking",
        options: {
          providers: [
            {
              resolve: "@medusajs/medusa/locking-redis",
              id: "locking-redis",
              is_default: true,
              options: { redisUrl: REDIS_URL },
            },
          ],
        },
      },
    ]
  : [];

// Product images go to S3 when configured, local disk otherwise.
const fileModule = {
  resolve: "@medusajs/medusa/file",
  options: {
    providers: S3_BUCKET
      ? [
          {
            resolve: "@medusajs/medusa/file-s3",
            id: "s3",
            options: {
              file_url: process.env.S3_FILE_URL,
              access_key_id: process.env.S3_ACCESS_KEY_ID,
              secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
              region: process.env.S3_REGION,
              bucket: S3_BUCKET,
              endpoint: process.env.S3_ENDPOINT || undefined,
              prefix: process.env.S3_PREFIX || "medusa/",
            },
          },
        ]
      : [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
            options: {
              backend_url: `${process.env.MEDUSA_BACKEND_URL || "http://localhost:9000"}/static`,
            },
          },
        ],
  },
};

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    // Medusa turns on SSL for Postgres when NODE_ENV is production. The
    // database here is a container on the same private network without TLS,
    // so SSL stays off unless DATABASE_SSL=true.
    databaseDriverOptions:
      process.env.DATABASE_SSL === "true"
        ? { connection: { ssl: { rejectUnauthorized: false } } }
        : { connection: { ssl: false } },
    redisUrl: REDIS_URL,
    workerMode:
      (process.env.MEDUSA_WORKER_MODE as
        | "shared"
        | "worker"
        | "server"
        | undefined) || "shared",
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
    cookieOptions: {
      secure:
        process.env.COOKIE_SECURE !== undefined
          ? process.env.COOKIE_SECURE === "true"
          : process.env.NODE_ENV === "production",
    },
  },
  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true" || false,
    backendUrl: process.env.MEDUSA_BACKEND_URL,
  },
  modules: [
    { resolve: "@medusajs/medusa/translation" },
    ...redisModules,
    fileModule,
    { resolve: "./src/modules/staff-access" },
    { resolve: "./src/modules/team-orders" },
    { resolve: "./src/modules/jersey-options" },
    { resolve: "./src/modules/email-sign-in" },
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          // Medusa's default, for the notifications inside the admin.
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: { channels: ["feed"] },
          },
          {
            resolve: "./src/modules/smtp-notification",
            id: "smtp",
            options: {
              channels: ["email"],
              host: process.env.SMTP_HOST,
              port: process.env.SMTP_PORT,
              user: process.env.SMTP_USER,
              password: process.env.SMTP_PASSWORD,
              from: process.env.SMTP_FROM,
            },
          },
        ],
      },
    },
    {
      // Email and password sign-in that also accepts passwords from Saleor.
      resolve: "@medusajs/medusa/auth",
      options: {
        providers: [
          { resolve: "./src/modules/emailpass-legacy", id: "emailpass" },
        ],
      },
    },
    // Temporary: Saleor import page (see README, "Saleor migration").
    { resolve: "./src/modules/saleor-migration" },
    // Stays: what Saleor knew and Medusa has no place for.
    { resolve: "./src/modules/saleor-archive" },
    // Every payment started on eSewa, for the provider below.
    { resolve: "./src/modules/esewa-payments" },
    {
      resolve: "@medusajs/medusa/payment",
      dependencies: ["esewaPayments"],
      options: {
        providers: [
          {
            resolve: "./src/modules/esewa",
            id: "esewa",
            options: {
              productCode: process.env.ESEWA_PRODUCT_CODE,
              secretKey: process.env.ESEWA_SECRET_KEY,
              environment: process.env.ESEWA_ENVIRONMENT || "test",
              storefrontUrl: process.env.STOREFRONT_URL,
              formUrl: process.env.ESEWA_FORM_URL,
              statusUrl: process.env.ESEWA_STATUS_URL,
            },
          },
          // Stays: names how orders imported from Saleor were paid.
          { resolve: "./src/modules/saleor-payments", id: "saleor" },
          // How in-store sales were paid: recorded by staff, contacts nobody.
          { resolve: "./src/modules/shop-payments", id: "shop" },
        ],
      },
    },
  ],
  featureFlags: {
    translation: true,
  },
});
