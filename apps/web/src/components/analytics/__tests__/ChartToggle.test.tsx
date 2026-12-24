import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MonthlyTrendChart } from "../MonthlyTrendChart";
import { TargetVarianceChart } from "../TargetVarianceChart";

import type { AnalyticsTargetActualPoint } from "../../../types/analytics";

const REGIONS: AnalyticsTargetActualPoint[] = [
  { regionId: "r1", regionName: "Kota A", provinceName: null, actual: 120, target: 100, achievementPercentage: 120, variancePercentage: 20, yoyPercentage: null, rank: 1 }
];

function expectAccessibleTable(caption: RegExp) {
  const table = screen.getByRole("table", { name: caption });
  expect(table.querySelector("caption")).not.toBeNull();
  expect(within(table).getAllByRole("columnheader").length).toBeGreaterThan(1);
  expect(within(table).getAllByRole("rowheader").length).toBeGreaterThan(0);
  return table;
}

describe("chart table toggle", () => {
  it("MonthlyTrendChart switches to a captioned table and back", () => {
    render(<MonthlyTrendChart data={[{ period: "2025-08", actual: 1_000_000, target: 2_000_000 }]} />);
    const showTable = screen.getByRole("button", { name: "Tampilkan tabel" });
    const showChart = screen.getByRole("button", { name: "Grafik" });
    expect(showTable).toHaveAttribute("aria-pressed", "false");
    expect(showChart).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(showTable);
    expect(showTable).toHaveAttribute("aria-pressed", "true");
    expectAccessibleTable(/tren realisasi/i);

    fireEvent.click(showChart);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("TargetVarianceChart switches to a captioned table and back", () => {
    render(<TargetVarianceChart data={REGIONS} />);
    fireEvent.click(screen.getByRole("button", { name: "Tampilkan tabel" }));
    const table = expectAccessibleTable(/target, realisasi/i);
    expect(within(table).getByText("Kota A")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Grafik" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("TargetVarianceChart public mode renders the table with Data terbatas and no toggle", () => {
    render(<TargetVarianceChart data={REGIONS} publicMode />);
    const table = expectAccessibleTable(/target, realisasi/i);
    expect(within(table).getAllByText("Data terbatas").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Tampilkan tabel" })).not.toBeInTheDocument();
  });
});
