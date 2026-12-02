// The website's example page (?site=1): "Tables", a made-up restaurant booking site that looks like a real
// one, with a hero, photo-like dishes (drawn in SVG so nothing is fetched or licensed), ratings, time
// slots and a booking card. The browser exhibit's tour and the agent demo point at its parts:
// [data-place] rows (Harbor & Vine is the first), the [data-book] button, .tp-search, .tp-hero.
import React from "react";

const CSS = `
.tp { position: absolute; inset: 0; overflow: hidden auto; background: #fbf8f4; color: #1c1917; font: 14px/1.45 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; container-type: inline-size; scrollbar-width: none; }
.tp::-webkit-scrollbar { display: none; }
.tp * { box-sizing: border-box; }
.tp-nav { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 20px; background: rgb(251 248 244 / .86); backdrop-filter: blur(12px); border-bottom: 1px solid rgb(28 25 23 / .07); }
.tp-logo { display: flex; align-items: center; gap: 8px; font: 700 17px/1 Georgia, "Times New Roman", serif; letter-spacing: -.01em; }
.tp-logo i { width: 24px; height: 24px; border-radius: 7px; background: linear-gradient(140deg, #e8553f, #b8322a); display: grid; place-items: center; box-shadow: inset 0 -2px 0 rgb(0 0 0 / .15); }
.tp-logo i::before { content: ""; width: 10px; height: 10px; border: 2px solid #fff; border-radius: 50%; }
.tp-links { display: flex; gap: 16px; color: #57534e; font-size: 13px; }
.tp-links b { color: #1c1917; font-weight: 600; }
.tp-me { margin-left: auto; display: flex; align-items: center; gap: 10px; font-size: 13px; color: #57534e; }
.tp-av { width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #fcd9b6, #e49a6b); box-shadow: 0 0 0 2px #fff, 0 0 0 3px rgb(0 0 0 / .08); }
.tp-hero { position: relative; height: 196px; margin: 14px 16px 0; border-radius: 18px; overflow: hidden; color: #fff; }
.tp-hero svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.tp-hero-t { position: absolute; left: 22px; bottom: 64px; right: 22px; }
.tp-hero-k { font: 600 11px/1 ui-monospace, Consolas, monospace; letter-spacing: .12em; text-transform: uppercase; opacity: .8; }
.tp-hero h1 { margin: 6px 0 0; font: 600 26px/1.1 Georgia, "Times New Roman", serif; letter-spacing: -.01em; text-shadow: 0 2px 18px rgb(0 0 0 / .4); }
.tp-search { position: absolute; left: 14px; right: 14px; bottom: 14px; display: flex; align-items: center; gap: 0; height: 40px; padding: 4px; border-radius: 999px; background: #fff; color: #1c1917; box-shadow: 0 10px 30px -8px rgb(0 0 0 / .45); font-size: 12.5px; }
.tp-search span { flex: 1; min-width: 0; padding: 0 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-right: 1px solid #e7e5e4; }
.tp-search span:nth-child(3) { border-right: 0; }
.tp-search small { display: block; font-size: 10px; color: #78716c; line-height: 1.1; }
.tp-search b { font-weight: 600; }
.tp-search button { flex: none; width: 32px; height: 32px; border: 0; border-radius: 50%; background: #d4383c; color: #fff; display: grid; place-items: center; }
.tp-chips { display: flex; gap: 6px; padding: 14px 16px 4px; overflow: hidden; }
.tp-chip { flex: none; padding: 5px 11px; border-radius: 999px; background: #fff; border: 1px solid #e7e5e4; font-size: 12px; color: #44403c; }
.tp-chip.on { background: #1c1917; border-color: #1c1917; color: #fff; }
.tp-head { display: flex; align-items: baseline; justify-content: space-between; padding: 10px 18px 6px; }
.tp-head h2 { margin: 0; font: 600 17px/1.2 Georgia, serif; }
.tp-head span { font-size: 12px; color: #78716c; }
.tp-list { display: grid; gap: 10px; padding: 0 16px 16px; }
.tp-card { display: grid; grid-template-columns: 112px 1fr; gap: 12px; padding: 8px; border-radius: 14px; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / .05), 0 0 0 1px rgb(28 25 23 / .06); }
.tp-card.pick { box-shadow: 0 0 0 2px #1c1917, 0 10px 24px -12px rgb(0 0 0 / .35); }
.tp-pic { position: relative; height: 96px; border-radius: 10px; overflow: hidden; }
.tp-pic svg { display: block; width: 100%; height: 100%; }
.tp-pic em { position: absolute; left: 6px; top: 6px; padding: 2px 7px; border-radius: 999px; background: rgb(255 255 255 / .92); font: 600 10px/1.4 system-ui; font-style: normal; color: #1c1917; }
.tp-info { min-width: 0; display: flex; flex-direction: column; gap: 2px; padding-top: 2px; }
.tp-name { display: flex; align-items: center; gap: 6px; font-weight: 650; font-size: 14.5px; }
.tp-name .n { color: #a8a29e; font-weight: 500; font-size: 12px; }
.tp-meta { color: #78716c; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tp-stars { color: #d97706; letter-spacing: .5px; font-size: 11px; }
.tp-stars b { color: #1c1917; font-weight: 600; margin-left: 3px; letter-spacing: 0; }
.tp-tags { display: flex; gap: 4px; margin-top: 2px; }
.tp-tag { padding: 1px 7px; border-radius: 6px; background: #ecfccb; color: #3f6212; font-size: 11px; font-weight: 600; }
.tp-tag.fee { background: #fef3c7; color: #92400e; }
.tp-slots { display: flex; gap: 5px; margin-top: auto; padding-top: 6px; }
.tp-slot { padding: 4px 9px; border-radius: 8px; background: #d4383c; color: #fff; font-size: 11.5px; font-weight: 600; }
.tp-slot.off { background: #f5f5f4; color: #a8a29e; text-decoration: line-through; }
.tp-book { display: none; }
.tp-s { display: none; }
.tp-foot { position: sticky; bottom: 12px; z-index: 2; box-shadow: 0 16px 40px -12px rgb(0 0 0 / .5); display: flex; align-items: center; gap: 12px; margin: 0 16px 18px; padding: 12px 14px; border-radius: 14px; background: #1c1917; color: #fafaf9; }
.tp-foot div { flex: 1; min-width: 0; font-size: 12.5px; color: #d6d3d1; }
.tp-foot div b { display: block; color: #fff; font-size: 14px; }
.tp-foot button { flex: none; border: 0; border-radius: 10px; padding: 10px 16px; background: #d4383c; color: #fff; font: 600 13.5px system-ui; box-shadow: 0 6px 16px -6px #d4383c; }
@container (max-width: 440px) {
  .tp-links, .tp-me { display: none; }
  .tp-nav { height: 44px; padding: 0 14px; }
  .tp-hero { height: 128px; margin: 10px 10px 0; border-radius: 14px; }
  .tp-hero-t { left: 14px; bottom: 52px; }
  .tp-hero-k { display: none; }
  .tp-hero h1 { font-size: 19px; }
  .tp-search { left: 8px; right: 8px; bottom: 8px; height: 36px; font-size: 11px; }
  .tp-search span { padding: 0 8px; }
  .tp-search span:nth-child(2), .tp-search span:nth-child(3) { display: none; }
  .tp-search span:first-child { border-right: 0; }
  .tp-chips { padding: 10px 10px 2px; }
  .tp-head { padding: 8px 12px 4px; }
  .tp-list { padding: 0 10px 12px; gap: 8px; }
  .tp-card { grid-template-columns: 84px 1fr; gap: 9px; padding: 6px; }
  .tp-pic { height: 84px; }
  .tp-meta { font-size: 11px; }
  .tp-tags .fee { display: none; }
  .tp-foot { margin: 0 10px 8px; padding: 6px 6px 6px 10px; gap: 8px; border-radius: 12px; }
  .tp-foot div { font-size: 0; }
  .tp-foot div b { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tp-foot button { padding: 7px 12px; font-size: 12px; }
  .tp-l { display: none; }
  .tp-s { display: inline; }
}
@container (min-width: 760px) {
  .tp-hero { height: 230px; }
  .tp-hero h1 { font-size: 32px; }
  .tp-search { left: 22px; right: auto; width: 520px; }
  .tp-list { grid-template-columns: 1fr 1fr; }
  .tp-card { grid-template-columns: 132px 1fr; }
  .tp-pic { height: 108px; }
}
`;

