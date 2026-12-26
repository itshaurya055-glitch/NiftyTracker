"use client"
import * as React from "react"

// Core visual engine extracted from stipple-orb-landing (MIT, Kedhareswer Naidu)
// Unused stock portrait base64 blobs and placeholder stories removed.

export const PALETTES = {
  ember: { accent: "#f0883e", button: "#1f2c4a", onButton: "#ffffff", mint: "#d4f0d0", cream: "#f6efc6", sky: "#d7ebf8" },
  lagoon: { accent: "#1aa59a", button: "#123b3a", onButton: "#ffffff", mint: "#d2efe9", cream: "#efeccd", sky: "#d3e6f3" },
  orchid: { accent: "#b45fd6", button: "#2b1f45", onButton: "#ffffff", mint: "#e3e9d2", cream: "#f5e7d3", sky: "#e4dcf6" },
}

export type Rgb = [number, number, number]
/** Seeded PRNG, so every orb and chart draws the same on every load. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * n points spread evenly over a unit sphere (the Fibonacci lattice), each with
 * a radius jitter so the edge reads as grain, and a dither threshold that
 * decides how lit it must be before it shows. Packed as x, y, z, r, u.
 */
function fibSphere(n: number, seed: number) {
  const rnd = mulberry32(seed)
  const out = new Float32Array(n * 5)
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2
    const r = Math.sqrt(1 - y * y)
    const th = golden * i + (rnd() - 0.5) * 0.35
    out[i * 5] = Math.cos(th) * r
    out[i * 5 + 1] = y
    out[i * 5 + 2] = Math.sin(th) * r
    const j = rnd()
    out[i * 5 + 3] = 1 + j * j * j * 0.16 - 0.015
    out[i * 5 + 4] = rnd()
  }
  return out
}

/** Rotate a point by yaw (around y) then pitch (around x). */
function rotate(x: number, y: number, z: number, cy: number, sy: number, cx: number, sx: number, out: number[]) {
  const x1 = x * cy + z * sy
  const z1 = -x * sy + z * cy
  out[0] = x1
  out[1] = y * cx - z1 * sx
  out[2] = y * sx + z1 * cx
  return out
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The light falls from the upper right and a little in front. */
const LIGHT = (() => {
  const v = [0.5, -0.72, 0.48]
  const l = Math.hypot(v[0], v[1], v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
})()

/** How lit a surface point is, and how likely its dot is to show there. */
function shade(x: number, y: number, z: number) {
  const lit = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]
  return { lit, density: 0.1 + 0.9 * smooth(-0.7, 0.75, lit) }
}

function hexToRgb(hex: string): Rgb {
  let h = hex.trim().replace(/^#/, "")
  if (h.length === 3) h = h.split("").map((c) => c + c).join("")
  const n = parseInt(h.slice(0, 6), 16)
  if (!Number.isFinite(n) || h.length < 6) return [128, 128, 128]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Count colour steps from a to b, as css strings. */
function ramp(a: Rgb, b: Rgb, steps: number) {
  const out: string[] = []
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 1 : i / (steps - 1)
    out.push("rgb(" + Math.round(a[0] + (b[0] - a[0]) * t) + "," + Math.round(a[1] + (b[1] - a[1]) * t) + "," + Math.round(a[2] + (b[2] - a[2]) * t) + ")")
  }
  return out
}

/** Angular spans for values around a ring, starting at the top, with a gap between them (radians). */
export function ringArcs(values: number[], gap: number, start = -Math.PI / 2, sweep = Math.PI * 2) {
  const sum = values.reduce((a, b) => a + Math.max(0, b), 0) || 1
  const room = Math.max(0, sweep - gap * values.length)
  let a = start + gap / 2
  return values.map((v) => {
    const w = (Math.max(0, v) / sum) * room
    const arc = { a0: a, a1: a + w, mid: a + w / 2 }
    a += w + gap
    return arc
  })
}

/** A ring segment as an SVG path. */
export function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const f = (n: number) => Math.round(n * 100) / 100
  const large = a1 - a0 > Math.PI ? 1 : 0
  const p = (r: number, a: number) => f(cx + r * Math.cos(a)) + " " + f(cy + r * Math.sin(a))
  return "M" + p(r1, a0) + " A" + r1 + " " + r1 + " 0 " + large + " 1 " + p(r1, a1) + " L" + p(r0, a1) + " A" + r0 + " " + r0 + " 0 " + large + " 0 " + p(r0, a0) + " Z"
}

/** `*muted*` runs become flagged parts. */
export function twoTone(text: string) {
  const parts: { text: string; muted: boolean }[] = []
  text.split(/(\*[^*]+\*)/).forEach((s) => {
    if (!s) return
    if (s.length > 2 && s[0] === "*" && s[s.length - 1] === "*") parts.push({ text: s.slice(1, -1), muted: true })
    else parts.push({ text: s, muted: false })
  })
  return parts
}

export function isEmail(s: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())
}

export function nextIndex(i: number, key: string, n: number) {
  if (key === "ArrowRight" || key === "ArrowDown") return (i + 1) % n
  if (key === "ArrowLeft" || key === "ArrowUp") return (i - 1 + n) % n
  if (key === "Home") return 0
  if (key === "End") return n - 1
  return -1
}

/** Points for the horizon: a half-disc of dots rising from the bottom edge, densest at its centre. */
function horizonPoints(n: number, seed: number) {
  const rnd = mulberry32(seed)
  const out = new Float32Array(n * 5)
  for (let i = 0; i < n; i++) {
    // Box-Muller for a soft radial falloff
    const g = Math.sqrt(-2 * Math.log(1 - rnd() * 0.999)) * 0.42
    const a = Math.PI + rnd() * Math.PI
    out[i * 5] = Math.cos(a) * g
    out[i * 5 + 1] = Math.sin(a) * g
    out[i * 5 + 2] = rnd()
    out[i * 5 + 3] = 0.4 + rnd() * 0.6
    out[i * 5 + 4] = rnd()
  }
  return out
}
// #endregion logic

export const LOGO_DOTS = (() => {
  const out: { x: number; y: number; hot: boolean }[] = []
  for (let gy = 0; gy < 6; gy++)
    for (let gx = 0; gx < 6; gx++) {
      const x = 2.6 + gx * 3.1
      const y = 2.6 + gy * 3.1
      const d = Math.hypot(x - 10.35, y - 10.35)
      if (d < 9) out.push({ x, y, hot: x - y > 1.5 })
    }
  return out
})()

export const FONT = '"Inter", "Inter Tight", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
export const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace'

