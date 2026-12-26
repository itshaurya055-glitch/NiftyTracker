import { useEffect, useRef } from "react"
import { Chart, registerables, type ChartConfiguration, type ScriptableContext } from "chart.js"

Chart.register(...registerables)

const accent = "#b45fd6"
export const voteColors = ["#a65ac5", "#cbb6d5", "#65457e"]
export type Point = { x: number; y: number }

export function ChartPanel({
  mode,
  values,
  labels,
  points,
  dark,
}: {
  mode: "line" | "scatter" | "doughnut"
  values?: number[]
  labels?: string[]
  points?: Point[]
  dark: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const context = canvas.current?.getContext("2d")
    if (!context) return
    const labelColor = dark ? "#c2c2bd" : "#62625c"
    const gridColor = dark ? "#ffffff14" : "#14141417"
    const font = { family: "IBM Plex Mono, monospace", size: 11 }
    const animation = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? (false as const)
      : { duration: 350 }

    let config: ChartConfiguration
    if (mode === "doughnut") {
      config = {
        type: "doughnut",
        data: {
          labels: ["Buy", "Hold", "Sell"],
          datasets: [
            {
              data: values ?? [0, 0, 0],
              backgroundColor: voteColors,
              borderWidth: 0,
              spacing: 4,
              borderRadius: 4,
            },
          ],
        },
        options: {
          animation,
          responsive: true,
          maintainAspectRatio: false,
          cutout: "75%",
          plugins: { legend: { display: false } },
        },
      } as ChartConfiguration
    } else if (mode === "scatter") {
      config = {
        type: "scatter",
        data: {
          datasets: [
            {
              label: "Snapshot",
              data: points ?? [],
              pointRadius: 5,
              pointHoverRadius: 7,
              backgroundColor: "#b45fd6b8",
              borderColor: accent,
            },
          ],
        },
        options: {
          animation,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: {
              title: { display: true, text: "Herd Score %", color: labelColor, font },
              grid: { color: gridColor },
              ticks: { color: labelColor, font },
            },
            y: {
              title: { display: true, text: "Forward NIFTY 50 return %", color: labelColor, font },
              grid: { color: gridColor },
              ticks: { color: labelColor, font },
            },
          },
        },
      } as ChartConfiguration
    } else {
      config = {
        type: "line",
        data: {
          labels: labels ?? [],
          datasets: [
            {
              label: "Herd Score",
              data: values ?? [],
              borderColor: accent,
              borderWidth: 2.5,
              tension: 0.4,
              fill: true,
              pointRadius: 0,
              pointHoverRadius: 5,
              backgroundColor: ({ chart }: ScriptableContext<"line">) => {
                const area = chart.chartArea
                if (!area) return "#b45fd61a"
                const gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom)
                gradient.addColorStop(0, "#b45fd63b")
                gradient.addColorStop(1, "#b45fd603")
                return gradient
              },
            },
          ],
        },
        options: {
          animation,
          maintainAspectRatio: false,
          interaction: { intersect: false, mode: "index" },
          plugins: { legend: { display: false } },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: labelColor, font, maxTicksLimit: 6, maxRotation: 0 },
            },
            y: {
              min: 0,
              max: 100,
              border: { display: false },
              grid: { color: gridColor },
              ticks: { color: labelColor, font, stepSize: 25, callback: (v) => `${v}%` },
            },
          },
        },
      } as ChartConfiguration
    }

    const chart = new Chart(context, config)
    return () => chart.destroy()
  }, [mode, values, labels, points, dark])

  const description =
    mode === "scatter"
      ? `Scatter plot of ${points?.length ?? 0} snapshot pairs`
      : mode === "line"
        ? `Herd Score trend across ${values?.length ?? 0} snapshots`
        : `Agent direction: ${values?.[0] ?? 0} buy, ${values?.[1] ?? 0} hold, ${values?.[2] ?? 0} sell`

  return <canvas ref={canvas} role="img" aria-label={description} />
}
