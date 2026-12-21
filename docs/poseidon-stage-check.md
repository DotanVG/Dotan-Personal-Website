# Staging arcade and computer roster

Only the canonical protected website staging deployment with ROOM_POSEIDON_STAGING=1 switches its normal four-tile Arcade roster: Poseidon takes Orbital's slot. Its custom 16:9 pixel-art cover fills both the cabinet attract screen tile and the focused picker tile without changing the square PICO-8 gameplay or the original project screenshot. The previous query URL remains valid, but a query is not needed. This adds the exact standalone Poseidon and Godot Whack origins to the root staging response only; production, other branches, and non-root routes keep their existing CSP and project lists.

Computer → Projects opens normal Orbital Breach (no arcade flag) and the Godot Whack-A-Meteor browser edition as distinct playable frames. Other computer projects are unchanged. The old Unity Whack listing and duplicated Poseidon itch listing are omitted in this staging roster.

Four physical buttons are rendered for supported game bridges. Poseidon sends separate bits for Z, X, Z, X; the wrapper folds and boots the first nonzero press. Count Dawn and BeatEmPie fold button four into the primary action while preserving separate physical feedback. Releasing one held alias does not drop the logical action while the other stays down. Dotkemon needs its own receiving cabinet bridge; the site must not display nonfunctional external controls.

Verify in canonical staging: four titled tiles and correct thumbnail; first Poseidon cabinet press boots the cartridge; then Z/X and aliases work; Close and Back work; Orbital and Godot Whack open inside the computer. Verify the current production roster/headers remain unchanged.
