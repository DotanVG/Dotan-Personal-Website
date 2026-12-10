# Cabinet feedback from held controls

The Man Cave owns the physical cabinet animation, not the iframe game input. A game that supports the bridge can report its actual effective controls after combining keyboard, touch UI, and gamepad. This avoids interpreting a joystick drag as an action button or mistaking a touch menu for gameplay.

## Child → parent

Post { type: "dv-arcade", v: 1, kind: "controls", x, y, buttons } to the exact parent origin. The child must opt in only from an explicit allowlist of intended site origins. Do not use a wildcard target. The parent validates the active game's frame Window and its configured origin, finite x and y in [-1, 1], and an integer button mask from 0 through 15. Positive y is up. The joystick vector is normalized if outside the unit circle. Bits 0–3 map left to right; a game maps its real held actions to meaningful slots. No raw coordinates, typed text, scores, or identity belong in this message.

Report on change, including an explicit neutral snapshot on release, cancellation, blur, pause and menu transitions. While anything is held, refresh every 250 ms or faster, with a maximum 30 Hz update rate. The parent clears the cabinet after 750 ms without a snapshot and on leaving the station. After the first controls snapshot, raw key/pointer telemetry is ignored for that game's current frame session; report all supported input modalities in the snapshot, not only touch. Games without this opt-in keep legacy behavior.

## Integration order

1. Ship and verify the site receiver on staging.
2. Integrate Count Dawn at the point where the game consumes its resolved input. Verify held movement plus a distinct action, pointer cancel, menu, orientation, and release inside the canonical staging iframe.
3. Repeat per game for BeatEmPie, Orbital Breach, and Dotkemon. Do not widen frame origins or treat loading an iframe as input validation.

No parent-to-game command is introduced here. The separate audited pause/mute contract still applies; games without it unload on exit. Cabinet movement mirrors gameplay; the physical cabinet meshes are not additional touch gamepads in this change.
