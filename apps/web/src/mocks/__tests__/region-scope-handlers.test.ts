import { describe, expect, it } from "vitest";
import { getResponse } from "msw";

import { handlers } from "../handlers";

const ORIGIN = window.location.origin;

function token(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(claims)}.`;
}

const adminAuth = { Authorization: `Bearer ${token({ sub: "admin-e2e", role: "admin" })}` };
const scopedAuth = { Authorization: `Bearer ${token({ sub: "operator-jatim", role: "operator" })}` };

async function call(path: string, init?: RequestInit) {
  const response = await getResponse(handlers, new Request(`${ORIGIN}${path}`, init));
  if (!response) throw new Error(`No MSW handler for ${path}`);
  return response;
}

describe("MSW region-scope handlers", () => {
  it.each(["/api/me", "/api/v1/me"])("%s returns the seeded scope of a scoped operator", async (path) => {
    const response = await call(path, { headers: scopedAuth });
    const body = (await response.json()) as { data: { sub: string; scope: { unrestricted: boolean; regionIds: string[]; regions: Array<{ name: string }> } } };
    expect(body.data.sub).toBe("operator-jatim");
    expect(body.data.scope.unrestricted).toBe(false);
    expect(body.data.scope.regionIds).toEqual(expect.arrayContaining(["prov-35", "city-surabaya"]));
    expect(body.data.scope.regions.map((region) => region.name)).toEqual(["Jawa Timur"]);
  });

  it("admin endpoints are admin-only", async () => {
    expect((await call("/api/admin/region-scopes", { headers: scopedAuth })).status).toBe(403);
    expect(
      (await call("/api/admin/region-scopes/operator-demo", { method: "PUT", headers: scopedAuth, body: JSON.stringify({ regionIds: [] }) })).status
    ).toBe(403);
  });

  it("PUT flips a user from unscoped to scoped in the list", async () => {
    const before = (await (await call("/api/admin/region-scopes", { headers: adminAuth })).json()) as {
      data: Array<{ userSub: string; scoped: boolean }>;
    };
    expect(before.data.find((user) => user.userSub === "operator-demo")?.scoped).toBe(false);

    const put = await call("/api/v1/admin/region-scopes/operator-demo", {
      method: "PUT",
      headers: { ...adminAuth, "Content-Type": "application/json" },
      body: JSON.stringify({ regionIds: ["prov-32"] })
    });
    expect(put.status).toBe(200);

    const after = (await (await call("/api/admin/region-scopes", { headers: adminAuth })).json()) as {
      data: Array<{ userSub: string; scoped: boolean; regions: Array<{ name: string }> }>;
    };
    expect(after.data.find((user) => user.userSub === "operator-demo")).toMatchObject({ scoped: true, regions: [{ name: "Jawa Barat" }] });
  });
});
