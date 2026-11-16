"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWayfindersAuth } from "@/components/platform/WayfindersAuthProvider";
import { hydrateFromServer, setProgressRestoreReady } from "@/lib/experiences/lmu/storage";
import { loadServerAssessment, markRestoreFailure, saveStatusSnapshot, subscribeToSaveStatus } from "@/lib/experiences/lmu/persistence";

/** Editable modules mount only after restoring the current signed-in account. */
export function LMUPersistenceHydrator({ children }: { children?: ReactNode }) {
  const status = useSyncExternalStore(subscribeToSaveStatus, saveStatusSnapshot, () => "idle");
  const { authenticated, ready, authUserId } = useWayfindersAuth();
  const pathname = usePathname();
  const needsRestore = /\/module\/|\/original\/modules$|\/life-map\//.test(pathname);
  const contextKey = `${authUserId ?? "signed-out"}:${pathname}`;
  const [loadedContext, setLoadedContext] = useState("");
  const [failure, setFailure] = useState<{ context: string; retry: number; message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const error = failure?.context === contextKey && failure.retry === retry ? failure.message : "";
  useEffect(() => {
    let active = true;
    setProgressRestoreReady(false);
    if (!ready || !authenticated || !needsRestore) return;
    void loadServerAssessment().then((assessment) => {
      if (!active) return;
      if (!assessment) throw new Error("Return to the Life Mapping U entry page to prepare your assessment.");
      hydrateFromServer(assessment);
      setLoadedContext(contextKey);
    }).catch((reason: unknown) => {
      if (!active) return;
      markRestoreFailure();
      setFailure({ context: contextKey, retry, message: reason instanceof Error ? reason.message : "Saved work could not be loaded." });
    });
    return () => { active = false; setProgressRestoreReady(false); };
  }, [authenticated, ready, contextKey, needsRestore, retry]);
  useEffect(() => {
    if (status !== "pending" && status !== "failed") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);
  if (needsRestore && (loadedContext !== contextKey || !ready || !authenticated || error)) return <main className="lmu-account-status" role={error ? "alert" : "status"}>
    <p>{error || "Loading your saved Life Mapping U work…"}</p>
    {error && <><p>Your saved answers have not been replaced.</p><button type="button" className="button button-secondary" onClick={() => { setLoadedContext(""); setRetry((value) => value + 1); }}>Retry loading</button><Link href="/experiences/life-mapping-u/original">Return to Life Mapping U</Link></>}
  </main>;
  return <>{status !== "idle" && <p role={status === "failed" ? "alert" : "status"} className="lmu-save-status">{status === "pending" ? "Saving your assessment… Keep this page open until saving finishes." : status === "saved" ? "Assessment changes saved." : "Cloud save or restore could not be confirmed. Your draft remains on this device. Reload to verify server progress before retrying the activity save."}</p>}{children}</>;
}
