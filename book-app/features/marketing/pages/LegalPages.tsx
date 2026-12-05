import { LegalDocument } from "../legal/LegalDocument";
import { PRIVACY_MARKDOWN, TERMS_MARKDOWN } from "../legal/legal-text";

// Full text of docs/02-terms-and-conditions.md and docs/03-privacy-policy.md.
// [PLACEHOLDERS] are kept as written until the owner fills them in.

export function PrivacyPage() {
  return <LegalDocument markdown={PRIVACY_MARKDOWN} />;
}

export function TermsPage() {
  return <LegalDocument markdown={TERMS_MARKDOWN} />;
}
