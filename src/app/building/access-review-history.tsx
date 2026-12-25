export interface AccessReviewRecord {
  id: string;
  reviewedAt: string;
  reviewerName: string | null;
  notes: string | null;
  grantCount: number;
  revokedCount: number;
}

/** Reviews recorded before the 90-day card was removed (6.015). Kept for the record; nothing here is due. */
export function AccessReviewHistory({ reviews }: { reviews: AccessReviewRecord[] }) {
  return (
    <ul className="divide-y divide-line text-[13px]">
      {reviews.map((r) => (
        <li key={r.id} className="py-2">
          <span className="text-ink">{new Date(r.reviewedAt).toLocaleDateString()}</span>
          <span className="ml-2 text-mute">
            {r.reviewerName ?? "Unknown"}, {r.grantCount} {r.grantCount === 1 ? "person or role" : "people and roles"} with access
            {r.revokedCount > 0 ? `, ${r.revokedCount} ended` : ""}
          </span>
          {r.notes ? <div className="mt-0.5 text-mute">{r.notes}</div> : null}
        </li>
      ))}
    </ul>
  );
}
