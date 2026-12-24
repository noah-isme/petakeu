import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Rupiah } from "../ui/Rupiah";

import { AnalyticsSection } from "./AnalyticsSection";
import { PublicAnalyticsNotice } from "./AnalyticsState";
import { ChartDataTable, ChartViewToggle } from "./ChartDataTable";
import { formatAmount, formatPercent } from "./analytics-utils";

import type { AnalyticsTargetActualPoint } from "../../types/analytics";

interface TargetVarianceChartProps {
  data: AnalyticsTargetActualPoint[];
  publicMode?: boolean;
}

export function TargetVarianceChart({ data, publicMode = false }: TargetVarianceChartProps) {
  const chartData = data.slice(0, 12);
  const [showTable, setShowTable] = useState(false);
  const canToggle = data.length > 0 && !publicMode;
  const table = (
    <ChartDataTable
      caption="Data target, realisasi, pencapaian, dan varians per wilayah"
      rows={chartData}
      getRowKey={(row, index) => `${row.regionId ?? row.regionName}-${index}`}
      columns={[
        { key: "region", header: "Wilayah", render: (row) => row.regionName },
        { key: "actual", header: "Realisasi", numeric: true, render: (row) => <Rupiah value={row.actual} compact={false} publicMode={publicMode} /> },
        { key: "target", header: "Target", numeric: true, render: (row) => <Rupiah value={row.target} compact={false} publicMode={publicMode} /> },
        { key: "achievement", header: "Pencapaian", numeric: true, render: (row) => formatPercent(row.achievementPercentage) },
        { key: "variance", header: "Varians", numeric: true, render: (row) => formatPercent(row.variancePercentage, true) }
      ]}
    />
  );

  return (
    <AnalyticsSection
      action={canToggle ? <ChartViewToggle showTable={showTable} onChange={setShowTable} /> : undefined}
      title="Target versus aktual dan varians"
      description="Selisih realisasi terhadap target membantu menemukan wilayah yang melampaui atau tertinggal dari rencana."
      eyebrow="Target"
    >
      {data.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-sm text-slate-500">
          Data target dan realisasi belum tersedia.
        </div>
      ) : publicMode ? (
        <div className="space-y-4">
          <PublicAnalyticsNotice />
          {table}
        </div>
      ) : showTable ? (
        table
      ) : (
        <div className="h-80 w-full" role="img" aria-label="Grafik perbandingan target dan realisasi wilayah">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 12, left: 12, bottom: 4 }} barGap={4}>
              <CartesianGrid stroke="var(--color-chart-grid)" strokeDasharray="4 4" horizontal={false} />
              <XAxis type="number" tickFormatter={(value) => formatAmount(Number(value))} tickLine={false} axisLine={false} tick={{ fill: "var(--color-chart-axis)", fontSize: 11 }} />
              <YAxis type="category" dataKey="regionName" width={112} tickLine={false} axisLine={false} tick={{ fill: "var(--color-chart-axis-strong)", fontSize: 11 }} />
              <Tooltip
                formatter={(value, name) => [formatAmount(Number(value)), name === "actual" ? "Realisasi" : "Target"]}
                contentStyle={{ borderRadius: 14, borderColor: "var(--color-chart-tooltip-border)", fontSize: 12 }}
              />
              <Bar dataKey="target" name="target" fill="var(--color-chart-target)" radius={[0, 4, 4, 0]}>
                {chartData.map((item, index) => <Cell key={`target-${item.regionId ?? item.regionName}-${index}`} fill="var(--color-chart-target-soft)" />)}
              </Bar>
              <Bar dataKey="actual" name="actual" fill="var(--color-chart-actual)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </AnalyticsSection>
  );
}
