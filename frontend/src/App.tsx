import * as React from "react"
import {
  PALETTES,
  SOL_CSS,
  NT_EXTRA_CSS,
  Orb,
  Horizon,
  Arrow,
  Check,
  Mark,
  Cursor,
  Head,
  useReducedMotion,
  useTheme,
  useReveal,
  useOnScreen,
  useTween,
  useDialog,
  useIsoLayoutEffect,
  ringArcs,
  arcPath,
  twoTone,
  isEmail,
  nextIndex,
} from "./components/ui/stipple-orb-core"

type Direction = "BUY" | "HOLD" | "SELL"
type PersonaKey = "conservative" | "momentum" | "value" | "risk_averse"

type PersonaMeta = {
  key: PersonaKey
  label: string
  short: string
  defaultDir: Direction
  defaultConf: number
}

const CAMPS = [
  { key: "core", label: "Core Personas", short: "5 agents · Conservative → Contrarian", count: 5 },
  { key: "sector", label: "Sector Specialists", short: "8 agents · Banking, IT, Auto, Pharma…", count: 8 },
  { key: "horizon", label: "Time-Horizon", short: "3 agents · Intraday, Swing, Long-term", count: 3 },
]

const PERSONAS: PersonaMeta[] = [
  { key: "conservative", label: "Conservative", short: "Prefers HOLD; risk-first", defaultDir: "HOLD", defaultConf: 72 },
  { key: "momentum", label: "Momentum", short: "Reacts to catalysts", defaultDir: "BUY", defaultConf: 84 },
  { key: "value", label: "Value", short: "Long-term fundamentals", defaultDir: "HOLD", defaultConf: 66 },
  { key: "risk_averse", label: "Risk-averse", short: "Capital preservation", defaultDir: "SELL", defaultConf: 58 },
]

type LiveMetrics = {
  uniqueArticles: number
  totalSignals: number
  snapshots: number
  avgHerdScore: number
  periodStart: string
  periodEnd: string
  pearsonR: number
  pValue: number
  ciLower: number
  ciUpper: number
  nPairs: number
  sectors: { label: string; count: number; herdScore: number; risk: string }[]
  requestEmail: string
}

const FALLBACK_METRICS: LiveMetrics = {
  uniqueArticles: 47,
  totalSignals: 328,
  snapshots: 42,
  avgHerdScore: 55.8,
  periodStart: "2026-11-25 09:15",
  periodEnd: "2026-11-27 14:27",
  pearsonR: 0.2793,
  pValue: 0.1154,
  ciLower: -0.0708,
  ciUpper: 0.5681,
  nPairs: 33,
  sectors: [
    { label: "Banking", count: 154, herdScore: 54.0, risk: "LOW" },
    { label: "Tech / IT", count: 63, herdScore: 61.5, risk: "MEDIUM" },
    { label: "FMCG", count: 34, herdScore: 58.0, risk: "MEDIUM" },
    { label: "Energy", count: 19, herdScore: 52.0, risk: "LOW" },
    { label: "Pharma", count: 3, herdScore: 50.0, risk: "LOW" },
  ],
  requestEmail: "thisbug069@gmail.com",
}

function calcWeightedConsensus(votes: Record<PersonaKey, { dir: Direction; conf: number }>) {
  const totals: Record<Direction, number> = { BUY: 0, HOLD: 0, SELL: 0 }
  let sum = 0
  for (const p of PERSONAS) {
    const v = votes[p.key]
    totals[v.dir] += v.conf
    sum += v.conf
  }
  if (sum <= 0) return { score: 0, leader: "HOLD" as Direction, totals, tier: "LOW" as const }
  let leader: Direction = "HOLD"
  let maxVal = -1
  ;(["BUY", "HOLD", "SELL"] as Direction[]).forEach((d) => {
    if (totals[d] > maxVal) {
      maxVal = totals[d]
      leader = d
    }
  })
  const score = Math.round((maxVal / sum) * 1000) / 10
  const tier = score >= 85 ? "CRITICAL" : score >= 70 ? "HIGH" : score >= 55 ? "MEDIUM" : "LOW"
  return { score, leader, totals, tier }
}