type Dish = "oysters" | "fish" | "pasta" | "greens";
/** A plated dish from above: linen, the plate's rim and shadow, the food, soft grain. */
function Plate({ dish, id, bg }: { dish: Dish; id: string; bg: string }) {
  const food: Record<Dish, React.ReactNode> = {
    oysters: (
      <g>
        <circle cx="60" cy="50" r="30" fill={`url(#${id}-ice)`} />
        {[0, 60, 120, 180, 240, 300].map((a) => {
          const r = (a * Math.PI) / 180, x = 60 + Math.cos(r) * 17, y = 50 + Math.sin(r) * 17;
          return (
            <g key={a} transform={`translate(${x} ${y}) rotate(${a + 90})`}>
              <ellipse rx="8.5" ry="11" fill="#cfc7bc" />
              <ellipse rx="6.5" ry="8.5" fill="#f1ece2" />
              <ellipse rx="4.6" ry="6.4" cy=".6" fill={`url(#${id}-pearl)`} />
            </g>
          );
        })}
        <circle cx="60" cy="50" r="6" fill="#f6e27a" />
        <circle cx="60" cy="50" r="4.4" fill="#fbf2b8" />
      </g>
    ),
    fish: (
      <g>
        <path d="M38 58c8-14 32-18 46-8-6 12-30 18-46 8z" fill="#f08a5d" />
        <path d="M42 56c10-8 28-10 38-5" stroke="#fff3" strokeWidth="1.4" fill="none" />
        <path d="M44 52c9-6 24-8 33-4" stroke="#fff3" strokeWidth="1.2" fill="none" />
        <circle cx="52" cy="40" r="5" fill="#4d7c0f" /><circle cx="58" cy="37" r="4" fill="#65a30d" /><circle cx="47" cy="37" r="3.5" fill="#3f6212" />
        <circle cx="74" cy="64" r="3" fill="#fde68a" /><path d="M70 66l8-4" stroke="#facc15" strokeWidth="2" />
      </g>
    ),
    pasta: (
      <g>
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${44 + i * 1.5} ${36 + (i % 3) * 3}c10 2 22 6 30 ${14 - (i % 4) * 2}`} stroke={i % 2 ? "#f2c66d" : "#e9b44c"} strokeWidth="3.2" fill="none" strokeLinecap="round" />)}
        <circle cx="52" cy="54" r="4" fill="#c2410c" /><circle cx="68" cy="46" r="3.5" fill="#dc2626" /><circle cx="62" cy="60" r="3" fill="#b91c1c" />
        <path d="M70 58l4-3 2 4z" fill="#16a34a" /><path d="M48 44l4-2 1 4z" fill="#15803d" />
      </g>
    ),
    greens: (
      <g>
        {[[50, 44, "#65a30d"], [66, 42, "#4d7c0f"], [58, 56, "#84cc16"], [70, 56, "#3f6212"], [46, 56, "#a3e635"]].map(([x, y, c], i) => <ellipse key={i} cx={x as number} cy={y as number} rx="9" ry="6" transform={`rotate(${i * 37} ${x} ${y})`} fill={c as string} />)}
        <circle cx="56" cy="47" r="3.2" fill="#f97316" /><circle cx="64" cy="52" r="3" fill="#fb923c" />
        <circle cx="61" cy="40" r="2.4" fill="#fef3c7" /><circle cx="52" cy="57" r="2.2" fill="#fef3c7" />
      </g>
    ),
  };
  return (
    <svg viewBox="0 0 120 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-bg`} cx="30%" cy="20%" r="100%"><stop offset="0" stopColor={bg} /><stop offset="1" stopColor="#1c1410" /></radialGradient>
        <radialGradient id={`${id}-plate`} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#ffffff" /><stop offset=".8" stopColor="#ece7df" /><stop offset="1" stopColor="#cfc7bb" /></radialGradient>
        <radialGradient id={`${id}-ice`} cx="45%" cy="40%" r="65%"><stop offset="0" stopColor="#f8fbff" /><stop offset="1" stopColor="#b9c7d3" /></radialGradient>
        <radialGradient id={`${id}-pearl`} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#e9e1cf" /><stop offset=".6" stopColor="#b9ab8e" /><stop offset="1" stopColor="#7d6f57" /></radialGradient>
        <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id={`${id}-grain`}><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" /><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0" /></filter>
      </defs>
      <rect width="120" height="100" fill={`url(#${id}-bg)`} />
      <ellipse cx="64" cy="56" rx="40" ry="38" fill="#000" opacity=".35" filter={`url(#${id}-soft)`} />
      <circle cx="60" cy="50" r="38" fill={`url(#${id}-plate)`} />
      <circle cx="60" cy="50" r="30" fill="none" stroke="#0000000d" strokeWidth="1.2" />
      {food[dish]}
      <rect width="120" height="100" filter={`url(#${id}-grain)`} />
    </svg>
  );
}