export const SOL_CSS = `
.sol-root{--sol-paper:#efefed;--sol-panel:#e8e8e5;--sol-card:#f8f8f6;--sol-ink:#141414;--sol-soft:#4a4a47;--sol-muted:#9a9a95;--sol-line:rgba(20,20,20,.09);--sol-line2:rgba(20,20,20,.16);--sol-shadow:0 1px 2px rgba(20,20,20,.06),0 8px 24px -12px rgba(20,20,20,.18);--sol-nav:64px;--sol-dotc:rgba(20,20,20,.16);--sol-btn:var(--sol-button);--sol-on-btn:var(--sol-on-button);
position:relative;min-height:var(--sol-h);background:var(--sol-paper);color:var(--sol-ink);overflow-x:clip;-webkit-font-smoothing:antialiased;line-height:1.5;font-size:15px;color-scheme:light}
.sol-root[data-theme="dark"]{--sol-paper:#111111;--sol-panel:#171717;--sol-card:#1d1d1c;--sol-ink:#f1f1ee;--sol-soft:#c2c2bd;--sol-muted:#7d7d78;--sol-line:rgba(255,255,255,.08);--sol-line2:rgba(255,255,255,.15);--sol-shadow:0 1px 2px rgba(0,0,0,.4),0 10px 30px -14px rgba(0,0,0,.7);--sol-dotc:rgba(255,255,255,.14);--sol-btn:#ecebe6;--sol-on-btn:#151515;color-scheme:dark}
.sol-root[data-theme="dark"] .sol-tint-mint{background:color-mix(in srgb,var(--sol-mint) 16%,var(--sol-card))}
.sol-root :where(*,*::before,*::after){box-sizing:border-box}
.sol-root :where(h1,h2,h3,h4,p,ul,ol,li,figure,dl,dd){margin:0;padding:0}
.sol-root :where(ul,ol){list-style:none}
.sol-root :where(button,input,select,textarea){font:inherit;color:inherit;letter-spacing:inherit}
.sol-root :where(button){background:none;border:0;padding:0;cursor:pointer}
.sol-root :where(a){color:inherit;text-decoration:none}
.sol-root :where(svg,img,canvas){display:block;max-width:none}
.sol-root :where(:focus-visible){outline:2px solid var(--sol-accent);outline-offset:3px;border-radius:6px}
.sol-wrap{width:100%;max-width:1200px;margin:0 auto;padding:0 28px}
.sol-sec{position:relative;border-top:1px solid var(--sol-line);scroll-margin-top:var(--sol-nav)}
.sol-mono{font-family:var(--sol-mono);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--sol-muted)}
.sol-h2{font-size:clamp(26px,3.1vw,38px);line-height:1.12;letter-spacing:-.025em;font-weight:500}
.sol-muted{color:var(--sol-muted)}
.sol-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sol-skip{position:absolute;left:12px;top:-60px;z-index:80;background:var(--sol-btn);color:var(--sol-on-btn);padding:10px 14px;border-radius:10px;font-size:13px}
.sol-skip:focus{top:12px}

/* buttons */
.sol-btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 16px 0 18px;border-radius:10px;background:var(--sol-btn);color:var(--sol-on-btn);font-size:13.5px;font-weight:500;letter-spacing:-.005em;box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 1px 2px rgba(0,0,0,.2),0 6px 16px -8px var(--sol-btn);transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s;white-space:nowrap}
.sol-btn svg{transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.sol-btn:hover{transform:translateY(-1px);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 2px 4px rgba(0,0,0,.2),0 12px 24px -10px var(--sol-btn)}
.sol-btn:hover svg{transform:translateX(3px)}
.sol-btn:active{transform:translateY(0) scale(.98)}
.sol-btn-ghost{background:var(--sol-card);color:var(--sol-ink);box-shadow:var(--sol-shadow)}
.sol-root[data-theme="dark"] .sol-btn{box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 1px 2px rgba(0,0,0,.5)}
.sol-link{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-weight:500;border-bottom:1px solid transparent;transition:border-color .2s,gap .2s}
.sol-link:hover{border-color:currentColor;gap:9px}

/* nav */
.sol-nav{position:sticky;top:0;z-index:40;height:var(--sol-nav);transition:background .3s,box-shadow .3s,backdrop-filter .3s}
.sol-nav[data-stuck]{background:color-mix(in srgb,var(--sol-paper) 78%,transparent);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);box-shadow:0 1px 0 var(--sol-line)}
.sol-nav .sol-wrap{height:var(--sol-nav);display:flex;align-items:center;justify-content:space-between;gap:20px}
.sol-brand{display:inline-flex;align-items:center;gap:9px;font-weight:650;font-size:13px;letter-spacing:.14em;text-transform:uppercase}
.sol-links{display:flex;gap:28px;font-size:13px;color:var(--sol-soft)}
.sol-links a{position:relative;padding:6px 0;transition:color .2s}
.sol-links a::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:currentColor;transform:scaleX(0);transform-origin:left;transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.sol-links a:hover{color:var(--sol-ink)}
.sol-links a:hover::after{transform:scaleX(1)}
.sol-navr{display:flex;align-items:center;gap:8px}
.sol-icon-btn{width:36px;height:36px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;color:var(--sol-soft);transition:background .2s,color .2s}
.sol-icon-btn:hover{background:var(--sol-line);color:var(--sol-ink)}
.sol-pill{height:36px;padding:0 14px 0 16px;border-radius:10px;font-size:13px;background:var(--sol-card);color:var(--sol-ink);box-shadow:var(--sol-shadow)}
.sol-burger{display:none}
.sol-sheet{position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;background:var(--sol-paper);padding:16px 22px 28px;animation:sol-fade .25s ease}
.sol-sheet-top{display:flex;justify-content:space-between;align-items:center;height:40px}
.sol-sheet ul{margin-top:36px;display:flex;flex-direction:column}
.sol-sheet li a{display:flex;justify-content:space-between;align-items:center;padding:18px 0;border-bottom:1px solid var(--sol-line);font-size:24px;letter-spacing:-.02em}
.sol-sheet .sol-btn{margin-top:auto;justify-content:center;height:48px}

/* hero */
.sol-hero{position:relative;min-height:clamp(620px,calc(var(--sol-h) - var(--sol-nav)),980px);display:flex;flex-direction:column}
.sol-hero-grid{flex:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);align-items:center;gap:24px;padding-top:24px}
.sol-h1{font-size:clamp(40px,5.4vw,68px);line-height:1.02;letter-spacing:-.04em;font-weight:450}
.sol-h1 span{display:block}
.sol-hero-text{margin-top:22px;max-width:380px;color:var(--sol-soft);font-size:15px}
.sol-hero-cta{margin-top:30px;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.sol-faces{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--sol-soft)}
.sol-faces span{display:flex}
.sol-faces img{width:26px;height:26px;border-radius:50%;object-fit:cover;border:2px solid var(--sol-paper);margin-left:-8px}
.sol-faces img:first-child{margin-left:0}
.sol-orb{position:relative;width:min(100%,600px);aspect-ratio:1/1;justify-self:center;cursor:grab;touch-action:pan-y;outline:none;border-radius:50%}
.sol-orb:active{cursor:grabbing}
.sol-orb:focus-visible{outline:2px dashed var(--sol-accent);outline-offset:-6px}
.sol-orb canvas{position:absolute;left:0;top:0}
.sol-orb-hint{position:absolute;left:50%;bottom:4%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;white-space:nowrap;padding:6px 10px;border-radius:999px;background:color-mix(in srgb,var(--sol-card) 80%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:var(--sol-shadow);transition:opacity .5s,transform .5s;pointer-events:none}
.sol-orb[data-touched] .sol-orb-hint{opacity:0;transform:translate(-50%,6px)}
.sol-orb-hint i{width:6px;height:6px;border-radius:50%;background:var(--sol-accent);animation:sol-ping 1.8s ease-out infinite}
.sol-backers{padding-top:28px;padding-bottom:34px}
.sol-backers ul{margin-top:12px;display:flex;align-items:center;gap:34px;flex-wrap:wrap;color:var(--sol-muted)}
.sol-backers li{display:flex;align-items:center;gap:8px;font-size:13px;letter-spacing:.02em;transition:color .25s}
.sol-backers li:hover{color:var(--sol-ink)}

/* thesis */
.sol-thesis{padding:clamp(72px,10vw,128px) 0}
.sol-thesis-grid{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:48px;align-items:center}
.sol-thesis h2{font-size:clamp(22px,2.3vw,28px);line-height:1.2;letter-spacing:-.02em;font-weight:500;max-width:440px}
.sol-thesis .sol-btn{margin-top:28px}
.sol-flow{display:grid;grid-template-columns:minmax(150px,190px) minmax(30px,1fr) 46px minmax(24px,.7fr) minmax(250px,300px);align-items:center}
.sol-pool{position:relative;background:var(--sol-card);border-radius:12px;box-shadow:var(--sol-shadow);padding:6px}
.sol-pool li{height:46px;display:flex;align-items:center;gap:9px;padding:0 8px;border-radius:8px;transition:background .25s}
.sol-pool li[data-hot]{background:color-mix(in srgb,var(--sol-accent) 9%,transparent)}
.sol-pool img{width:26px;height:26px;border-radius:7px;object-fit:cover;filter:grayscale(.35)}
.sol-pool b{display:block;font-size:12px;font-weight:550;line-height:1.2}
.sol-pool small{display:block;font-size:11px;color:var(--sol-muted);font-variant-numeric:tabular-nums}
.sol-pool-more{position:absolute;left:8px;top:calc(100% + 8px);font-size:11px;color:var(--sol-muted)}
.sol-wire{width:100%;height:150px;overflow:visible}
.sol-wire path{fill:none;stroke:var(--sol-line2);stroke-width:1.2;stroke-dasharray:3 4;vector-effect:non-scaling-stroke}
.sol-wire .sol-run{stroke:var(--sol-accent);stroke-dasharray:6 60;animation:sol-run 2.6s linear infinite}
.sol-wire1{height:4px}
.sol-node{width:46px;height:46px;border-radius:12px;background:var(--sol-card);box-shadow:var(--sol-shadow);display:flex;align-items:center;justify-content:center;position:relative}
.sol-node::after{content:"";position:absolute;inset:-6px;border-radius:16px;border:1px solid var(--sol-accent);opacity:0;animation:sol-node 2.6s ease-out infinite}
.sol-ring{position:relative;width:100%;aspect-ratio:1/1}
.sol-ring>svg{position:absolute;left:0;top:0;width:100%;overflow:visible}
.sol-ring-c{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;width:46%}
.sol-ring-c strong{display:block;font-size:clamp(18px,2vw,24px);letter-spacing:-.03em;font-weight:550;font-variant-numeric:tabular-nums;margin-top:2px}
.sol-tag{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;gap:6px;padding:4px 8px 4px 6px;border-radius:8px;background:var(--sol-card);box-shadow:var(--sol-shadow);font-size:11px;white-space:nowrap;transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s;z-index:1}
.sol-tag span{color:var(--sol-muted);font-variant-numeric:tabular-nums}
.sol-tag svg{color:var(--sol-muted)}
.sol-tag[data-on]{transform:translate(-50%,-50%) scale(1.06);box-shadow:0 0 0 1px var(--sol-accent),var(--sol-shadow)}
.sol-tag[data-on] svg{color:var(--sol-accent)}
.sol-tag[data-flash] span{animation:sol-flash 1.2s ease}
.sol-seg{transition:fill .3s,opacity .3s;cursor:pointer}

/* paths */
.sol-paths{padding:clamp(72px,10vw,120px) 0}
.sol-paths-grid{margin-top:44px;display:grid;grid-template-columns:1fr 1fr;gap:28px}
.sol-path h3{font-size:19px;font-weight:550;letter-spacing:-.015em}
.sol-path>p{margin-top:10px;color:var(--sol-soft);max-width:440px;min-height:4.5em}
.sol-path .sol-link{margin-top:16px}
.sol-panel{position:relative;margin-top:22px;border-radius:14px;background:var(--sol-panel);overflow:hidden;aspect-ratio:16/10;box-shadow:inset 0 0 0 1px var(--sol-line)}
.sol-panel svg.sol-art{position:absolute;left:0;top:0;width:100%}
.sol-panel-ul{position:absolute;left:18px;top:16px;display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:var(--sol-soft);z-index:1}
.sol-panel-ul li{display:flex;align-items:center;gap:7px}
.sol-panel-ul li::before{content:"";width:5px;height:5px;border-radius:50%;background:var(--sol-muted)}
.sol-panel-cap{position:absolute;left:18px;bottom:14px;font-size:11.5px;color:var(--sol-soft);z-index:1}
.sol-panel-badge{position:absolute;right:16px;top:14px;text-align:right;z-index:1}
.sol-panel-badge strong{display:flex;align-items:center;justify-content:flex-end;gap:7px;font-size:17px;letter-spacing:-.02em;font-weight:600;font-variant-numeric:tabular-nums}
.sol-panel-badge strong::before{content:"";width:9px;height:9px;border-radius:3px;background:var(--sol-accent)}
.sol-use{position:absolute;transform:translateY(calc(-100% - 4px));display:flex;align-items:center;gap:6px;white-space:nowrap;transition:color .25s;z-index:1}
.sol-use i{width:8px;height:8px;border-radius:2px;box-shadow:inset 0 0 0 1px var(--sol-line2)}
.sol-tip{position:absolute;transform:translate(-50%,calc(-100% - 10px));padding:5px 8px;border-radius:7px;background:var(--sol-ink);color:var(--sol-paper);font-size:11px;white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums;z-index:2}
.sol-ctrl{margin-top:14px;display:grid;grid-template-columns:auto 1fr;gap:12px 18px;align-items:center;padding:14px 16px;border-radius:12px;background:var(--sol-card);box-shadow:var(--sol-shadow)}
.sol-ctrl label,.sol-ctrl .sol-lab{font-size:12px;color:var(--sol-muted)}
.sol-seg-btns{display:flex;gap:4px;padding:3px;border-radius:9px;background:var(--sol-panel);width:max-content;max-width:100%}
.sol-seg-btns button{height:28px;padding:0 11px;border-radius:7px;font-size:12px;color:var(--sol-soft);font-variant-numeric:tabular-nums;transition:background .2s,color .2s,box-shadow .2s}
.sol-seg-btns button[aria-checked="true"]{background:var(--sol-card);color:var(--sol-ink);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.sol-range{display:flex;align-items:center;gap:12px}
.sol-range output{font-size:12px;font-variant-numeric:tabular-nums;min-width:58px;text-align:right}
.sol-range input{flex:1;appearance:none;-webkit-appearance:none;height:4px;border-radius:4px;background:linear-gradient(90deg,var(--sol-accent) var(--p),var(--sol-line2) var(--p));outline-offset:6px;cursor:pointer;min-width:0}
.sol-range input::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:var(--sol-card);box-shadow:0 0 0 1px var(--sol-line2),0 2px 6px rgba(0,0,0,.2);transition:transform .15s}
.sol-range input::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:var(--sol-card);box-shadow:0 0 0 1px var(--sol-line2),0 2px 6px rgba(0,0,0,.2)}
.sol-range input:active::-webkit-slider-thumb{transform:scale(1.15)}
.sol-out{grid-column:1/-1;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-top:12px;border-top:1px dashed var(--sol-line2)}
.sol-out strong{font-size:24px;letter-spacing:-.03em;font-weight:550;font-variant-numeric:tabular-nums;line-height:1}
.sol-out small{display:block;font-size:11.5px;color:var(--sol-muted);margin-top:5px}
.sol-out .sol-x{font-size:12px;padding:4px 8px;border-radius:7px;background:color-mix(in srgb,var(--sol-accent) 14%,transparent);color:var(--sol-ink);font-variant-numeric:tabular-nums;white-space:nowrap}

/* steps */
.sol-steps{padding:clamp(72px,10vw,120px) 0}
.sol-steps-grid{margin-top:40px;display:grid;grid-template-columns:repeat(3,1fr);gap:22px}
.sol-step h3{font-size:16px;font-weight:550;letter-spacing:-.01em;margin-bottom:12px}
.sol-step p{margin-top:14px;font-size:13.5px;color:var(--sol-soft);max-width:300px}
.sol-vig{position:relative;display:block;width:100%;aspect-ratio:5/4;border-radius:14px;background:var(--sol-panel);overflow:hidden;box-shadow:inset 0 0 0 1px var(--sol-line);text-align:left;transition:box-shadow .3s}
.sol-vig:hover{box-shadow:inset 0 0 0 1px var(--sol-line2)}
.sol-vig::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--sol-dotc) 1px,transparent 1.3px);background-size:16px 16px;opacity:.55;-webkit-mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%);mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%)}
.sol-vig-replay{position:absolute;right:10px;bottom:10px;display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--sol-muted);opacity:0;transition:opacity .25s}
.sol-vig:hover .sol-vig-replay,.sol-vig:focus-visible .sol-vig-replay{opacity:1}
.sol-vig *{animation-duration:7s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.4,0,.2,1);animation-play-state:paused}
.sol-vig[data-in] *{animation-play-state:running}
.sol-guide{position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed var(--sol-line2)}
.sol-guide-h{position:absolute;left:0;right:0;top:50%;border-top:1px dashed var(--sol-line2)}
.sol-card{position:absolute;background:var(--sol-card);border-radius:10px;box-shadow:var(--sol-shadow)}
.sol-cursor{position:absolute;width:18px;height:18px;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.25))}
.sol-q{left:50%;top:50%;width:62%;transform:translate(-50%,-62%);padding:12px 12px 12px}
.sol-q .sol-mono{font-size:9px}
.sol-field{margin-top:7px;height:28px;border-radius:7px;box-shadow:inset 0 0 0 1px var(--sol-line2);display:flex;align-items:center;padding:0 8px;font-family:var(--sol-mono);font-size:10px;color:var(--sol-soft);overflow:hidden}
.sol-type{display:inline-block;overflow:hidden;white-space:nowrap;width:0;animation-name:sol-type;animation-timing-function:steps(22,end)}
.sol-caret{display:inline-block;width:1px;height:12px;background:var(--sol-accent);margin-left:1px;animation-name:sol-blink;animation-duration:1s;animation-timing-function:steps(1)}
.sol-join{position:absolute;left:50%;top:calc(50% + 34px);transform:translateX(-50%);height:30px;padding:0 14px;border-radius:8px;background:var(--sol-card);box-shadow:var(--sol-shadow);display:flex;align-items:center;gap:6px;font-size:11px;font-weight:550;white-space:nowrap;animation-name:sol-press}
.sol-join i{width:14px;height:14px;border-radius:50%;background:var(--sol-accent);color:#fff;display:flex;align-items:center;justify-content:center;transform:scale(0);animation-name:sol-pop}
.sol-c1{animation-name:sol-cur1}
.sol-c2{animation-name:sol-cur2}
.sol-c3{animation-name:sol-cur3}
.sol-meta{position:absolute;left:14px;top:12px;font-size:9px}
.sol-meta-r{position:absolute;right:14px;top:12px;display:flex;align-items:center;gap:6px;font-size:9px}
.sol-meta-r i{width:7px;height:7px;border-radius:2px;background:var(--sol-accent)}
.sol-stack{position:absolute;left:24%;top:30%;width:38%;height:34%}
.sol-stack .sol-card{inset:0;display:flex;align-items:flex-end;padding:8px;gap:7px}
.sol-stack .sol-card:nth-child(1){transform:translate(-18px,-18px);background:#2a2a2a;opacity:.92}
.sol-stack .sol-card:nth-child(2){transform:translate(-12px,-12px);background:#353535;opacity:.95}
.sol-stack .sol-card:nth-child(3){transform:translate(-6px,-6px);background:#424242}
.sol-root[data-theme="dark"] .sol-stack .sol-card:nth-child(-n+3){background:#3b3b3a}
.sol-app{animation-name:sol-slide;width:120%!important;padding:8px 10px!important;align-items:center!important}
.sol-app img{width:24px;height:24px;border-radius:6px;object-fit:cover}
.sol-app b{display:block;font-size:10.5px;font-weight:550;line-height:1.15}
.sol-app small{display:block;font-size:8.5px;color:var(--sol-muted);text-transform:uppercase;letter-spacing:.06em}
.sol-stamp{position:absolute;right:12%;top:58%;padding:4px 9px;border-radius:7px;border:1.5px solid var(--sol-accent);color:var(--sol-accent);font-size:10px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;transform:rotate(-8deg) scale(0);animation-name:sol-stamp;background:var(--sol-card)}
.sol-prof{left:16%;top:34%;width:64%;padding:10px;display:flex;gap:9px;align-items:center}
.sol-prof img{width:30px;height:30px;border-radius:8px;object-fit:cover}
.sol-prof b{display:block;font-size:11px;font-weight:550;line-height:1.2}
.sol-prof small{display:block;font-size:9px;color:var(--sol-muted);line-height:1.3}
.sol-bar{position:absolute;left:16%;width:64%;top:67%;height:5px;border-radius:5px;background:var(--sol-line2);overflow:hidden}
.sol-bar i{display:block;height:5px;width:42%;background:var(--sol-accent);border-radius:5px;animation-name:sol-bar}
.sol-back{position:absolute;right:20%;top:24%;height:24px;padding:0 10px;border-radius:7px;background:var(--sol-btn);color:var(--sol-on-btn);font-size:10px;font-weight:550;display:flex;align-items:center;animation-name:sol-press2}
.sol-toast{position:absolute;left:50%;bottom:12%;transform:translate(-50%,20px);opacity:0;padding:6px 10px;border-radius:8px;background:var(--sol-ink);color:var(--sol-paper);font-size:10.5px;white-space:nowrap;animation-name:sol-toast;font-variant-numeric:tabular-nums}

/* stories */
.sol-stories{padding:clamp(72px,10vw,120px) 0}
.sol-stories-head{display:flex;justify-content:space-between;align-items:flex-end;gap:20px}
.sol-arrows{display:flex;gap:8px}
.sol-arrows button{width:38px;height:38px;border-radius:10px;background:var(--sol-card);box-shadow:var(--sol-shadow);display:flex;align-items:center;justify-content:center;transition:transform .2s,opacity .2s}
.sol-arrows button:hover:not(:disabled){transform:translateY(-1px)}
.sol-arrows button:disabled{opacity:.4;cursor:default}
.sol-track{margin-top:36px;display:grid;grid-auto-flow:column;grid-auto-columns:calc((100% - 22px)/2);gap:22px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:4px 4px 12px;margin-left:-4px;margin-right:-4px;overscroll-behavior-x:contain}
.sol-track::-webkit-scrollbar{display:none}
.sol-story{scroll-snap-align:start;background:var(--sol-panel);border-radius:14px;padding:8px;box-shadow:inset 0 0 0 1px var(--sol-line);display:flex;flex-direction:column}
.sol-story-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:8px 8px 2px}
.sol-story-h h3{font-size:17px;font-weight:550;letter-spacing:-.015em}
.sol-story-reach{padding:0 8px 10px;font-size:12px;color:var(--sol-soft)}
.sol-photo{position:relative;border-radius:10px;overflow:hidden;background:var(--sol-line)}
.sol-photo img{width:100%;height:auto;aspect-ratio:16/11;object-fit:cover;object-position:50% 30%;transition:transform 1.2s cubic-bezier(.2,.8,.2,1)}
.sol-story:hover .sol-photo img{transform:scale(1.04)}
.sol-spark{position:absolute;left:10px;right:10px;bottom:10px;padding:10px 12px 8px;border-radius:10px;background:color-mix(in srgb,var(--sol-card) 86%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transform:translateY(8px);opacity:0;transition:transform .45s cubic-bezier(.2,.8,.2,1),opacity .35s}
.sol-story:hover .sol-spark,.sol-story:focus-within .sol-spark{transform:none;opacity:1}
.sol-spark div{display:flex;justify-content:space-between;font-size:11px}
.sol-spark b{font-weight:600;color:var(--sol-ink);font-variant-numeric:tabular-nums}
.sol-spark svg{width:100%;margin-top:6px}
.sol-points{padding:14px 8px 6px;display:flex;flex-direction:column;gap:7px}
.sol-points li{display:flex;gap:9px;font-size:12.5px;color:var(--sol-soft);line-height:1.4}
.sol-points li svg{flex:none;margin-top:3px;color:var(--sol-muted)}
.sol-raise{margin:auto 8px 6px;padding-top:12px;border-top:1px dashed var(--sol-line2);display:flex;align-items:center;gap:12px;font-size:12px}
.sol-raise b{font-variant-numeric:tabular-nums;font-weight:600}
.sol-meter{flex:1;height:4px;border-radius:4px;background:var(--sol-line2);overflow:hidden}
.sol-meter i{display:block;height:4px;border-radius:4px;background:var(--sol-accent);transform-origin:left;transform:scaleX(var(--k));transition:transform 1.4s cubic-bezier(.2,.8,.2,1)}
.sol-dots{margin-top:14px;display:flex;justify-content:center;gap:6px}
.sol-dots button{width:6px;height:6px;border-radius:6px;background:var(--sol-line2);transition:width .3s,background .3s}
.sol-dots button[aria-current="true"]{width:20px;background:var(--sol-ink)}

/* cta */
.sol-cta{position:relative;padding:clamp(90px,12vw,150px) 0;text-align:center;overflow:hidden}
.sol-cta::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--sol-dotc) 1.1px,transparent 1.5px);background-size:15px 15px;-webkit-mask-image:radial-gradient(420px circle at var(--mx,50%) var(--my,50%),#000 0%,rgba(0,0,0,.35) 45%,transparent 75%);mask-image:radial-gradient(420px circle at var(--mx,50%) var(--my,50%),#000 0%,rgba(0,0,0,.35) 45%,transparent 75%);transition:-webkit-mask-position .2s}
.sol-cta::after{content:"";position:absolute;left:var(--mx,50%);top:var(--my,50%);width:360px;height:360px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--sol-accent) 18%,transparent),transparent 65%);pointer-events:none;opacity:var(--glow,0);transition:opacity .4s}
.sol-cta h2{position:relative;z-index:1;max-width:620px;margin:0 auto;font-size:clamp(28px,3.4vw,42px);line-height:1.1;letter-spacing:-.03em;font-weight:500}
.sol-cta .sol-btn{position:relative;z-index:1;margin-top:30px}

/* faq */
.sol-faq{padding:clamp(72px,10vw,120px) 0}
.sol-faq-grid{margin-top:40px;display:grid;grid-template-columns:1fr 1fr;gap:28px 44px}
.sol-faq h3{font-size:14px;font-weight:550;margin-bottom:12px}
.sol-qa{border-radius:10px;background:var(--sol-card);box-shadow:var(--sol-shadow);margin-bottom:8px;overflow:hidden;transition:box-shadow .25s}
.sol-qa[data-open]{box-shadow:0 0 0 1px var(--sol-line2),var(--sol-shadow)}
.sol-qa button{width:100%;min-height:44px;display:flex;justify-content:space-between;align-items:center;gap:14px;padding:10px 14px;text-align:left;font-size:13.5px}
.sol-qa button svg{flex:none;transition:transform .35s cubic-bezier(.2,.8,.2,1);color:var(--sol-muted)}
.sol-qa[data-open] button svg{transform:rotate(180deg);color:var(--sol-ink)}
.sol-ans{display:grid;grid-template-rows:0fr;transition:grid-template-rows .4s cubic-bezier(.2,.8,.2,1)}
.sol-qa[data-open] .sol-ans{grid-template-rows:1fr}
.sol-ans>div{overflow:hidden}
.sol-ans p{padding:0 14px 14px;font-size:13px;color:var(--sol-soft);max-width:520px}

/* footer */
.sol-foot{position:relative;padding-top:clamp(80px,10vw,120px);overflow:hidden}
.sol-foot-tag{position:relative;z-index:1;text-align:center;font-size:clamp(18px,2vw,22px);letter-spacing:-.02em;max-width:420px;margin:0 auto;line-height:1.3}
.sol-horizon{position:relative;height:340px;margin-top:-70px}
.sol-horizon canvas{position:absolute;left:0;top:0}
.sol-foot-row{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding-bottom:28px;margin-top:-120px;flex-wrap:wrap}
.sol-foot-cols{display:flex;gap:44px}
.sol-foot-cols h4{font-size:12px;font-weight:550;margin-bottom:8px}
.sol-foot-cols li a{display:block;font-size:12px;color:var(--sol-soft);padding:2px 0;transition:color .2s}
.sol-foot-cols li a:hover{color:var(--sol-ink)}
.sol-foot-r{text-align:right;font-size:11.5px;color:var(--sol-muted);max-width:300px}
.sol-foot-r p+p{margin-top:6px}

/* dialog */
.sol-modal{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,10,10,.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:sol-fade .25s ease}
.sol-dialog{position:relative;width:100%;max-width:440px;max-height:calc(100svh - 32px);overflow:auto;border-radius:16px;background:var(--sol-paper);color:var(--sol-ink);box-shadow:0 30px 80px -20px rgba(0,0,0,.45);padding:26px;animation:sol-pop-in .35s cubic-bezier(.2,.8,.2,1)}
.sol-dialog h2{font-size:22px;letter-spacing:-.025em;font-weight:550}
.sol-dialog>p{margin-top:6px;font-size:13px;color:var(--sol-soft)}
.sol-dialog form{margin-top:20px;display:flex;flex-direction:column;gap:14px}
.sol-x-btn{position:absolute;right:14px;top:14px}
.sol-roles{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sol-roles button{padding:12px;border-radius:10px;background:var(--sol-card);box-shadow:inset 0 0 0 1px var(--sol-line2);text-align:left;transition:box-shadow .2s}
.sol-roles button b{display:block;font-size:13px;font-weight:550}
.sol-roles button small{display:block;font-size:11.5px;color:var(--sol-muted);margin-top:2px}
.sol-roles button[aria-checked="true"]{box-shadow:inset 0 0 0 1.5px var(--sol-accent)}
.sol-fld label{display:block;font-size:12px;color:var(--sol-soft);margin-bottom:6px}
.sol-fld input,.sol-fld select{width:100%;height:42px;border-radius:10px;border:0;background:var(--sol-card);box-shadow:inset 0 0 0 1px var(--sol-line2);padding:0 12px;font-size:14px;outline:none;transition:box-shadow .2s}
.sol-fld input:focus,.sol-fld select:focus{box-shadow:inset 0 0 0 1.5px var(--sol-accent)}
.sol-fld[data-bad] input{box-shadow:inset 0 0 0 1.5px #d4473a}
.sol-err{display:block;margin-top:5px;font-size:11.5px;color:#d4473a}
.sol-dialog .sol-btn{justify-content:center;height:44px;margin-top:4px}
.sol-done{text-align:center;padding:16px 0 4px}
.sol-done i{width:52px;height:52px;margin:0 auto 16px;border-radius:50%;background:var(--sol-accent);color:#fff;display:flex;align-items:center;justify-content:center;animation:sol-pop-in .5s cubic-bezier(.2,1.4,.4,1)}
.sol-spin{width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:sol-spin .7s linear infinite}

/* reveal */
.sol-root[data-ready] .sol-rv[data-armed]:not([data-in]){opacity:0;transform:translateY(18px)}
.sol-rv{transition:opacity .9s cubic-bezier(.2,.8,.2,1),transform .9s cubic-bezier(.2,.8,.2,1)}
.sol-rv[data-d="1"]{transition-delay:.08s}
.sol-rv[data-d="2"]{transition-delay:.16s}
.sol-rv[data-d="3"]{transition-delay:.24s}

@keyframes sol-fade{from{opacity:0}to{opacity:1}}
@keyframes sol-pop-in{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes sol-spin{to{transform:rotate(360deg)}}
@keyframes sol-ping{0%{box-shadow:0 0 0 0 var(--sol-accent)}70%,100%{box-shadow:0 0 0 7px transparent}}
@keyframes sol-run{from{stroke-dashoffset:66}to{stroke-dashoffset:0}}
@keyframes sol-node{0%{opacity:.7;transform:scale(.9)}80%,100%{opacity:0;transform:scale(1.25)}}
@keyframes sol-flash{0%{color:var(--sol-accent)}100%{color:var(--sol-muted)}}
@keyframes sol-type{0%,6%{width:0}40%,96%{width:22ch}100%{width:0}}
@keyframes sol-blink{50%{opacity:0}}
@keyframes sol-cur1{0%,40%{left:88%;top:94%;opacity:0}48%{opacity:1}58%{left:var(--cx);top:var(--cy);transform:none}62%{transform:scale(.85)}66%{transform:none;opacity:1}88%{opacity:1}92%,100%{left:var(--cx);top:var(--cy);opacity:0}}
@keyframes sol-press{0%,60%{transform:translateX(-50%) scale(1)}62%{transform:translateX(-50%) scale(.94)}66%,100%{transform:translateX(-50%) scale(1)}}
@keyframes sol-pop{0%,62%{transform:scale(0)}70%,92%{transform:scale(1)}100%{transform:scale(0)}}
@keyframes sol-slide{0%,12%{transform:translate(0,0)}26%,100%{transform:translate(26px,-4px)}}
@keyframes sol-cur2{0%,22%{left:92%;top:96%;opacity:0}30%{opacity:1}48%{left:var(--cx);top:var(--cy);transform:none}54%{transform:scale(.85)}58%{transform:none;opacity:1}86%{opacity:1}90%,100%{left:var(--cx);top:var(--cy);opacity:0}}
@keyframes sol-stamp{0%,54%{transform:rotate(-8deg) scale(0);opacity:0}60%{transform:rotate(-8deg) scale(1.25);opacity:1}66%,94%{transform:rotate(-8deg) scale(1);opacity:1}100%{transform:rotate(-8deg) scale(1);opacity:0}}
@keyframes sol-cur3{0%,18%{left:6%;top:94%;opacity:0}26%{opacity:1}45%{left:var(--cx);top:var(--cy);transform:none}50%{transform:scale(.85)}54%{transform:none;opacity:1}88%{opacity:1}92%,100%{left:var(--cx);top:var(--cy);opacity:0}}
@keyframes sol-press2{0%,49%{transform:scale(1)}51%{transform:scale(.92)}54%,100%{transform:scale(1)}}
@keyframes sol-bar{0%,52%{width:42%}66%,94%{width:58%}100%{width:42%}}
@keyframes sol-toast{0%,54%{opacity:0;transform:translate(-50%,14px)}62%,90%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,0)}}

@media (max-width:960px){
.sol-hero-grid{grid-template-columns:1fr;padding-top:12px}
.sol-orb{width:min(100%,460px);order:-1;margin-bottom:-24px}
.sol-thesis-grid{grid-template-columns:1fr}
.sol-paths-grid{grid-template-columns:1fr;gap:56px}
.sol-steps-grid{grid-template-columns:1fr;max-width:480px}
.sol-faq-grid{grid-template-columns:1fr}
}
@media (max-width:720px){
.sol-wrap{padding:0 18px}
.sol-links,.sol-pill{display:none}
.sol-burger{display:inline-flex}
.sol-flow{grid-template-columns:1fr;justify-items:center;gap:0}
.sol-flow>.sol-wire{display:none}
.sol-flow>.sol-wire-v{display:block}
.sol-pool{width:min(100%,280px)}
.sol-pool-more{position:static;margin:8px 0 0 8px}
.sol-ring{width:min(calc(100% - 130px),260px);margin:30px 0}
.sol-use{display:none!important}
.sol-legend{display:flex!important}
.sol-track{grid-auto-columns:86%}
.sol-ctrl{grid-template-columns:1fr}
.sol-panel-ul{font-size:10.5px}
.sol-foot-row{margin-top:-80px}
.sol-foot-r{text-align:left}
}
.sol-legend{display:none;flex-wrap:wrap;gap:6px 14px;margin-top:10px;padding:0 4px}
.sol-legend li{display:flex;align-items:center;gap:6px}
.sol-legend i{width:8px;height:8px;border-radius:2px;box-shadow:inset 0 0 0 1px var(--sol-line2)}
.sol-wire-v{display:none;width:2px;height:34px;border-left:1px dashed var(--sol-line2)}
@media (prefers-reduced-motion:reduce){
.sol-root *,.sol-root *::before,.sol-root *::after{animation-duration:.001s!important;animation-iteration-count:1!important;transition-duration:.001s!important}
.sol-vig *{animation:none!important}
.sol-type{width:22ch}
.sol-join i,.sol-stamp{transform:rotate(-8deg) scale(1)}
.sol-join i{transform:scale(1)}
.sol-toast{opacity:1;transform:translate(-50%,0)}
.sol-cursor{display:none}
.sol-app{transform:translate(26px,-4px)}
}
`


