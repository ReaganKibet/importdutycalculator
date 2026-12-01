export function ShieldMark({ className = "" }: { className?: string }) {
  return <span className={`mk ${className}`} aria-hidden="true" />;
}
