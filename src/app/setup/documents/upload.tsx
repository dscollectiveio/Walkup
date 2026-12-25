"use client";

import { useRouter } from "next/navigation";
import { DirectUpload } from "@/components/upload/direct-upload";

/** Any files, any order. Once at least one is in, the closing screen shows what arrived; failures stay here to retry. */
export function SetupUpload() {
  const router = useRouter();
  return (
    <DirectUpload
      centered
      purpose="document"
      label="Choose files"
      onUploaded={(docs, { failed }) => {
        if (docs.length > 0 && failed === 0) router.push("/setup/documents?step=done");
        else router.refresh();
      }}
    />
  );
}
