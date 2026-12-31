## Summary

<!-- Briefly describe what changed and link the issue or roadmap milestone. -->
Closes #

## Roadmap Phase & Track

- [ ] Phase 0 — Foundation / Core (`firmware/core/`, `companion/`, `web/`)
- [ ] Phase 1 — Firmware Bring-Up (`firmware/targets/nrf52840/`, `firmware/targets/esp32c3/`)
- [ ] Phase 2 — Python & Web Live BLE Sync (`companion/`, `web/`)
- [ ] Phase 4 — Mobile Companion (`mobile/`)
- [ ] Phase 5 — Live SLM/LLM Coach & Field Validation (`companion/`)
- [ ] Documentation / Specs (`docs/`, `ROADMAP.md`)

## Invariants & Spec Checklist

- [ ] `firmware/core/` remains hardware-agnostic (no vendor SDK `#include`s; hardware calls go through `TraceHal`).
- [ ] Wire compatibility preserved (`12-byte` `GpsPoint`, `16-byte` `TraceSessionHeader`, `8-byte` `TraceSessionFooter`, BLE opcodes) or versioned across C, Python, TypeScript, and `docs/`.
- [ ] `ACK`-before-delete invariant preserved (device flash never deletes a session without matching CRC-32 ACK).
- [ ] Coach prompts never include raw `(lat, lon)` coordinate arrays.
- [ ] No build outputs (`firmware/build/`, `web/dist/`, `.pio/`, `__pycache__/`) or `.env` secrets are committed.

## Local Verification

Paste or confirm the checks you ran locally:

- [ ] `make -C firmware test`
- [ ] `python3 -m unittest discover -s companion/tests -v`
- [ ] `cd web && npm ci && npm run typecheck && npm test && npm run build`
- [ ] `PYTHONPATH=companion python3 -m trace_pipeline.cli analyze samples/demo_run.bin --demo-history`
