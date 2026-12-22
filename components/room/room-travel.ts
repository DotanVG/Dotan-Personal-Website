import type { StationId } from "./stations";

export type RoomTravel =
  | { phase: "overview" | "exiting"; target: null; open: false; generation: number }
  | { phase: "entering" | "station"; target: StationId; open: boolean; generation: number; lower?: boolean };

export const initialTravel: RoomTravel = { phase: "exiting", target: null, open: false, generation: 0 };

type TravelAction =
  | { type: "cabinet"; lower: boolean }
  | { type: "go"; target: StationId | null; open: boolean }
  | { type: "arrive"; generation: number };

export function roomTravel(state: RoomTravel, action: TravelAction): RoomTravel {
  if (action.type === "cabinet") {
    if (state.target !== "arcade" || !state.open || !!state.lower === action.lower) return state;
    return { ...state, lower: action.lower, phase: "entering", generation: state.generation + 1 };
  }
  if (action.type === "arrive") {
    if (action.generation !== state.generation) return state;
    if (state.phase === "entering") return { ...state, phase: "station" };
    if (state.phase === "exiting") return { ...state, phase: "overview" };
    return state;
  }
  if (action.target === null) {
    // A second Overview click is a new camera request, not a no-op.
    return {
      phase: "exiting", target: null, open: false, generation: state.generation + 1,
    };
  }
  if (action.target === state.target && !state.lower) return state.open === action.open ? state : { ...state, open: action.open };
  return { phase: "entering", target: action.target, open: action.open, generation: state.generation + 1 };
}
