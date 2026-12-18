import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  signedDownloadOptions,
  useSignedDownloadUrl,
} from "@/features/uploads/uploadsApi";
import type { DocumentSource, UploadContext } from "@/features/uploads/types";

export function useDocumentPreview(
  source: DocumentSource,
  { userId, shopId }: UploadContext,
) {
  const query = useSignedDownloadUrl(
    userId,
    shopId,
    source.preview?.storagePath ?? "",
  );
  const [failedUrl, setFailedUrl] = useState<string>();
  const url = query.data?.url;

  return {
    url,
    failed: query.isError || Boolean(url && failedUrl === url),
    handleImageError: () => setFailedUrl(url),
  };
}

export function useOriginalDocument(
  source: DocumentSource,
  { userId, shopId }: UploadContext,
) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<"open" | "download" | null>(null);
  const [error, setError] = useState<string>();
  const filename = source.originalFilename ?? "document";
  const canAccess = Boolean(userId && shopId);
  const getOriginal = () =>
    queryClient.fetchQuery(
      signedDownloadOptions(userId, shopId, source.storagePath),
    );

  async function openOriginal() {
    if (!canAccess || pending) return;
    const target = window.open("about:blank", "_blank");
    if (target) target.opener = null;
    setPending("open");
    setError(undefined);
    try {
      const { url } = await getOriginal();
      if (target) target.location.href = url;
      else window.location.assign(url);
    } catch {
      target?.close();
      setError("The original could not be opened. Please try again.");
    } finally {
      setPending(null);
    }
  }

  async function downloadOriginal() {
    if (!canAccess || pending) return;
    setPending("download");
    setError(undefined);
    try {
      const { url } = await getOriginal();
      const response = await fetch(url);
      if (!response.ok) throw new Error("Original download failed");
      // The download attribute needs a same-origin URL, so save the signed response as a Blob.
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
    } catch {
      setError("The original could not be downloaded. Please try again.");
    } finally {
      setPending(null);
    }
  }

  return {
    filename,
    canAccess,
    pending,
    error,
    openOriginal,
    downloadOriginal,
  };
}

export function useFullscreenDocumentDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return ref;
}
