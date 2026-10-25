import { describe, expect, it } from "vitest";

import { APP_ROUTES, canAccessRoute, getRouteByPath } from "../routes";

describe("application route registry", () => {
  it("exposes the stable page URLs", () => {
    expect(APP_ROUTES.map((route) => route.path)).toEqual([
      "/map",
      "/analytics",
      "/reports",
      "/uploads",
      "/about",
      "/admin/audit",
      "/admin/report-builder",
      "/admin/approvals",
      "/admin/targets",
      "/admin/region-scopes"
    ]);
  });

  it("enforces the role hierarchy for known identities", () => {
    const analytics = getRouteByPath("/analytics");
    const uploads = getRouteByPath("/uploads");
    const audit = getRouteByPath("/admin/audit");

    expect(analytics && canAccessRoute("public", analytics)).toBe(false);
    expect(analytics && canAccessRoute("viewer", analytics)).toBe(true);
    expect(uploads && canAccessRoute("viewer", uploads)).toBe(false);
    expect(uploads && canAccessRoute("operator", uploads)).toBe(true);
    expect(audit && canAccessRoute("operator", audit)).toBe(false);
    expect(audit && canAccessRoute("admin", audit)).toBe(true);
  });

  it("keeps the region-scopes admin page admin-only in the tools section", () => {
    const scopes = getRouteByPath("/admin/region-scopes");
    expect(scopes?.section).toBe("tools");
    expect(scopes && canAccessRoute("operator", scopes)).toBe(false);
    expect(scopes && canAccessRoute(null, scopes)).toBe(false);
    expect(scopes && canAccessRoute("admin", scopes)).toBe(true);
  });

  it("keeps the targets admin page admin-only", () => {
    const targets = getRouteByPath("/admin/targets");
    expect(targets?.section).toBe("tools");
    expect(targets && canAccessRoute("operator", targets)).toBe(false);
    expect(targets && canAccessRoute(null, targets)).toBe(false);
    expect(targets && canAccessRoute("admin", targets)).toBe(true);
  });

  it("keeps the approval queue admin-only", () => {
    const approvals = getRouteByPath("/admin/approvals");
    expect(approvals?.label).toBe("Persetujuan");
    expect(approvals && canAccessRoute("viewer", approvals)).toBe(false);
    expect(approvals && canAccessRoute("operator", approvals)).toBe(false);
    expect(approvals && canAccessRoute(null, approvals)).toBe(false);
    expect(approvals && canAccessRoute("admin", approvals)).toBe(true);
  });

  it("never treats an anonymous identity as an admin", () => {
    const audit = getRouteByPath("/admin/audit");
    expect(audit && canAccessRoute(null, audit)).toBe(false);
  });
});