// Add minor responsive tweaks for NiftyTracker live panels
export const NT_EXTRA_CSS = `
.sol-wrap{max-width:none;padding:0 clamp(24px,4vw,68px)}
.sol-hero{min-height:calc(100svh - var(--sol-nav))}
.sol-hero-grid{gap:clamp(24px,4vw,64px);padding-top:12px;padding-bottom:12px}
.sol-h1{font-size:clamp(42px,5.6vw,84px)}
.sol-hero-text{max-width:480px;font-size:clamp(15px,1.15vw,17px)}
.sol-orb{width:min(100%,680px,72vh)}
.sol-flow{grid-template-columns:minmax(180px,230px) minmax(36px,1fr) 52px minmax(30px,.8fr) minmax(280px,380px)}
.sol-thesis h2{max-width:540px}
.sol-path>p{max-width:580px}
.sol-step p{max-width:none}
.sol-cta{min-height:56svh;display:flex;align-items:center}
.sol-foot-r{max-width:380px}
.sol-hero-badge{display:inline-flex;align-items:center;gap:8px;padding:6px 11px;border-radius:999px;background:var(--sol-card);box-shadow:var(--sol-shadow);font-family:var(--sol-mono);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--sol-soft);margin-bottom:18px}
.sol-hero-stats{display:flex;align-items:flex-end;gap:clamp(28px,6vw,88px);flex-wrap:wrap;padding-top:26px;padding-bottom:40px;border-top:1px solid var(--sol-line)}
.sol-stat{display:flex;flex-direction:column;gap:6px}
.sol-stat strong{font-size:clamp(32px,3.8vw,52px);line-height:1;letter-spacing:-.04em;font-weight:500;font-variant-numeric:tabular-nums;color:var(--sol-ink)}
@media (max-width:960px){.sol-wrap{padding:0 22px}.sol-orb{width:min(100%,460px)}}
@media (max-width:720px){.sol-wrap{padding:0 18px}.sol-flow{grid-template-columns:1fr}.sol-cta{min-height:auto}.sol-hero-stats{gap:22px 34px;padding-top:20px;padding-bottom:28px}}
.sol-hero-badge i{width:7px;height:7px;border-radius:50%;background:var(--sol-accent)}
.sol-chip-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sol-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;background:var(--sol-card);box-shadow:inset 0 0 0 1px var(--sol-line2);font-family:var(--sol-mono);font-size:10px;color:var(--sol-soft)}
.sol-tier{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:7px;font-family:var(--sol-mono);font-size:10.5px;font-weight:600;letter-spacing:.06em}
.sol-tier[data-tier='LOW']{background:rgba(16,185,129,.14);color:#047857}
.sol-tier[data-tier='MEDIUM']{background:rgba(245,158,11,.16);color:#b45309}
.sol-tier[data-tier='HIGH']{background:rgba(249,115,22,.16);color:#c2410c}
.sol-tier[data-tier='CRITICAL']{background:rgba(239,68,68,.16);color:#b91c1c}
.sol-root[data-theme='dark'] .sol-tier[data-tier='LOW']{color:#6ee7b7}
.sol-root[data-theme='dark'] .sol-tier[data-tier='MEDIUM']{color:#fcd34d}
.sol-root[data-theme='dark'] .sol-tier[data-tier='HIGH']{color:#fdba74}
.sol-root[data-theme='dark'] .sol-tier[data-tier='CRITICAL']{color:#fca5a5}
.sol-vote-grid{display:flex;flex-direction:column;gap:8px}
.sol-vote-row{display:grid;grid-template-columns:96px auto 1fr 38px;gap:10px;align-items:center;font-size:12px}
.sol-vote-row b{font-weight:550;color:var(--sol-ink);text-transform:capitalize}
.sol-vote-row output{text-align:right;font-variant-numeric:tabular-nums;font-family:var(--sol-mono);font-size:11px;color:var(--sol-soft)}
.sol-vote-btns{display:flex;gap:3px;padding:2px;border-radius:7px;background:var(--sol-panel)}
.sol-vote-btns button{height:24px;padding:0 7px;border-radius:5px;font-family:var(--sol-mono);font-size:9.5px;letter-spacing:.04em;color:var(--sol-muted);transition:background .15s,color .15s}
.sol-vote-btns button[aria-pressed='true']{background:var(--sol-card);color:var(--sol-ink);box-shadow:0 1px 2px rgba(0,0,0,.14);font-weight:600}
.sol-metric-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:18px}
.sol-metric{padding:12px 13px;border-radius:11px;background:var(--sol-card);box-shadow:var(--sol-shadow)}
.sol-metric strong{display:block;font-size:22px;letter-spacing:-.03em;font-weight:550;font-variant-numeric:tabular-nums;margin-top:4px}
.sol-metric small{display:block;font-size:11px;color:var(--sol-muted);margin-top:2px}
.sol-caveat{margin-top:12px;padding:11px 13px;border-radius:10px;background:color-mix(in srgb,var(--sol-accent) 9%,var(--sol-card));border:1px solid color-mix(in srgb,var(--sol-accent) 26%,transparent);font-size:12px;color:var(--sol-soft);line-height:1.45}
.sol-caveat strong{color:var(--sol-ink)}
.sol-cta-actions{position:relative;z-index:1;margin-top:30px;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap}
.sol-cta .sol-cta-actions .sol-btn{margin-top:0}
.sol-fld textarea{width:100%;min-height:76px;border-radius:10px;border:0;background:var(--sol-card);box-shadow:inset 0 0 0 1px var(--sol-line2);padding:10px 12px;font-size:13.5px;outline:none;resize:vertical;transition:box-shadow .2s}
.sol-fld textarea:focus{box-shadow:inset 0 0 0 1.5px var(--sol-accent)}
.sol-fld[data-bad] textarea{box-shadow:inset 0 0 0 1.5px #d4473a}
.sol-done-actions{display:flex;flex-direction:column;gap:10px;margin-top:18px}
.sol-done-actions .sol-btn{justify-content:center}
.sol-vig-code{position:absolute;left:14px;right:14px;bottom:14px;top:38px;border-radius:10px;background:var(--sol-card);box-shadow:var(--sol-shadow);padding:12px;display:flex;flex-direction:column;justify-content:center;gap:8px;font-family:var(--sol-mono);font-size:10px;color:var(--sol-soft)}
.sol-vig-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:7px;background:var(--sol-panel)}
.sol-vig-row b{color:var(--sol-ink);font-weight:600}
.sol-vig-pill{padding:2px 6px;border-radius:5px;background:color-mix(in srgb,var(--sol-accent) 16%,transparent);color:var(--sol-accent);font-size:9px;font-weight:600}
.sol-panel-auto{aspect-ratio:auto;min-height:240px}
@media (max-width:720px){.sol-vote-row{grid-template-columns:82px auto 1fr 34px;gap:6px}.sol-metric-grid{grid-template-columns:1fr 1fr;padding:12px}}
`


