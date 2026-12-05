"use client";

import { useEffect } from "react";

const isExtension = (value: unknown) =>
  typeof value === "string" &&
  (value.includes("chrome-extension://") || value.includes("moz-extension://"));

export default function DevErrorFilter() {
  useEffect(() => {
    const suppress = (event: ErrorEvent | PromiseRejectionEvent) => {
      const filename = "filename" in event ? event.filename : "";
      const errorStack =
        "error" in event && event.error && typeof event.error === "object" && "stack" in event.error
          ? String((event.error as { stack?: unknown }).stack ?? "")
          : "";
      const reason = "reason" in event ? event.reason : undefined;
      const reasonStack =
        reason && typeof reason === "object" && "stack" in reason
          ? String((reason as { stack?: unknown }).stack ?? "")
          : String(reason ?? "");
      if (!isExtension(filename) && !isExtension(errorStack) && !isExtension(reasonStack)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    };

    window.addEventListener("error", suppress, true);
    window.addEventListener("unhandledrejection", suppress, true);
    return () => {
      window.removeEventListener("error", suppress, true);
      window.removeEventListener("unhandledrejection", suppress, true);
    };
  }, []);

  return null;
}
