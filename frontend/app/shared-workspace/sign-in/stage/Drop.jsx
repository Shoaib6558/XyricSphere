import { createContext, useContext } from 'react';
import { motion, useReducedMotion, useTransform } from 'framer-motion';

/* ── Gravity drop ─────────────────────────────────────────────
   One keyframe track per property so the landing moment is exact:
   the element touches down at  delay + dur * LAND  seconds.        */
export const LAND = 0.56;
export const landTime = (delay, dur) => delay + dur * LAND;

const FALL = [0.5, 0, 0.92, 0.42]; // accelerating (gravity)
const RISE = [0.12, 0.62, 0.35, 1]; // decelerating (bounce up)
const TIMES = [0, LAND, 0.72, 0.84, 0.93, 1];

export function Drop({
  delay = 0,
  dur = 1.5,
  from = 900,
  dx = 0,
  rot = 0,
  bounce = 1,
  flash = true,
  flashShape = 'rounded',
  className = '',
  style,
  children,
}) {
  const reduce = useReducedMotion();

  if (reduce) {
    return (
      <motion.div
        className={className}
        style={style}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: delay * 0.35 }}
      >
        {children}
      </motion.div>
    );
  }

  const b1 = 30 * bounce;
  const b2 = 8 * bounce;
  const land = landTime(delay, dur);
  const squashTimes = [0, LAND, LAND + 0.03, LAND + 0.1, 0.8, 1];

  return (
    <motion.div
      className={`drop ${className}`}
      style={{ ...style, transformOrigin: '50% 100%' }}
      initial={{ y: -from, x: dx, rotate: rot, opacity: 0 }}
      animate={{
        y: [-from, 0, -b1, 0, -b2, 0],
        x: [dx, 0],
        rotate: [rot, rot * 0.12, -rot * 0.05, 0],
        scaleY: [1, 1, 0.9, 1.035, 0.995, 1],
        scaleX: [1, 1, 1.05, 0.985, 1, 1],
        opacity: 1,
      }}
      transition={{
        y: { duration: dur, delay, times: TIMES, ease: [FALL, RISE, FALL, RISE, FALL] },
        x: { duration: dur * LAND, delay, ease: 'linear' },
        rotate: { duration: dur, delay, times: [0, LAND, 0.78, 1], ease: 'easeOut' },
        scaleY: { duration: dur, delay, times: squashTimes },
        scaleX: { duration: dur, delay, times: squashTimes },
        opacity: { duration: 0.2, delay },
      }}
    >
      {flash && (
        <>
          <motion.span
            aria-hidden
            className={`land-flash land-flash--${flashShape}`}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: [0, 1, 0], scale: [0.92, 1.04, 1.12] }}
            transition={{ duration: 1.3, delay: land - 0.02, times: [0, 0.18, 1], ease: 'easeOut' }}
          />
          <motion.span
            aria-hidden
            className="land-ring"
            initial={{ opacity: 0, scaleX: 0.2 }}
            animate={{ opacity: [0, 0.75, 0], scaleX: [0.2, 1, 1.5] }}
            transition={{ duration: 0.9, delay: land - 0.02, ease: 'easeOut' }}
          />
        </>
      )}
      {children}
    </motion.div>
  );
}

/* ── Mouse parallax ───────────────────────────────────────── */
export const ParallaxCtx = createContext(null);

export function Parallax({ depth = 1, className = '', style, children }) {
  const ctx = useContext(ParallaxCtx);
  const reduce = useReducedMotion();
  const x = useTransform(ctx.mx, (v) => (reduce ? 0 : v * depth * 16));
  const y = useTransform(ctx.my, (v) => (reduce ? 0 : v * depth * 11));
  return (
    <motion.div className={className} style={{ ...style, x, y }}>
      {children}
    </motion.div>
  );
}

/* ── Gentle hover/float once landed (CSS, compositor-only) ── */
export function Float({ start, dur = 6, amp = 6, tilt = 0, children }) {
  return (
    <div
      className="float"
      style={{ '--f-delay': `${start}s`, '--f-dur': `${dur}s`, '--f-amp': `${amp}px`, '--f-tilt': `${tilt}deg` }}
    >
      {children}
    </div>
  );
}
