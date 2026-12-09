"use client";
import { C } from "../../../app/components/theme";

/** Profile photo, or the first letter of the name on a soft green circle. */
export function Avatar({ name, photoUrl, size = 36 }: { name: string; photoUrl: string; size?: number }) {
  return (
    <div
      aria-hidden
      className="shrink-0 rounded-full overflow-hidden flex items-center justify-center font-semibold"
      style={{ width: size, height: size, background: C.greenT, color: C.green, fontSize: size * 0.42 }}
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
      ) : (
        (name.trim()[0] || "B").toUpperCase()
      )}
    </div>
  );
}
