# Poseidon’s Bubble Jam: opt-in arcade test

This is a staging-only trial. The regular four-game picker does not change.
Use the full test URL as a fresh navigation: only the exact query on the root
response grants the isolated frame in a configured staging build.

1. Deploy the owner export and bridge from the isolated player package to the dedicated
   HTTPS origin `https://poseidon-bubble-jam-arcade.vercel.app`, or update the one
   exact player URL in `content/poseidon-stage.ts` before merge if a different host is assigned.
   Check that the original `pbj.js` checksum is unchanged and that player response
   CSP authorizes only canonical site staging to frame it.
2. Configure `ROOM_POSEIDON_STAGING=1` on the site's **staging Preview branch only**.
   Build, deploy and open
   [staging test](https://dotanv-git-staging-dotanvgs-projects.vercel.app/?mode=explore&arcade-preview=poseidon).
   Navigate into Arcade and press **Test Poseidon’s Bubble Jam**.
3. After cabinet controls appear: press Z to start, move the joystick right, hold
   X to charge, release X to shoot. Close the player and verify the iframe is
   torn down and audio/input stop. Test both Chromium and WebKit on a small
   landscape viewport; only claim physical-device coverage if tested there.
4. Confirm the ordinary staging URL still shows only the four game tiles, and the
   production build has no preview button or added player origin in its CSP.

Disable the Preview environment flag and redeploy staging to turn the trial off.

## Provisioning

Use the existing authorized Vercel account/team to create a separate static project.
Upload only the isolated player package (not the website checkout or credentials).
The package needs no API keys, database, paid addons, or secret values. Verify
project capacity and any plan charges before creating anything. The chosen HTTPS
player origin must match the site's allowlist exactly. Confirm unauthenticated
player loads in the staging iframe; do not disable protection globally on the
website or grant wildcard framing. Site staging stays behind its existing access
rules. If the account cannot assign the proposed player hostname, update the exact
constant before any deployment.
