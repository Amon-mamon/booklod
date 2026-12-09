import { BOOK_CATEGORIES, type BookCategory } from "@/types/booklod";
import { SelectField } from "./SelectField";

const OPTIONS = BOOK_CATEGORIES.map((c) => ({ value: c, label: c }));

interface CategoryFieldProps {
  value: BookCategory | "";
  onChange: (value: BookCategory | "") => void;
}

/** Optional, clearable category picker (one per book). */
export function CategoryField({ value, onChange }: CategoryFieldProps) {
  return (
    <SelectField
      value={value}
      options={OPTIONS}
      onChange={onChange}
      placeholder="Select a category"
      sheetTitle="Choose a category"
      label="Category"
      clearable
    />
  );
}
