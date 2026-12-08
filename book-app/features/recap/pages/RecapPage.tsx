"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, X } from "lucide-react";
import { C } from "../../../app/components/theme";
import type { ToastMessage } from "../../shared/types";
import { RecapError } from "../components/RecapError";
import { RecapViewer } from "../components/RecapViewer";
import { loadRecap, recapErrorMessage } from "../data/recap-repository";
import type { Recap } from "../types";

interface RecapPageProps {
  showToast: (message: string, type?: ToastMessage["type"]) => void;
}

/** "Your Year in Books", full screen. AppShell hides its header and tab bar on this route. */
export function RecapPage({ showToast }: RecapPageProps) {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadRecap()
      .then((next) => active && setRecap(next))
      .catch((cause: unknown) => active && setError(recapErrorMessage(cause)));
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = () => {
    setError("");
    setAttempt((n) => n + 1);
  };

  return (
    <div className="fixed inset-0 z-40 h-dvh" style={{ background: C.cream }}>
      {recap ? (
        <RecapViewer recap={recap} showToast={showToast} />
      ) : (
        <div className="flex h-full items-center justify-center p-6">
          <Link
            href="/app/digest"
            replace
            aria-label="Close recap"
            className="absolute left-2 top-2 flex h-11 w-11 items-center justify-center rounded-full"
            style={{ color: C.navy }}
          >
            <X size={22} aria-hidden />
          </Link>
          {error ? (
            <RecapError message={error} onRetry={retry} />
          ) : (
            <p role="status" className="flex items-center gap-2 text-sm" style={{ color: C.navy }}>
              <Loader2 size={18} className="animate-spin" style={{ color: C.green }} aria-hidden /> Loading your recap…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
