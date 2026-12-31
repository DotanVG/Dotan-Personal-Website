import { STATIONS, STATION_LABEL, type StationId } from "@/components/room/stations";

const descriptions: Record<StationId, string> = {
  arcade: "Choose a game from the cabinet's picker. Use the controls shown by the selected game; support varies by game and device.",
  computer: "Open Projects, LinkedIn or Inception. Inception lets you explore another copy of the portfolio inside the computer.",
  whiteboard: "Open career and education entries, flip the board, or pick up a marker or eraser to draw on the board.",
};

export const roomGuide = {
  path: "/man-cave",
  experiencePath: "/?mode=explore",
  title: "Man Cave guide",
  description: "A text guide to the interactive 3D playable portfolio: stations, room controls and spoiler-light hints.",
  stations: STATIONS.map((id) => ({ name: STATION_LABEL[id], description: descriptions[id] })),
  controls: [
    { name: "Mouse", text: "Click a station or use the dock to open it. Scroll to zoom the overview, and use Back to return." },
    { name: "Touch", text: "Tap a station or its dock button. Drag the room background to pan and pinch with two fingers to zoom the overview." },
    { name: "Keyboard", text: "Use Tab to reach controls and the arrow keys to move between stations. Press Enter to open a station and Escape to go back." },
    { name: "Sound and reset", text: "Use Room sound settings to change volume or mute. Reset room appears after certain interactions and returns moved objects to their starting places." },
  ],
  hints: [
    "The arcade has something to discover outside its game picker.",
    "Watch what happens when you experiment with the room lighting.",
    "The cube and basketball are there to play with, not just to look at.",
  ],
};
