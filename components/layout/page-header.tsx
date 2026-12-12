export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6 space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground text-sm">{description}</p>}
    </header>
  );
}

export function ComingSoon({ phase, children }: { phase: number; children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
      <p>{children}</p>
      <p className="mt-2 text-xs">Sẽ làm ở Giai đoạn {phase}.</p>
    </div>
  );
}
