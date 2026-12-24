import { useMemo } from 'react';
import { Parallax } from './stage/Drop.jsx';
import { seeded } from './stage/Items.jsx';

const PARTICLE_COLORS = ['#2D5BFF', '#8C86E8', '#5878FF', '#C7DB4A', '#9FB2FF'];

export default function Background() {
  const particles = useMemo(() => {
    const r = seeded(31);
    return Array.from({ length: 30 }, (_, i) => ({
      left: `${(r() * 100).toFixed(2)}%`,
      top: `${(10 + r() * 90).toFixed(2)}%`,
      size: 2 + r() * 4,
      dur: 14 + r() * 16,
      delay: -r() * 20,
      drift: `${(r() * 60 - 30).toFixed(0)}px`,
      color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
      o: 0.25 + r() * 0.45,
    }));
  }, []);

  return (
    <div className="bg" aria-hidden>
      <div className="bg__base" />
      <Parallax depth={-0.35} className="bg__layer">
        <span className="blob blob--a" />
        <span className="blob blob--b" />
        <span className="blob blob--c" />
        <span className="blob blob--d" />
      </Parallax>
      <div className="bg__grid" />
      <div className="beams">
        <span className="beam beam--1" />
        <span className="beam beam--2" />
        <span className="beam beam--3" />
      </div>
      <Parallax depth={0.6} className="bg__layer">
        {particles.map((p, i) => (
          <span
            key={i}
            className="particle"
            style={{
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              background: p.color,
              '--o': p.o,
              animationDuration: `${p.dur}s`,
              animationDelay: `${p.delay}s`,
              '--drift': p.drift,
            }}
          />
        ))}
      </Parallax>
      <div className="bg__grain" />
    </div>
  );
}
