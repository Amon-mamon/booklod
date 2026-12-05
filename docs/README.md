# Bookload docs

Source: `to-do.md`, "Pricing, Terms & Conditions, and Privacy Policy", draft for review, Philippines, 27 November 2026.

> **Working draft.** This is a practical starting draft, not legal advice or a certification of App Store / Google Play compliance. Bookload's actual data practices, service providers, account-deletion process, and operator details must be confirmed before publication. Replace all bracketed placeholders and have the final wording reviewed.

| Part | Doc | Status |
|---|---|---|
| 1 | [Pricing Details](01-pricing.md) | Draft |
| 2 | [Terms & Conditions](02-terms-and-conditions.md) | Draft |
| 3 | [Privacy Policy](03-privacy-policy.md) | Draft |
| 4 | Pre-publication Checklist | Not started yet (still in `to-do.md`) |

**Implementation docs**

| Doc | What |
|---|---|
| [Plans and billing spec](plans-and-billing.md) | How plans, limits, Read-Only Mode and purchases work in the code |
| [In-app purchases setup](revenuecat-setup.md) | Step-by-step: App Store Connect, Play Console, RevenueCat, keys, testing |

## For agents working on code

- **Part 1 is the product spec for plans and limits**: Free (5 books, 3 months, saved to the account), Premium (₱149/yr, 100 books, cloud sync), +15/+50 permanent slots, Read-Only Mode for up to 1 year after expiry. Plan and entitlement logic in the API, the database migrations and both apps should match it.
- The site's pricing and legal pages (`book-app/features/marketing/pages/PricingPage.tsx`, `LegalPages.tsx`) should show these texts once they're final.
- Don't change the legal wording in these files without the owner's say-so. Placeholders like `[SUPPORT EMAIL]` are filled in by the owner, not invented.
