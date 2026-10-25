import { describe, expect, it, vi } from "vitest";

import { AppError } from "./app-error";
import { errorHandler } from "./error-handler";

function run(err: unknown) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  errorHandler(err, {} as never, res as never, vi.fn());
  return res;
}

function dbError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

describe("errorHandler", () => {
  it("maps the period-lock trigger's check_violation to 409 in Bahasa Indonesia", () => {
    const res = run(dbError("23514", "Fiscal period 2026-07 is locked"));
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: "Periode 2026-07 telah dikunci oleh admin.",
      details: { lockedPeriods: ["2026-07"] },
    });
  });

  it("keeps other check violations as 500", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = run(dbError("23514", 'new row for relation "payments" violates check constraint "amount_positive"'));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Terjadi kesalahan pada server" });
    spy.mockRestore();
  });

  it("does not map the lock text under a different SQLSTATE", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = run(dbError("P0001", "Fiscal period 2026-07 is locked"));
    expect(res.status).toHaveBeenCalledWith(500);
    spy.mockRestore();
  });

  it("still maps AppError unchanged", () => {
    const res = run(new AppError("Tidak ditemukan", 404, { id: "x" }));
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "Tidak ditemukan", details: { id: "x" } });
  });
});
