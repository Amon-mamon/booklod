"use client";
// Shown once after sign-in while profile.namePromptDone is false.
// Same screen on mobile: book-mobile-app/src/features/profile/screens/ChooseNameScreen.tsx.
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { C } from "../../../app/components/theme";
import { LogoMark } from "../../../app/components/ui/LogoMark";
import { inputClass, inputStyle } from "../../../app/components/ui/formStyles";
import { getErrorMessage } from "../../shared/types";
import { NAME_MAX, nameHint, nameProblem } from "../name-rules";

interface ChooseNameStepProps {
  initialName: string;
  /** PATCH /me { name }. Also marks the prompt done on the server. */
  onContinue: (name: string) => Promise<void>;
  /** PATCH /me { namePromptDone: true }. Keeps the default name. */
  onSkip: () => Promise<void>;
  /** Lets the user into the app for this visit after a failed skip. */
  onDismiss: () => void;
}

export function ChooseNameStep({ initialName, onContinue, onSkip, onDismiss }: ChooseNameStepProps) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState<"continue" | "skip" | null>(null);
  const [error, setError] = useState("");
  const [skipFailed, setSkipFailed] = useState(false);
  const problem = nameProblem(name);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (problem || busy) return;
    setBusy("continue");
    setError("");
    try {
      await onContinue(name.trim());
    } catch (e: unknown) {
      setError(getErrorMessage(e, "We couldn't save your name. Please try again."));
      setBusy(null);
    }
  }

  async function skip() {
    if (busy) return;
    setBusy("skip");
    setError("");
    try {
      await onSkip();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "We couldn't save that. Please try again."));
      setSkipFailed(true);
      setBusy(null);
    }
  }

  return (
    <div style={{ background: C.cream }} className="w-full min-h-screen px-4 py-16 flex justify-center">
      <form onSubmit={submit} className="w-full max-w-sm" noValidate>
        <LogoMark size={40} />
        <h1 className="mt-6 text-2xl font-semibold leading-snug" style={{ color: C.navy }}>
          What name should other readers see?
        </h1>
        <p className="mt-2 text-sm" style={{ color: C.muted }}>
          It&apos;s shown on your Afterword posts and comments. You can change it anytime in Profile.
        </p>

        <label htmlFor="choose-name" className="mt-6 mb-1 block text-sm font-medium" style={{ color: C.navy }}>
          Name
        </label>
        <input
          id="choose-name"
          autoFocus
          autoComplete="nickname"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX * 2 + 20}
          aria-invalid={Boolean(problem)}
          aria-describedby="choose-name-hint"
          className={inputClass}
          style={{ ...inputStyle, background: "#FFFFFF", ...(problem ? { borderColor: "#B23A3A" } : {}) }}
        />
        <p id="choose-name-hint" className="mt-1 text-xs" style={{ color: problem ? "#B23A3A" : C.muted }}>
          {problem ? `${problem} ` : ""}
          {nameHint(name)}
        </p>

        {error && (
          <p role="alert" className="mt-4 text-sm rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: "#B23A3A" }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={Boolean(problem) || busy !== null}
          className="mt-6 w-full min-h-11 rounded-full py-2.5 text-sm font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
          style={{ background: C.orange }}
        >
          {busy === "continue" && <Loader2 size={14} className="animate-spin" />}
          Continue
        </button>
        <button
          type="button"
          onClick={skip}
          disabled={busy !== null}
          className="mt-2 w-full min-h-11 rounded-full border bg-white py-2.5 text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
          style={{ color: C.navy, borderColor: C.tan }}
        >
          {busy === "skip" && <Loader2 size={14} className="animate-spin" />}
          Skip for now
        </button>
        {skipFailed && busy === null && (
          <button
            type="button"
            onClick={onDismiss}
            className="mt-1 w-full min-h-11 text-sm font-medium underline"
            style={{ color: C.navy }}
          >
            Go to Booklod without saving
          </button>
        )}
      </form>
    </div>
  );
}