export const useIsoLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

export function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    if (typeof matchMedia !== "function") return
    const mq = matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduced
}

export function useTheme(pref: "system" | "light" | "dark") {
  const [dark, setDark] = React.useState(pref === "dark")
  React.useEffect(() => {
    if (pref !== "system") {
      setDark(pref === "dark")
      return
    }
    const mq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null
    const read = () => {
      const el = document.documentElement
      if (el.classList.contains("dark")) return setDark(true)
      if (el.classList.contains("light")) return setDark(false)
      setDark(!!(mq && mq.matches))
    }
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    if (mq) mq.addEventListener("change", read)
    return () => {
      mo.disconnect()
      if (mq) mq.removeEventListener("change", read)
    }
  }, [pref])
  return [dark, setDark] as const
}

/** Reveal-on-scroll, armed only after mount, so nothing is hidden without JS or under reduced motion. */
export function useReveal(root: { current: HTMLElement | null }, reduced: boolean) {
  React.useEffect(() => {
    const el = root.current
    if (!el || reduced || typeof IntersectionObserver === "undefined") return
    const items = Array.from(el.querySelectorAll(".sol-rv"))
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) {
            e.target.setAttribute("data-in", "")
            io.unobserve(e.target)
          }
      },
      { rootMargin: "0px 0px -8% 0px" }
    )
    const vh = window.innerHeight
    for (const it of items) {
      // what is already on screen is never hidden
      if (it.getBoundingClientRect().top < vh) continue
      it.setAttribute("data-armed", "")
      io.observe(it)
    }
    return () => io.disconnect()
  }, [root, reduced])
}

