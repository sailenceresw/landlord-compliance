export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading">
      <div className="h-8 w-64 rounded bg-zinc-200" />
      <div className="h-40 rounded-lg bg-zinc-200" />
    </div>
  );
}
