"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setContractorW9 } from "@/app/repairs/problem-actions";
import { DirectUpload } from "@/components/upload/direct-upload";
import { errorClass, labelClass } from "@/components/repairs/styles";

/** Uploading the W-9 is what marks it on file: no box to tick, no date to type. Only the board can open it. */
export function W9Upload({ vendorId }: { vendorId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-lg border border-line px-4 py-3">
      <p className={labelClass}>Got their W-9?</p>
      <DirectUpload
        purpose="document"
        accept="application/pdf,image/*"
        link={{ targetTable: "vendors", targetId: vendorId, relation: "source" }}
        multiple={false}
        maxFiles={1}
        dropZone={false}
        label="Upload the W-9"
        help={null}
        onUploaded={async (docs) => {
          if (!docs.some((d) => d.documentId)) return;
          const r = await setContractorW9(vendorId, true);
          setError("error" in r ? r.error : null);
          router.refresh();
        }}
      />
      {error ? <p className={errorClass}>{error}</p> : null}
    </div>
  );
}