/** Whether the element is on screen now. */
export function useOnScreen(ref: { current: Element | null }, margin = "0px") {
  const [on, setOn] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === "undefined") {
      setOn(true)
      return
    }
    const io = new IntersectionObserver((es) => setOn(es[es.length - 1].isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, margin])
  return on
}

/** Eases a number toward its target. */
export function useTween(target: number, reduced: boolean, ms = 650) {
  const [v, setV] = React.useState(target)
  const cur = React.useRef(target)
  React.useEffect(() => {
    if (reduced) {
      cur.current = target
      setV(target)
      return
    }
    const a = cur.current
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms)
      const x = a + (target - a) * (1 - Math.pow(1 - k, 3))
      cur.current = x
      setV(x)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, reduced, ms])
  return v
}

/** Keeps Tab inside a dialog, closes on Escape and gives focus back on close. */
export function useDialog(open: boolean, ref: { current: HTMLElement | null }, close: () => void) {
  React.useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current
    const focusables = () =>
      el ? (Array.from(el.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')) as HTMLElement[]).filter((n) => !n.hasAttribute("disabled")) : []
    const first = focusables()[0]
    if (first) first.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        close()
        return
      }
      if (e.key !== "Tab") return
      const f = focusables()
      if (!f.length) return
      const a = f[0]
      const b = f[f.length - 1]
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault()
        b.focus()
      } else if (!e.shiftKey && document.activeElement === b) {
        e.preventDefault()
        a.focus()
      }
    }
    document.addEventListener("keydown", onKey)
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      html.style.overflow = overflow
      if (prev && prev.focus) prev.focus()
    }
  }, [open, ref, close])
}

