import Image from "next/image";
import { Camera, ImagePlus, X } from "lucide-react";
import { cloneElement, useEffect, useId, useRef, useState, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import type { Photo } from "./model";

export const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 active:brightness-95 hover:bg-brand-hover disabled:opacity-50";
export const secondary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition-colors duration-150 active:brightness-95 hover:border-chart-light hover:bg-tint/45 disabled:opacity-50";
export const fieldClass = "min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base sm:text-sm text-ink placeholder:text-soft transition-colors duration-150 focus:border-brand user-invalid:border-danger";
export const formFooter = "sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 border-t border-line bg-surface py-3";
export const card = "rounded-xl border border-line bg-surface shadow-panel";
export const textButton = "inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand hover:underline";

const tones = {
  blue: "bg-tint text-brand",
  green: "bg-success-bg text-success",
  amber: "bg-warning-bg text-warning",
  violet: "bg-violet-bg text-violet",
  red: "bg-danger-bg text-danger",
  neutral: "bg-canvas text-muted",
};

export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: keyof typeof tones }) {
  return <span className={"inline-flex items-center whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold " + tones[tone]}>{children}</span>;
}

export function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  const [message, setMessage] = useState("");
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = field.current?.closest("form");
    const clear = () => setMessage("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  return (
    <div ref={field} data-field className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink"
      onInvalid={(event) => {
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          setMessage(target.validationMessage);
        }
      }}
      onChange={() => setMessage("")}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, ...(message && { "aria-invalid": true, "aria-describedby": id + "-error" }) })}
      {message && <span role="alert" id={id + "-error"} className="text-sm font-medium text-danger">{message}</span>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-muted">{children}</p>;
}

export function Dialog({ title, description, onClose, children, placement = "center" }: {
  title: string; description?: string; onClose: () => void; children: ReactNode; placement?: "center" | "left" | "right";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dimensions = placement === "left"
    ? "inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(22rem,calc(100%-2rem))] rounded-r-xl border"
    : placement === "right" ? "inset-y-0 right-0 m-0 ml-auto h-dvh max-h-dvh w-[min(26rem,calc(100%-1rem))] rounded-l-xl border"
    : "m-auto max-h-[90dvh] w-[min(42rem,calc(100%-1.5rem))] rounded-xl border";

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function close() {
    if (dialog.current?.querySelector("form[data-dirty]") && !window.confirm("Discard unsaved changes?")) return;
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      data-placement={placement}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onKeyDown={(event) => {
        // Native search inputs consume Escape to clear their text before the dialog can close.
        if (event.key === "Escape" && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement && event.target.type === "search") {
          event.preventDefault();
          close();
        }
      }}
      className={dimensions + " overflow-y-auto border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-navy-deep/55"}
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-bold tracking-tight wrap-break-word">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        <button type="button" aria-label="Close dialog" onClick={close} className="shrink-0 rounded-md p-2 text-muted hover:bg-canvas">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-w-0 p-4 sm:p-6">{children}</div>
    </dialog>
  );
}

export function PhotoPreview({ photo, remove }: { photo: Photo; remove?: () => void }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    const objectUrl = URL.createObjectURL(photo.file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo.file]);

  return (
    <li className="relative min-w-0 overflow-hidden rounded-lg border border-line bg-surface">
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={"Open photo " + photo.file.name} className="relative block aspect-[4/3] overflow-hidden bg-canvas">
          <Image src={url} fill unoptimized alt={photo.file.name} className="object-cover" />
        </a>
      )}
      {remove && (
        <button type="button" aria-label={"Remove " + photo.file.name} onClick={remove} className="absolute top-1 right-1 rounded-full border border-line bg-surface p-1 shadow-sm hover:bg-canvas">
          <X className="size-4" />
        </button>
      )}
      <p className="truncate px-2 py-1 text-xs text-muted" title={photo.file.name}>{photo.file.name}</p>
    </li>
  );
}

export function PhotoGallery({ photos, onRemove }: { photos: Photo[]; onRemove?: (id: string) => void }) {
  if (!photos.length) return null;

  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {photos.map((photo) => <PhotoPreview key={photo.id} photo={photo} remove={onRemove ? () => onRemove(photo.id) : undefined} />)}
    </ul>
  );
}

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

export function PhotoPicker({ photos, onChange, existing = 0, busy = false }: {
  photos: Photo[]; onChange: (photos: Photo[]) => void; existing?: number; busy?: boolean;
}) {
  const [error, setError] = useState("");
  const limit = 5 - existing;

  function select(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (files.some((file) => !allowedTypes.includes(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024)) {
      setError("Choose JPG, PNG, or WebP photos up to 5 MB each.");
      return;
    }
    if (files.length + photos.length > limit) {
      setError("A record can have up to five photos.");
      return;
    }
    setError("");
    onChange([...photos, ...files.map((file) => ({ id: crypto.randomUUID(), file }))]);
  }

  const disabled = busy || photos.length >= limit;

  return (
    <div className="grid gap-3">
      <div className="rounded-xl border border-dashed border-line bg-canvas px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className={secondary + " cursor-pointer focus-within:ring-2 focus-within:ring-brand has-disabled:cursor-not-allowed has-disabled:opacity-50"}>
            <ImagePlus className="size-4" aria-hidden="true" /> Add Photo
            <input type="file" aria-label="Add Photo" accept="image/jpeg,image/png,image/webp" multiple onChange={select} disabled={disabled} className="sr-only" />
          </label>
          <label className={secondary + " cursor-pointer focus-within:ring-2 focus-within:ring-brand has-disabled:cursor-not-allowed has-disabled:opacity-50"}>
            <Camera className="size-4" aria-hidden="true" /> Use camera
            <input type="file" aria-label="Use camera" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={select} disabled={disabled} className="sr-only" />
          </label>
          <span className="text-xs text-muted">{existing + photos.length} / 5 photos</span>
        </div>
        <p className="mt-2 text-xs text-muted">JPG, PNG, or WebP up to 5 MB per photo.</p>
        {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      </div>
      <PhotoGallery photos={photos} onRemove={busy ? undefined : (id) => {
        setError("");
        onChange(photos.filter((photo) => photo.id !== id));
      }} />
    </div>
  );
}
