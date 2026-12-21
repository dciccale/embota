import { expect, test } from "bun:test";
import { websiteHome } from "./auth-navigation";

test("the Studio account menu returns to the localized website outside /app", () => {
  for (const base of ["", "/", "https://example.com", "https://example.com/"]) {
    const root = base.replace(/\/$/, "");
    expect(websiteHome("en", base)).toBe(root + "/");
    expect(websiteHome("es", base)).toBe(root + "/es");
  }
});
