import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';

/* deterministic pseudo-random so the composition is identical on every load */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ── Stock card: count-up + sparkline ─────────────────────── */
export function StockCard({ at }) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? 12480 : 0);
  useEffect(() => {
    if (reduce) return;
    const c = animate(0, 12480, {
      duration: 1.8,
      delay: at,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setN(Math.round(v)),
    });
    return () => c.stop();
  }, [at, reduce]);

  return (
    <div className="card stock">
      <div className="card__row">
        <span className="ico ico--blue">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z" />
            <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
          </svg>
        </span>
        <span className="card__label">Items tracked</span>
      </div>
      <div className="stock__num">{n.toLocaleString('en-US')}</div>
      <div className="card__row card__row--between">
        <span className="chip chip--lime">▲ 4.2% this week</span>
        <svg className="spark" viewBox="0 0 64 22" width="64" height="22">
          <motion.path
            d="M1 18 C 8 16, 11 9, 18 11 S 28 17, 34 12 S 45 4, 51 7 S 60 3, 63 2"
            fill="none"
            stroke="url(#sparkGrad)"
            strokeWidth="2"
            strokeLinecap="round"
            initial={{ pathLength: reduce ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.4, delay: at + 0.2, ease: 'easeInOut' }}
          />
          <defs>
            <linearGradient id="sparkGrad" x1="0" x2="1">
              <stop offset="0" stopColor="#9AA9FF" />
              <stop offset="1" stopColor="#2D5BFF" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}

/* ── Product tag that swings on its string ───────────────── */
export function ProductTag() {
  return (
    <div className="tag-wrap">
      <span className="tag-string" />
      <div className="tag">
        <svg viewBox="0 0 150 70" width="150" height="70" aria-hidden>
          <defs>
            <linearGradient id="tagGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#3E6BFF" />
              <stop offset="1" stopColor="#1C36B8" />
            </linearGradient>
          </defs>
          <path d="M24 2h116a8 8 0 0 1 8 8v50a8 8 0 0 1-8 8H24L2 35 24 2Z" fill="url(#tagGrad)" />
          <circle cx="22" cy="35" r="6.5" fill="#F4F6FF" />
          <circle cx="22" cy="35" r="6.5" fill="none" stroke="#DDF35E" strokeWidth="2" />
        </svg>
        <div className="tag__txt">
          <b>SKU-2041</b>
          <span>Laptop stand · Alu</span>
        </div>
      </div>
    </div>
  );
}

/* ── Dashboard widget with growing bars ──────────────────── */
const BARS = [40, 62, 48, 76, 56, 90, 68];
export function DashWidget({ at }) {
  const reduce = useReducedMotion();
  return (
    <div className="card dash">
      <div className="card__row card__row--between">
        <span className="card__label">Stock health</span>
        <span className="live"><i />Live</span>
      </div>
      <div className="dash__bars">
        {BARS.map((h, i) => (
          <motion.span
            key={i}
            className={i === 5 ? 'bar bar--lime' : 'bar'}
            style={{ height: `${h}%` }}
            initial={{ scaleY: reduce ? 1 : 0 }}
            animate={{ scaleY: 1 }}
            transition={{ type: 'spring', stiffness: 160, damping: 14, delay: at + 0.1 + i * 0.07 }}
          />
        ))}
      </div>
      <div className="dash__stats">
        <div><small>Low stock</small><b>14</b></div>
        <div><small>Reorders</small><b>6</b></div>
        <div><small>Assets</small><b>98%</b></div>
      </div>
    </div>
  );
}

