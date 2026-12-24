import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useId, useState, type FormEvent, type PointerEvent, type ReactNode } from "react";
import "@fontsource-variable/sora";
import "@fontsource-variable/plus-jakarta-sans";
import "./sign-in.css";
import { AnimatePresence, motion, MotionConfig, useAnimationControls, useReducedMotion, type Variants } from "framer-motion";
import sphereMark from "./assets/sphere-mark.png";

// The scene depends on the browser’s motion preference and measured viewport.
const BrandStage = dynamic(() => import("./BrandStage"), { ssr: false });

const Icon = {
  mail: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.6" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
      <circle cx="12" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  ),
  eye: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  eyeOff: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.8M6.2 7.2A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
    </svg>
  ),
  alert: (
    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden>
      <circle cx="10" cy="10" r="9" fill="currentColor" />
      <path d="M10 5.6v5.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="10" cy="14.2" r="1.2" fill="#fff" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
};

function Field({ id, label, type, icon, value, onChange, error, autoComplete, trailing, shakeKey, busy }: {
  id: string; label: string; type: string; icon: ReactNode; value: string; onChange: (value: string) => void;
  error?: string; autoComplete: "username" | "current-password"; trailing?: ReactNode; shakeKey: number; busy: boolean;
}) {
  const [focus, setFocus] = useState(false);
  const controls = useAnimationControls();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (shakeKey && error && !reduce) controls.start({ x: [0, -9, 8, -6, 4, -2, 0], transition: { duration: 0.45 } });
  }, [controls, error, reduce, shakeKey]);

  const active = focus || value.length > 0;
  return (
    <div className="field-wrap">
      <motion.div
        animate={controls}
        className={`field ${active ? 'is-active' : ''} ${focus ? 'is-focus' : ''} ${error ? 'is-error' : ''}`}
      >
        <span className="field__icon">{icon}</span>
        <input
          id={id}
          type={type}
          name={autoComplete === "username" ? "email" : "password"}
          maxLength={autoComplete === "username" ? 254 : 128}
          readOnly={busy}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          spellCheck={false}
        />
        <label htmlFor={id}>{label}</label>
        {trailing}
        <span className="field__line" />
      </motion.div>
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-err`}
            role="alert"
            className="field__err"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
            {Icon.alert}
            <span>{error}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.075, delayChildren: 0.45 } },
};
const rise: Variants = {
  hidden: { opacity: 0, y: 18, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] } },
};

type Credentials = { email: string; password: string };

export function SignIn({ busy, error, onSignIn }: {
  busy: boolean; error: string; onSignIn: (credentials: Credentials) => void;
}) {
  const uid = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Partial<Credentials>>({});
  const [attempt, setAttempt] = useState(0);
  const [help, setHelp] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const reduce = useReducedMotion();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const address = form.elements.namedItem("email");
    const secret = form.elements.namedItem("password");
    if (!(address instanceof HTMLInputElement) || !(secret instanceof HTMLInputElement)) return;
    const next: Partial<Credentials> = {};
    if (!address.value.trim()) next.email = "Enter your work email to continue.";
    else if (address.validity.typeMismatch) next.email = "Enter a valid email address.";
    if (!secret.value) next.password = "Enter your password.";
    setErrors(next);
    setAttempt((count) => count + 1);
    if (next.email || next.password) {
      (next.email ? address : secret).focus();
      return;
    }
    setHelp(false);
    setSubmitted(true);
    onSignIn({ email: address.value.trim(), password: secret.value });
  }

  const onRipple = (e: PointerEvent<HTMLButtonElement>) => {
    if (reduce || busy) return;
    const r = e.currentTarget.getBoundingClientRect();
    const id = Date.now();
    setRipples((rs) => [...rs, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
    setTimeout(() => setRipples((rs) => rs.filter((x) => x.id !== id)), 700);
  };

  const clearErr = (key: keyof Credentials) => {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="xyric-login">
        <section className="shell__brand" aria-hidden="true"><BrandStage /></section>
        <section className="shell__form" aria-label="Sign in">
          <div className="auth">
            <div className="auth__glow" aria-hidden />
            <motion.div className="auth__inner" variants={stagger} initial="hidden" animate="show">
              <motion.div className="auth__brand" variants={rise}>
                <span className="mini-tile"><img src={sphereMark.src} alt="" width="26" height="26" /></span>
                <span className="auth__brandname"><b>Xyric</b>Sphere</span>
              </motion.div>

              <motion.span className="eyebrow" variants={rise}>
                <i /> Inventory Intelligence Platform
              </motion.span>

              <motion.h1 variants={rise}>Welcome Back</motion.h1>
              <motion.p className="auth__sub" variants={rise}>
                Sign in to track every asset, shelf and stock movement across your organisation, in real time.
              </motion.p>

              <AnimatePresence>
                {error && <p key="error" role="alert" className="note note--error">{error}</p>}
                {help && (
                  <motion.div
                    key="help"
                    className="note"
                    role="status"
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                  >
                    <span>Contact your workspace administrator for help resetting your password.</span>
                    <button type="button" onClick={() => setHelp(false)} aria-label="Dismiss">×</button>
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={onSubmit} noValidate>
                <motion.div variants={rise}>
                  <Field
                    id={`${uid}-email`}
                    label="Work email"
                    type="email"
                    icon={Icon.mail}
                    value={email}
                    onChange={(v) => { setEmail(v); clearErr("email"); }}
                    error={errors.email}
                    autoComplete="username"
                    shakeKey={attempt}
                    busy={busy}
                  />
                </motion.div>

                <motion.div variants={rise}>
                  <Field
                    id={`${uid}-pw`}
                    label="Password"
                    type={show ? 'text' : 'password'}
                    icon={Icon.lock}
                    value={password}
                    onChange={(v) => { setPassword(v); clearErr("password"); }}
                    error={errors.password}
                    autoComplete="current-password"
                    shakeKey={attempt}
                    busy={busy}
                    trailing={
                      <button
                        type="button"
                        className="field__toggle"
                        onClick={() => setShow((s) => !s)}
                        aria-label={show ? 'Hide password' : 'Show password'}
                        aria-pressed={show}
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={show ? 'off' : 'on'}
                            initial={{ opacity: 0, rotate: -40, scale: 0.6 }}
                            animate={{ opacity: 1, rotate: 0, scale: 1 }}
                            exit={{ opacity: 0, rotate: 40, scale: 0.6 }}
                            transition={{ duration: 0.18 }}
                          >
                            {show ? Icon.eyeOff : Icon.eye}
                          </motion.span>
                        </AnimatePresence>
                      </button>
                    }
                  />
                </motion.div>

                <motion.div className="auth__row" variants={rise}>
                  <Link href="/" prefetch={false} className="link">Demo workspace</Link>
                  <button type="button" className="link" onClick={() => setHelp(!help)} aria-expanded={help}>
                    Forgot password?
                  </button>
                </motion.div>

                <motion.div variants={rise}>
                  <motion.button
                    type="submit"
                    className="cta"
                    whileTap={!busy ? { scale: 0.975 } : undefined}
                    onPointerDown={onRipple}
                    aria-busy={busy}
                    aria-label="Sign in"
                    disabled={busy}
                  >
                    <span className="cta__shine" aria-hidden />
                    {ripples.map((r) => (
                      <span key={r.id} className="cta__ripple" style={{ left: r.x, top: r.y }} aria-hidden />
                    ))}
                    <AnimatePresence mode="wait" initial={false}>
                      {!busy && (
                        <motion.span key="idle" className="cta__label" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
                          Sign In <span className="cta__arrow">{Icon.arrow}</span>
                        </motion.span>
                      )}
                      {busy && (
                        <motion.span key="load" className="cta__label" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
                          <span className="loader" aria-hidden><i /><i /><i /><i /></span>
                          {submitted ? "Verifying credentials…" : "Checking workspace…"}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                </motion.div>
              </form>

              <motion.footer className="auth__foot" variants={rise}>
                <span>© 2026 Xyric Solutions LLP</span>
              </motion.footer>
            </motion.div>
          </div>
        </section>
      </main>
    </MotionConfig>
  );
}
