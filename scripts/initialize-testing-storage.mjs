// The startup script sends this module to Node on stdin in the API container’s /workspace directory.
import { CreateBucketCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { mediaClient } from "./backend/dist/live-media.js";

const storage = mediaClient(process.env);
if (storage?.bucket !== "xyric-testing-evidence" || process.env.XYRIC_S3_ENDPOINT !== "http://127.0.0.1:9000") {
  throw new Error("The testing initializer requires the private local test store.");
}

async function ensureBucket() {
  const params = { Bucket: storage.bucket };
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      await storage.client.send(new HeadBucketCommand(params), { abortSignal: AbortSignal.timeout(2000) });
      return;
    } catch (error) {
      if (error.$metadata?.httpStatusCode === 404) {
        await storage.client.send(new CreateBucketCommand(params), { abortSignal: AbortSignal.timeout(4000) });
        return;
      }
      if (error.$metadata?.httpStatusCode === 403 || attempt === 14) throw new Error("The testing object store is unavailable.");
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}

try {
  await ensureBucket();
  console.log("Private testing attachment storage is ready.");
} finally {
  storage.client.destroy();
}
