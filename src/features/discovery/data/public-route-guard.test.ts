import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import guard from "../../../../netlify/edge-functions/public-route-guard.js";

const config = readFileSync("netlify.toml", "utf8");
const pattern = new RegExp(config.match(/function = "public-route-guard"\s*pattern = "([^"]+)"/)![1]);
const check = (path: string, method = "GET") => guard(new Request("https://spoonie.kr" + path, { method }));

describe("narrow malformed public route edge boundary", () => {
  it("terminates observed encoded backslash paths before a database or server handler can run", async () => {
    for (const path of ["/topics/유자차%5C", "/topics/김치%255c", "/recipes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa%5C", "/posts/x%255C/"]) {
      expect(pattern.test(new URL("https://spoonie.kr" + path).pathname)).toBe(true);
      const result = check(path);
      expect(result?.status).toBe(404);
      expect(result?.headers.get("x-robots-tag")).toBe("noindex");
      expect(await result?.text()).toContain("Spoonie 홈으로");
    }
    expect(await check("/topics/a%5C", "HEAD")?.text()).toBe("");
  });
  it("does not match valid URLs, unrelated query strings, edits, or APIs", () => {
    for (const path of ["/topics/김치", "/topics/여름%20과일?tab=post&page=2", "/topics/김치?q=%5C", "/recipes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "/recipes/a%5C/edit", "/api/revalidate", "/profile/a%5C", "/topics/%23김치"]) {
      expect(pattern.test(new URL("https://spoonie.kr" + path).pathname)).toBe(false);
      expect(check(path)).toBeUndefined();
    }
    expect(check("/topics/a%5C", "POST")).toBeUndefined();
  });
});
