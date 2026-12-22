# Man Cave collision audit

Room physics uses small spheres for loose props and detached pendant fixtures, against the room bounds and static furniture shapes. A debug sprite, glows, and screen surfaces used for HTML occlusion are not physics objects.

| Room element | Collision and interaction |
| --- | --- |
| Desk | Solid top, two exact uprights and two floor rails. Rendering and collision share their dimensions. There is no big blocker between the uprights. The monitor face and lamp keep separate coarse collision boxes; the monitor stem and base, keyboard, and mouse now use the same placement and dimensions for rendering and collision. Display depth is independent. |
| Whiteboard | Board face plus individual posts, feet and casters. Props can pass above the feet beside a post. Marker and tray remain attached to the board; we do not add tiny colliders that interfere with drawing. |
| Lounge chair | Seat, back, arms and its four legs. Small props can fit between the legs. Leg proxies bound the small tapered mesh; they do not fill the entire space under the chair. |
| Arcade | Existing cabinet-body and control-ledge approximations; button and joystick affordances continue to work as before. These are not per-button or polygon-accurate colliders. |
| Plant | Existing coarse pot and foliage volume. The visible leaf sways are decorative, not individual rigid bodies. |
| Room shell | The floor, side/back/front boundary and ceiling stay solid. Rug, slats, frames, neon, glows and stage-light beams do not become separate physical obstacles. |
| Loose props and lighting | Floor/furniture contacts remain independent of screen keep-out logic. Detached lamps share furniture collisions; suspended cables and the disco ball keep their existing gesture mechanics. A prop or detached fixture held by the pointer now respects sleeping loose props and fixtures. Free-to-free impacts, momentum transfer, exact mesh contours, and Reset animation contacts are not simulated. |

The physics tests verify both real desk uprights stop a dragged basketball, the middle stays traversable, and the support boxes do not create phantom walls or fill the chair's open underside. The browser smoke suite covers real pointer/touch movement and existing Reset and station screen depth behavior separately.
