import Link from "next/link";

export default function NotFound() {
  return (
    <div className="narrow card">
      <h1>Not found</h1>
      <p className="muted">This event or link does not exist.</p>
      <Link href="/">Back to all events</Link>
    </div>
  );
}
