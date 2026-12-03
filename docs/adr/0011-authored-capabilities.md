# ADR-0011 — Capabilities without a proven source need a reference consumer

Status: Accepted · 2026-11-19

## Context
The toolkit's premise is reusable, *proven* functionality. Documents was extracted from two
existing production applications. None of the applications reviewed had a booking implementation. Haptics and notifications don't exist
either.

## Decision
A capability authored in the toolkit (with no production source to extract from) may reach `pilot`
only when:

- its contract fixtures are proven by every language that implements it (TypeScript, and Dart if
  Flutter is supported)
- every framework module passes `doctor --verify` in a freshly created app **and** in a reference
  consumer application
  - For booking, the reference consumer is **Bookly**, a sample app created from the booking blueprint.
- its domain rules (for booking: no double booking under concurrency, time zones, cancellation
  windows) have tests against real persistence, not only the memory adapter
- its `provenance` names the reference consumer and the commit that proved it

## Consequences
Booking takes longer to reach `pilot` than an extraction would. In exchange, it can't ship as an
untested design.
