import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { PixelWeather } from "@/components/ui/chatcn/pixel-weather"
import "./index.css"

const q = new URLSearchParams(location.search)
const W = q.has("w")
const PAGE = q.get("p") || "day"
const HOUR = Number(q.get("hour") ?? new Date().getHours())
const RANK: any = { clear: 0, "partly-cloudy": 1, cloudy: 2, fog: 3, rain: 4, snow: 5, storm: 6 }
const EMOJI: any = { clear: "☀️", "partly-cloudy": "⛅", cloudy: "☁️", fog: "🌫️", rain: "🌧️", snow: "❄️", storm: "⛈️" }

function temps(p: number) {
  const r = (condition: any, label: string, intensity = 0.6) => ({ condition, label, intensity })
  if (p <= 6) return r("clear", "Ciel clair")
  if (p <= 12) return r("partly-cloudy", "Éclaircies")
  if (p <= 15) return r("partly-cloudy", "Ciel voilé")
  if (p <= 18) return r("fog", "Brouillard")
  if (p <= 22) return r("cloudy", "Couvert")
  if ([27, 28, 30].includes(p)) return r("storm", "Orage", 0.8)
  if ([24, 26, 29, 32, 34].includes(p)) return r("snow", "Neige", p === 34 ? 0.3 : 0.8)
  return r("rain", "Pluie", p === 25 ? 0.9 : p === 33 ? 0.35 : 0.6)
}

const position = () => new Promise<{ lat: number; lon: number }>((ok, ko) => {
  const saved = JSON.parse(localStorage.getItem("mbpos") || "null")
  navigator.geolocation.getCurrentPosition(
    (p) => { const v = { lat: p.coords.latitude, lon: p.coords.longitude }; localStorage.setItem("mbpos", JSON.stringify(v)); ok(v) },
    () => (saved ? ok(saved) : ko()),
    { timeout: 8000, maximumAge: 600000 })
})

function App() {
  const [key, setKey] = useState(localStorage.getItem("mbkey") || "")
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState("")
  const [n, setN] = useState(0)
  const [wh, setWh] = useState(HOUR)
  const [wp, setWp] = useState(PAGE)
  useEffect(() => { (window as any).setView = (p: string, h: number) => { setWp(p); setWh(h) } }, [])

  useEffect(() => {
    if (!key) return
    setError("")
    ;(async () => {
      try {
        const { lat, lon } = await position()
        const k = lat.toFixed(2) + "," + lon.toFixed(2)
        let c = JSON.parse(localStorage.getItem("mbcache") || "null")
        const sameDay = c && c.k === k && new Date(c.at).toDateString() === new Date().toDateString()
        const fresh = sameDay && (W || Date.now() - c.at < 3 * 3600e3)
        const force = q.get("refresh") === "1" || n > 0
        if (force || !fresh) {
          const res = await fetch("https://my.meteoblue.com/packages/basic-1h?format=json&lat=" +
            lat.toFixed(3) + "&lon=" + lon.toFixed(3) + "&apikey=" + key)
          if (!res.ok) throw new Error()
          c = { k, at: Date.now(), d: (await res.json()).data_1h }
          localStorage.setItem("mbcache", JSON.stringify(c))
        }
        setData(c.d)
      } catch { setError("Prévisions indisponibles") }
    })()
  }, [key, n])

  useEffect(() => { if (!key || data || error) document.body.dataset.ready = "1" }, [key, data, error])

  const save = (v: string) => { localStorage.setItem("mbkey", v); setKey(v) }
  let content: any = null

  if (!key) {
    content = <input className="rounded bg-white p-3 text-black" type="password" placeholder="Colle ta clé meteoblue puis Entrée"
      onKeyDown={(e) => e.key === "Enter" && save(e.currentTarget.value.trim())} />
  } else if (data) {
    const t: string[] = data.time
    const dates = [...new Set(t.map((s) => s.slice(0, 10)))]
    const idx = (d: string) => t.map((s, i) => (s.startsWith(d) ? i : -1)).filter((i) => i >= 0)
    const today = idx(dates[0]).slice(0, 24)
    const hourly = today.map((i) => ({ temp: data.temperature[i], ...temps(data.pictocode[i]) }))
    const lit = today.map((i) => data.isdaylight[i])
    const resume = (ix: number[]) => {
      const cs = ix.filter((i) => { const h = +t[i].slice(11, 13); return h >= 7 && h <= 21 })
        .map((i) => temps(data.pictocode[i]).condition as string)
      const bad = cs.filter((c) => RANK[c] >= 4)
      if (bad.length >= 3) return bad.sort((a, b) => RANK[b] - RANK[a])[0]
      const cnt: any = {}; cs.forEach((c) => (cnt[c] = (cnt[c] || 0) + 1))
      return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || "clear"
    }
      if (W && wp === "days") {
      content = (
        <div className="grid grid-cols-6 gap-1 rounded-3xl bg-[#1d2d50] p-3 text-center text-white">
          {dates.slice(1, 7).map((d) => {
            const ix = idx(d), tt = ix.map((i) => data.temperature[i])
            return (
              <div key={d} className="flex flex-col items-center gap-2 py-2">
                <div className="text-sm uppercase opacity-80">{new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</div>
                <div className="text-3xl">{EMOJI[resume(ix)]}</div>
                <div className="text-base font-bold">{Math.round(Math.max(...tt))}°</div>
                <div className="text-base opacity-70">{Math.round(Math.min(...tt))}°</div>
              </div>
            )
          })}
        </div>
      )
    } else {
      content = (
        <PixelWeather location="Ma position" hourly={hourly} clock={24} ground={!W}
          sunrise={lit.indexOf(1) + ":00"} sunset={lit.lastIndexOf(1) + 1 + ":00"}
          {...(W ? { hour: wh, onHourChange: () => {} } : { defaultHour: new Date().getHours() })} />
      )
    }
  } else if (error) {
    content = <div>{error}</div>
  }

  return (
    <main className={W ? "flex min-h-screen flex-col justify-center p-2" : "mx-auto flex max-w-md flex-col gap-4 p-3"}>
      {content}
      {!W && key && <button className="underline" onClick={() => setN(n + 1)}>Actualiser</button>}
      {!W && key && <button className="underline" onClick={() => save("")}>Changer la clé</button>}
      {W && !key && <div>Ouvre l’appli pour saisir ta clé.</div>}
    </main>
  )
}
createRoot(document.getElementById("root")!).render(<App />)
