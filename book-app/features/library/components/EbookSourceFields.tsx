"use client";

import { ChevronDown } from "lucide-react";
import { C } from "../../../app/components/theme";
import { FieldLabel } from "../../../app/components/ui/FieldLabel";
import { inputClass, inputStyle } from "../../../app/components/ui/formStyles";
import { EBOOK_SOURCES } from "../../shared/types";
import type { EbookSourceType } from "../../shared/types";

interface EbookSourceFieldsProps {
  sourceType: EbookSourceType | "";
  appName: string;
  websiteUrl: string;
  error: boolean;
  onSourceTypeChange: (value: EbookSourceType | "") => void;
  onAppNameChange: (value: string) => void;
  onWebsiteUrlChange: (value: string) => void;
}

/** Required "Ebook Source" dropdown plus its optional App Name / Reference Link field. */
export function EbookSourceFields({
  sourceType,
  appName,
  websiteUrl,
  error,
  onSourceTypeChange,
  onAppNameChange,
  onWebsiteUrlChange,
}: EbookSourceFieldsProps) {
  return (
    <div className="mb-4">
      <FieldLabel>Ebook Source</FieldLabel>
      <div className="relative">
        <select
          aria-label="Ebook Source"
          aria-invalid={error || undefined}
          className={`${inputClass} appearance-none pr-9 cursor-pointer`}
          style={{
            ...inputStyle,
            color: sourceType ? C.navy : C.muted,
            borderColor: error ? "#D64545" : C.tan,
          }}
          value={sourceType}
          onChange={(e) => onSourceTypeChange(e.target.value as EbookSourceType | "")}
        >
          <option value="" disabled>
            Select ebook source
          </option>
          {EBOOK_SOURCES.map((source) => (
            <option key={source.value} value={source.value} style={{ color: C.navy }}>
              {source.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
          style={{ color: C.muted }}
        />
      </div>
      {error && <p className="text-xs mt-1 text-red-500">Select an ebook source to save this e-book.</p>}

      {sourceType === "app" && (
        <div className="mt-3">
          <FieldLabel optional>App Name</FieldLabel>
          <input
            className={inputClass}
            style={inputStyle}
            placeholder="e.g. Kindle, Apple Books, Google Play Books, Kobo"
            value={appName}
            onChange={(e) => onAppNameChange(e.target.value)}
            maxLength={500}
          />
        </div>
      )}
      {sourceType === "website" && (
        <div className="mt-3">
          <FieldLabel optional>Reference Link</FieldLabel>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            className={inputClass}
            style={inputStyle}
            placeholder="Enter website URL"
            value={websiteUrl}
            onChange={(e) => onWebsiteUrlChange(e.target.value)}
            maxLength={500}
          />
        </div>
      )}
    </div>
  );
}
