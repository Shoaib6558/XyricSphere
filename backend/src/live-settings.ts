export function liveSettings(environment: NodeJS.ProcessEnv) {
  const redisUrl = environment.XYRIC_REDIS_URL;
  const secret = environment.XYRIC_SESSION_SECRET;
  const configuredOrigin = environment.XYRIC_WEB_ORIGIN;
  if (!redisUrl && !secret && !configuredOrigin) return undefined;

  if (!redisUrl || !secret || Buffer.byteLength(secret) < 32 || !configuredOrigin || !environment.DATABASE_URL) {
    throw new Error("Set DATABASE_URL, XYRIC_REDIS_URL, XYRIC_SESSION_SECRET, and XYRIC_WEB_ORIGIN to enable the shared workspace.");
  }
  const origin = new URL(configuredOrigin);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (origin.origin !== configuredOrigin || (origin.protocol !== "https:" && !(local && origin.protocol === "http:"))) {
    throw new Error("Set XYRIC_WEB_ORIGIN to a canonical HTTPS origin or a loopback HTTP origin.");
  }

  return { redisUrl, secret, origin: origin.origin, secure: origin.protocol === "https:" };
}
