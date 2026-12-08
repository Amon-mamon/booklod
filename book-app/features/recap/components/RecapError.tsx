import { C } from "../../../app/components/theme";

export function RecapError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="max-w-xs text-center">
      <p role="alert" className="rounded-lg px-3 py-2 text-sm" style={{ background: "#FDECEC", color: "#B23A3A" }}>
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-[44px] rounded-full px-5 text-sm font-semibold text-white"
        style={{ background: C.orange }}
      >
        Try again
      </button>
    </div>
  );
}
