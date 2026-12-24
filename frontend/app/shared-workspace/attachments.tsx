"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog, Empty, Field, fieldClass, primary } from "../prototype/ui";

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
    setBusy(true);
    setError("");
    try {
      await uploadAttachment(target, pending);
      setFiles(await readAttachments(target));
      setPending(undefined);
      if (field.current) field.current.value = "";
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
        <form className="mt-4 grid gap-3" onSubmit={submit}>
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
