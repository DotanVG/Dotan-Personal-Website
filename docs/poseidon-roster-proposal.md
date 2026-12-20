# Proposed second phase: arcade roster and computer placement
Do not push, merge or deploy this proposal until Phase 1 Poseidon controls are verified
against the real canonical staging URL, including on iPhone when available.
This draft previews the requested arrangement at the **same exact opt-in staging URL** only.

- The arcade keeps four positions: Poseidon takes Orbital's original third slot with
  its existing local poster, vocabulary and keyboard/joystick navigation stay native.
- The ordinary roster before phase 2, other previews and production remain unchanged.
- Orbital’s already-existing project card becomes a playable computer card, not a duplicate
  arcade tile. Its normal game URL opens without the arcade shortcut and grants pointer lock
  only for that known game iframe. Other computer cards stay unchanged.
- Poseidon’s off-site project row is hidden from the computer in the opt-in draft to avoid
  duplicate placements. The Clean/portfolio page and Orbital wall art are untouched.

Preview acceptance: open the opt-in URL on canonical site staging, confirm exactly four
cabinet tiles and no Orbital tile, select Poseidon via cabinet joystick/buttons, and repeat
Z/right/X hold-and-release and teardown. Check previewed cabinet and computer art match.
Go to Computer → Projects → Orbital Breach → Open project; confirm the actual game's default
menu is embedded, keyboard/mouse and pointer lock in desktop Chromium, native touch layout
in WebKit/iPhone and working fullscreen/new-tab fallbacks. Verify Metadata Fetcher still opens.
Check ordinary staging without the query separately to confirm it has not changed.
A later release for the default roster requires intentionally removing the opt-in gating,
explicitly configuring the intended parent origins on both sides, and rerunning regression gates.

Infiniturtle isn't included. Only use an owner-authorized complete PICO-8 web export
or cart plus authorized exporter, and test actual controls in the same isolated setup
before choosing a slot.