/* ── Warehouse shelf; boxes drop onto shelves after it lands ─ */
const SHELF_BOXES = [
  // x, shelf-top y, w, h, colour
  [22, 44, 30, 26, '#7E97FF'], [56, 44, 22, 18, '#C9C2F7'], [82, 44, 34, 30, '#3E6BFF'], [140, 44, 26, 22, '#AFC0FF'],
  [22, 96, 24, 20, '#C9C2F7'], [50, 96, 38, 32, '#5878FF'], [120, 96, 28, 24, '#9AACFF'], [152, 96, 22, 16, '#3E6BFF'],
  [30, 148, 34, 28, '#AFC0FF'], [68, 148, 26, 20, '#3E6BFF'], [102, 148, 36, 30, '#C9C2F7'], [146, 148, 26, 22, '#7E97FF'],
];
export function Shelf({ at }) {
  const reduce = useReducedMotion();
  return (
    <div className="shelf">
      <svg viewBox="0 0 196 162" width="196" height="162" aria-hidden>
        <rect x="6" y="4" width="7" height="156" rx="3" fill="#8EA2EC" />
        <rect x="183" y="4" width="7" height="156" rx="3" fill="#8EA2EC" />
        {[44, 96, 148].map((y) => (
          <g key={y}>
            <rect x="4" y={y} width="188" height="7" rx="3" fill="#B7C5F6" />
            <rect x="4" y={y} width="188" height="2" rx="1" fill="#FFFFFF" opacity=".8" />
          </g>
        ))}
        {SHELF_BOXES.map(([x, y, w, h, c], i) => (
          <motion.g
            key={i}
            style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
            initial={reduce ? false : { y: -40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 16, delay: at + 0.15 + i * 0.06 }}
          >
            <rect x={x} y={y - h} width={w} height={h} rx="3" fill={c} />
            <rect x={x + w / 2 - 3} y={y - h} width="6" height={Math.min(10, h)} fill="#fff" opacity=".45" />
          </motion.g>
        ))}
      </svg>
      <div className="shelf__label"><span className="dot" />Aisle B · Rack 07</div>
    </div>
  );
}

