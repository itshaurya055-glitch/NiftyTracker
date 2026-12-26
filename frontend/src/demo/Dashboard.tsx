import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import { ChartPanel, voteColors, type Point } from "./charts"

const mono = "font-telemetry text-xs font-medium tracking-[0.08em] uppercase"
const surface =
  "min-w-0 rounded-[14px] border border-hair bg-card shadow-[0_3px_18px_rgba(30,22,42,0.035)] transition-colors hover:border-orchid/30"
const control =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-hair bg-card px-3 text-sm font-semibold transition-colors hover:border-orchid/50 hover:bg-orchid-wash"
const primary =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition-opacity hover:opacity-85 disabled:opacity-60"
const heading = "text-lg font-semibold tracking-[-0.04em]"
const field =
  "mt-1.5 min-h-10 w-full rounded-lg border border-hair bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-orchid"

const nav = [
  ["overview", "Overview", "grid"],
  ["agents", "Investor Personas", "users"],
  ["sectors", "Sector Herd Score", "layers"],
  ["correlation", "Correlation Engine", "scatter"],
  ["news", "Financial News Wire", "news"],
] as const

const paths: Record<string, string> = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-4M17 3a4 4 0 0 1 0 8",
  scatter: "M3 3v18h18M8 15h.01M12 10h.01M16 13h.01M19 6h.01",
  layers: "m12 3 10 6-10 6L2 9zM2 13l10 6 10-6M2 17l10 6 10-6",
  news: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5",
  menu: "M4 6h16M4 12h16M4 18h16",
  moon: "M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  strip: "M3 5h18v14H3zM3 10h18m-12 0v9m6-9v9",
  play: "m8 4 12 8-12 8z",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  arrow: "M20 12H4m7-7-7 7 7 7",
  up: "M7 17 17 7M7 7h10v10",
  close: "m6 6 12 12M6 18 18 6",
  activity: "M2 12h5l3-7 4 14 3-7h5",
  bars: "M5 20v-5m7 5V9m7 11V4",
}

function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

const dots = Array.from({ length: 35 * 35 }, (_, i) => {
  const x = (i % 35) - 17
  const y = Math.floor(i / 35) - 17
  const distance = Math.hypot(x, y)
  const noise = (Math.sin(x * 124.7 + y * 53.1) * 43758.5) % 1
  return { x, y, distance, noise: Math.abs(noise) }
}).filter((p) => p.distance < 16.7 && p.noise > 0.12)

function Mark({ orb = false }: { orb?: boolean }) {
  if (!orb) {
    return (
      <svg aria-hidden="true" viewBox="0 0 36 36" width="32" height="32">
        {Array.from({ length: 49 }, (_, i) => {
          const x = (i % 7) - 3
          const y = Math.floor(i / 7) - 3
          return (
            Math.hypot(x, y) < 3.75 && (
              <circle
                key={i}
                cx={18 + x * 4.3}
                cy={18 + y * 4.3}
                r={x + y > 1 ? 1.05 : 1.45}
                fill={x + y > 1 ? "#b45fd6" : "currentColor"}
              />
            )
          )
        })}
      </svg>
    )
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 230 140" className="h-full w-full overflow-visible">
      <ellipse
        cx="115"
        cy="70"
        rx="108"
        ry="25"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".2"
        transform="rotate(-12 115 70)"
        strokeDasharray="2 4"
      />
      <ellipse
        cx="115"
        cy="70"
        rx="106"
        ry="26"
        fill="none"
        stroke="#b45fd6"
        strokeOpacity=".36"
        transform="rotate(15 115 70)"
      />
      <path d="M115 2v136M9 70h212" stroke="currentColor" strokeOpacity=".12" strokeDasharray="2 5" />
      {dots.map(({ x, y, distance, noise }) => {
        const lit = (x - y) / 25
        return (
          <circle
            key={`${x}:${y}`}
            cx={115 + 3.6 * x}
            cy={70 + 3.6 * y}
            r={0.45 + noise * 0.56 + (16 - distance) * 0.018}
            fill={lit > -0.17 ? "#b45fd6" : "currentColor"}
            opacity={Math.min(0.9, 0.22 + noise * 0.5 + Math.max(0, lit) * 0.35)}
          />
        )
      })}
      <circle cx="198" cy="91" r="3" fill="#b45fd6" />
      <circle cx="35" cy="82" r="2" fill="#b45fd6" />
    </svg>
  )
}

type Tier = "Low" | "Medium" | "High" | "Critical"
type Direction = "Buy" | "Hold" | "Sell"

const palette: Record<Tier | Direction, string> = {
  Low: "#10b981",
  Buy: voteColors[0],
  Medium: "#f59e0b",
  Hold: voteColors[1],
  High: "#f97316",
  Critical: "#ef4444",
  Sell: voteColors[2],
}

function normTier(raw?: string | null, score?: number): Tier {
  const s = (raw || "").toUpperCase()
  if (s.includes("CRITICAL") || (score ?? 0) >= 85) return "Critical"
  if (s.includes("HIGH") || (score ?? 0) >= 70) return "High"
  if (s.includes("MEDIUM") || (score ?? 0) >= 55) return "Medium"
  return "Low"
}

function normDir(raw?: string | null): Direction {
  const s = (raw || "").toUpperCase()
  if (s === "BUY") return "Buy"
  if (s === "SELL") return "Sell"
  return "Hold"
}

function Pill({ value }: { value: Tier | Direction }) {
  return (
    <span
      className={`${mono} inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 leading-none text-ink`}
      style={{ backgroundColor: `color-mix(in srgb, ${palette[value]} 16%, var(--nt-card))` }}
    >
      <i className="size-1.5 rounded-full" style={{ backgroundColor: palette[value] }} />
      {value}
    </span>
  )
}

function Spark({ data, color }: { data: number[]; color: string }) {
  const id = useId()
  if (data.length < 2) {
    return <div className="mt-2 h-10 w-full rounded-lg border border-dashed border-hair sm:h-12" />
  }
  const min = Math.min(...data)
  const max = Math.max(...data)
  const pts = data.map((v, i) => [
    (i * 214) / (data.length - 1),
    38 - ((v - min) * 31) / (max - min || 1),
  ])
  const path = pts.reduce(
    (d, [x, y], i) =>
      i
        ? `${d} C${(pts[i - 1][0] + x) / 2},${pts[i - 1][1]} ${(pts[i - 1][0] + x) / 2},${y} ${x},${y}`
        : `M${x},${y}`,
    ""
  )
  return (
    <svg className="mt-2 h-10 w-full overflow-visible sm:h-12" aria-hidden="true" viewBox="0 0 214 44" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={`${path} L214,44 L0,44 Z`} fill={`url(#${id})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Gauge({ value }: { value: number }) {
  const t = normTier(undefined, value)
  return (
    <svg aria-hidden="true" className="size-12 shrink-0 -rotate-90" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="19" fill="none" stroke="var(--nt-hair)" strokeWidth="4" />
      <circle
        className="transition-[stroke-dashoffset] duration-700"
        cx="24"
        cy="24"
        r="19"
        fill="none"
        stroke={palette[t]}
        strokeWidth="4"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray="100"
        strokeDashoffset={Math.max(0, Math.min(100, 100 - value))}
      />
    </svg>
  )
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-hover-card className={`${surface} group/card relative ${className}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(circle_112px_at_var(--card-light-x,50%)_var(--card-light-y,50%),var(--nt-hover-glow),transparent)] opacity-0 transition-opacity duration-200 group-data-[lit]/card:opacity-100 motion-reduce:hidden"
      />
      {children}
    </div>
  )
}

