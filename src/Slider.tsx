import { useRef } from "react";
import type { SliderRow } from "./types";

const CELLS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];

/**
 * A two-sided slider: red 5…1 on the left, a centre notch, blue 1…5 on the right.
 * The cells from the centre out to the chosen value light up (black numbers on a red or blue glow).
 * Tap a number, drag across, or use the arrow keys.
 */
export function SliderBar({ row, onChange, onRemove, canRemove }: {
  row: SliderRow;
  onChange: (patch: Partial<SliderRow>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const i = Math.floor(((clientX - r.left) / r.width) * CELLS.length);
    return CELLS[Math.max(0, Math.min(CELLS.length - 1, i))];
  };
  const set = (v: number) => { if (v !== row.value) onChange({ value: v }); };

  const lit = (v: number) => (v === 0 ? row.value === 0 : row.value !== 0 && Math.sign(v) === Math.sign(row.value) && Math.abs(v) <= Math.abs(row.value));
  const label = row.value === 0 ? "Centre" : `${row.value < 0 ? "Red" : "Blue"} ${Math.abs(row.value)}`;

  return (
    <div className="sliderBlock">
      <div className="sliderHead">
        <input
          className="sliderTitle"
          placeholder="Slider title (tap to edit)"
          value={row.title}
          onChange={(e) => onChange({ title: e.target.value })}
        />
        <span className={`sliderValue ${row.value < 0 ? "red" : row.value > 0 ? "blue" : ""}`}>{label}</span>
        {canRemove && <button className="iconBtn" aria-label="Remove slider" onClick={onRemove}>✕</button>}
      </div>
      <div
        ref={track}
        className="sliderTrack"
        role="slider"
        tabIndex={0}
        aria-label={row.title || "Slider"}
        aria-valuemin={-5}
        aria-valuemax={5}
        aria-valuenow={row.value}
        aria-valuetext={label}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          set(valueAt(e.clientX));
        }}
        onPointerMove={(e) => { if (dragging.current) set(valueAt(e.clientX)); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); set(Math.max(-5, row.value - 1)); }
          if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); set(Math.min(5, row.value + 1)); }
          if (e.key === "Home") set(-5);
          if (e.key === "End") set(5);
          if (e.key === "0") set(0);
        }}
      >
        {CELLS.map((v) => (
          <div
            key={v}
            className={`sCell ${v < 0 ? "red" : v > 0 ? "blue" : "mid"} ${lit(v) ? "on" : ""} ${v === row.value ? "sel" : ""}`}
          >
            {v === 0 ? "◆" : Math.abs(v)}
          </div>
        ))}
      </div>
    </div>
  );
}