/* ---------- canvas plumbing ---------- */

/** Draws dots in colour and alpha buckets, so a frame costs a few dozen fillStyle changes instead of thousands. */
function makeBuckets(colors: number, alphas: number) {
  const b: number[][] = []
  for (let i = 0; i < colors * alphas; i++) b.push([])
  return {
    colors,
    alphas,
    add(c: number, a: number, x: number, y: number, s: number) {
      b[c * alphas + a].push(x, y, s)
    },
    flush(ctx: CanvasRenderingContext2D, palette: string[]) {
      for (let c = 0; c < colors; c++)
        for (let a = 0; a < alphas; a++) {
          const list = b[c * alphas + a]
          if (!list.length) continue
          ctx.fillStyle = palette[c]
          ctx.globalAlpha = (a + 1) / alphas
          for (let i = 0; i < list.length; i += 3) {
            const s = list[i + 2]
            ctx.fillRect(list[i] - s / 2, list[i + 1] - s / 2, s, s)
          }
          list.length = 0
        }
      ctx.globalAlpha = 1
    },
  }
}

function sizeCanvas(wrap: HTMLElement, canvas: HTMLCanvasElement) {
  const r = wrap.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = Math.max(1, Math.round(r.width))
  const h = Math.max(1, Math.round(r.height))
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  canvas.style.width = w + "px"
  canvas.style.height = h + "px"
  return { w, h, dpr }
}