function Caption({ children }: { children: ReactNode }) {
  return <span className={`${mono} min-w-0 text-label`}>{children}</span>
}

function SectionTitle({ title, children, icon }: { title: string; children?: ReactNode; icon: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className={`${heading} flex items-center gap-2.5`}>
        <span className="text-orchid-ink">
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      {children}
    </div>
  )
}

function Mix({ counts }: { counts: number[] }) {
  const total = counts.reduce((a, b) => a + b, 0)
  return (
    <div
      role="img"
      aria-label={`${counts[0]}% buy, ${counts[1]}% hold, ${counts[2]}% sell`}
      className="flex h-1.5 overflow-hidden rounded-full bg-panel"
    >
      {counts.map((n, i) => (
        <span
          key={i}
          style={{ width: `${total ? (n / total) * 100 : 0}%`, backgroundColor: voteColors[i] }}
        />
      ))}
    </div>
  )
}

function FluidHover() {
  const overlay = useRef<HTMLDivElement>(null)
  const bloom = useRef<HTMLDivElement>(null)
  const stipple = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const layer = overlay.current
    const root = layer?.parentElement
    const glow = bloom.current
    const dotsEl = stipple.current
    if (!layer || !root || !glow || !dotsEl) return

    const enabled = matchMedia("(any-hover: hover) and (prefers-reduced-motion: no-preference)")
    const target = { x: 0, y: 0 }
    const leading = { x: 0, y: 0 }
    const trailing = { x: 0, y: 0 }
    let frame = 0
    let visible = false
    let previousTime = 0
    let litCard: HTMLElement | null = null

    const draw = (time: number) => {
      frame = 0
      const dt = previousTime ? Math.min(time - previousTime, 32) : 16
      previousTime = time
      const glide = (point: typeof target, element: HTMLElement, ease: number) => {
        const t = 1 - Math.exp(-dt / ease)
        const dx = target.x - point.x
        const dy = target.y - point.y
        const moving = Math.abs(dx) + Math.abs(dy) > 0.25
        point.x = moving ? point.x + dx * t : target.x
        point.y = moving ? point.y + dy * t : target.y
        element.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
        return moving
      }
      const leadMoves = glide(leading, dotsEl, 68)
      const trailMoves = glide(trailing, glow, 155)
      if (leadMoves || trailMoves) frame = requestAnimationFrame(draw)
      else previousTime = 0
    }
    const hideHalo = () => {
      visible = false
      layer.dataset.active = "false"
      cancelAnimationFrame(frame)
      frame = 0
      previousTime = 0
    }
    const setLitCard = (card: HTMLElement | null) => {
      if (litCard === card) return
      litCard?.removeAttribute("data-lit")
      litCard = card
      litCard?.setAttribute("data-lit", "")
    }
    const hide = () => {
      hideHalo()
      setLitCard(null)
    }
    const move = (event: PointerEvent) => {
      const hovered = event.target instanceof Element ? event.target : null
      if (!enabled.matches || event.pointerType === "touch" || hovered?.closest("dialog")) {
        hide()
        return
      }
      const card = hovered?.closest<HTMLElement>("[data-hover-card]") ?? null
      if (card) {
        const rect = card.getBoundingClientRect()
        card.style.setProperty("--card-light-x", `${event.clientX - rect.left - card.clientLeft}px`)
        card.style.setProperty("--card-light-y", `${event.clientY - rect.top - card.clientTop}px`)
        setLitCard(card)
        if (visible) hideHalo()
        return
      }
      setLitCard(null)
      target.x = event.clientX
      target.y = event.clientY
      if (!visible) {
        Object.assign(leading, target)
        Object.assign(trailing, target)
        visible = true
        draw(performance.now())
        layer.dataset.active = "true"
      } else if (!frame) frame = requestAnimationFrame(draw)
    }

    root.addEventListener("pointermove", move, { passive: true })
    root.addEventListener("pointerleave", hide)
    root.addEventListener("pointercancel", hide)
    window.addEventListener("blur", hide)
    enabled.addEventListener("change", hide)
    return () => {
      root.removeEventListener("pointermove", move)
      root.removeEventListener("pointerleave", hide)
      root.removeEventListener("pointercancel", hide)
      window.removeEventListener("blur", hide)
      enabled.removeEventListener("change", hide)
      hide()
    }
  }, [])

  return (
    <div
      ref={overlay}
      aria-hidden="true"
      data-active="false"
      className="pointer-events-none fixed inset-0 z-[41] overflow-hidden opacity-0 transition-opacity duration-200 data-[active=true]:opacity-100 motion-reduce:hidden"
    >
      <div
        ref={bloom}
        className="absolute left-0 top-0 size-[min(48vw,300px)] bg-[radial-gradient(ellipse_at_center,var(--nt-hover-glow),transparent_69%)]"
      />
      <div
        ref={stipple}
        className="absolute left-0 top-0 size-[min(30vw,176px)] bg-[radial-gradient(circle,var(--nt-hover-dots)_1px,transparent_1.5px)] bg-[length:9px_9px] [mask-image:radial-gradient(ellipse,black,transparent_70%)]"
      />
    </div>
  )
}

