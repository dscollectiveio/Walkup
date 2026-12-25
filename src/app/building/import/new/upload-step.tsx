"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DirectUpload } from "@/components/upload/direct-upload";
import { KIND_LABEL, templateUrl, type ImportKind } from "@/lib/import/kinds";
import { markImportUpload } from "../actions";
import { ErrorNote } from "../ui";

export function UploadStep({ kind }: { kind: ImportKind }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-paper p-5">
        <DirectUpload
          purpose="document"
          categorySlug="other"
          read={false}
          multiple={false}
          maxFiles={1}
          accept=".csv,.xlsx"
          label="Choose a file"
          help="Excel (.xlsx) or CSV. Only the columns you match are kept, and the file itself is removed once your rows are read."
          onUploaded={(docs) => {
            const first = docs.find((d) => d.documentId);
            if (!first?.documentId) return;
            const documentId = first.documentId;
            void (async () => {
              const r = await markImportUpload(documentId);
              if ("error" in r) {
                setError(r.error);
                return;
              }
              router.push(`/building/import/new?kind=${kind}&doc=${documentId}`);
            })();
          }}
        />
        {error ? (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        ) : null}
      </div>

      <p className="text-[13px] text-mute">
        Not sure how it should look?{" "}
        <a href={templateUrl(kind, "xlsx")} className="font-medium text-ink underline underline-offset-2" download>
          Download the {KIND_LABEL[kind].toLowerCase()} template
        </a>{" "}
        (or{" "}
        <a href={templateUrl(kind, "csv")} className="font-medium text-ink underline underline-offset-2" download>
          as a CSV
        </a>
        ).{" "}
        <Link href="/building/import" className="font-medium text-ink underline underline-offset-2">
          Back to Import
        </Link>
      </p>
    </div>
  );
}