/* ---------- the orb ---------- */

export function Orb({ accent, dark, reduced, label }: { accent: string; dark: boolean; reduced: boolean; label: string }) {
  const wrapRef = React.useRef(null as HTMLDivElement | null)
  const canvasRef = React.useRef(null as HTMLCanvasElement | null)
  const [touched, setTouched] = React.useState(false)
  const on = useOnScreen(wrapRef, "120px")
  const api = React.useRef({ nudge: (_d: number) => {}, ripple: () => {} })

  React.useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const grey: Rgb = dark ? [118, 118, 112] : [126, 126, 120]
    const warm = hexToRgb(accent)
    const hot: Rgb = [Math.min(255, warm[0] + 30), Math.min(255, warm[1] + 50), Math.min(255, warm[2] + 50)]
    const colors = ramp(grey, warm, 14).concat(ramp(warm, hot, 3).slice(1))
    const buckets = makeBuckets(colors.length, 5)
    let W = 0
    let H = 0
    let dpr = 1
    let pts = fibSphere(10, 7)
    let n = 0
    const resize = () => {
      const s = sizeCanvas(wrap, canvas)
      W = s.w
      H = s.h
      dpr = s.dpr
      const want = Math.round(Math.min(15000, Math.max(5000, (W * H) / 24)))
      if (want !== n) {
        n = want
        pts = fibSphere(n, 11)
      }
    }
    resize()

    const st = {
      yaw: 0.9,
      pitch: -0.32,
      vel: 0.12,
      auto: reduced ? 0 : 0.12,
      drag: false,
      moved: 0,
      lx: 0,
      ly: 0,
      lt: 0,
      px: -1e4,
      py: -1e4,
      hover: 0,
      hoverTo: 0,
      ripples: [] as { x: number; y: number; t: number }[],
    }
    const tmp = [0, 0, 0]
    let last = performance.now()
    let raf = 0
    let running = false

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!st.drag) {
        st.vel += (st.auto - st.vel) * Math.min(1, dt * 1.6)
        st.yaw += st.vel * dt
      }
      st.hover += (st.hoverTo - st.hover) * Math.min(1, dt * 6)
      st.ripples = st.ripples.filter((r) => now - r.t < 1600)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const R = Math.min(W, H) * 0.43
      const cx = W / 2
      const cy = H / 2
      const cyw = Math.cos(st.yaw)
      const syw = Math.sin(st.yaw)
      const cp = Math.cos(st.pitch)
      const sp = Math.sin(st.pitch)
      const rad = Math.max(70, R * 0.38)
      const rad2 = rad * rad
      const base = Math.max(1.05, R / 210)
      // a faint haze under the lit cap, so the dense side reads as a glow, not just dots
      const gx = cx + LIGHT[0] * R * 0.55
      const gy = cy + LIGHT[1] * R * 0.55
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, R * 1.05)
      glow.addColorStop(0, "rgba(" + warm[0] + "," + warm[1] + "," + warm[2] + "," + (dark ? 0.16 : 0.13) + ")")
      glow.addColorStop(1, "rgba(" + warm[0] + "," + warm[1] + "," + warm[2] + ",0)")
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2)
      ctx.fill()

      for (let i = 0; i < n; i++) {
        const o = i * 5
        rotate(pts[o], pts[o + 1], pts[o + 2], cyw, syw, cp, sp, tmp)
        const x = tmp[0]
        const y = tmp[1]
        const z = tmp[2]
        const k = pts[o + 3]
        let sx = cx + x * R * k
        let sy = cy + y * R * k
        const sh = shade(x, y, z)
        let lit = sh.lit
        let alpha = (sh.density - pts[o + 4]) * 5
        if (alpha <= 0.02) continue
        if (alpha > 1) alpha = 1
        // the far side shows through, faintly
        if (z < 0) alpha *= 0.08 + 0.22 * (1 + z)

        // ripples run across the surface from where it was clicked
        for (let r = 0; r < st.ripples.length; r++) {
          const rp = st.ripples[r]
          const age = (now - rp.t) / 1000
          const front = age * R * 1.25
          const d = Math.hypot(sx - rp.x, sy - rp.y)
          const band = Math.exp(-Math.pow((d - front) / (R * 0.09), 2)) * (1 - age / 1.6)
          if (band > 0.01 && z > -0.2) {
            sx += x * band * R * 0.07
            sy += y * band * R * 0.07
            lit += band * 0.9
            alpha = Math.min(1, alpha + band * 0.6)
          }
        }

        // the pointer parts the dots
        if (st.hover > 0.01 && z > -0.1) {
          const dx = sx - st.px
          const dy = sy - st.py
          const d2 = dx * dx + dy * dy
          if (d2 < rad2 && d2 > 0.01) {
            const d = Math.sqrt(d2)
            const f = (1 - d / rad) * (1 - d / rad) * st.hover * R * 0.09
            sx += (dx / d) * f
            sy += (dy / d) * f
            lit += (1 - d / rad) * st.hover * 0.35
          }
        }

        const t = smooth(-0.25, 0.7, lit)
        const ci = Math.min(colors.length - 1, Math.round(t * 13 + Math.max(0, lit - 1.05) * 6))
        const ai = Math.min(4, Math.floor(alpha * 4.999))
        const size = base * (0.7 + 0.7 * (z * 0.5 + 0.5)) * (0.8 + pts[o + 4] * 0.4)
        buckets.add(ci, ai, sx, sy, size)
      }
      buckets.flush(ctx, colors)
    }

    const loop = (now: number) => {
      draw(now)
      if (running) raf = requestAnimationFrame(loop)
    }
    const start = () => {
      if (running) return
      running = true
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }
    // under reduced motion nothing runs on its own: one frame, and one per interaction
    const kick = () => {
      if (!reduced) return
      draw(performance.now())
    }

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const onDown = (e: PointerEvent) => {
      const [x, y] = local(e)
      st.drag = true
      st.moved = 0
      st.lx = x
      st.ly = y
      st.lt = performance.now()
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {}
    }
    const onMove = (e: PointerEvent) => {
      const [x, y] = local(e)
      st.px = x
      st.py = y
      st.hoverTo = e.pointerType === "mouse" || st.drag ? 1 : 0
      if (st.drag) {
        const now = performance.now()
        const dx = x - st.lx
        const dy = y - st.ly
        st.moved += Math.abs(dx) + Math.abs(dy)
        st.yaw += dx * 0.008
        st.pitch = Math.max(-1.1, Math.min(1.1, st.pitch + dy * 0.005))
        const dts = Math.max(0.008, (now - st.lt) / 1000)
        st.vel = st.vel * 0.6 + ((dx * 0.008) / dts) * 0.4
        st.lx = x
        st.ly = y
        st.lt = now
        if (st.moved > 6) setTouched(true)
      }
      kick()
    }
    const onUp = (e: PointerEvent) => {
      if (!st.drag) return
      st.drag = false
      if (st.moved < 6) {
        const [x, y] = local(e)
        st.ripples.push({ x, y, t: performance.now() })
        setTouched(true)
      }
      if (e.pointerType !== "mouse") st.hoverTo = 0
      st.vel = Math.max(-4, Math.min(4, st.vel))
      kick()
    }
    const onLeave = () => {
      st.hoverTo = 0
      kick()
    }
    canvas.addEventListener("pointerdown", onDown)
    canvas.addEventListener("pointermove", onMove)
    canvas.addEventListener("pointerup", onUp)
    canvas.addEventListener("pointercancel", onUp)
    canvas.addEventListener("pointerleave", onLeave)

    api.current = {
      nudge: (d: number) => {
        st.vel += d
        if (reduced) st.yaw += d * 0.6
        setTouched(true)
        kick()
      },
      ripple: () => {
        st.ripples.push({ x: W * 0.62, y: H * 0.36, t: performance.now() })
        setTouched(true)
        kick()
      },
    }

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      resize()
      if (!running) draw(performance.now())
    }) : null
    if (ro) ro.observe(wrap)
    const onVis = () => {
      if (document.hidden) stop()
      else if (on && !reduced) start()
    }
    document.addEventListener("visibilitychange", onVis)

    draw(performance.now())
    if (on && !reduced) start()

    return () => {
      stop()
      if (ro) ro.disconnect()
      document.removeEventListener("visibilitychange", onVis)
      canvas.removeEventListener("pointerdown", onDown)
      canvas.removeEventListener("pointermove", onMove)
      canvas.removeEventListener("pointerup", onUp)
      canvas.removeEventListener("pointercancel", onUp)
      canvas.removeEventListener("pointerleave", onLeave)
    }
  }, [accent, dark, reduced, on])

  return (
    <div
      ref={wrapRef}
      className="sol-orb"
      role="img"
      tabIndex={0}
      aria-label={label + ". Drag to spin, click to send a ripple. With the keyboard, arrow keys spin it and Enter sends a ripple."}
      data-touched={touched ? "" : undefined}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault()
          api.current.nudge(e.key === "ArrowLeft" ? -1.2 : 1.2)
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          api.current.ripple()
        }
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      <span className="sol-orb-hint sol-mono" aria-hidden="true">
        <i />
        Drag to spin
      </span>
    </div>
  )
}