/* ── Barcode card with a scanning laser ──────────────────── */
const SCANS = ['Monitor 27″ · 4 units', 'Desk lamp · 12 units', 'USB-C dock · 9 units'];
export function BarcodeCard({ at }) {
  const reduce = useReducedMotion();
  const bars = useMemo(() => {
    const r = seeded(7);
    const out = [];
    let x = 0;
    while (x < 162) {
      const w = [1, 1, 2, 3][Math.floor(r() * 4)];
      out.push([x, w]);
      x += w + [1, 2, 2, 3][Math.floor(r() * 4)];
    }
    return out;
  }, []);
  const [k, setK] = useState(-1);
  useEffect(() => {
    if (reduce) { setK(0); return; }
    let i = 0;
    let iv;
    const t = setTimeout(() => {
      setK(0);
      iv = setInterval(() => { i += 1; setK(i); }, 2600);
    }, (at + 0.9) * 1000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [at, reduce]);

  return (
    <div className="card barcode">
      <div className="card__row card__row--between">
        <span className="card__label">Inbound scan</span>
        <span className="chip chip--blue">Dock 2</span>
      </div>
      <div className="barcode__win">
        <svg viewBox="0 0 162 48" width="100%" height="48" preserveAspectRatio="none" aria-hidden>
          {bars.map(([x, w], i) => <rect key={i} x={x} y="0" width={w} height="48" fill="#13204A" />)}
        </svg>
        <span className="laser" style={{ animationDelay: `${at + 0.4}s` }} />
        <span className="bracket bracket--tl" /><span className="bracket bracket--tr" />
        <span className="bracket bracket--bl" /><span className="bracket bracket--br" />
      </div>
      <div className="barcode__digits">4 820113 057829</div>
      <div className="barcode__status">
        <AnimatePresence mode="wait" initial={false}>
          {k < 0 ? (
            <motion.span key="wait" className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              Scanning…
            </motion.span>
          ) : (
            <motion.span
              key={k}
              className="ok"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
            >
              <svg viewBox="0 0 16 16" width="13" height="13"><circle cx="8" cy="8" r="8" fill="#DDF35E" /><path d="m4.6 8.2 2.2 2.2 4.6-4.8" stroke="#2B3500" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {SCANS[k % SCANS.length]}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── QR symbol ───────────────────────────────────────────── */
export function QRCard() {
  const cells = useMemo(() => {
    const r = seeded(2041);
    const N = 21;
    const out = [];
    const inFinder = (x, y) => (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) if (!inFinder(x, y) && r() > 0.52) out.push([x, y]);
    return out;
  }, []);
  const finder = (x, y) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width="7" height="7" rx="1.6" fill="#1C36B8" />
      <rect x={x + 1} y={y + 1} width="5" height="5" rx="1.1" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" rx=".8" fill="#2D5BFF" />
    </g>
  );
  return (
    <div className="card qr">
      <svg viewBox="0 0 21 21" width="66" height="66" shapeRendering="crispEdges" aria-hidden>
        {cells.map(([x, y]) => <rect key={`${x}.${y}`} x={x} y={y} width="1" height="1" fill="#1C36B8" />)}
        {finder(0, 0)}{finder(14, 0)}{finder(0, 14)}
      </svg>
      <span className="qr__corners" />
      <small>Asset QR</small>
    </div>
  );
}

/* ── Isometric product box ───────────────────────────────── */
const BOX_TONES = {
  blue: ['#AFC0FF', '#5D7DFF', '#3456E8', '#E6ECFF'],
  lavender: ['#E3DEFF', '#B9B1F4', '#968CE6', '#FFFFFF'],
  soft: ['#E8EDFF', '#C3CFFB', '#9EB0F2', '#2D5BFF'],
};
export function IsoBox({ size = 70, tone = 'blue' }) {
  const [top, left, right, tape] = BOX_TONES[tone];
  return (
    <svg className="isobox" viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <polygon points="50,8 92,30 50,52 8,30" fill={top} />
      <polygon points="8,30 50,52 50,96 8,74" fill={left} />
      <polygon points="50,52 92,30 92,74 50,96" fill={right} />
      <polygon points="25,21 33,17 75,39 67,43" fill={tape} opacity=".85" />
      <polygon points="67,43 75,39 75,58 67,62" fill={tape} opacity=".6" />
      <polygon points="16,58 34,67 34,72 16,63" fill="#fff" opacity=".55" />
    </svg>
  );
}

/* ── Live locator: the highlight hunts the grid, then lands on one square ─ */
const COLS = 4;
const CELL = 40;
const GAP = 9;
const TARGETS = [
  { i: 6, name: 'Dell UltraSharp 27″', loc: 'Aisle B-07 · Bin 3' },
  { i: 1, name: 'Ergo chair · Graphite', loc: 'Aisle A-02 · Bay 1' },
  { i: 11, name: 'MacBook Air 13″', loc: 'Locker C-11 · Shelf 2' },
  { i: 4, name: 'Epson projector', loc: 'Store D-04 · Rack 1' },
];
const pos = (i) => ({ x: (i % COLS) * (CELL + GAP), y: Math.floor(i / COLS) * (CELL + GAP) });

export function Locator({ at }) {
  const reduce = useReducedMotion();
  const [state, setState] = useState({ cursor: TARGETS[0].i, t: 0, found: !!reduce, idle: !reduce });
  const alive = useRef(true);

  useEffect(() => {
    if (reduce) return;
    alive.current = true;
    const timers = [];
    const wait = (ms) => new Promise((res) => timers.push(setTimeout(res, ms)));
    const rnd = seeded(99);
    (async () => {
      await wait((at + 0.6) * 1000);
      let t = 0;
      while (alive.current) {
        const target = TARGETS[t % TARGETS.length];
        for (let h = 0; h < 4 && alive.current; h++) {
          let c;
          do c = Math.floor(rnd() * 12); while (c === target.i);
          setState({ cursor: c, t, found: false, idle: false });
          await wait(300);
        }
        if (!alive.current) break;
        setState({ cursor: target.i, t, found: false, idle: false });
        await wait(380);
        setState({ cursor: target.i, t, found: true, idle: false });
        await wait(2900);
        t += 1;
      }
    })();
    return () => { alive.current = false; timers.forEach(clearTimeout); };
  }, [at, reduce]);

  const target = TARGETS[state.t % TARGETS.length];
  const p = pos(state.cursor);

  return (
    <div className="card locator">
      <div className="card__row card__row--between">
        <span className="card__label">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>
          Live locator
        </span>
        <span className="locator__count">12 bins</span>
      </div>
      <div className="locator__grid" style={{ width: COLS * CELL + (COLS - 1) * GAP, height: 3 * CELL + 2 * GAP }}>
        {Array.from({ length: 12 }, (_, i) => {
          const hit = state.found && i === target.i;
          return (
            <motion.span
              key={i}
              className={`cell ${hit ? 'cell--hit' : ''}`}
              style={{ left: pos(i).x, top: pos(i).y, width: CELL, height: CELL }}
              animate={{ scale: hit ? 1.08 : 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 18 }}
            >
              {hit && !reduce && <span className="cell__pulse" />}
            </motion.span>
          );
        })}
        {!state.idle && (
          <motion.span
            className={`seeker ${state.found ? 'seeker--found' : ''}`}
            initial={false}
            animate={{ x: p.x - 5, y: p.y - 5 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            style={{ width: CELL + 10, height: CELL + 10 }}
          />
        )}
      </div>
      <div className="locator__foot">
        <AnimatePresence mode="wait" initial={false}>
          {state.found ? (
            <motion.div key={`f${state.t}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28 }}>
              <b><i className="lime-dot" />Located · {target.name}</b>
              <small>{target.loc}</small>
            </motion.div>
          ) : (
            <motion.div key={`s${state.t}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <b className="muted">Searching inventory…</b>
              <small>Query · {target.name}</small>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
