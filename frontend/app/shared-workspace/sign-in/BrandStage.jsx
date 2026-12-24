import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import Background from './Background.jsx';
import { Drop, Float, Parallax, ParallaxCtx, landTime } from './stage/Drop.jsx';
import {
  BarcodeCard, DashWidget, IsoBox, Locator, ProductTag, QRCard, Shelf, StockCard, seeded,
} from './stage/Items.jsx';
import sphereMark from './assets/sphere-mark.png';
import xyricLogo from './assets/xyric-logo.png';

/* Design canvas. Everything is laid out in these units, then scaled to fit. */
const W = 720;
const H = 780;

/* where things land, how they fall, how deep they sit */
const ITEMS = {
  stock:   { x: 122, y: 118, depth: 1.05, z: 6, delay: 1.05, dur: 1.55, dx: -70, rot: -16, float: [6.4, 6, -0.6] },
  tag:     { x: 608, y: 96,  depth: 1.35, z: 6, delay: 1.25, dur: 1.5,  dx: 50,  rot: 24,  float: [5.2, 5, 0] },
  dash:    { x: 628, y: 256, depth: 0.9,  z: 6, delay: 1.45, dur: 1.6,  dx: 90,  rot: 12,  float: [7.2, 7, 0.5] },
  shelf:   { x: 126, y: 498, depth: 0.8,  z: 5, delay: 1.6,  dur: 1.7,  dx: -50, rot: -8,  float: [8, 4, 0] },
  locator: { x: 360, y: 528, depth: 0.6,  z: 7, delay: 1.8,  dur: 1.65, dx: 0,   rot: 6,   float: [7.6, 4, 0] },
  barcode: { x: 600, y: 494, depth: 1.0,  z: 6, delay: 1.95, dur: 1.55, dx: 60,  rot: -14, float: [6.8, 6, 0.6] },
  qr:      { x: 614, y: 690, depth: 1.25, z: 6, delay: 2.2,  dur: 1.4,  dx: 40,  rot: 30,  float: [5.6, 7, -1] },
  boxA:    { x: 96,  y: 688, depth: 1.3,  z: 6, delay: 2.05, dur: 1.45, dx: -40, rot: -28, float: [6, 6, 1.2] },
  boxB:    { x: 172, y: 714, depth: 1.5,  z: 7, delay: 2.3,  dur: 1.35, dx: 20,  rot: 35,  float: [5, 8, -1.5] },
  boxC:    { x: 470, y: 706, depth: 1.2,  z: 6, delay: 2.45, dur: 1.4,  dx: -30, rot: -22, float: [6.6, 6, 1] },
};
const LOGO = { x: 360, y: 150, delay: 0.25, dur: 1.6 };
const WORD = { x: 360, y: 284 };
const LINES_AT = 3.55;

const P = (k) => (k === 'logo' ? [LOGO.x, LOGO.y] : [ITEMS[k].x, ITEMS[k].y]);
const EDGES = [
  ['logo', 'stock', [232, 66]],
  ['logo', 'tag', [492, 58]],
  ['logo', 'dash', [520, 188]],
  ['dash', 'barcode', [704, 376]],
  ['barcode', 'locator', [500, 586]],
  ['locator', 'shelf', [240, 592]],
  ['shelf', 'stock', [26, 310]],
  ['locator', 'qr', [500, 690]],
  ['shelf', 'boxA', [56, 606]],
  ['locator', 'boxC', [418, 650]],
];