/* ---------- the horizon ---------- */

export function Horizon({ accent, dark, reduced }: { accent: string; dark: boolean; reduced: boolean }) {
  const wrapRef = React.useRef(null as HTMLDivElement | null)
  const canvasRef = React.useRef(null as HTMLCanvasElement | null)
  const on = useOnScreen(wrapRef, "80px")

  React.useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const grey: Rgb = dark ? [110, 110, 104] : [140, 140, 134]
    const warm = hexToRgb(accent)
    const colors = ramp(grey, warm, 12)
    const buckets = makeBuckets(colors.length, 4)
    const pts = horizonPoints(6000, 5)
    let W = 0
    let H = 0
    let dpr = 1
    const resize = () => {
      const s = sizeCanvas(wrap, canvas)
      W = s.w
      H = s.h
      dpr = s.dpr
    }
    resize()
    let px = -1e4
    let py = -1e4
    let raf = 0
    let running = false

    const draw = (now: number) => {
      const t = now / 1000
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const sx0 = Math.min(W * 0.6, 700)
      const glow = ctx.createRadialGradient(W / 2, H, 0, W / 2, H, Math.min(W * 0.4, 420))
      glow.addColorStop(0, "rgba(" + warm[0] + "," + warm[1] + "," + warm[2] + "," + (dark ? 0.22 : 0.16) + ")")
      glow.addColorStop(1, "rgba(" + warm[0] + "," + warm[1] + "," + warm[2] + ",0)")
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, W, H)
      const sy0 = H * 1.9
      const rr = 110
      for (let i = 0; i < pts.length / 5; i++) {
        const o = i * 5
        // each dot drifts up and fades, then starts again lower down
        const life = reduced ? 0.5 : (pts[o + 2] + t * 0.05 * pts[o + 3]) % 1
        const gx = pts[o]
        const gy = pts[o + 1] - (reduced ? 0 : life * 0.04)
        const rad = Math.hypot(gx, gy)
        let x = W / 2 + gx * sx0
        let y = H + gy * sy0 * 0.5
        if (y < -4) continue
        const dx = x - px
        const dy = y - py
        const d2 = dx * dx + dy * dy
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2)
          const f = (1 - d / rr) * (1 - d / rr) * 22
          x += (dx / d) * f
          y += (dy / d) * f
        }
        const tw = reduced ? 0.8 : Math.sin(life * Math.PI)
        const a = tw * (1 - smooth(0.2, 0.95, rad)) * (0.55 + 0.45 * (1 - smooth(0, 0.35, rad)))
        if (a < 0.04) continue
        const ci = Math.min(colors.length - 1, Math.round((1 - smooth(0.03, 0.5, rad)) * (colors.length - 1)))
        buckets.add(ci, Math.min(3, Math.floor(a * 3.999)), x, y, 0.9 + pts[o + 4] * 0.8)
      }
      buckets.flush(ctx, colors)
    }
    const loop = (now: number) => {
      draw(now)
      if (running) raf = requestAnimationFrame(loop)
    }
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      px = e.clientX - r.left
      py = e.clientY - r.top
      if (reduced) draw(performance.now())
    }
    const onLeave = () => {
      px = py = -1e4
      if (reduced) draw(performance.now())
    }
    const host = wrap.parentElement || wrap
    host.addEventListener("pointermove", onMove)
    host.addEventListener("pointerleave", onLeave)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      resize()
      if (!running) draw(performance.now())
    }) : null
    if (ro) ro.observe(wrap)
    draw(performance.now())
    if (on && !reduced) {
      running = true
      raf = requestAnimationFrame(loop)
    }
    return () => {
      running = false
      cancelAnimationFrame(raf)
      if (ro) ro.disconnect()
      host.removeEventListener("pointermove", onMove)
      host.removeEventListener("pointerleave", onLeave)
    }
  }, [accent, dark, reduced, on])

  return (
    <div ref={wrapRef} className="sol-horizon" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}


/* ---------- small drawings ---------- */

export function Arrow({ dir = "right", size = 14 }: { dir?: "right" | "left" | "down"; size?: number }) {
  const r = dir === "left" ? 180 : dir === "down" ? 90 : 0
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: "rotate(" + r + "deg)" }}>
      <path d="M3 8h9.5M8.5 3.5 13 8l-4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Check({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m3.5 8.5 3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20.7 20.7" aria-hidden="true">
      {LOGO_DOTS.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.hot ? 1.25 : 1.05} fill={d.hot ? "var(--sol-accent)" : "currentColor"} opacity={d.hot ? 1 : 0.55 + (d.x / 20) * 0.3} />
      ))}
    </svg>
  )
}

function StreamIcon({ icon }: { icon?: string }) {
  const p = { stroke: "currentColor", strokeWidth: 1.4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
      {icon === "rocket" ? (
        <g {...p}>
          <path d="M9.5 2.5c2.5 0 4 1.5 4 4L8 12l-4-4 5.5-5.5Z" />
          <path d="M4 8 2 8.5 4 6M8 12l-.5 2 2-2" />
          <circle cx="10" cy="6" r="1" />
        </g>
      ) : icon === "megaphone" ? (
        <g {...p}>
          <path d="M2.5 6.5v3h2l5 3v-9l-5 3h-2Z" />
          <path d="M12 6c.8.6.8 3.4 0 4" />
        </g>
      ) : icon === "note" ? (
        <g {...p}>
          <path d="M6 12V3.5l7-1.5v8.5" />
          <circle cx="4.5" cy="12" r="1.6" />
          <circle cx="11.5" cy="10.5" r="1.6" />
        </g>
      ) : icon === "case" ? (
        <g {...p}>
          <rect x="2" y="5" width="12" height="8.5" rx="1.5" />
          <path d="M6 5V3.5h4V5M2 9h12" />
        </g>
      ) : icon === "play" ? (
        <g {...p}>
          <rect x="2" y="3" width="12" height="10" rx="2" />
          <path d="m7 6 3 2-3 2Z" />
        </g>
      ) : (
        <g {...p}>
          <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l1.8 1.8M10.2 10.2 12 12M12 4l-1.8 1.8M5.8 10.2 4 12" />
        </g>
      )}
    </svg>
  )
}

function BackerMark({ mark }: { mark?: string }) {
  const p = { stroke: "currentColor", strokeWidth: 1.4, fill: "none" }
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {mark === "pine" ? (
        <path d="M9 2 4 9h3l-3.5 5h11L11 9h3L9 2ZM9 14v2.5" {...p} strokeLinejoin="round" />
      ) : mark === "rings" ? (
        <g {...p}>
          <circle cx="7" cy="9" r="4.5" />
          <circle cx="11" cy="9" r="4.5" />
        </g>
      ) : mark === "monogram" ? (
        <g {...p}>
          <rect x="1.5" y="2.5" width="15" height="13" rx="2" />
          <path d="M4.5 12V6l2.3 3.5L9 6v6M11.5 6.5l1.5 5.5 1.5-5.5" strokeLinejoin="round" />
        </g>
      ) : (
        <path d="M1.5 10c2-3 3.5-3 5 0s3 3 5 0 3.5-3 5 0" {...p} strokeLinecap="round" />
      )}
    </svg>
  )
}

export function Cursor({ className, style }: { className: string; style?: React.CSSProperties }) {
  return (
    <svg className={"sol-cursor " + className} style={style} viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3 2v13l3.4-3.2 2.3 5 2.2-1-2.3-4.9H13L3 2Z" fill="#fff" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

export function Head({ parts, as = "h2", className }: { parts: string; as?: "h1" | "h2"; className?: string }) {
  const Tag = as
  return (
    <Tag className={className}>
      {twoTone(parts).map((p, i) => (p.muted ? <span key={i} className="sol-muted">{p.text}</span> : <React.Fragment key={i}>{p.text}</React.Fragment>))}
    </Tag>
  )
}
