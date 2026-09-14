export function Stat({ title, value, desc }: { title: string; value: string; desc?: string }) {
  return (
    <div className="stat bg-base-200 rounded-box border border-base-300">
      <div className="stat-title">{title}</div>
      <div className="stat-value text-3xl">{value}</div>
      {desc && <div className="stat-desc">{desc}</div>}
    </div>
  );
}