function Connections() {
  const reduce = useReducedMotion();
  const paths = EDGES.map(([a, b, c]) => {
    const [x1, y1] = P(a);
    const [x2, y2] = P(b);
    return `M${x1} ${y1} Q${c[0]} ${c[1]} ${x2} ${y2}`;
  });
  return (
    <Parallax depth={0.85} className="links">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
        <defs>
          <linearGradient id="linkGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2D5BFF" stopOpacity=".55" />
            <stop offset=".5" stopColor="#7A86F0" stopOpacity=".45" />
            <stop offset="1" stopColor="#2D5BFF" stopOpacity=".55" />
          </linearGradient>
          <radialGradient id="pulseGrad">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset=".35" stopColor="#5A7DFF" />
            <stop offset="1" stopColor="#2D5BFF" stopOpacity="0" />
          </radialGradient>
        </defs>
        {paths.map((d, i) => (
          <g key={i}>
            <motion.path
              d={d}
              fill="none"
              stroke="url(#linkGrad)"
              strokeWidth="1.5"
              strokeLinecap="round"
              initial={{ pathLength: reduce ? 1 : 0, opacity: reduce ? 1 : 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.1, delay: LINES_AT + i * 0.11, ease: [0.65, 0, 0.35, 1] }}
            />
            {!reduce && (
              <motion.path
                d={d}
                className="link-flow"
                fill="none"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: LINES_AT + 1.2 + i * 0.11, duration: 0.6 }}
              />
            )}
            {!reduce && (
              <circle r="4.5" fill="url(#pulseGrad)" opacity="0">
                <animateMotion
                  dur={`${2.6 + (i % 4) * 0.55}s`}
                  begin={`${LINES_AT + 1.4 + i * 0.37}s`}
                  repeatCount="indefinite"
                  path={d}
                  keyPoints={i % 2 ? '1;0' : '0;1'}
                  keyTimes="0;1"
                  calcMode="linear"
                />
                <animate
                  attributeName="opacity"
                  values="0;1;1;0"
                  keyTimes="0;.12;.85;1"
                  dur={`${2.6 + (i % 4) * 0.55}s`}
                  begin={`${LINES_AT + 1.4 + i * 0.37}s`}
                  repeatCount="indefinite"
                />
              </circle>
            )}
          </g>
        ))}
      </svg>
    </Parallax>
  );
}

function Placed({ k, children, flashShape }) {
  const it = ITEMS[k];
  return (
    <div className="placed" style={{ left: it.x, top: it.y, zIndex: it.z }}>
      <Parallax depth={it.depth}>
        <Drop delay={it.delay} dur={it.dur} dx={it.dx} rot={it.rot} from={940} flashShape={flashShape}>
          <Float start={it.delay + it.dur} dur={it.float[0]} amp={it.float[1]} tilt={it.float[2]}>
            {children}
          </Float>
        </Drop>
      </Parallax>
    </div>
  );
}

function Logo() {
  const reduce = useReducedMotion();
  const land = landTime(LOGO.delay, LOGO.dur);
  return (
    <div className="placed" style={{ left: LOGO.x, top: LOGO.y, zIndex: 9 }}>
      <Parallax depth={0.45}>
        <div className="logo-halo" />
        {!reduce &&
          [0, 0.18].map((d) => (
            <motion.span
              key={d}
              className="logo-shock"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: [0, 0.7, 0], scale: [0.6, 1.5, 2.3] }}
              transition={{ duration: 1.5, delay: land + d, ease: 'easeOut' }}
            />
          ))}
        {!reduce && <span className="logo-radar" style={{ animationDelay: `${LINES_AT + 1}s` }} />}
        <Drop delay={LOGO.delay} dur={LOGO.dur} from={720} bounce={1.25} flashShape="tile">
          <Float start={LOGO.delay + LOGO.dur} dur={7} amp={5}>
            <div className="logo-tile">
              <span className="logo-tile__sheen" style={{ animationDelay: `${land + 0.4}s` }} />
              <img src={sphereMark.src} alt="XyricSphere logo" width="112" height="112" draggable="false" />
            </div>
          </Float>
        </Drop>
      </Parallax>
    </div>
  );
}

const WORD_LETTERS = [...'Xyric'].map((c) => [c, 'a']).concat([...'Sphere'].map((c) => [c, 'b']));

