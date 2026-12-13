// pd3-sync endpoint. One POST per request: the body is the device's snapshot (or a delta of it).
// The function merges it with the stored file for that sync code, saves it, and returns the whole merged snapshot.
// CORS is set on the function URL itself, so this handler adds no CORS headers.
// The AWS SDK is loaded on first use, so this file imports in plain Node (tests use createHandler with a memory storage).
import { merge } from "./merge.mjs";

const MAX_BODY = 1000000;
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{16}$/;

function reply(status, body) {
  return { statusCode: status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

// Storage on S3: get(key) -> {text, etag} | null; put(key, text, {ifMatch} | {ifNoneMatch: "*"}), a failed condition throws status 412.
export function s3Storage(bucket) {
  let sdk = null;
  let client = null;
  async function load() {
    if (!sdk) {
      sdk = await import("@aws-sdk/client-s3");
      client = new sdk.S3Client({});
    }
  }
  return {
    async get(key) {
      await load();
      try {
        const res = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }));
        return { text: await res.Body.transformToString(), etag: res.ETag };
      } catch (e) {
        if (e.name === "NoSuchKey") return null;
        throw e;
      }
    },
    async put(key, text, cond) {
      await load();
      try {
        await client.send(new sdk.PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: "application/json",
          Body: text,
          ...(cond.ifMatch ? { IfMatch: cond.ifMatch } : { IfNoneMatch: "*" })
        }));
      } catch (e) {
        const status = e.$metadata?.httpStatusCode;
        if (status === 412 || status === 409) throw Object.assign(new Error("Precondition failed"), { status: 412 });
        throw e;
      }
    }
  };
}

export function createHandler(storage) {
  return async function handler(event) {
    try {
      if (event.requestContext?.http?.method !== "POST") return reply(405, { error: "Use POST" });

      const params = event.queryStringParameters || {};
      const code = String(params.code || "").toUpperCase().replace(/-/g, "");
      if (!CODE_RE.test(code)) return reply(400, { error: "Bad code" });

      let raw = event.body || "";
      if (event.isBase64Encoded) raw = Buffer.from(raw, "base64").toString("utf8");
      if (raw.length > MAX_BODY) return reply(413, { error: "Too large" });
      let incoming;
      try {
        incoming = JSON.parse(raw);
      } catch (e) {
        return reply(400, { error: "Bad JSON" });
      }

      const key = `progress/${code}.json`;
      // Up to 3 tries: another device writing at the same time makes the conditional put fail, so re-read and merge again.
      for (let attempt = 1; attempt <= 3; attempt++) {
        const stored = await storage.get(key);
        if (!stored && params.join === "1") return reply(404, { error: "Unknown code" });

        let data = null;
        if (stored) {
          try {
            data = JSON.parse(stored.text);
          } catch (e) {
            data = null; // a broken file is replaced by the next valid write
          }
        }
        const merged = merge(data, incoming);
        try {
          await storage.put(key, JSON.stringify(merged), stored ? { ifMatch: stored.etag } : { ifNoneMatch: "*" });
          return reply(200, merged);
        } catch (e) {
          if (e.status !== 412) throw e;
        }
      }
      return reply(409, { error: "Busy, try again" });
    } catch (e) {
      console.error(e);
      return reply(500, { error: "Server error" });
    }
  };
}

export const handler = createHandler(s3Storage(process.env.BUCKET));
