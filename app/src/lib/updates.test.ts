import { describe, expect, it } from "vitest";
import { isNewer, newestRelease } from "./updates";

describe("new version notice", () => {
  it("compares versions as numbers", () => {
    expect(isNewer("0.10.0", "0.9.1")).toBe(true);
    expect(isNewer("v0.5.0", "0.4.9")).toBe(true);
    expect(isNewer("1.0.0", "0.99.99")).toBe(true);
    expect(isNewer("0.4.0", "0.4.0")).toBe(false);
    expect(isNewer("0.3.9", "0.4.0")).toBe(false);
    expect(isNewer("", "0.4.0")).toBe(false);
    expect(isNewer("0.5.0-beta", "0.4.0")).toBe(false);
  });

  it("follows this edition's releases, not the normal app's, drafts or test versions", () => {
    const list = [
      { tag_name: "v0.9.0" },
      { tag_name: "se-ninajirachi-v0.8.0", draft: true },
      { tag_name: "se-ninajirachi-v0.7.0", prerelease: true },
      { tag_name: "se-ninajirachi-v0.4.1" },
      { tag_name: "se-ninajirachi-v0.5.0", draft: false, prerelease: false },
      null,
      { tag_name: 3 },
    ];
    expect(newestRelease(list)).toBe("0.5.0");
    expect(newestRelease([])).toBeNull();
    expect(newestRelease({ message: "rate limited" })).toBeNull();
  });
});
