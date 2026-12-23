import assert from "node:assert/strict";

const origin = process.env.XYRIC_TEST_ORIGIN ?? "http://127.0.0.1:3100";
for (const path of ["/", "/shared-workspace"]) {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, 200, "Expected a successful response for " + path);
  assert.match(await response.text(), /XyricSphere/, "Expected the XyricSphere page for " + path);
  console.log(path + " returned HTTP " + response.status);
}