function Wordmark() {
  const reduce = useReducedMotion();
  const r = useMemo(() => seeded(5), []);
  const letters = useMemo(
    () => WORD_LETTERS.map(([c, part], i) => ({ c, part, delay: 0.95 + i * 0.065, rot: (r() * 2 - 1) * 22, dx: (r() * 2 - 1) * 24 })),
    [r]
  );
  const lastLand = landTime(letters.at(-1).delay, 1.25);
  return (
    <div className="placed" style={{ left: WORD.x, top: WORD.y, zIndex: 8 }}>
      <Parallax depth={0.3}>
        <h2 className="wordmark" aria-label="XyricSphere">
          {letters.map((l, i) => (
            <Drop key={i} className="letter-drop" delay={l.delay} dur={1.25} from={560} rot={l.rot} dx={l.dx} bounce={0.8} flash={false}>
              <motion.span
                aria-hidden
                className={`letter letter--${l.part}`}
                initial={false}
                animate={
                  reduce
                    ? {}
                    : { filter: ['drop-shadow(0 0 0 rgba(45,91,255,0))', 'drop-shadow(0 0 14px rgba(45,91,255,.75))', 'drop-shadow(0 0 0 rgba(45,91,255,0))'] }
                }
                transition={{ duration: 1.1, delay: landTime(l.delay, 1.25), times: [0, 0.2, 1] }}
              >
                {l.c}
              </motion.span>
            </Drop>
          ))}
        </h2>
        <motion.span
          className="wordmark__glow"
          initial={{ scaleX: reduce ? 1 : 0, opacity: reduce ? 0.6 : 0 }}
          animate={{ scaleX: 1, opacity: [0, 1, 0.55] }}
          transition={{ duration: 1.2, delay: lastLand, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.p
          className="tagline"
          initial={{ opacity: 0, y: reduce ? 0 : 10, letterSpacing: reduce ? '0.24em' : '0.5em' }}
          animate={{ opacity: 1, y: 0, letterSpacing: '0.24em' }}
          transition={{ duration: 1.2, delay: lastLand + 0.15, ease: [0.16, 1, 0.3, 1] }}
        >
          Every item · Every shelf · Always located
        </motion.p>
      </Parallax>
    </div>
  );
}

export default function BrandStage() {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const smx = useSpring(mx, { stiffness: 45, damping: 16, mass: 0.8 });
  const smy = useSpring(my, { stiffness: 45, damping: 16, mass: 0.8 });

  useLayoutEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setScale(Math.min(width / W, height / H, 1.35));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const move = (e) => {
      mx.set((e.clientX / window.innerWidth) * 2 - 1);
      my.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    const leave = () => { mx.set(0); my.set(0); };
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
    };
  }, [mx, my]);

  const ctx = useMemo(() => ({ mx: smx, my: smy }), [smx, smy]);

  return (
    <ParallaxCtx.Provider value={ctx}>
      <div className="brand">
        <Background />

        <motion.img
          className="brand__parent"
          src={xyricLogo.src}
          alt="xyric"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2 }}
        />

        <div className="brand__fit" ref={ref}>
          <div className="stage" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})` }}>
            <Connections />

            <Placed k="stock"><StockCard at={landTime(ITEMS.stock.delay, ITEMS.stock.dur)} /></Placed>
            <Placed k="tag" flashShape="none"><ProductTag /></Placed>
            <Placed k="dash"><DashWidget at={landTime(ITEMS.dash.delay, ITEMS.dash.dur)} /></Placed>
            <Placed k="shelf" flashShape="soft"><Shelf at={landTime(ITEMS.shelf.delay, ITEMS.shelf.dur)} /></Placed>
            <Placed k="locator"><Locator at={landTime(ITEMS.locator.delay, ITEMS.locator.dur)} /></Placed>
            <Placed k="barcode"><BarcodeCard at={landTime(ITEMS.barcode.delay, ITEMS.barcode.dur)} /></Placed>
            <Placed k="qr"><QRCard /></Placed>
            <Placed k="boxA" flashShape="soft"><IsoBox size={80} tone="blue" /></Placed>
            <Placed k="boxB" flashShape="soft"><IsoBox size={54} tone="lavender" /></Placed>
            <Placed k="boxC" flashShape="soft"><IsoBox size={64} tone="soft" /></Placed>

            <Logo />
            <Wordmark />
          </div>
        </div>

        <motion.p
          className="brand__foot"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 3.4, duration: 1 }}
        >
          Inventory intelligence by Xyric Solutions
        </motion.p>
      </div>
    </ParallaxCtx.Provider>
  );
}
