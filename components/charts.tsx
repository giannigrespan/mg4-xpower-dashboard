"use client";

import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Bar, Line } from "react-chartjs-2";
import type { MonthlyRow } from "@/lib/stats";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler);

const tick = "#8b949e";
const grid = "#30363d";

function axis() {
  return {
    ticks: { color: tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
    grid: { color: grid },
  };
}

export function DashboardCharts({ rows }: { rows: MonthlyRow[] }) {
  if (!rows.length) return null;
  const labels = rows.map((row) => row.shortLabel);
  const avg = average(rows.map((row) => row.kwh100));
  const withTemp = rows.filter((row) => row.temp !== null).length >= 2;
  return (
    <div className="charts stack">
      <ChartCard title="kWh / mese">
        <Line data={line(labels, rows.map((row) => row.kwh), "#58a6ff")} options={baseOptions()} />
      </ChartCard>
      <ChartCard title="Km percorsi / mese">
        <Line data={line(labels, rows.map((row) => row.km), "#3fb950")} options={baseOptions()} />
      </ChartCard>
      <ChartCard title="Efficienza (kWh/100 km)">
        <Line data={line(labels, rows.map((row) => row.kwh100 ?? 0), "#d29922")} options={baseOptions()} />
      </ChartCard>
      <ChartCard title="Euro / km">
        <Line data={line(labels, rows.map((row) => row.euroPerKm ?? 0), "#f85149")} options={baseOptions()} />
      </ChartCard>
      <ChartCard title="Efficienza mensile e media">
        <Bar
          data={{
            labels,
            datasets: [
              {
                label: "kWh/100 km",
                data: rows.map((row) => row.kwh100 ?? 0),
                backgroundColor: rows.map((row) => ((row.kwh100 ?? 0) <= avg ? "#3fb950" : "#d29922")),
              },
              {
                type: "line",
                label: "Media",
                data: rows.map(() => Number(avg.toFixed(1))),
                borderColor: "#f85149",
                borderDash: [6, 4],
                pointRadius: 0,
                borderWidth: 2,
              },
            ],
          } as React.ComponentProps<typeof Bar>["data"]}
          options={baseOptions()}
        />
      </ChartCard>
      {withTemp ? (
        <ChartCard title="Efficienza e temperatura media">
          <Line
            data={{
              labels,
              datasets: [
                {
                  label: "kWh/100 km",
                  data: rows.map((row) => row.kwh100 ?? 0),
                  borderColor: "#d29922",
                  backgroundColor: "#d2992233",
                  yAxisID: "y",
                  tension: 0.3,
                },
                {
                  label: "Temperatura °C",
                  data: rows.map((row) => row.temp),
                  borderColor: "#58a6ff",
                  backgroundColor: "#58a6ff33",
                  yAxisID: "y1",
                  tension: 0.3,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
              plugins: { legend: { labels: { color: tick } } },
              scales: {
                x: axis(),
                y: { ...axis(), position: "left" },
                y1: { ...axis(), position: "right", grid: { drawOnChartArea: false } },
              },
            }}
          />
        </ChartCard>
      ) : null}
    </div>
  );
}

export function ChargeCharts({ rows }: { rows: MonthlyRow[] }) {
  if (!rows.length) return null;
  const labels = rows.map((row) => row.shortLabel);
  return (
    <div className="charts stack">
      <ChartCard title="Spesa ricariche / mese">
        <Bar data={{ labels, datasets: [{ label: "Euro", data: rows.map((row) => row.cost), backgroundColor: "#58a6ff" }] }} options={baseOptions()} />
      </ChartCard>
      <ChartCard title="km / kWh">
        <Line data={line(labels, rows.map((row) => row.kmPerKwh ?? 0), "#3fb950")} options={baseOptions()} />
      </ChartCard>
    </div>
  );
}

export function DailyConsumptionChart({
  labels,
  consumption,
  temps,
}: {
  labels: string[];
  consumption: Array<number | null>;
  temps: Array<number | null>;
}) {
  if (!labels.length || consumption.every((value) => value === null) || temps.every((value) => value === null)) return null;
  return (
    <ChartCard title="Consumo e temperatura del giorno">
      <Line
        data={{
          labels,
          datasets: [
            {
              label: "kWh/100 km",
              data: consumption,
              borderColor: "#d29922",
              backgroundColor: "#d2992233",
              yAxisID: "y",
              tension: 0.25,
              spanGaps: true,
              pointRadius: 3,
              pointBackgroundColor: "#d29922",
            },
            {
              label: "Temperatura °C",
              data: temps,
              borderColor: "#58a6ff",
              backgroundColor: "#58a6ff33",
              yAxisID: "y1",
              tension: 0.25,
              spanGaps: true,
              pointRadius: 3,
              pointBackgroundColor: "#58a6ff",
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: { legend: { labels: { color: tick } } },
          scales: {
            x: axis(),
            y: { ...axis(), position: "left" },
            y1: { ...axis(), position: "right", grid: { drawOnChartArea: false } },
          },
        }}
      />
    </ChartCard>
  );
}

export function BucketChart({ title, labels, values }: { title: string; labels: string[]; values: Array<number | null> }) {
  if (!labels.length || values.every((value) => value === null)) return null;
  return (
    <ChartCard title={title}>
      <Bar
        data={{
          labels,
          datasets: [{ label: "kWh/100 km", data: values.map((value) => value ?? 0), backgroundColor: "#58a6ff" }],
        }}
        options={baseOptions()}
      />
    </ChartCard>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card chart-card">
      <h3>{title}</h3>
      <div className="chart-wrap">{children}</div>
    </section>
  );
}

function line(labels: string[], data: number[], color: string) {
  return {
    labels,
    datasets: [
      {
        label: "",
        data,
        borderColor: color,
        backgroundColor: `${color}33`,
        tension: 0.3,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: color,
      },
    ],
  };
}

function baseOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: axis(), y: axis() },
  };
}

function average(values: Array<number | null>): number {
  const nums = values.filter((value): value is number => value !== null && value > 0);
  if (!nums.length) return 0;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}