function ThesisSection({
  metrics,
  reduced,
  onStartDemo,
}: {
  metrics: LiveMetrics
  reduced: boolean
  onStartDemo: () => void
}) {
  const ref = React.useRef<HTMLDivElement | null>(null)
  const on = useOnScreen(ref)
  const [hot, setHot] = React.useState(-1)
  const [activePersona, setActivePersona] = React.useState(0)

  React.useEffect(() => {
    if (!on || reduced) return
    const id = window.setInterval(() => setActivePersona((i) => (i + 1) % CAMPS.length), 2600)
    return () => window.clearInterval(id)
  }, [on, reduced])

  const sectors = metrics.sectors.slice(0, 5)
  const shownPct = hot >= 0 ? sectors[hot].herdScore : metrics.avgHerdScore
  const shownVal = useTween(shownPct, reduced)
  const arcs = ringArcs(
    sectors.map((s) => Math.max(s.count, 1)),
    0.06,
    -Math.PI * 0.42,
    Math.PI * 1.25
  )
  const shades = ["#c9c9c4", "#b9b9b3", "#d6d6d1", "#adada7", "#c2c2bc"]

  return (
    <section className="sol-sec sol-thesis" data-sec="thesis" aria-labelledby="sol-thesis-h">
      <div className="sol-wrap sol-thesis-grid">
        <div className="sol-rv">
          <Head parts="16 agents in 3 camps. *Sector-wise Herd Scores* reveal where consensus *is crowding.*" />
          <span id="sol-thesis-h" className="sol-sr">
            16 agents in 3 camps. Sector-wise Herd Scores reveal where consensus is crowding.
          </span>
          <p className="sol-muted" style={{ marginTop: 16, fontSize: 13.5, maxWidth: 460 }}>
            Every article runs through blind parallel LLM agent calls grouped into Core (5), Sector Specialists (8), and Time-Horizon (3), then scored per NSE sector.
          </p>
          <button type="button" className="sol-btn" onClick={onStartDemo}>
            Launch 30-min demo
            <Arrow />
          </button>
        </div>

        <div className="sol-flow sol-rv" data-d="1" ref={ref}>
          <div className="sol-pool">
            <ul aria-label="Agent camps">
              {CAMPS.map((c, i) => (
                <li key={c.key} data-hot={activePersona === i && !reduced ? "" : undefined}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "color-mix(in srgb,var(--sol-accent) 14%,transparent)",
                      color: "var(--sol-accent)",
                      fontFamily: "var(--sol-mono)",
                      fontSize: 10,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {c.count}
                  </span>
                  <div>
                    <b>{c.label}</b>
                    <small>{c.short}</small>
                  </div>
                </li>
              ))}
            </ul>
            <span className="sol-pool-more">16 blind LLM agents · 3 camps</span>
          </div>

          <svg className="sol-wire" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true">
            {[25, 75, 125].map((y, i) => (
              <React.Fragment key={y}>
                <path d={`M0 ${y} C 55 ${y}, 45 75, 100 75`} />
                <path className="sol-run" d={`M0 ${y} C 55 ${y}, 45 75, 100 75`} style={{ animationDelay: `${i * -0.8}s` }} />
              </React.Fragment>
            ))}
          </svg>
          <span className="sol-wire-v" aria-hidden="true" />

          <div className="sol-node" aria-hidden="true">
            <Mark size={22} />
          </div>

          <svg className="sol-wire sol-wire1" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 2 L100 2" />
            <path className="sol-run" d="M0 2 L100 2" />
          </svg>
          <span className="sol-wire-v" aria-hidden="true" />

          <div className="sol-ring">
            <svg viewBox="0 0 300 300" aria-hidden="true">
              <defs>
                <filter id="sol-ring-sh" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="6" stdDeviation="8" floodOpacity="0.12" />
                </filter>
              </defs>
              <circle cx="150" cy="150" r="104" fill="none" stroke="var(--sol-card)" strokeWidth="30" filter="url(#sol-ring-sh)" />
              {arcs.map((a, i) => (
                <path
                  key={sectors[i].label}
                  className="sol-seg"
                  d={arcPath(150, 150, 89, 119, a.a0, a.a1)}
                  fill={hot === i ? "var(--sol-accent)" : shades[i % shades.length]}
                  opacity={hot >= 0 && hot !== i ? 0.45 : 1}
                  onPointerEnter={() => setHot(i)}
                  onPointerLeave={() => setHot(-1)}
                />
              ))}
              <circle cx="150" cy="150" r="78" fill="none" stroke="var(--sol-line2)" strokeDasharray="2 4" />
            </svg>
            <div className="sol-ring-c" aria-live="polite">
              <span className="sol-mono">{hot >= 0 ? `${sectors[hot].label} · ${sectors[hot].risk}` : "Avg Herd Score"}</span>
              <strong>{shownVal.toFixed(1)}%</strong>
              <span className="sol-mono">{hot >= 0 ? `${sectors[hot].count} signals` : `${metrics.uniqueArticles} articles`}</span>
            </div>
            {arcs.map((a, i) => {
              const r = 0.96
              const x = 50 + Math.cos(a.mid) * r * 49
              const y = 50 + Math.sin(a.mid) * r * 49
              return (
                <button
                  key={sectors[i].label}
                  type="button"
                  className="sol-tag"
                  style={{ left: `${x}%`, top: `${y}%` }}
                  data-on={hot === i ? "" : undefined}
                  onPointerEnter={() => setHot(i)}
                  onPointerLeave={() => setHot(-1)}
                  onFocus={() => setHot(i)}
                  onBlur={() => setHot(-1)}
                  aria-label={`${sectors[i].label}: ${sectors[i].herdScore.toFixed(1)}% herd score (${sectors[i].risk}), ${sectors[i].count} signals`}
                  onClick={() => {
                    window.location.href = "/demo#sectors"
                  }}
                >
                  {sectors[i].label}
                  <span>{sectors[i].herdScore.toFixed(0)}%</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}

function HerdSimulatorPanel({ reduced, onOpenAccess }: { reduced: boolean; onOpenAccess: () => void }) {
  const [votes, setVotes] = React.useState<Record<PersonaKey, { dir: Direction; conf: number }>>({
    conservative: { dir: "HOLD", conf: 72 },
    momentum: { dir: "BUY", conf: 84 },
    value: { dir: "HOLD", conf: 66 },
    risk_averse: { dir: "SELL", conf: 58 },
  })
  const result = calcWeightedConsensus(votes)
  const tweenScore = useTween(result.score, reduced, 400)
  const totalWeight = result.totals.BUY + result.totals.HOLD + result.totals.SELL || 1

  const setDir = (key: PersonaKey, dir: Direction) =>
    setVotes((prev) => ({ ...prev, [key]: { ...prev[key], dir } }))
  const setConf = (key: PersonaKey, conf: number) =>
    setVotes((prev) => ({ ...prev, [key]: { ...prev[key], conf } }))

  return (
    <div className="sol-path sol-rv">
      <h3>Interactive Herd Score</h3>
      <p>
        Try changing how each persona votes and how confident it is. NiftyTracker computes{" "}
        <code>(max weighted vote / total weight) &times; 100</code>.
      </p>
      <a className="sol-link" href="/demo">
        See live DB scores in demo <Arrow />
      </a>

      <div className="sol-panel sol-tint-mint sol-panel-auto" style={{ padding: "20px 18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 10 }}>
          <span className="sol-mono">Weighted consensus breakdown</span>
          <span className="sol-tier" data-tier={result.tier}>
            {result.tier} RISK
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {(["BUY", "HOLD", "SELL"] as Direction[]).map((dir) => {
            const pct = (result.totals[dir] / totalWeight) * 100
            const isLead = dir === result.leader
            return (
              <div key={dir}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                  <span className="sol-mono" style={{ color: isLead ? "var(--sol-ink)" : "var(--sol-soft)", fontWeight: isLead ? 700 : 400 }}>
                    {dir} {isLead ? "• DOMINANT" : ""}
                  </span>
                  <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 12 }}>{pct.toFixed(1)}%</span>
                </div>
                <div style={{ height: 8, borderRadius: 6, background: "rgba(20,20,20,0.08)", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: 6,
                      background: isLead ? "var(--sol-accent)" : "var(--sol-muted)",
                      transition: reduced ? "none" : "width .35s cubic-bezier(.2,.8,.2,1)",
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div style={{ marginTop: 18, paddingTop: 12, borderTop: "1px dashed var(--sol-line2)", fontSize: 11.5, color: "var(--sol-soft)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <span>LOW &lt;55% · MEDIUM 55–69.9%</span>
          <span>HIGH 70–84.9% · CRITICAL &ge;85%</span>
        </div>
      </div>

      <div className="sol-ctrl" style={{ gridTemplateColumns: "1fr", gap: 12 }}>
        <div className="sol-vote-grid">
          {PERSONAS.map((p) => {
            const v = votes[p.key]
            const pct = ((v.conf - 10) / 90) * 100
            return (
              <div key={p.key} className="sol-vote-row">
                <b>{p.label}</b>
                <div className="sol-vote-btns" role="group" aria-label={`${p.label} signal`}>
                  {(["BUY", "HOLD", "SELL"] as Direction[]).map((d) => (
                    <button key={d} type="button" aria-pressed={v.dir === d} onClick={() => setDir(p.key, d)}>
                      {d}
                    </button>
                  ))}
                </div>
                <div className="sol-range" style={{ gap: 6 }}>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={2}
                    value={v.conf}
                    onChange={(e) => setConf(p.key, +e.target.value)}
                    aria-label={`${p.label} confidence`}
                    style={{ ["--p" as string]: `${pct}%` } as React.CSSProperties}
                  />
                </div>
                <output>{v.conf}%</output>
              </div>
            )
          })}
        </div>

        <div className="sol-out" aria-live="polite">
          <div>
            <strong>{tweenScore.toFixed(1)}%</strong>
            <small>
              Simulated formula from <code>src/herd_score.py</code>. Dominant call: <b>{result.leader}</b>.
            </small>
          </div>
          <button type="button" className="sol-link" onClick={onOpenAccess} style={{ fontSize: 12 }}>
            Request API / data access <Arrow size={12} />
          </button>
        </div>
      </div>
    </div>
  )
}

function ResearchSnapshotPanel({ metrics }: { metrics: LiveMetrics }) {
  const sig = metrics.pValue < 0.05
  return (
    <div className="sol-path sol-rv" data-d="1">
      <h3>Honest Research Snapshot</h3>
      <p>
        Live counts from the local SQLite database paired with Pearson correlation against forward NIFTY 50 returns — reported openly, including null or weak results.
      </p>
      <a className="sol-link" href="/demo">
        Inspect charts in 30-min demo <Arrow />
      </a>

      <div className="sol-panel sol-panel-auto">
        <div className="sol-metric-grid">
          <div className="sol-metric">
            <span className="sol-mono">Unique articles</span>
            <strong>{metrics.uniqueArticles}</strong>
            <small>URL-deduplicated via Tavily</small>
          </div>
          <div className="sol-metric">
            <span className="sol-mono">Agent signals</span>
            <strong>{metrics.totalSignals}</strong>
            <small>16 agents · 3 camps</small>
          </div>
          <div className="sol-metric">
            <span className="sol-mono">Sectors tracked</span>
            <strong>{metrics.sectors.filter((s) => s.count > 0).length} / 8</strong>
            <small>
              Top:{" "}
              {metrics.sectors[0]
                ? `${metrics.sectors[0].label} (${metrics.sectors[0].herdScore.toFixed(0)}%)`
                : "—"}
            </small>
          </div>
          <div className="sol-metric">
            <span className="sol-mono">Pearson r (n={metrics.nPairs})</span>
            <strong>{metrics.pearsonR.toFixed(4)}</strong>
            <small>
              p = {metrics.pValue.toFixed(4)} ({sig ? "sig. <0.05" : "not sig."})
            </small>
          </div>
        </div>
      </div>

      <div className="sol-ctrl" style={{ gridTemplateColumns: "1fr", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
          <span className="sol-mono">95% CI (Fisher z)</span>
          <span style={{ fontFamily: "var(--sol-mono)", fontVariantNumeric: "tabular-nums" }}>
            [{metrics.ciLower.toFixed(4)}, {metrics.ciUpper.toFixed(4)}]
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
          <span className="sol-mono">Window collected</span>
          <span style={{ fontFamily: "var(--sol-mono)", fontVariantNumeric: "tabular-nums", color: "var(--sol-soft)" }}>
            {metrics.periodStart} → {metrics.periodEnd}
          </span>
        </div>
        <div className="sol-caveat">
          <strong>Research note:</strong> Correlation does not imply causation. With <code>n={metrics.nPairs}</code> pairs and <code>p={metrics.pValue.toFixed(4)}</code>, this early window is{" "}
          {sig ? "exploratory" : "not statistically significant at α = 0.05"}. More NSE market-hour snapshots are needed before drawing conclusions.
        </div>
      </div>
    </div>
  )
}

function HowItWorksSection() {
  const refs = [
    React.useRef<HTMLButtonElement | null>(null),
    React.useRef<HTMLButtonElement | null>(null),
    React.useRef<HTMLButtonElement | null>(null),
  ]
  const ins = [useOnScreen(refs[0]), useOnScreen(refs[1]), useOnScreen(refs[2])]
  const [plays, setPlays] = React.useState([0, 0, 0])
  const replay = (i: number) => setPlays((p) => p.map((v, k) => (k === i ? v + 1 : v)))

  const items = [
    {
      title: "Ingest & filter news",
      text: "Every 60 minutes during NSE hours (Mon–Fri, 09:15–15:30 IST), Tavily runs 5 concurrent queries, filters junk headlines, and deduplicates by URL.",
    },
    {
      title: "16 blind parallel agents",
      text: "5 Core personas, 8 Sector specialists, and 3 Time-horizon agents vote independently in parallel LLM calls — preventing in-prompt anchoring.",
    },
    {
      title: "Snapshot & correlate",
      text: "Lightweight NIFTY 50 (^NSEI) snapshots run every 15 minutes with zero LLM cost, updating Pearson r, p-value, and 95% confidence intervals in SQLite.",
    },
  ]

  const renderVig = (i: number) => {
    if (i === 0) {
      return (
        <>
          <span className="sol-guide" />
          <div className="sol-card sol-q">
            <span className="sol-mono">Tavily Query · NSE Hours</span>
            <div className="sol-field">
              <span className="sol-type">NIFTY 50 market news</span>
              <span className="sol-caret" />
            </div>
          </div>
          <span className="sol-join">
            Deduplicated
            <i>
              <Check size={9} />
            </i>
          </span>
          <Cursor className="sol-c1" style={{ ["--cx" as string]: "56%", ["--cy" as string]: "67%" } as React.CSSProperties} />
        </>
      )
    }
    if (i === 1) {
      return (
        <>
          <span className="sol-mono sol-meta">16 Blind Agents</span>
          <span className="sol-mono sol-meta-r">
            <i />
            Multi-Agent LLM
          </span>
          <div className="sol-vig-code">
            <div className="sol-vig-row">
              <b>Core Personas</b>
              <span className="sol-vig-pill">5 agents</span>
            </div>
            <div className="sol-vig-row">
              <b>Sector Specialists</b>
              <span className="sol-vig-pill">8 agents</span>
            </div>
            <div className="sol-vig-row">
              <b>Time-Horizon</b>
              <span className="sol-vig-pill">3 agents</span>
            </div>
          </div>
        </>
      )
    }
    return (
      <>
        <span className="sol-mono sol-meta">Live Correlation</span>
        <span className="sol-mono sol-meta-r">
          <i />
          Every 15m
        </span>
        <div className="sol-vig-code">
          <div className="sol-vig-row">
            <span>yfinance</span>
            <b>^NSEI snapshot</b>
          </div>
          <div className="sol-vig-row">
            <span>Herd Score</span>
            <b>0–100% weighted</b>
          </div>
          <div className="sol-vig-row">
            <span>Stats</span>
            <b>r, p-val, 95% CI</b>
          </div>
        </div>
      </>
    )
  }

  return (
    <section className="sol-sec sol-steps" data-sec="how" aria-labelledby="sol-how-h">
      <div className="sol-wrap">
        <h2 id="sol-how-h" className="sol-h2 sol-rv">
          How NiftyTracker works
        </h2>
        <ol className="sol-steps-grid">
          {items.map((it, i) => (
            <li key={it.title} className="sol-step sol-rv" data-d={String(i + 1)}>
              <h3>
                <span className="sol-sr">Step {i + 1}: </span>
                {it.title}
              </h3>
              <button
                ref={refs[i]}
                type="button"
                className="sol-vig"
                data-in={ins[i] ? "" : undefined}
                onClick={() => replay(i)}
                aria-label={`Replay ${it.title.toLowerCase()} preview`}
              >
                <span key={plays[i]} style={{ position: "absolute", inset: 0, display: "block" }}>
                  {renderVig(i)}
                </span>
                <span className="sol-vig-replay" aria-hidden="true">
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
                    <path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5v3h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Replay
                </span>
              </button>
              <p>{it.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function SectorScoresSection({ metrics }: { metrics: LiveMetrics }) {
  const rows = metrics.sectors
  return (
    <section className="sol-sec sol-paths" data-sec="sectors" aria-labelledby="sol-sectors-h" style={{ paddingTop: "clamp(56px,7vw,88px)", paddingBottom: "clamp(56px,7vw,88px)" }}>
      <div className="sol-wrap">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap", marginBottom: 24 }}>
          <div>
            <h2 id="sol-sectors-h" className="sol-h2 sol-rv">
              Sector-wise Herd Score
            </h2>
            <p className="sol-muted" style={{ marginTop: 8, fontSize: 13.5, maxWidth: 560 }}>
              Live consensus concentration across NSE sectors — spot where signals crowd versus where opinions stay split.
            </p>
          </div>
          <a className="sol-link" href="/demo#sectors">
            Drill down in 30-min demo <Arrow />
          </a>
        </div>

        <div className="sol-ctrl sol-rv" style={{ gridTemplateColumns: "1fr", padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--sol-line2)", fontFamily: "var(--sol-mono)", fontSize: 10.5, textTransform: "uppercase", color: "var(--sol-muted)" }}>
                  <th style={{ padding: "14px 18px" }}>Sector</th>
                  <th style={{ padding: "14px 18px" }}>Herd Score</th>
                  <th style={{ padding: "14px 18px" }}>Risk Level</th>
                  <th style={{ padding: "14px 18px" }}>Signals</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} style={{ borderBottom: "1px solid var(--sol-line)" }}>
                    <td style={{ padding: "14px 18px", fontWeight: 550, color: "var(--sol-ink)" }}>{r.label}</td>
                    <td style={{ padding: "14px 18px", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{r.herdScore.toFixed(1)}%</td>
                    <td style={{ padding: "14px 18px" }}>
                      <span className="sol-tier" data-tier={r.risk}>
                        {r.risk}
                      </span>
                    </td>
                    <td style={{ padding: "14px 18px", fontVariantNumeric: "tabular-nums", color: "var(--sol-soft)" }}>{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}

function FaqSection({ recipient }: { recipient: string }) {
  const [open, setOpen] = React.useState("0-0")
  const groups = [
    {
      title: "Methodology & data",
      items: [
        {
          q: "How is the Herd Score calculated?",
          a: "Each persona outputs a direction (BUY, HOLD, or SELL) and a confidence score from 0 to 100. The weighted Herd Score is (max confidence-weighted vote / total confidence weight) × 100, mapped to LOW (<55%), MEDIUM (55–69.9%), HIGH (70–84.9%), or CRITICAL (≥85%).",
        },
        {
          q: "Why split 16 agents into 3 camps instead of random personas?",
          a: "Grouping into Core Personas (5), Sector Specialists (8), and Time-Horizon (3) keeps analysis structured and readable. Each agent votes blindly in parallel through our LLM engine, and camp-balanced scoring prevents 8 sector specialists from drowning out core or time-horizon views.",
        },
        {
          q: "Does a high Herd Score predict NIFTY 50 returns?",
          a: "Not established. Early exploratory data shows a weak, non-significant correlation (reported transparently above and in the dashboard). Market volatility, macro news, and sample size can confound any association.",
        },
        {
          q: "When does scheduled collection run?",
          a: "Only during NSE trading hours (Mon–Fri, 09:15–15:30 IST). NIFTY 50 snapshots run every 15 minutes and the full news + multi-agent LLM pipeline runs every 60 minutes so flat after-hours prices do not distort correlations.",
        },
      ],
    },
    {
      title: "30-min demo & access",
      items: [
        {
          q: "What is included in the 30-minute live demo?",
          a: "Full interactive access to the live NiftyTracker dashboard: latest NIFTY 50 price, weighted Herd Score, sector-wise Herd Score table & drill-down, 3-camp agent filters (16 agents), Chart.js trend lines, recent articles, and correlation analytics.",
        },
        {
          q: "What happens when the 30 minutes expire?",
          a: "Your session is tracked server-side so refreshing will not reset the timer. Once the 30 minutes end, the dashboard locks and shows the Request Access form.",
        },
        {
          q: "How does Request Access email delivery work?",
          a: `Submitting the form saves your request in SQLite and emails ${recipient} when SMTP is configured in .env. If SMTP is not set up on the server yet, you immediately get a prefilled link to send it directly from your email app.`,
        },
        {
          q: "Can I self-host NiftyTracker?",
          a: "Yes. The codebase is MIT-licensed Python/Flask with SQLite and plugs into any OpenAI-compatible LLM provider along with news and free market data. Request access if you'd like help setting it up or collaborating.",
        },
      ],
    },
  ]

  return (
    <section className="sol-sec sol-faq" data-sec="faq" aria-labelledby="sol-faq-h">
      <div className="sol-wrap">
        <h2 id="sol-faq-h" className="sol-h2 sol-rv">
          Questions, answered honestly
        </h2>
        <div className="sol-faq-grid">
          {groups.map((g, gi) => (
            <div key={g.title} className="sol-rv" data-d={String(gi)}>
              <h3>{g.title}</h3>
              {g.items.map((it, ii) => {
                const k = `${gi}-${ii}`
                const isOpen = open === k
                return (
                  <div key={it.q} className="sol-qa" data-open={isOpen ? "" : undefined}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`faq-${k}`}
                      onClick={() => setOpen(isOpen ? "" : k)}
                    >
                      <span>{it.q}</span>
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <div className="sol-ans" id={`faq-${k}`} role="region">
                      <div>
                        <p>{it.a}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function AccessDialog({
  open,
  close,
  recipient,
}: {
  open: boolean
  close: () => void
  recipient: string
}) {
  const ref = React.useRef<HTMLDivElement | null>(null)
  const [role, setRole] = React.useState<"research" | "deploy">("research")
  const [name, setName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [detail, setDetail] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [state, setState] = React.useState<"idle" | "sending" | "done" | "error">("idle")
  const [errorMsg, setErrorMsg] = React.useState("")
  const [result, setResult] = React.useState<{ emailSent: boolean; recipient: string; mailtoUrl: string } | null>(null)
  const roleRefs = React.useRef<(HTMLButtonElement | null)[]>([])

  useDialog(open, ref, close)

  React.useEffect(() => {
    if (!open) return
    setTried(false)
    setErrorMsg("")
    setState((s) => (s === "done" ? "idle" : s))
  }, [open])

  if (!open) return null
  const bad = { name: !name.trim(), email: !isEmail(email), detail: !detail.trim() }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    setErrorMsg("")
    if (bad.name || bad.email || bad.detail) return
    setState("sending")
    try {
      const res = await fetch("/api/request-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, name: name.trim(), email: email.trim(), detail: detail.trim() }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send request.")
      }
      setResult({
        emailSent: Boolean(data.email_sent),
        recipient: data.recipient || recipient,
        mailtoUrl: data.mailto_url || `mailto:${recipient}`,
      })
      setState("done")
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong. Please try again.")
      setState("error")
    }
  }

  const roles = [
    { v: "research" as const, t: "Research access", s: "Data, correlation & eval" },
    { v: "deploy" as const, t: "Setup & API access", s: "Self-hosting or team use" },
  ]

  return (
    <div className="sol-modal" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} className="sol-dialog" role="dialog" aria-modal="true" aria-labelledby="sol-dlg-h">
        <button type="button" className="sol-icon-btn sol-x-btn" aria-label="Close" onClick={close}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>

        {state === "done" && result ? (
          <div className="sol-done" role="status">
            <i>
              <Check size={22} />
            </i>
            <h2 id="sol-dlg-h">{result.emailSent ? "Request sent" : "Request saved"}</h2>
            <p className="sol-muted" style={{ marginTop: 8, fontSize: 13 }}>
              {result.emailSent
                ? `Your request was emailed to ${result.recipient}. Expect a reply at ${email.trim()}.`
                : `Your request is saved on the server. SMTP email isn't configured yet—click below to send it directly to ${result.recipient} from your email client.`}
            </p>
            <div className="sol-done-actions">
              {!result.emailSent ? (
                <a href={result.mailtoUrl} className="sol-btn">
                  Send via email app <Arrow />
                </a>
              ) : null}
              <button type="button" className="sol-btn sol-btn-ghost" onClick={close}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <h2 id="sol-dlg-h">Request access</h2>
            <p>Requests are routed to {recipient}. Tell us briefly what you want to explore with NiftyTracker.</p>
            <form onSubmit={submit} noValidate>
              <div className="sol-roles" role="radiogroup" aria-label="Access track">
                {roles.map((r, i) => (
                  <button
                    key={r.v}
                    ref={(el) => {
                      roleRefs.current[i] = el
                    }}
                    type="button"
                    role="radio"
                    aria-checked={role === r.v}
                    tabIndex={role === r.v ? 0 : -1}
                    onClick={() => setRole(r.v)}
                    onKeyDown={(e) => {
                      const j = nextIndex(i, e.key, 2)
                      if (j < 0) return
                      e.preventDefault()
                      setRole(roles[j].v)
                      roleRefs.current[j]?.focus()
                    }}
                  >
                    <b>{r.t}</b>
                    <small>{r.s}</small>
                  </button>
                ))}
              </div>

              <div className="sol-fld" data-bad={tried && bad.name ? "" : undefined}>
                <label htmlFor="sol-f-name">Full name</label>
                <input
                  id="sol-f-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  aria-invalid={tried && bad.name}
                />
                {tried && bad.name ? <span className="sol-err">Please enter your name.</span> : null}
              </div>

              <div className="sol-fld" data-bad={tried && bad.email ? "" : undefined}>
                <label htmlFor="sol-f-email">Email</label>
                <input
                  id="sol-f-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  inputMode="email"
                  aria-invalid={tried && bad.email}
                />
                {tried && bad.email ? <span className="sol-err">Enter a valid email address.</span> : null}
              </div>

              <div className="sol-fld" data-bad={tried && bad.detail ? "" : undefined}>
                <label htmlFor="sol-f-detail">Note / organization / link</label>
                <textarea
                  id="sol-f-detail"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="How you'd like to use NiftyTracker or a link to your work"
                  aria-invalid={tried && bad.detail}
                />
                {tried && bad.detail ? <span className="sol-err">Add a short note so we can respond accurately.</span> : null}
              </div>

              {state === "error" ? (
                <span className="sol-err" role="alert">
                  {errorMsg || "Something went wrong sending that. Please try again."}
                </span>
              ) : null}

              <button type="submit" className="sol-btn" disabled={state === "sending"}>
                {state === "sending" ? (
                  <>
                    <span className="sol-spin" aria-hidden="true" /> Sending
                  </>
                ) : (
                  <>
                    Send request <Arrow />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const navRef = React.useRef<HTMLElement | null>(null)
  const menuRef = React.useRef<HTMLDivElement | null>(null)
  const ctaRef = React.useRef<HTMLElement | null>(null)

  const reduced = useReducedMotion()
  const [dark, setDark] = useTheme("system")
  const [ready, setReady] = React.useState(false)
  const [stuck, setStuck] = React.useState(false)
  const [menu, setMenu] = React.useState(false)
  const [dialog, setDialog] = React.useState(false)
  const [metrics, setMetrics] = React.useState<LiveMetrics>(FALLBACK_METRICS)
  const pal = PALETTES.orchid

  useIsoLayoutEffect(() => setReady(true), [])
  useReveal(rootRef, reduced)

  // Hydrate sincerely from live Flask APIs when available
  React.useEffect(() => {
    let active = true
    async function loadLive() {
      try {
        const [sumRes, secRes, demoRes] = await Promise.allSettled([
          fetch("/api/data-summary"),
          fetch("/api/sector-herd-scores"),
          fetch("/api/demo/status"),
        ])
        if (!active) return
        const patch: Partial<LiveMetrics> = {}
        if (sumRes.status === "fulfilled" && sumRes.value.ok) {
          const d = await sumRes.value.json()
          if (typeof d.unique_articles === "number") patch.uniqueArticles = d.unique_articles
          if (typeof d.total_agent_signals === "number") patch.totalSignals = d.total_agent_signals
          if (typeof d.market_snapshots === "number") patch.snapshots = d.market_snapshots
          if (typeof d.avg_herd_score === "number" && d.avg_herd_score > 0) patch.avgHerdScore = d.avg_herd_score
          if (d.collection_period?.start) patch.periodStart = d.collection_period.start
          if (d.collection_period?.end) patch.periodEnd = d.collection_period.end
          if (d.correlation) {
            if (typeof d.correlation.pearson_r === "number") patch.pearsonR = d.correlation.pearson_r
            if (typeof d.correlation.p_value === "number") patch.pValue = d.correlation.p_value
            if (typeof d.correlation.n_pairs === "number") patch.nPairs = d.correlation.n_pairs
          }
        }
        const corrRes = await fetch("/api/correlation-analytics").catch(() => null)
        if (corrRes && corrRes.ok) {
          const c = await corrRes.json()
          if (typeof c.ci_95_lower === "number") patch.ciLower = c.ci_95_lower
          if (typeof c.ci_95_upper === "number") patch.ciUpper = c.ci_95_upper
        }
        if (secRes.status === "fulfilled" && secRes.value.ok) {
          const secData = await secRes.value.json()
          const arr = Array.isArray(secData.sectors) ? secData.sectors : []
          const active = arr.filter((s: { signal_count: number }) => s.signal_count > 0)
          if (active.length > 0) {
            patch.sectors = active.slice(0, 5).map((s: { label: string; signal_count: number; herd_score: number; risk_level: string }) => ({
              label: s.label,
              count: s.signal_count,
              herdScore: s.herd_score,
              risk: s.risk_level,
            }))
          }
        }
        if (demoRes.status === "fulfilled" && demoRes.value.ok) {
          const dm = await demoRes.value.json()
          if (dm.request_access_email) patch.requestEmail = dm.request_access_email
        }
        setMetrics((prev) => ({ ...prev, ...patch }))
      } catch {
        // Keep verified fallback snapshot if backend is offline (e.g. static preview)
      }
    }
    loadLive()
    return () => {
      active = false
    }
  }, [])

  React.useEffect(() => {
    const onScroll = () => {
      const r = rootRef.current
      if (!r) return
      setStuck(r.getBoundingClientRect().top < -8)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true, capture: true })
    return () => window.removeEventListener("scroll", onScroll, { capture: true })
  }, [])

  const closeMenu = React.useCallback(() => setMenu(false), [])
  const closeDialog = React.useCallback(() => setDialog(false), [])
  useDialog(menu, menuRef, closeMenu)

  const goDemo = () => {
    window.location.href = "/demo"
  }

  const jump = (href: string) => {
    const root = rootRef.current
    if (!root || href[0] !== "#") return false
    const target = root.querySelector(`[data-sec="${href.slice(1)}"]`)
    if (!target) return false
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
    setMenu(false)
    return true
  }

  const navItems = [
    { label: "Methodology", href: "#thesis" },
    { label: "Sector Scores", href: "#sectors" },
    { label: "Live Model", href: "#paths" },
    { label: "How it works", href: "#how" },
    { label: "FAQ", href: "#faq" },
  ]

  const style = {
    "--sol-h": "100svh",
    "--sol-accent": pal.accent,
    "--sol-button": pal.button,
    "--sol-on-button": pal.onButton,
    "--sol-mint": pal.mint,
    "--sol-cream": pal.cream,
    "--sol-sky": pal.sky,
    "--sol-mono": 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace',
    fontFamily: '"Inter", "Inter Tight", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  } as React.CSSProperties

  return (
    <div
      ref={rootRef}
      className="sol-root"
      style={style}
      data-theme={dark ? "dark" : "light"}
      data-ready={ready && !reduced ? "" : undefined}
    >
      <style>{SOL_CSS + NT_EXTRA_CSS}</style>
      <a
        className="sol-skip"
        href="#nt-main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById("nt-main")?.focus()
        }}
      >
        Skip to content
      </a>

      <header ref={navRef} className="sol-nav" data-stuck={stuck ? "" : undefined}>
        <div className="sol-wrap">
          <a
            href="#top"
            aria-label="NiftyTracker, back to top"
            onClick={(e) => {
              e.preventDefault()
              rootRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
            }}
          >
            <span className="sol-brand">
              <Mark />
              NiftyTracker
            </span>
          </a>
          <nav aria-label="Main">
            <ul className="sol-links">
              {navItems.map((l) => (
                <li key={l.label}>
                  <a
                    href={l.href}
                    onClick={(e) => {
                      e.preventDefault()
                      jump(l.href)
                    }}
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="sol-navr">
            <button
              type="button"
              className="sol-icon-btn"
              aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setDark(!dark)}
            >
              {dark ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
              )}
            </button>
            <button type="button" className="sol-btn sol-pill" onClick={goDemo}>
              30-min demo
              <Arrow size={12} />
            </button>
            <button type="button" className="sol-icon-btn sol-burger" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M3 6h12M3 12h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {menu ? (
        <div ref={menuRef} className="sol-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="sol-sheet-top">
            <span className="sol-brand">
              <Mark />
              NiftyTracker
            </span>
            <button type="button" className="sol-icon-btn" aria-label="Close menu" onClick={closeMenu}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <ul>
            {navItems.map((l) => (
              <li key={l.label}>
                <a
                  href={l.href}
                  onClick={(e) => {
                    e.preventDefault()
                    jump(l.href)
                  }}
                >
                  {l.label}
                  <Arrow />
                </a>
              </li>
            ))}
          </ul>
          <button type="button" className="sol-btn" onClick={goDemo}>
            Launch 30-min demo
            <Arrow />
          </button>
        </div>
      ) : null}

      <main id="nt-main" tabIndex={-1} style={{ outline: "none" }}>
        <section className="sol-hero" data-sec="top" aria-labelledby="sol-h1">
          <div className="sol-wrap sol-hero-grid">
            <div>
              <div className="sol-hero-badge">
                <i />
                <span>NSE NIFTY 50 · Research Pipeline</span>
              </div>
              <h1 id="sol-h1" className="sol-h1">
                <span>
                  <span className="sol-muted" style={{ display: "inline" }}>Measure AI herding</span>
                </span>
                <span>Before consensus crowds</span>
              </h1>
              <p className="sol-hero-text">
                NiftyTracker ingests live Indian equity news, evaluates every article through 16 independent LLM agents in 3 camps, and tracks sector-wise AI herding against NIFTY 50 returns.
              </p>
              <div className="sol-hero-cta">
                <button type="button" className="sol-btn" onClick={goDemo}>
                  Try 30-min demo
                  <Arrow />
                </button>
                <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setDialog(true)}>
                  Request access
                </button>
              </div>
            </div>
            <Orb accent={pal.accent} dark={dark} reduced={reduced} label="A sphere of stippled dots representing multi-agent consensus" />
          </div>

          <div className="sol-wrap sol-hero-stats" aria-label="Live NiftyTracker dataset summary">
            <div className="sol-stat">
              <span className="sol-mono">Articles tracked</span>
              <strong>{metrics.uniqueArticles}</strong>
            </div>
            <div className="sol-stat">
              <span className="sol-mono">Agent signals</span>
              <strong>{metrics.totalSignals}</strong>
            </div>
            <div className="sol-stat">
              <span className="sol-mono">Avg Herd Score</span>
              <strong>{metrics.avgHerdScore.toFixed(1)}%</strong>
            </div>
          </div>
        </section>

        <ThesisSection metrics={metrics} reduced={reduced} onStartDemo={goDemo} />

        <SectorScoresSection metrics={metrics} />

        <section className="sol-sec sol-paths" data-sec="paths" aria-labelledby="sol-paths-h">
          <div className="sol-wrap">
            <h2 id="sol-paths-h" className="sol-h2 sol-rv">
              Explore the model &amp; current data
            </h2>
            <div className="sol-paths-grid">
              <HerdSimulatorPanel reduced={reduced} onOpenAccess={() => setDialog(true)} />
              <ResearchSnapshotPanel metrics={metrics} />
            </div>
          </div>
        </section>

        <HowItWorksSection />

        <section
          ref={ctaRef}
          className="sol-sec sol-cta"
          data-sec="cta"
          aria-labelledby="sol-cta-h"
          onPointerMove={(e) => {
            const el = ctaRef.current
            if (!el) return
            const r = el.getBoundingClientRect()
            el.style.setProperty("--mx", `${e.clientX - r.left}px`)
            el.style.setProperty("--my", `${e.clientY - r.top}px`)
            el.style.setProperty("--glow", "1")
          }}
          onPointerLeave={() => {
            const el = ctaRef.current
            if (!el) return
            el.style.removeProperty("--mx")
            el.style.removeProperty("--my")
            el.style.setProperty("--glow", "0")
          }}
        >
          <div className="sol-wrap sol-rv">
            <Head parts="Explore the live dashboard *for 30 minutes,* then request access *to keep digging.*" />
            <span id="sol-cta-h" className="sol-sr">
              Explore the live dashboard for 30 minutes, then request access to keep digging.
            </span>
            <div className="sol-cta-actions">
              <button type="button" className="sol-btn" onClick={goDemo}>
                Launch 30-min demo
                <Arrow />
              </button>
              <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setDialog(true)}>
                Request access
              </button>
            </div>
          </div>
        </section>

        <FaqSection recipient={metrics.requestEmail} />
      </main>

      <footer className="sol-sec sol-foot">
        <p className="sol-foot-tag sol-rv">Honest, transparent monitoring of AI consensus in Indian equity markets.</p>
        <Horizon accent={pal.accent} dark={dark} reduced={reduced} />
        <div className="sol-wrap sol-foot-row">
          <div className="sol-foot-cols">
            <div>
              <h4>Navigation</h4>
              <ul>
                {navItems.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href}
                      onClick={(e) => {
                        e.preventDefault()
                        jump(l.href)
                      }}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="/demo">30-min Demo</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Project</h4>
              <ul>
                <li>
                  <a href="https://github.com/itshaurya055-glitch/ConsensusIQ" target="_blank" rel="noreferrer">
                    GitHub
                  </a>
                </li>
                <li>
                  <a
                    href="#request-access"
                    onClick={(e) => {
                      e.preventDefault()
                      setDialog(true)
                    }}
                  >
                    Request access
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <div className="sol-foot-r">
            <p>Correlation does not imply causation. Exploratory research monitor — not financial or investment advice.</p>
            <p>NiftyTracker &copy; {new Date().getFullYear()}. MIT License.</p>
          </div>
        </div>
      </footer>

      <AccessDialog open={dialog} close={closeDialog} recipient={metrics.requestEmail} />
    </div>
  )
}