/** The hero: a candle-lit room at dusk, out of focus, with a glass and a plate in front. */
function Hero() {
  const bokeh = [[8, 30, 14, "#ffcf87"], [22, 18, 9, "#ffb35c"], [36, 34, 12, "#ffe0a8"], [54, 16, 8, "#ffc172"], [68, 30, 16, "#ffd79a"], [84, 20, 10, "#ffb35c"], [94, 38, 13, "#ffe6b5"], [46, 46, 7, "#fff1cf"], [76, 48, 6, "#ffd08a"], [14, 50, 8, "#ffc27a"]] as const;
  return (
    <svg viewBox="0 0 600 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="tph-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1a14" /><stop offset=".55" stopColor="#4a2a1c" /><stop offset="1" stopColor="#140d0a" /></linearGradient>
        <radialGradient id="tph-warm" cx="65%" cy="35%" r="60%"><stop offset="0" stopColor="#d9823f" stopOpacity=".55" /><stop offset="1" stopColor="#d9823f" stopOpacity="0" /></radialGradient>
        <filter id="tph-b"><feGaussianBlur stdDeviation="6" /></filter>
        <filter id="tph-b2"><feGaussianBlur stdDeviation="2" /></filter>
        <linearGradient id="tph-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity=".05" /><stop offset=".3" stopColor="#fff" stopOpacity=".35" /><stop offset=".5" stopColor="#fff" stopOpacity=".06" /><stop offset="1" stopColor="#fff" stopOpacity=".18" /></linearGradient>
        <linearGradient id="tph-wine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7f1d1d" /><stop offset="1" stopColor="#3b0a0a" /></linearGradient>
        <linearGradient id="tph-table" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5b3a26" /><stop offset="1" stopColor="#2b1a10" /></linearGradient>
        <linearGradient id="tph-shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".62" /></linearGradient>
        <filter id="tph-grain"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="8" /><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .16 0" /></filter>
      </defs>
      <rect width="600" height="230" fill="url(#tph-sky)" />
      <rect width="600" height="230" fill="url(#tph-warm)" />
      <g filter="url(#tph-b)">
        <rect x="40" y="40" width="70" height="110" rx="6" fill="#6b3f22" opacity=".7" />
        <rect x="420" y="30" width="120" height="120" rx="8" fill="#7a4a28" opacity=".55" />
        {bokeh.map(([x, y, r, c], i) => <circle key={i} cx={x * 6} cy={y * 2.3} r={r * 1.6} fill={c} opacity=".55" />)}
      </g>
      <path d="M0 168C120 158 480 156 600 166V230H0z" fill="url(#tph-table)" />
      <g filter="url(#tph-b2)" opacity=".9"><ellipse cx="420" cy="196" rx="92" ry="22" fill="#000" opacity=".45" /></g>
      <ellipse cx="410" cy="186" rx="88" ry="24" fill="#efe9df" />
      <ellipse cx="410" cy="184" rx="66" ry="17" fill="#fbf7f0" />
      <g>{[0, 1, 2, 3, 4].map((i) => <ellipse key={i} cx={378 + i * 16} cy={182 + (i % 2) * 3} rx="9" ry="5.5" fill={i % 2 ? "#e7dfd2" : "#d8cfc1"} />)}<circle cx="436" cy="178" r="4" fill="#f6e27a" /></g>
      <g transform="translate(520 70)">
        <path d="M-22 0h44c0 34-8 52-22 56-14-4-22-22-22-56z" fill="url(#tph-glass)" stroke="#fff" strokeOpacity=".25" />
        <path d="M-19 22h38c-2 20-8 30-19 32-11-2-17-12-19-32z" fill="url(#tph-wine)" opacity=".92" />
        <rect x="-1.5" y="56" width="3" height="44" fill="#fff" opacity=".35" />
        <ellipse cy="102" rx="20" ry="4" fill="#fff" opacity=".25" />
      </g>
      <rect width="600" height="230" fill="url(#tph-shade)" />
      <rect width="600" height="230" filter="url(#tph-grain)" />
    </svg>
  );
}

