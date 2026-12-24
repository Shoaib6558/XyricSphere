import { useState } from "react";
import { dateKey } from "../prototype/model";
import { card, Empty } from "../prototype/ui";

type Movement = { postingDate: string; quantity: number; action: string };
const series = [
  { label: "Receipts", color: "bg-chart-blue" },
  { label: "Consumable issues", color: "bg-chart-jade" },
  { label: "Other movements", color: "bg-chart-light" },
];

export function MovementChart({ movements }: { movements: Movement[] }) {
  const [days, setDays] = useState(14);
  const [highlight, setHighlight] = useState<string>();
  const dates = Array.from({ length: days }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - days + index + 1);
    return { date: dateKey(day), label: day.toLocaleDateString("en", { month: "short", day: "numeric" }), values: [0, 0, 0] };
  });
  const byDate = new Map(dates.map((date) => [date.date, date]));
  for (const movement of movements) {
    const row = byDate.get(movement.postingDate);
    if (row) row.values[movement.action === "receipt" ? 0 : movement.action === "consumable_issue" ? 1 : 2] += movement.quantity;
  }
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
  const maximum = Math.max(...dates.map((day) => total(day.values)));
  const ceiling = Math.ceil(maximum / 4) * 4;
  const selected = byDate.get(highlight ?? "") ?? dates.findLast((day) => total(day.values) > 0);
  return <section className={card + " min-w-0 p-5"} aria-label="Movement analysis">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold">Stock movements</h2>
        <p className="mt-1 text-xs text-muted">Units by posting date · {movements.length === 1 ? "1 entry" : "Latest " + movements.length + " entries"}</p>
      </div>
      <select aria-label="Movement period" value={days} className="min-h-10 rounded-lg border border-line px-3 text-sm"
        onChange={(event) => { setDays(Number(event.target.value)); setHighlight(undefined); }}>
        {[7, 14, 30].map((count) => <option key={count} value={count}>Last {count} days</option>)}
      </select>
    </header>
    {selected && maximum ? <>
      <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-muted" aria-live="polite">
        <strong className="text-ink">{selected.label}</strong>
        {series.map(({ label, color }, index) => <span key={label} className="inline-flex items-center gap-1.5">
          <span className={"size-2 rounded-sm " + color} />{label} <strong className="text-ink">{selected.values[index].toLocaleString("en")}</strong>
        </span>)}
      </div>
      <div className="mt-4 flex gap-3 text-xs text-muted">
        <div className="flex h-44 flex-col justify-between text-right tabular-nums">
          {[4, 3, 2, 1, 0].map((tick) => <span key={tick}>{(ceiling * tick / 4).toLocaleString("en")}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative my-2 h-40">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3, 4].map((line) => <div key={line} className="h-px bg-line" />)}
            </div>
            <div className="relative flex h-full items-end justify-around">
              {dates.map((day) => <button type="button" key={day.date} aria-pressed={day.date === selected.date}
                aria-label={day.label + ", " + series.map(({ label }, i) => label + " " + day.values[i]).join(", ")}
                onPointerEnter={() => setHighlight(day.date)} onFocus={() => setHighlight(day.date)} onClick={() => setHighlight(day.date)}
                className="flex h-full min-w-0 flex-1 items-end justify-center rounded-sm hover:bg-tint/60 aria-pressed:bg-tint/50">
                <span className="flex h-full w-3/5 max-w-8 flex-col-reverse overflow-hidden rounded-t">
                  {day.values.map((amount, i) => <span key={i} className={series[i].color} style={{ height: amount / ceiling * 100 + "%" }} />)}
                </span>
              </button>)}
            </div>
          </div>
          <div className="flex justify-between gap-2">
            <span>{dates[0].label}</span><span>{dates[Math.floor(days / 2)].label}</span><span>{dates[days - 1].label}</span>
          </div>
        </div>
      </div>
    </> : <Empty>No recorded stock movements in this period.</Empty>}
  </section>;
}
