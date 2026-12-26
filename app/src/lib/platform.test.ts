import { describe, expect, it } from "vitest";
import { isMacUA } from "./platform";

describe("isMacUA", () => {
  it("tells the Mac webview from the Windows one", () => {
    expect(isMacUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)")).toBe(true);
    expect(isMacUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0")).toBe(false);
  });
});