const PLACES = [
  { n: "1", name: "Harbor & Vine", meta: "Seafood · $$$ · Harbor Rd · 12 min", stars: "4.7", count: "1,284", dish: "oysters" as Dish, bg: "#355c6b", tags: [["9 plant mains"], ["$25 no-show", "fee"]], slots: ["7:30", "8:00", "8:30"], off: 0, badge: "Top rated" },
  { n: "2", name: "Brine", meta: "Oyster bar · $$ · Pier 3 · 6 min", stars: "4.8", count: "932", dish: "fish" as Dish, bg: "#6b4a35", tags: [["1 plant main"]], slots: ["7:30", "9:15"], off: 1 },
  { n: "3", name: "Juniper", meta: "Coastal Italian · $$ · Old Town · 18 min", stars: "4.5", count: "611", dish: "pasta" as Dish, bg: "#5a3b2a", tags: [["4 plant mains"]], slots: ["8:45"], off: 2 },
  { n: "4", name: "Little Gem", meta: "Seafood & veg · $$ · Mill St · 9 min", stars: "4.6", count: "478", dish: "greens" as Dish, bg: "#3f5a3a", tags: [["6 plant mains"], ["$15 no-show", "fee"]], slots: [], off: 3 },
];

export function SitePage() {
  return (
    <div className="tp">
      <style>{CSS}</style>
      <nav className="tp-nav">
        <span className="tp-logo"><i />Tables</span>
        <span className="tp-links"><b>Dine</b><span>Stays</span><span>Gift cards</span></span>
        <span className="tp-me">Saved · 3<span className="tp-av" /></span>
      </nav>
      <section className="tp-hero">
        <Hero />
        <div className="tp-hero-t"><div className="tp-hero-k">Friday night · near you</div><h1>Seafood, by candlelight.</h1></div>
        <div className="tp-search">
          <span><small>Where</small><b>Near Harbor Rd</b></span>
          <span><small>When</small><b>Fri, 8:00 PM</b></span>
          <span><small>Who</small><b>4 people</b></span>
          <button aria-label="Search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg></button>
        </div>
      </section>
      <div className="tp-chips">{["Seafood", "Vegan friendly", "Open at 8", "Under 20 min", "Outdoor"].map((c, i) => <span key={c} className={`tp-chip${i < 2 ? " on" : ""}`}>{c}</span>)}</div>
      <div className="tp-head"><h2>4 places do both</h2><span>of 31 near you</span></div>
      <div className="tp-list">
        {PLACES.map((p, i) => (
          <article key={p.name} className={`tp-card${i === 0 ? " pick" : ""}`} data-place={p.name}>
            <div className="tp-pic"><Plate dish={p.dish} id={`tpd${i}`} bg={p.bg} />{p.badge ? <em>{p.badge}</em> : null}</div>
            <div className="tp-info">
              <div className="tp-name">{p.name}<span className="n">#{p.n}</span></div>
              <div className="tp-stars">★★★★★<b>{p.stars}</b> <span style={{ color: "#a8a29e" }}>({p.count})</span></div>
              <div className="tp-meta">{p.meta}</div>
              <div className="tp-tags">{p.tags.map(([t, k]) => <span key={t} className={`tp-tag${k ? ` ${k}` : ""}`}>{t}</span>)}</div>
              <div className="tp-slots">{p.slots.length ? p.slots.map((s) => <span key={s} className="tp-slot">{s}</span>) : <span className="tp-slot off">Full Friday</span>}</div>
            </div>
          </article>
        ))}
      </div>
      <div className="tp-foot">
        <div><b>Harbor &amp; Vine · Fri 8:00 PM · 4</b>Table by the window. $25 a person if no one shows.</div>
        <button data-book style={{ background: "#d4383c" }}><span className="tp-l">Complete reservation</span><span className="tp-s">Reserve</span></button>
      </div>
    </div>
  );
}
