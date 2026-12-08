/**
 * THE canonical attribute-evidence contract — one definition, referenced by
 * every scan/audit prompt that collects attributes. The extraction layer
 * (services/directory/listingAttributes.ts) reads exactly this shape from
 * every producer, and public chip rendering trusts the provenance it carries.
 *
 * If the contract ever changes, it changes here — not in four diverging
 * prompt copies that drift into incompatible evidence quality.
 */
export const ATTRIBUTE_EVIDENCE_CONTRACT = `ATTRIBUTE EVIDENCE — every attribute you record is evidence, not inference:
- Record an attribute only when the source itself displays it (attribute chips, amenity/payment/accessibility sections, service pages) — NEVER infer attributes from the business's category, name, neighborhood, or your judgment of likelihood.
- One entry per attribute: platform (where observed), key (snake_case identifier, e.g. "accepts_apple_pay", "wheelchair_accessible"), label (display text), source_url (the page where observed or null), as_of (ISO date observed or null).
- When a source displays no attribute chips, record nothing for it — do not fabricate an inventory, and never pad with assumed facts.`;

/** Compact variant for template bodies where the full block already exists in
 *  the schema suffix — a reinforcement pointer, not a duplicate spec. */
export const ATTRIBUTE_EVIDENCE_REMINDER = `Attributes are evidence: record only what each profile or page itself displays, with the URL and date observed — never infer from category or likelihood.`;
