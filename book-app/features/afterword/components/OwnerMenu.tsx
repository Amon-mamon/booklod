"use client";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { C } from "../../../app/components/theme";

/** "⋯" menu with Edit / Delete, shown only on the viewer's own items. */
export function OwnerMenu({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-black/5";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="p-1 rounded-full hover:bg-black/5"
        style={{ color: C.muted }}
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-36 rounded-xl bg-white shadow-lg border py-1" style={{ borderColor: C.tan }} onClick={(e) => e.stopPropagation()}>
          <button role="menuitem" type="button" className={item} style={{ color: C.navy }} onClick={() => { setOpen(false); onEdit(); }}>
            <Pencil size={14} /> Edit
          </button>
          <button role="menuitem" type="button" className={item} style={{ color: "#B23A3A" }} onClick={() => { setOpen(false); onDelete(); }}>
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
