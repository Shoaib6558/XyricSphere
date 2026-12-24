"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ImagePlus, X } from "lucide-react";
import { Dialog, Empty, Field, fieldClass, primary, secondary, PhotoPreview } from "../prototype/ui";

export type AttachmentRecord = { type: "item" | "movement" | "asset" | "handover" | "return" | "goods_receipt" | "lifecycle_event"; id: string; title: string };
export type PendingAttachment = { id: string; file: File };
type Attachment = { id: string; filename: string; mimeType: string; bytes: number };

const prefix = "/api/v1/live/";

async function body(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.title ?? "The attachment service is unavailable.");
  return result;
}

function endpoint(target: AttachmentRecord) {
  return prefix + "attachments/" + target.type + "/" + target.id;
}

async function readAttachments(target: AttachmentRecord) {
  const response = await fetch(endpoint(target), { cache: "no-store" });
  return await body(response) as Attachment[];
}

export async function uploadAttachment(target: AttachmentRecord, pending: PendingAttachment) {
  const { id, file } = pending;
  if (file.size < 1 || file.size > 5 * 1024 * 1024) throw new Error("Choose an attachment up to 5 MB.");
  const response = await fetch(endpoint(target), {
    method: "POST", body: file,
    headers: { "Content-Type": file.type, "X-Attachment-Id": id, "X-Filename": encodeURIComponent(file.name) },
  });
  await body(response);
}

export function EntryAttachment({ label, pdf = true }: { label: string; pdf?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const types = ["image/jpeg", "image/png", "image/webp", ...(pdf ? ["application/pdf"] : [])];
  useEffect(() => {
    const form = input.current?.form;
    function reset() { setFile(undefined); setError(""); }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  function remove() {
    if (input.current) input.current.value = "";
    setFile(undefined);
    setError("");
  }

  return <div className="grid gap-2 rounded-xl border border-dashed border-line bg-canvas p-4">
    <label className={secondary + " w-fit cursor-pointer focus-within:ring-2 focus-within:ring-brand"}>
      <ImagePlus className="size-4" aria-hidden="true" /> {pdf ? "Add photo or PDF" : "Add photo"}
      <input ref={input} type="file" aria-label={label} name="attachment" accept={types.join(",")} className="sr-only"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen && (!types.includes(chosen.type) || chosen.size < 1 || chosen.size > 5 * 1024 * 1024)) {
            remove();
            setError("Choose a supported file up to 5 MB.");
            return;
          }
          setError("");
          setFile(chosen);
        }} />
    </label>
    <p className="text-xs text-muted">JPG, PNG, WebP{pdf && " or PDF"} up to 5 MB.</p>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {file && (file.type === "application/pdf" ?
      <div className="flex items-center gap-2 text-sm wrap-break-word">{file.name}
        <button type="button" aria-label={"Remove " + file.name} onClick={remove}><X className="size-4" /></button>
      </div> : <ul className="max-w-40"><PhotoPreview photo={{ file, id: file.name }} remove={remove} /></ul>)}
  </div>;
}

export function SharedAttachments({ target, canUpload, initial, onClose }: {
  target: AttachmentRecord; canUpload: boolean; initial?: PendingAttachment; onClose: () => void;
}) {
  const documents = target.type === "movement" || target.type === "handover" || target.type === "return" || target.type === "goods_receipt" || target.type === "lifecycle_event";
  const [files, setFiles] = useState<Attachment[]>([]);
  const [pending, setPending] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    void readAttachments(target).then((rows) => {
      if (active) setFiles(rows);
    }).catch((error: unknown) => {
      if (active) setError(error instanceof Error ? error.message : "Could not open the attachments.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [target]);

  function choose(file?: File) {
    setPending(file ? { file, id: crypto.randomUUID() } : undefined);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || busy || loading) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await uploadAttachment(target, pending);
      setFiles(await readAttachments(target));
      setPending(undefined);
      form.reset();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The attachment could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Record attachments" description={target.title} onClose={() => { if (!busy) onClose(); }}>
      {error && <p role="alert" className="mb-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
      {loading && <Empty>Loading attachments…</Empty>}
      {!loading && !files.length && <Empty>No attachments on this record yet.</Empty>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {files.map((file) => {
          const path = prefix + "attachment-file/" + file.id;
          return (
            <li className="overflow-hidden rounded-lg border border-line" key={file.id}>
              <a className="block" href={path} aria-label={"Open " + file.filename} target="_blank" rel="noopener noreferrer">
                {file.mimeType.startsWith("image/") && <span className="relative block aspect-[4/3] bg-canvas">
                  <Image src={path} alt="" fill unoptimized className="object-cover" />
                </span>}
                <span className="block truncate px-2 py-2 text-xs font-semibold text-brand hover:underline" title={file.filename}>{file.filename}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {canUpload && files.length < 5 && (
        <form className="mt-4 grid gap-3 border-t border-line pt-4" onSubmit={submit}>
          {initial && pending === initial && <p className="text-sm text-muted">The record was saved. Retry the attachment upload here.</p>}
          <Field label={documents ? "Add photo or PDF" : "Add photo"}>
            <input ref={field} className={fieldClass} type="file"
              accept={"image/jpeg,image/png,image/webp" + (documents ? ",application/pdf" : "")}
              disabled={busy} onChange={(event) => choose(event.target.files?.[0])} />
          </Field>
          <Field label="Take photo">
            <input className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" capture="environment"
              disabled={busy} onChange={(event) => choose(event.target.files?.[0])} />
          </Field>
          {pending && <p className="text-xs text-muted">Selected: {pending.file.name}</p>}
          <button className={primary} disabled={loading || busy || !pending}>{busy ? "Uploading…" : "Save attachment"}</button>
        </form>
      )}
    </Dialog>
  );
}
