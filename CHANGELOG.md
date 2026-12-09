# Changelog

## Unreleased
### Added
- Shop creation includes a searchable country picker with bundled flags and required `countryCode`.
- New Order refreshes changed prices and availability after a save conflict and asks the user to review and save again.
- New Order shows unavailable selections and price changes, and asks before saving with exclusions.
- New Order has a searchable local recipe picker with previews and keyboard selection.
- New orders use a compact details form, centered item counters, saved-draft discard confirmation, and a sticky Save order footer.
- Saved order details show delivery dates and partial-cost provenance, using the saved fee and server profit without reconstructing distance charges.
- New orders read `orderPricing` directly from the synced catalog, retain selections through recipe changes, and preserve server review corrections while local data catches up.
- Order forms accept required customer/address, independent delivery dates and final delivery fees, including zero.
- API errors parse canonical nested error envelopes with bounded server details for reviewed-order recovery while preserving status, code and trace metadata.

### Changed
- Offline document storage opens the clean `neuton-documents-v2` IndexedDB namespace, persists explicit queued operations and server base revisions, separates receipt list summaries from offline detail records, and replays versioned `POST /recipes/:id/archive` mutations.
- Session restoration strictly validates membership grants and fails closed on malformed `/session` responses.
- Shop settings use one default delivery fee, including zero and cent amounts, without distance-based rates.
- Order creation sends reviewed prices, date and final fee through a typed request and does not automatically retry or resume an offline save.

### Fixed
- Add item opens a recipe popup above the footer, aligned with the top of the Items section when space allows.
- New Order prevents saving a delivery date earlier than the order date and shows how to correct it.
- New Order keeps Add item, the price summary and Save order visible while order details and items scroll. Line totals stay readable on narrow screens.
- Pending recipe cost edits mark `orderPricing` unavailable until sync supplies current costs.

### Removed
- Pre-alpha IndexedDB shape repairs, optimistic receipt deletion, retired order capture and attachment views, legacy recipe pricing and ingredient name fallbacks, flat error-shape parsers, and the test-only legacy color palette.
