"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { EmailAnnouncementButton } from "@/components/email/email-announcement-button";
import { deleteAnnouncementDraft, setAnnouncementPinned, setAnnouncementStatus } from "./actions";

const small =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-paper px-3 text-[13px] font-medium text-ink hover:bg-fill disabled:opacity-60";
const item = "flex min-h-[44px] w-full items-center px-4 text-left text-[13px] text-ink hover:bg-fill disabled:opacity-60";

/**
 * The board's actions on one announcement, at the right of its row: "Email to owners" (posted ones) and a "..."
 * menu with Edit, Pin or Unpin, and Archive. An archived one offers Restore; a draft offers Delete (with a confirm).
 */
export function BoardRowActions({
  id,
  status,
  pinned,
}: {
  id: string;
  status: "draft" | "published" | "archived";
  pinned: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  function run(fn: () => Promise<{ ok: true } | { error: string }>) {
    setError(null);
    setOpen(false);
    start(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      setConfirmDelete(false);
    });
  }

  return (
    <div className="sm:text-right">
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {status === "published" ? <EmailAnnouncementButton announcementId={id} /> : null}
        <div ref={box} className="relative">
          <button
            type="button"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-ink text-paper hover:bg-ink-mid"
          >
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>
          {open ? (
            <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-40 overflow-hidden rounded-lg border border-line-strong bg-paper py-1 text-left shadow-lg">
              {status !== "archived" ? (
                <Link role="menuitem" href={`/announcements/${id}/edit`} className={item}>
                  Edit
                </Link>
              ) : null}
              {status === "published" ? (
                <button role="menuitem" type="button" className={item} disabled={pending} onClick={() => run(() => setAnnouncementPinned(id, !pinned))}>
                  {pinned ? "Unpin" : "Pin"}
                </button>
              ) : null}
              {status === "published" ? (
                <button role="menuitem" type="button" className={item} disabled={pending} onClick={() => run(() => setAnnouncementStatus(id, "archived"))}>
                  Archive
                </button>
              ) : null}
              {status === "archived" ? (
                <button role="menuitem" type="button" className={item} disabled={pending} onClick={() => run(() => setAnnouncementStatus(id, "published"))}>
                  Restore
                </button>
              ) : null}
              {status === "draft" ? (
                <button
                  role="menuitem"
                  type="button"
                  className={item}
                  onClick={() => {
                    setOpen(false);
                    setConfirmDelete(true);
                  }}
                >
                  Delete
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {status === "draft" && confirmDelete ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 sm:justify-end" role="group" aria-label="Confirm delete">
          <span className="text-[13px] text-ink">Delete this draft?</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteAnnouncementDraft(id))}
            className="inline-flex min-h-[44px] items-center rounded-md border border-bad-line bg-paper px-4 text-[13px] font-medium text-bad-text hover:bg-bad-tint disabled:opacity-60"
          >
            Yes, delete
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirmDelete(false)} className={small}>
            Keep it
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-bad-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
