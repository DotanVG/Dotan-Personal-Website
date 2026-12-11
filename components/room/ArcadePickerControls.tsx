"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import { pickerStep, stickDirection, type PickerDirection } from "./arcadePicker";

type Props = {
  move: (direction: PickerDirection) => void;
  press: (code: string, down: boolean) => void;
  confirm: () => void;
};

const actions = ["Space", "KeyK", "KeyL", "KeyI"];
const targetClass = "pointer-events-auto absolute touch-none cursor-pointer rounded-full border-0 bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#3ae8ff]";

function target(i: number): CSSProperties {
  return {
    width: i === 0 ? 52 : "var(--cabinet-button-size, 44px)",
    height: i === 0 ? 52 : 44,
    transform: `translate(var(--cabinet-x-${i}, 0px), var(--cabinet-y-${i}, 0px)) translate(-50%, -50%)`,
  };
}

export function ArcadePickerControls({ move, press, confirm }: Props) {
  const drag = useRef<{ id: number; x: number; y: number; direction: PickerDirection | null } | null>(null);
  function end(e: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (current?.id !== e.pointerId) return;
    drag.current = null;
    if (current.direction) press(current.direction, false);
  }
  function start(e: PointerEvent<HTMLButtonElement>) {
    if (drag.current || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, direction: null };
  }
  function update(e: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (current?.id !== e.pointerId) return;
    const next = stickDirection(e.clientX - current.x, e.clientY - current.y, current.direction);
    if (next === current.direction) return;
    if (current.direction) press(current.direction, false);
    current.direction = next;
    if (next) {
      press(next, true);
      move(next);
    }
  }

  // Clear captured physical feedback if the browser loses focus during an input.
  const latestPress = useRef(press);
  useEffect(() => { latestPress.current = press; }, [press]);
  useEffect(() => {
    const clear = () => {
      if (drag.current?.direction) latestPress.current(drag.current.direction, false);
      drag.current = null;
      for (const code of actions) latestPress.current(code, false);
    };
    window.addEventListener("blur", clear);
    return () => window.removeEventListener("blur", clear);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 [visibility:var(--cabinet-controls-visible,hidden)]" role="group" aria-label="Arcade cabinet controls">
      <button
        type="button"
        aria-label="Arcade joystick: drag or use the arrow keys to select a game"
        title="Drag the joystick to select a game"
        data-cabinet-joystick
        style={target(0)}
        className={targetClass}
        onPointerDown={start}
        onPointerMove={update}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(e) => {
          if (!Object.hasOwn(pickerStep, e.key)) return;
          e.preventDefault();
          const direction = e.key as PickerDirection;
          press(direction, true);
          move(direction);
        }}
        onKeyUp={(e) => {
          if (Object.hasOwn(pickerStep, e.key)) press(e.key, false);
        }}
        onBlur={() => { for (const direction of Object.keys(pickerStep)) press(direction, false); }}
      />
      {actions.map((code, i) => (
        <button
          key={code}
          type="button"
          aria-label={`Play selected game: cabinet button ${i + 1}`}
          data-cabinet-button={i + 1}
          style={target(i + 1)}
          className={targetClass}
          onPointerDown={(e) => { if (e.button === 0) press(code, true); }}
          onPointerUp={() => press(code, false)}
          onPointerCancel={() => press(code, false)}
          onPointerLeave={() => press(code, false)}
          onClick={confirm}
        />
      ))}
    </div>
  );
}