const timeLeft = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, "0")}:${String(
    Math.max(0, seconds) % 60
  ).padStart(2, "0")}`
const istFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})
const money = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

type DemoStatus = {
  started: boolean
  active: boolean
  expired: boolean
  remaining_seconds: number
  duration_seconds: number
  request_access_email: string
}

type SectorRow = {
  sector: string
  label: string
  herd_score: number
  risk_level: string
  dominant_direction: string
  signal_count: number
  avg_confidence: number
  buy_pct: number
  hold_pct: number
  sell_pct: number
}

type SectorDetail = SectorRow & {
  camps: Record<string, { score: number; direction: string; risk_level: string; count: number; buy_pct: number; hold_pct: number; sell_pct: number }>
  camp_labels?: Record<string, string>
  recent_articles: { title: string; herd_score: number | null; risk_level: string | null; created_at: string }[]
}

type AgentSignal = {
  name: string
  label: string
  camp: string
  direction: string
  confidence: number
  sector: string
  sector_label: string
  impact: string
  timestamp: string
}

type NewsItem = {
  title: string
  excerpt: string
  herd_score: number | null
  risk_level: string | null
  time: string
}

type CampData = {
  overall_score: number
  dominant_direction: string
  risk_level: string
  total_agents_defined: number
  camp_labels: Record<string, string>
  camps: Record<string, { score: number; direction: string; risk_level: string; count: number; buy_pct: number; hold_pct: number; sell_pct: number }>
}

type CorrData = {
  correlation: number
  p_value: number
  pairs_available: number
  avg_return_high_herd: number
  ci_95_lower?: number
  ci_95_upper?: number
  scatter: { herd: number; return: number }[]
}

export default function Dashboard() {
  const [theme, setTheme] = useState<"light" | "dark">("light")
  const [sidebar, setSidebar] = useState(true)
  const [mobileNav, setMobileNav] = useState(false)
  const [active, setActive] = useState("overview")
  const [strip, setStrip] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const [sessionStart] = useState(Date.now())
  const [connection, setConnection] = useState<"connecting" | "streaming" | "offline">("connecting")
  const [running, setRunning] = useState(false)
  const [toast, setToast] = useState("")

  // 30-min server-backed demo state
  const [remaining, setRemaining] = useState(1800)
  const [durationSec, setDurationSec] = useState(1800)
  const [expired, setExpired] = useState(false)
  const [accessEmail, setAccessEmail] = useState("thisbug069@gmail.com")
  const [demoReady, setDemoReady] = useState(false)

  // Live backend data
  const [niftyPrice, setNiftyPrice] = useState(0)
  const [niftyTs, setNiftyTs] = useState<string | null>(null)
  const [herdScore, setHerdScore] = useState(0)
  const [herdRisk, setHerdRisk] = useState("LOW")
  const [articlesToday, setArticlesToday] = useState(0)
  const [signalsToday, setSignalsToday] = useState(0)
  const [herdSpark, setHerdSpark] = useState<number[]>([])
  const [niftySpark, setNiftySpark] = useState<number[]>([])
  const [trendSeries, setTrendSeries] = useState<{ t: string; v: number }[]>([])
  const [agentSignals, setAgentSignals] = useState<AgentSignal[]>([])
  const [agentDist, setAgentDist] = useState<number[]>([0, 0, 0])
  const [campData, setCampData] = useState<CampData | null>(null)
  const [sectorsList, setSectorsList] = useState<SectorRow[]>([])
  const [selectedSector, setSelectedSector] = useState("")
  const [sectorDetail, setSectorDetail] = useState<SectorDetail | null>(null)
  const [corrData, setCorrData] = useState<CorrData | null>(null)
  const [crossAgree, setCrossAgree] = useState(0)
  const [newsList, setNewsList] = useState<NewsItem[]>([])
  const [marketOpen, setMarketOpen] = useState(false)
  const [nextSnapSecs, setNextSnapSecs] = useState(0)

  // Filters & UI
  const [camp, setCamp] = useState<"all" | "core" | "sector" | "horizon">("all")
  const [range, setRange] = useState<"1D" | "7D" | "All">("All")
  const [accessOpen, setAccessOpen] = useState(false)
  const [role, setRole] = useState<"research" | "deploy">("research")
  const [reqName, setReqName] = useState("")
  const [reqEmail, setReqEmail] = useState("")
  const [reqNote, setReqNote] = useState("")
  const [reqSending, setReqSending] = useState(false)
  const [reqError, setReqError] = useState("")
  const [reqResult, setReqResult] = useState<{ emailSent: boolean; recipient: string; mailtoUrl: string } | null>(null)

  const dialog = useRef<HTMLDialogElement>(null)
  const menu = useRef<HTMLButtonElement>(null)

  // Theme matching homepage
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)")
    const read = () => {
      const saved = localStorage.getItem("nt_theme")
      setTheme(saved === "dark" || saved === "light" ? saved : media.matches ? "dark" : "light")
    }
    read()
    media.addEventListener("change", read)
    return () => media.removeEventListener("change", read)
  }, [])
  const dark = theme === "dark"
  const toggleTheme = () => {
    const next = dark ? "light" : "dark"
    localStorage.setItem("nt_theme", next)
    setTheme(next)
  }

  // Load all live data from Flask APIs
  const refreshAll = useCallback(async (campFilter: string = camp) => {
    try {
      const qs = campFilter !== "all" ? `?camp=${encodeURIComponent(campFilter)}` : ""
      const [
        niftyRes,
        herdRes,
        artsRes,
        sigsRes,
        histRes,
        trendRes,
        agentsRes,
        distRes,
        campRes,
        secRes,
        corrRes,
        crossRes,
        newsRes,
        schedRes,
      ] = await Promise.allSettled([
        fetch("/api/nifty-price"),
        fetch("/api/herd-score"),
        fetch("/api/articles-today"),
        fetch("/api/signals-count"),
        fetch("/api/herd-history"),
        fetch("/api/chart/herd-trend"),
        fetch(`/api/agent-signals${qs}`),
        fetch("/api/chart/agent-distribution"),
        fetch("/api/camp-herd-scores"),
        fetch("/api/sector-herd-scores"),
        fetch("/api/correlation-analytics"),
        fetch("/api/cross-model-agreement"),
        fetch("/api/recent-news"),
        fetch("/api/scheduler-status"),
      ])

      if (niftyRes.status === "fulfilled" && niftyRes.value.ok) {
        const d = await niftyRes.value.json()
        setNiftyPrice(Number(d.price || 0))
        setNiftyTs(d.timestamp || null)
      }
      if (herdRes.status === "fulfilled" && herdRes.value.ok) {
        const d = await herdRes.value.json()
        setHerdScore(Number(d.score || 0))
        setHerdRisk(d.risk_level || "LOW")
      }
      if (artsRes.status === "fulfilled" && artsRes.value.ok) {
        const d = await artsRes.value.json()
        setArticlesToday(Number(d.count || 0))
      }
      if (sigsRes.status === "fulfilled" && sigsRes.value.ok) {
        const d = await sigsRes.value.json()
        setSignalsToday(Number(d.count || 0))
      }
      if (histRes.status === "fulfilled" && histRes.value.ok) {
        const d = await histRes.value.json()
        setHerdSpark((d.herd || []).map((x: { score: number }) => Number(x.score || 0)))
        setNiftySpark((d.snapshots || []).map((x: { nifty_price: number }) => Number(x.nifty_price || 0)))
      }
      if (trendRes.status === "fulfilled" && trendRes.value.ok) {
        const arr = await trendRes.value.json()
        if (Array.isArray(arr)) setTrendSeries(arr)
      }
      if (agentsRes.status === "fulfilled" && agentsRes.value.ok) {
        const arr = await agentsRes.value.json()
        if (Array.isArray(arr)) setAgentSignals(arr)
      }
      if (distRes.status === "fulfilled" && distRes.value.ok) {
        const arr = await distRes.value.json()
        if (Array.isArray(arr)) {
          const map: Record<string, number> = { BUY: 0, HOLD: 0, SELL: 0 }
          arr.forEach((x: { direction: string; count: number }) => {
            map[(x.direction || "").toUpperCase()] = Number(x.count || 0)
          })
          setAgentDist([map.BUY, map.HOLD, map.SELL])
        }
      }
      if (campRes.status === "fulfilled" && campRes.value.ok) {
        setCampData(await campRes.value.json())
      }
      if (secRes.status === "fulfilled" && secRes.value.ok) {
        const d = await secRes.value.json()
        setSectorsList(Array.isArray(d.sectors) ? d.sectors : [])
      }
      if (corrRes.status === "fulfilled" && corrRes.value.ok) {
        setCorrData(await corrRes.value.json())
      }
      if (crossRes.status === "fulfilled" && crossRes.value.ok) {
        const d = await crossRes.value.json()
        setCrossAgree(Number(d.avg_cross_model_agreement || 0))
      }
      if (newsRes.status === "fulfilled" && newsRes.value.ok) {
        const arr = await newsRes.value.json()
        if (Array.isArray(arr)) setNewsList(arr)
      }
      if (schedRes.status === "fulfilled" && schedRes.value.ok) {
        const d = await schedRes.value.json()
        setMarketOpen(Boolean(d.market_open))
        setNextSnapSecs(Number(d.next_snapshot_secs || 0))
      }
    } catch {
      // ignore transient network errors
    }
  }, [camp])

  // Start / sync 30-min server-backed demo session
  const syncDemo = useCallback(async () => {
    try {
      const r = await fetch("/api/demo/status", { cache: "no-store" })
      if (!r.ok) return
      let d: DemoStatus = await r.json()
      if (!d.started) {
        const sr = await fetch("/api/demo/start", { method: "POST" })
        if (sr.ok) d = await sr.json()
      }
      setDurationSec(d.duration_seconds || 1800)
      setRemaining(d.remaining_seconds ?? 1800)
      setExpired(Boolean(d.expired || d.remaining_seconds <= 0))
      if (d.request_access_email) setAccessEmail(d.request_access_email)
      setDemoReady(true)
    } catch {
      setDemoReady(true)
    }
  }, [])

  useEffect(() => {
    void syncDemo()
    void refreshAll("all")
    const tick = setInterval(() => {
      setClock(Date.now())
      setRemaining((r) => {
        if (r <= 1) {
          setExpired(true)
          return 0
        }
        return r - 1
      })
      setNextSnapSecs((s) => (s > 0 ? s - 1 : 0))
    }, 1000)
    const syncTimer = setInterval(() => void syncDemo(), 30_000)
    const dataTimer = setInterval(() => void refreshAll(), 30_000)
    return () => {
      clearInterval(tick)
      clearInterval(syncTimer)
      clearInterval(dataTimer)
    }
  }, [syncDemo, refreshAll])

  // Live SSE feed
  useEffect(() => {
    const es = new EventSource("/api/live-feed")
    es.onopen = () => setConnection("streaming")
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === "pipeline_complete" || msg.type === "snapshot_complete") {
          setToast(msg.type === "pipeline_complete" ? "Pipeline complete · dashboard refreshed." : "New NIFTY 50 snapshot saved.")
          void refreshAll()
        } else if (msg.type === "pipeline_error") {
          setToast(`Pipeline error: ${msg.error || "check server logs"}`)
        }
      } catch {
        // ignore keepalive
      }
    }
    es.onerror = () => setConnection("offline")
    return () => es.close()
  }, [refreshAll])

  // Refresh agent signals when camp filter changes
  useEffect(() => {
    fetch(`/api/agent-signals${camp !== "all" ? `?camp=${encodeURIComponent(camp)}` : ""}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => {
        if (Array.isArray(arr)) setAgentSignals(arr)
      })
      .catch(() => {})
  }, [camp])

  // Sector drill-down
  useEffect(() => {
    if (!selectedSector) {
      setSectorDetail(null)
      return
    }
    fetch(`/api/sector-herd-score/${encodeURIComponent(selectedSector)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSectorDetail(d))
      .catch(() => setSectorDetail(null))
  }, [selectedSector])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(""), 4500)
    return () => clearTimeout(id)
  }, [toast])

  // Scrollspy
  useEffect(() => {
    const spy = () => {
      const ordered = ["overview", "agents", "sectors", "correlation", "news"]
      const match = ordered
        .filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 180)
        .at(-1)
      const bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      setActive(bottom ? "news" : match ?? "overview")
    }
    window.addEventListener("scroll", spy, { passive: true })
    window.addEventListener("resize", spy)
    spy()
    return () => {
      window.removeEventListener("scroll", spy)
      window.removeEventListener("resize", spy)
    }
  }, [])

  // Handle modal dialog open/close
  const showModal = accessOpen || expired
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (showModal && !el.open) el.showModal()
    if (!showModal && el.open) el.close()
  }, [showModal])

  // Derived chart series
  const slicedTrend = useMemo(() => {
    if (!trendSeries.length) return []
    if (range === "1D") return trendSeries.slice(-8)
    if (range === "7D") return trendSeries.slice(-24)
    return trendSeries
  }, [trendSeries, range])

  const trendValues = useMemo(() => slicedTrend.map((x) => Number(x.v || 0)), [slicedTrend])
  const trendLabels = useMemo(
    () => slicedTrend.map((x) => (x.t ? x.t.slice(range === "1D" ? 11 : 5, 16) : "")),
    [slicedTrend, range]
  )

  const scatterPoints = useMemo<Point[]>(
    () => (corrData?.scatter || []).map((p) => ({ x: Number(p.herd), y: Number(p.return) })),
    [corrData]
  )

  const signalVotes = useMemo(() => {
    const c = [0, 0, 0]
    agentSignals.forEach((s) => {
      const d = normDir(s.direction)
      if (d === "Buy") c[0]++
      else if (d === "Hold") c[1]++
      else c[2]++
    })
    return c
  }, [agentSignals])

  const totalDistVotes = agentDist[0] + agentDist[1] + agentDist[2]
  const quoteChange =
    niftySpark.length >= 2 && niftySpark[0] > 0
      ? ((niftyPrice || niftySpark[niftySpark.length - 1]) / niftySpark[0] - 1) * 100
      : 0

  async function runPipeline() {
    if (running || expired) return
    setRunning(true)
    setToast("Running live pipeline…")
    try {
      const r = await fetch("/api/run-pipeline", { method: "POST" })
      if (r.status === 403) {
        setExpired(true)
        throw new Error("Demo session expired")
      }
      if (!r.ok) throw new Error("Failed to start pipeline")
      setToast("Pipeline running in background — live updates via stream.")
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not run pipeline.")
    } finally {
      setRunning(false)
    }
  }

  async function submitAccess(e: FormEvent) {
    e.preventDefault()
    setReqError("")
    if (!reqName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reqEmail.trim()) || !reqNote.trim()) {
      setReqError("Please enter your name, a valid email, and a short note.")
      return
    }
    setReqSending(true)
    try {
      const r = await fetch("/api/request-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          name: reqName.trim(),
          email: reqEmail.trim(),
          detail: reqNote.trim(),
        }),
      })
      const d = await r.json()
      if (!r.ok || !d.ok) throw new Error(d.error || "Could not submit request.")
      setReqResult({
        emailSent: Boolean(d.email_sent),
        recipient: d.recipient || accessEmail,
        mailtoUrl: d.mailto_url || `mailto:${accessEmail}`,
      })
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Something went wrong.")
    } finally {
      setReqSending(false)
    }
  }

  const timeIst = istFmt.format(clock)
  const uptimeSecs = Math.floor((clock - sessionStart) / 1000)

  return (
    <div
      data-theme={theme}
      className="nt-demo min-h-screen bg-paper bg-[radial-gradient(circle,var(--nt-hair)_0.8px,transparent_0.9px)] bg-[length:22px_22px] font-monitor text-sm text-ink antialiased"
    >
      {!showModal && <FluidHover />}

      {/* Fixed 30-Minute Demo Bar */}
      <div className="fixed inset-x-0 top-0 z-50 flex h-[42px] items-center justify-between gap-2 border-b border-hair bg-card/90 px-3 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <a href="/" className="flex min-h-10 shrink-0 items-center gap-1.5 text-sm font-semibold">
            <Icon name="arrow" size={14} />
            NiftyTracker
          </a>
          <span className="h-4 w-px bg-hair" />
          <span className={`${mono} hidden items-center gap-2 text-orchid-ink min-[460px]:flex`}>
            <i className="size-2 animate-pulse rounded-full bg-orchid" />
            30-MIN DEMO
          </span>
          <span
            className={`${mono} whitespace-nowrap tabular-nums ${
              remaining < 300 ? "font-semibold text-orchid-ink" : "text-label"
            }`}
          >
            {demoReady ? (expired ? "EXPIRED" : `${timeLeft(remaining)} left`) : "Connecting"}
          </span>
        </div>
        <button
          onClick={() => {
            setReqResult(null)
            setAccessOpen(true)
          }}
          className="flex min-h-10 shrink-0 items-center text-xs font-semibold sm:text-sm"
        >
          <span className="flex items-center gap-1.5 rounded-full border border-hair bg-panel px-2.5 py-1 transition-colors hover:bg-orchid-wash sm:px-3">
            Request access <Icon name="up" size={13} />
          </span>
        </button>
        <div
          className={`pointer-events-none absolute bottom-0 left-0 h-0.5 transition-[width,background-color] duration-1000 ease-linear ${
            remaining < 300 ? "bg-red-500" : "bg-orchid"
          }`}
          style={{ width: `${Math.max(0, Math.min(100, (remaining * 100) / durationSec))}%` }}
        />
      </div>

      <div
        className={`grid w-full items-start gap-4 px-3 pt-[54px] sm:px-5 lg:gap-5 ${
          sidebar ? "lg:grid-cols-[224px_minmax(0,1fr)]" : "grid-cols-1"
        }`}
      >
        {mobileNav && (
          <button
            aria-label="Close navigation"
            className="fixed inset-0 z-[42] bg-black/35 lg:hidden"
            onClick={() => {
              setMobileNav(false)
              menu.current?.focus()
            }}
          />
        )}

        {/* Sidebar */}
        <aside
          id="demo-nav"
          className={`${
            mobileNav
              ? "fixed bottom-3 left-3 top-[54px] z-[43] flex w-[min(280px,calc(100vw-24px))]"
              : "hidden"
          } ${
            sidebar
              ? "lg:sticky lg:top-[54px] lg:z-auto lg:flex lg:h-[calc(100dvh-68px)] lg:w-auto"
              : "lg:hidden"
          } min-h-0 flex-col overflow-auto rounded-2xl border border-hair bg-card/95 p-3 shadow-[0_4px_24px_rgba(30,22,42,0.045)] backdrop-blur-xl`}
        >
          <a href="/" className="flex items-center gap-2 px-1 py-2">
            <Mark />
            <div>
              <div className="text-sm font-extrabold tracking-[0.075em]">NIFTYTRACKER</div>
              <Caption>Research terminal</Caption>
            </div>
          </a>

          <div className="mx-1 mb-5 mt-4 rounded-xl border border-hair bg-paper/80 px-3 py-2.5">
            <div className={`${mono} flex items-center gap-2 ${marketOpen ? "text-orchid-ink" : "text-label"}`}>
              <i className={`size-2 rounded-full ${marketOpen ? "bg-orchid animate-pulse" : "bg-muted"}`} />
              {marketOpen ? "MARKET OPEN" : "MARKET CLOSED"}
            </div>
            <div className="mt-1 font-telemetry text-sm tabular-nums">
              {timeIst} <span className="text-label">IST</span>
            </div>
          </div>

          <nav aria-label="Dashboard sections" className="space-y-1">
            <div className="px-2 pb-2">
              <Caption>Workspace</Caption>
            </div>
            {nav.map(([id, title, icon]) => (
              <a
                key={id}
                aria-current={id === active ? "location" : undefined}
                href={`#${id}`}
                onClick={() => {
                  setActive(id)
                  if (mobileNav) setMobileNav(false)
                }}
                className={`flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${
                  active === id ? "bg-primary text-on-primary" : "text-soft hover:bg-orchid-wash hover:text-ink"
                }`}
              >
                <Icon name={icon} size={16} />
                <span className="flex-1">{title}</span>
                {active === id && <Icon name="right" size={13} />}
              </a>
            ))}
          </nav>

          <div className="mt-auto px-1 pt-6">
            <div className="space-y-2.5 border-t border-hair pt-4">
              <div className={`${mono} flex items-center gap-2 text-orchid-ink`}>
                <Icon name="activity" size={15} />
                Session telemetry
              </div>
              <dl className="space-y-2 font-telemetry text-xs text-label tabular-nums">
                <div className="flex justify-between gap-1">
                  <dt>Session uptime</dt>
                  <dd className="text-ink">{timeLeft(uptimeSecs)}</dd>
                </div>
                <div className="flex justify-between gap-1">
                  <dt>Next snapshot</dt>
                  <dd className="text-ink">{nextSnapSecs > 0 ? timeLeft(nextSnapSecs) : "Idle"}</dd>
                </div>
                <div className="flex justify-between gap-1">
                  <dt>Live stream</dt>
                  <dd className="text-ink">{connection === "streaming" ? "Active" : "Syncing"}</dd>
                </div>
              </dl>
              <div className="space-y-1.5 border-t border-hair py-3">
                <div className={`${mono} text-label`}>
                  Agent panel: <span className="text-ink">{campData?.total_agents_defined ?? 16} active</span>
                </div>
                <div className={`${mono} text-label`}>
                  Engine: <span className="text-ink">LLM agents</span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="min-w-0">
          <header className="sticky top-[42px] z-40 rounded-b-[14px] border border-hair bg-card/90 px-2 shadow-[0_4px_18px_rgba(30,22,42,0.035)] backdrop-blur-xl sm:px-3 lg:rounded-[14px]">
            <div className="flex min-h-[56px] items-center justify-between gap-2 py-1.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  ref={menu}
                  aria-label="Toggle sidebar"
                  aria-controls="demo-nav"
                  onClick={() =>
                    matchMedia("(min-width: 1024px)").matches ? setSidebar(!sidebar) : setMobileNav(!mobileNav)
                  }
                  className={`${control} w-10 shrink-0 !px-0`}
                >
                  <Icon name="menu" />
                </button>
                <div className={`${mono} hidden truncate text-label md:block`}>
                  <span className="text-ink">NiftyTracker</span> <span className="px-1 text-orchid-ink">//</span> AI Herding Surveillance
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  className={`${control} w-10 !px-0`}
                  aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
                  aria-pressed={dark}
                  onClick={toggleTheme}
                >
                  <Icon name={dark ? "sun" : "moon"} />
                </button>
                <button
                  className={`${control} max-sm:w-10 max-sm:!px-0`}
                  aria-label="Analytics Strip"
                  aria-expanded={strip}
                  aria-controls="analytics-strip"
                  onClick={() => setStrip(!strip)}
                >
                  <Icon name="strip" />
                  <span className="hidden sm:inline">Analytics Strip</span>
                  <span className={`hidden transition-transform sm:block ${strip ? "rotate-180" : ""}`}>
                    <Icon name="down" size={13} />
                  </span>
                </button>
                <button disabled={running || expired} onClick={runPipeline} className={primary}>
                  <Icon name="play" size={14} />
                  {running ? "Starting…" : "Run Pipeline"}
                </button>
              </div>
            </div>

            <div id="analytics-strip" hidden={!strip} className="grid grid-cols-2 gap-2 border-t border-hair py-3 lg:grid-cols-4">
              {[
                ["Avg. return · Herd ≥75%", corrData ? `${corrData.avg_return_high_herd.toFixed(2)}%` : "—"],
                ["Cross-model agreement", crossAgree ? `${crossAgree.toFixed(1)}%` : "—"],
                ["Pearson r · snapshot pairs", corrData ? `${corrData.correlation.toFixed(3)} · n=${corrData.pairs_available}` : "—"],
                ["Market consensus risk", normTier(herdRisk, herdScore)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-hair bg-paper p-3">
                  <Caption>{label}</Caption>
                  <div className="mt-1 text-base font-bold tabular-nums">{value}</div>
                </div>
              ))}
            </div>
          </header>

          <main className="min-w-0">
            {/* Overview Hero */}
            <section id="overview" tabIndex={-1} className="scroll-mt-32 outline-none">
              <div className="relative flex min-h-[164px] items-end justify-between gap-3 py-6 sm:min-h-[180px]">
                <div className="relative z-10">
                  <div className={`${mono} mb-3 flex items-center gap-2 text-orchid-ink`}>
                    <span className="h-px w-6 bg-orchid" /> NSE / MARKET INTELLIGENCE
                  </div>
                  <h1 className="text-[clamp(2rem,4vw,3.9rem)] font-semibold leading-[.99] tracking-[-0.07em]">
                    Monitoring <span className="text-orchid-ink">Dashboard</span>
                  </h1>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-soft sm:text-base">
                    Live sentiment, sector-wise herding, and 16-agent consensus across the NIFTY 50.
                  </p>
                </div>
                <div className="pointer-events-none absolute bottom-4 right-10 hidden h-[150px] w-[226px] text-orchid-ink min-[1100px]:block 2xl:right-24">
                  <Mark orb />
                </div>
                <div className={`${mono} z-10 mb-0.5 hidden shrink-0 items-center gap-2 rounded-full border border-orchid/25 bg-orchid-wash px-3 py-2 text-orchid-ink sm:flex`}>
                  <i className="size-2 rounded-full bg-orchid" /> {connection === "streaming" ? "Live stream" : "Live data"}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 min-[1100px]:grid-cols-4">
                <Card className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Caption>NIFTY 50</Caption>
                    <span className="text-orchid-ink">
                      <Icon name="activity" />
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <strong className="text-[clamp(1.65rem,2.4vw,2.45rem)] leading-none font-semibold tracking-[-0.06em] tabular-nums">
                      {niftyPrice > 0 ? money.format(niftyPrice) : "—"}
                    </strong>
                    {niftySpark.length >= 2 && (
                      <span className="text-sm font-semibold text-orchid-ink">
                        {quoteChange >= 0 ? "+" : ""}
                        {quoteChange.toFixed(2)}%
                      </span>
                    )}
                  </div>
                  <Spark data={niftySpark} color="#9254b2" />
                  <p className="mt-2 text-xs text-label">{niftyTs ? `Updated ${niftyTs}` : "Awaiting snapshot"}</p>
                </Card>

                <Card className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Caption>Weighted Herd Score</Caption>
                    <span className="text-orchid-ink">
                      <Icon name="layers" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <strong className="text-[clamp(1.75rem,2.5vw,2.55rem)] leading-none font-semibold tracking-[-0.06em] tabular-nums">
                      {herdScore.toFixed(1)}
                      <span className="ml-0.5 text-xl">%</span>
                    </strong>
                    <Gauge value={herdScore} />
                  </div>
                  <Spark data={herdSpark} color="#b45fd6" />
                  <div className="mt-1">
                    <Pill value={normTier(herdRisk, herdScore)} />
                  </div>
                </Card>

                <Card className="flex flex-col p-4">
                  <div className="flex justify-between gap-2">
                    <Caption>Today&apos;s Articles</Caption>
                    <span className="text-orchid-ink">
                      <Icon name="news" />
                    </span>
                  </div>
                  <strong className="mt-4 text-[clamp(2.35rem,3vw,3.2rem)] leading-none font-semibold tracking-[-0.07em] tabular-nums">
                    {articlesToday}
                  </strong>
                  <div className="mt-auto pt-4 text-xs text-label">
                    <span className="mb-2 block h-px bg-hair" />
                    Deduplicated market articles
                  </div>
                </Card>

                <Card className="flex flex-col p-4">
                  <div className="flex justify-between gap-2">
                    <Caption>Today&apos;s Agent Signals</Caption>
                    <span className="shrink-0 text-orchid-ink">
                      <Icon name="users" />
                    </span>
                  </div>
                  <strong className="mt-4 text-[clamp(2.35rem,3vw,3.2rem)] leading-none font-semibold tracking-[-0.07em] tabular-nums">
                    {signalsToday}
                  </strong>
                  <div className="mt-auto pt-4 text-xs text-label">
                    <span className="mb-2 block h-px bg-hair" />
                    Across 3 agent camps (16 agents)
                  </div>
                </Card>
              </div>
            </section>

            {/* Trend & Agent Signals */}
            <section
              id="agents"
              tabIndex={-1}
              className="mt-4 grid scroll-mt-32 gap-4 outline-none min-[1100px]:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]"
            >
              <Card className="p-4 sm:p-5">
                <SectionTitle title="Herd Score Trend" icon="activity">
                  <div aria-label="Trend range" className="flex rounded-lg border border-hair bg-paper p-0.5">
                    {(["1D", "7D", "All"] as const).map((r) => (
                      <button
                        key={r}
                        aria-pressed={range === r}
                        onClick={() => setRange(r)}
                        className={`${mono} min-h-9 min-w-10 rounded-md px-2 ${
                          range === r ? "bg-primary text-on-primary" : "text-label hover:bg-orchid-wash"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </SectionTitle>
                <p className="mb-4 mt-1 text-sm text-label">Weighted consensus across market snapshots</p>
                <div className="h-[225px] sm:h-[245px]">
                  <ChartPanel mode="line" values={trendValues} labels={trendLabels} dark={dark} />
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-hair pt-3">
                  <span className="flex items-center gap-2 text-sm text-soft">
                    <i className="h-0.5 w-4 bg-orchid" /> Weighted Herd Score
                  </span>
                  <Caption>{range === "All" ? "All snapshots" : `Last ${range}`}</Caption>
                </div>
              </Card>

              <Card className="p-4 sm:p-5">
                <SectionTitle title="Agent Signals" icon="users">
                  <span className={`${mono} rounded-full bg-orchid-wash px-2 py-1 text-orchid-ink`}>
                    {agentSignals.length} shown
                  </span>
                </SectionTitle>
                <div className="mb-2 mt-2 flex items-center justify-between gap-2">
                  <p className="text-sm text-label">Latest votes by agent persona</p>
                  <select
                    value={camp}
                    onChange={(e) => setCamp(e.target.value as typeof camp)}
                    className={`${control} !min-h-9 max-w-36 !px-2 text-xs`}
                    aria-label="Filter signals by camp"
                  >
                    <option value="all">All camps</option>
                    <option value="core">Core (5)</option>
                    <option value="sector">Sector (8)</option>
                    <option value="horizon">Horizon (3)</option>
                  </select>
                </div>
                <div className="mb-2 grid grid-cols-3 gap-2">
                  {(["Buy", "Hold", "Sell"] as Direction[]).map((d, i) => (
                    <div key={d} className="rounded-lg border border-hair bg-paper px-2 py-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <Pill value={d} />
                        <span className="font-semibold tabular-nums">{signalVotes[i]}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="max-h-[205px] overflow-auto pr-1" tabIndex={0}>
                  {agentSignals.length ? (
                    agentSignals.map((a, idx) => (
                      <div
                        key={`${a.name}-${idx}`}
                        className="flex min-h-[58px] items-center justify-between gap-2 border-b border-hair py-2 last:border-0"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold leading-tight">{a.label}</div>
                          <div className="mt-1 text-xs text-label uppercase">
                            {a.camp} · {a.sector_label}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right text-xs leading-tight tabular-nums">
                            <div>{a.confidence}% conf.</div>
                            <div className="mt-0.5 text-label">{a.impact}</div>
                          </div>
                          <Pill value={normDir(a.direction)} />
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="py-8 text-center text-xs text-label">No signals in this camp yet.</p>
                  )}
                </div>
              </Card>
            </section>

            {/* Sector-wise Herd Score & 16 Agents / 3 Camps */}
            <section
              id="sectors"
              tabIndex={-1}
              className="mt-4 grid scroll-mt-32 gap-4 outline-none xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            >
              <Card className="p-4 sm:p-5">
                <SectionTitle title="Sector-wise Herd Score" icon="layers">
                  <select
                    value={selectedSector}
                    onChange={(e) => setSelectedSector(e.target.value)}
                    className={`${control} !min-h-9 max-w-[148px] !px-2 text-xs`}
                    aria-label="Drill down by sector"
                  >
                    <option value="">Drill down</option>
                    {sectorsList.map((s) => (
                      <option key={s.sector} value={s.sector}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </SectionTitle>
                <p className="mb-3 mt-1 text-sm text-label">Risk and vote mix across tracked NSE sectors</p>
                <div className="overflow-x-auto" tabIndex={0}>
                  <table className="w-full min-w-[590px] text-left text-sm">
                    <thead className={`${mono} border-y border-hair bg-paper text-label`}>
                      <tr>
                        {["Sector", "Herd %", "Risk Level", "Dominant", "Signals", "Mix B/H/S"].map((lbl) => (
                          <th scope="col" className="px-2 py-3" key={lbl}>
                            {lbl}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sectorsList.map((s) => {
                        const expanded = selectedSector === s.sector
                        return (
                          <Fragment key={s.sector}>
                            <tr
                              onClick={() => setSelectedSector(expanded ? "" : s.sector)}
                              className={`cursor-pointer border-b border-hair ${
                                expanded ? "bg-orchid-wash" : "hover:bg-paper"
                              }`}
                            >
                              <th scope="row" className="px-2 text-left">
                                <button
                                  type="button"
                                  aria-expanded={expanded}
                                  className="flex min-h-11 w-full items-center gap-2 whitespace-nowrap text-left font-semibold"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setSelectedSector(expanded ? "" : s.sector)
                                  }}
                                >
                                  <span className={expanded ? "rotate-90 transition-transform" : "transition-transform"}>
                                    <Icon name="right" size={13} />
                                  </span>
                                  {s.label}
                                </button>
                              </th>
                              <td className="px-2 font-semibold tabular-nums">{s.herd_score.toFixed(1)}%</td>
                              <td className="px-2">
                                <Pill value={normTier(s.risk_level, s.herd_score)} />
                              </td>
                              <td className="px-2">
                                {s.signal_count > 0 ? <Pill value={normDir(s.dominant_direction)} /> : "—"}
                              </td>
                              <td className="px-2 tabular-nums">{s.signal_count}</td>
                              <td className="min-w-28 px-2">
                                {s.signal_count > 0 ? (
                                  <>
                                    <span className="mb-1 block text-xs tabular-nums">
                                      {s.buy_pct}% / {s.hold_pct}% / {s.sell_pct}%
                                    </span>
                                    <Mix counts={[s.buy_pct, s.hold_pct, s.sell_pct]} />
                                  </>
                                ) : (
                                  <span className="text-xs text-label">—</span>
                                )}
                              </td>
                            </tr>
                            {expanded && sectorDetail && sectorDetail.sector === s.sector && (
                              <tr>
                                <td colSpan={6} className="border-b border-hair bg-paper/75 p-4">
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                    {(["core", "sector", "horizon"] as const).map((ck) => {
                                      const info = sectorDetail.camps?.[ck]
                                      return (
                                        <div key={ck} className="rounded-lg border border-hair bg-card p-3">
                                          <Caption>{sectorDetail.camp_labels?.[ck] || ck}</Caption>
                                          <div className="mt-1 text-sm font-semibold tabular-nums">
                                            {info ? `${info.score.toFixed(1)}% · ${info.direction}` : "No signals"}
                                          </div>
                                          <div className="mt-1 text-xs text-label">
                                            {info ? `${info.count} signals · B ${info.buy_pct}% / H ${info.hold_pct}% / S ${info.sell_pct}%` : "0 signals"}
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                  {sectorDetail.recent_articles?.length > 0 && (
                                    <div className="mt-3 space-y-1">
                                      <Caption>Recent tagged articles</Caption>
                                      {sectorDetail.recent_articles.slice(0, 3).map((art) => (
                                        <div key={art.title} className="truncate text-xs text-soft">
                                          • {art.title}{" "}
                                          {art.herd_score != null ? `(${Number(art.herd_score).toFixed(1)}% ${art.risk_level})` : ""}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <Card className="p-4 sm:p-5">
                  <SectionTitle title="16 Agents · 3 Camps" icon="users">
                    <span className={`${mono} rounded-full bg-orchid-wash px-2 py-1 text-orchid-ink`}>
                      LLM Engine
                    </span>
                  </SectionTitle>
                  <div className="my-3 flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", "All 16"],
                        ["core", "Core 5"],
                        ["sector", "Sector 8"],
                        ["horizon", "Horizon 3"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        aria-pressed={camp === k}
                        onClick={() => setCamp(k)}
                        className={`min-h-9 rounded-full border border-hair px-2.5 text-xs font-semibold ${
                          camp === k ? "bg-primary text-on-primary" : "bg-paper hover:bg-orchid-wash"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {(["core", "sector", "horizon"] as const)
                      .filter((c) => camp === "all" || camp === c)
                      .map((c) => {
                        const info = campData?.camps?.[c]
                        const title = campData?.camp_labels?.[c] || c
                        return (
                          <div key={c} className="rounded-xl border border-hair bg-paper p-3">
                            <div className="flex items-center justify-between gap-2">
                              <strong>{title}</strong>
                              <span className="text-xs tabular-nums text-label">
                                {info ? `${info.score.toFixed(1)}% · ${info.count} sig.` : "0 sig."}
                              </span>
                            </div>
                            <div className="mt-2">
                              <Mix counts={info ? [info.buy_pct, info.hold_pct, info.sell_pct] : [0, 0, 0]} />
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </Card>

                <Card className="p-4 sm:p-5">
                  <SectionTitle title="Agent Direction" icon="bars" />
                  <div className="mt-4 flex items-center gap-4">
                    <div className="relative size-[108px] shrink-0">
                      <ChartPanel mode="doughnut" values={agentDist} dark={dark} />
                      <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                        <strong className="text-2xl font-semibold tabular-nums">{totalDistVotes}</strong>
                        <Caption>Votes</Caption>
                      </div>
                    </div>
                    <div className="flex-1 space-y-2">
                      {(["Buy", "Hold", "Sell"] as Direction[]).map((d, i) => (
                        <div key={d} className="flex items-center justify-between gap-2">
                          <Pill value={d} />
                          <span className="tabular-nums">
                            {totalDistVotes > 0 ? Math.round((agentDist[i] / totalDistVotes) * 100) : 0}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </Card>
              </div>
            </section>

            {/* Correlation Engine */}
            <section id="correlation" tabIndex={-1} className="mt-4 scroll-mt-32 outline-none">
              <Card className="p-4 sm:p-5">
                <SectionTitle title="Research Correlation Engine" icon="scatter" />
                <p className="mt-1 text-sm text-label">Herd Score vs. forward NIFTY 50 return · live snapshot pairs</p>
                <div className="my-3 flex flex-wrap gap-2">
                  {[
                    `Pearson r: ${corrData ? corrData.correlation.toFixed(4) : "—"}`,
                    `p-value: ${corrData ? corrData.p_value.toFixed(4) : "—"}`,
                    `Pairs (n): ${corrData?.pairs_available ?? 0}`,
                  ].map((label) => (
                    <span key={label} className={`${mono} rounded-full border border-hair bg-paper px-2.5 py-1.5 text-label`}>
                      {label}
                    </span>
                  ))}
                </div>
                {scatterPoints.length >= 2 ? (
                  <div className="h-[260px] sm:h-[300px]">
                    <ChartPanel mode="scatter" points={scatterPoints} dark={dark} />
                  </div>
                ) : (
                  <p className="grid min-h-44 place-content-center rounded-xl border border-dashed border-hair bg-paper p-5 text-center text-label">
                    Not enough paired Herd Scores and forward returns to calculate correlation yet.
                  </p>
                )}
                <p className="mt-3 border-t border-hair pt-3 text-xs text-label">
                  Correlation does not imply causation. Early samples reflect exploratory market observations.
                </p>
              </Card>
            </section>

            {/* Financial News Wire */}
            <section id="news" tabIndex={-1} className="mt-4 scroll-mt-32 outline-none">
              <Card className="p-4 sm:p-5">
                <SectionTitle title="Financial News Wire" icon="news" />
                <p className="mb-3 mt-1 text-sm text-label">Recent deduplicated articles and weighted Herd Scores</p>
                {newsList.length ? (
                  <ul>
                    {newsList.map((a, i) => (
                      <li
                        key={`${a.title}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 border-t border-hair py-3.5 sm:flex-nowrap"
                      >
                        <div className="min-w-0">
                          <Caption>{a.time}</Caption>
                          <h3 className="mt-1 font-semibold">{a.title}</h3>
                          <p className="mt-1 text-sm text-label">{a.excerpt}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <strong className="tabular-nums">
                            {a.herd_score != null ? `${Number(a.herd_score).toFixed(1)}%` : "—"}
                          </strong>
                          {a.risk_level && <Pill value={normTier(a.risk_level, a.herd_score ?? 0)} />}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-8 text-center text-xs text-label">No ingested articles yet.</p>
                )}
              </Card>
            </section>

            <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-hair py-5 text-sm text-label">
              <Caption>NiftyTracker · Live Monitor</Caption>
              <span>Exploratory research only — not investment or financial advice.</span>
            </footer>
          </main>
        </div>
      </div>

      {/* Toast Notification */}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-50 max-w-[calc(100vw-32px)]">
        {toast && (
          <div className="flex items-center gap-2 rounded-xl border border-orchid/30 bg-card/95 py-2 pl-3 pr-1 shadow-lg backdrop-blur-xl">
            <span className="text-orchid-ink">
              <Icon name="activity" />
            </span>
            <span className="text-xs font-medium">{toast}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setToast("")}
              className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-orchid-wash"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Request Access / 30-Minute Expired Lock Modal */}
      <dialog
        ref={dialog}
        aria-labelledby="access-title"
        onCancel={(event) => {
          event.preventDefault()
          if (!expired) setAccessOpen(false)
        }}
        className="fixed inset-0 z-[70] m-auto max-h-[calc(100dvh-24px)] w-[min(520px,calc(100%-24px))] overflow-auto rounded-[16px] border border-hair bg-card p-5 text-ink shadow-xl backdrop:bg-black/45 backdrop:backdrop-blur-md sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <Caption>{expired ? "Session ended · 00:00" : "NiftyTracker / Extended access"}</Caption>
            <h2 id="access-title" className="mt-1 text-2xl font-semibold tracking-[-0.04em] sm:text-3xl">
              {expired ? "Your demo has ended" : "Request access"}
            </h2>
          </div>
          {!expired && (
            <button
              aria-label="Close access request"
              onClick={() => setAccessOpen(false)}
              className={`${control} size-10 !px-0`}
            >
              <Icon name="close" />
            </button>
          )}
        </div>

        {reqResult ? (
          <div className="mt-5 rounded-xl border border-hair bg-paper p-4">
            <h3 className="text-base font-semibold">
              {reqResult.emailSent ? "Request sent" : "Request saved"}
            </h3>
            <p className="mt-1.5 text-sm text-soft">
              {reqResult.emailSent
                ? `Your request was emailed to ${reqResult.recipient}. Expect a reply at ${reqEmail.trim()}.`
                : `Your request is saved. Direct email isn't configured on the server yet—click below to email ${reqResult.recipient} directly.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!reqResult.emailSent && (
                <a href={reqResult.mailtoUrl} className={primary}>
                  Send via email app <Icon name="up" size={14} />
                </a>
              )}
              {!expired && (
                <button type="button" onClick={() => setAccessOpen(false)} className={control}>
                  Return to demo
                </button>
              )}
              <a href="/" className={control}>
                Back to landing page
              </a>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-4 mt-2 text-sm text-soft">
              Tell us how you plan to use NiftyTracker. Requests are routed to {accessEmail}.
            </p>
            <form onSubmit={submitAccess} className="space-y-3" noValidate>
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="sr-only">Select access track</legend>
                {(
                  [
                    ["research", "Research", "Explore signals and data"],
                    ["deploy", "Deployment", "Self-host or team use"],
                  ] as const
                ).map(([v, title, desc]) => (
                  <label
                    key={v}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 ${
                      role === v ? "border-orchid bg-orchid-wash" : "border-hair bg-paper"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-semibold">
                      <input
                        type="radio"
                        name="role"
                        checked={role === v}
                        onChange={() => setRole(v)}
                        value={v}
                        className="accent-orchid"
                      />
                      {title}
                    </span>
                    <span className="mt-1 block text-xs text-label">{desc}</span>
                  </label>
                ))}
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium">
                  Name
                  <input
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    required
                    autoComplete="name"
                    className={field}
                  />
                </label>
                <label className="text-xs font-medium">
                  Email
                  <input
                    type="email"
                    value={reqEmail}
                    onChange={(e) => setReqEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className={field}
                  />
                </label>
              </div>
              <label className="block text-xs font-medium">
                Note
                <textarea
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  rows={3}
                  required
                  className={field}
                  placeholder="How you'd like to use NiftyTracker or a link to your work"
                />
              </label>
              {reqError && (
                <p role="alert" className="text-xs text-red-500">
                  {reqError}
                </p>
              )}
              <button type="submit" disabled={reqSending} className={`${primary} w-full`}>
                {reqSending ? "Sending…" : "Send access request"} <Icon name="up" size={14} />
              </button>
            </form>
          </>
        )}

        <a href="/" className="mt-4 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-orchid-ink underline underline-offset-4">
          <Icon name="arrow" size={14} /> Back to NiftyTracker
        </a>
      </dialog>
    </div>
  )
}
