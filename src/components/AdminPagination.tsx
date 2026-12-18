"use client";
import React from "react";

/** Reusable 20-per-page numeric pagination bar (`Prev | 1 2 3 4 … | Next`). */
export default function AdminPagination({
  page,
  total,
  pageSize = 20,
  onPage,
}: {
  page: number;
  total: number;
  pageSize?: number;
  onPage: (nextPage: number) => void;
}) {
  if (total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  const nums = [
    ...new Set(
      [1, 2, 3, 4, safePage - 1, safePage, safePage + 1, totalPages].filter(
        (n) => n >= 1 && n <= totalPages
      )
    ),
  ].sort((a, b) => a - b);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#6b7280]">
      <span>
        Showing {start}–{end} of {total.toLocaleString()} (Page {safePage} of {totalPages})
      </span>
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPage(safePage - 1)}
            className="rounded-[10px] border border-[#ecedec] bg-white px-3 py-1.5 font-medium text-[#151717] transition hover:border-[#2d79f3] disabled:opacity-40"
          >
            Prev
          </button>
          {nums.map((n, i) => {
            const gap = i > 0 && n - nums[i - 1] > 1;
            return (
              <React.Fragment key={n}>
                {gap && <span className="px-1">…</span>}
                <button
                  type="button"
                  onClick={() => onPage(n)}
                  className={`rounded-[10px] border px-3 py-1.5 font-semibold transition ${
                    n === safePage
                      ? "border-[#151717] bg-[#151717] text-white"
                      : "border-[#ecedec] bg-white text-[#151717] hover:border-[#2d79f3]"
                  }`}
                >
                  {n}
                </button>
              </React.Fragment>
            );
          })}
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPage(safePage + 1)}
            className="rounded-[10px] border border-[#ecedec] bg-white px-3 py-1.5 font-medium text-[#151717] transition hover:border-[#2d79f3] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
