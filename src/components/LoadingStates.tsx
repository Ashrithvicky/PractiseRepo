import React from 'react';
import { BrandLogo } from './BrandLogo';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

interface SkeletonBoxProps {
  className?: string;
}

/** A single animated shimmer rectangle. */
export const SkeletonBox: React.FC<SkeletonBoxProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`bg-slate-200 motion-safe:animate-pulse rounded ${className}`}
  />
);

interface SkeletonTextProps {
  className?: string;
  width?: string;
}

/** An animated text-line shimmer. */
export const SkeletonText: React.FC<SkeletonTextProps> = ({
  className = '',
  width = 'w-full',
}) => (
  <div
    aria-hidden="true"
    className={`bg-slate-200 motion-safe:animate-pulse rounded h-4 ${width} ${className}`}
  />
);

// ---------------------------------------------------------------------------
// Table primitives
// ---------------------------------------------------------------------------

interface TableRowSkeletonProps {
  cols: number;
  className?: string;
}

/** A full table row with `cols` shimmer cells. */
export const TableRowSkeleton: React.FC<TableRowSkeletonProps> = ({
  cols,
  className = '',
}) => (
  <tr className={className}>
    {Array.from({ length: cols }).map((_, i) => (
      <td key={i} className="px-4 py-3.5">
        <SkeletonBox
          className={`h-4 ${
            i === 0
              ? 'w-28'
              : i === cols - 1
              ? 'w-16 ml-auto'
              : i % 2 === 0
              ? 'w-24'
              : 'w-20'
          }`}
        />
      </td>
    ))}
  </tr>
);

interface TableSkeletonProps {
  cols: number;
  rows?: number;
  className?: string;
}

/**
 * A complete table skeleton: one header row followed by
 * `rows` data-row skeletons.
 */
export const TableSkeleton: React.FC<TableSkeletonProps> = ({
  cols,
  rows = 5,
  className = '',
}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading table data..."
    className={`w-full overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm ${className}`}
  >
    <table className="w-full text-left text-sm whitespace-nowrap">
      <thead>
        <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
          {Array.from({ length: cols }).map((_, i) => (
            <th key={i} className="pb-3 pt-4 px-4">
              <SkeletonBox className="h-3 w-16" />
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, r) => (
          <TableRowSkeleton key={r} cols={cols} />
        ))}
      </tbody>
    </table>
  </div>
);

// ---------------------------------------------------------------------------
// Card skeletons
// ---------------------------------------------------------------------------

interface CardSkeletonProps {
  className?: string;
}

/**
 * Card-shaped skeleton matching generic cards.
 */
export const CardSkeleton: React.FC<CardSkeletonProps> = ({ className = '' }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading..."
    className={`bg-white rounded-3xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3 ${className}`}
  >
    <div className="flex items-center justify-between">
      <SkeletonBox className="h-5 w-20 rounded-full" />
      <SkeletonBox className="h-5 w-12 rounded-full" />
    </div>
    <SkeletonBox className="h-5 w-3/4 rounded-lg mt-1" />
    <SkeletonBox className="h-3.5 w-full mt-1" />
    <SkeletonBox className="h-3.5 w-5/6" />
    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
      <SkeletonBox className="h-3 w-24" />
      <SkeletonBox className="h-8 w-20 rounded-xl" />
    </div>
  </div>
);

/**
 * Mimics the real StatCard layout:
 * label (xs uppercase) | icon placeholder, then big value + subtitle
 */
export const StatCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading metric..."
    className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between"
  >
    <div className="flex items-center justify-between">
      <SkeletonBox className="h-3 w-24" />
      <SkeletonBox className="h-8 w-8 rounded-xl" />
    </div>
    <div className="mt-3">
      <SkeletonBox className="h-7 w-28 rounded-lg" />
      <SkeletonBox className="h-3 w-36 mt-2" />
    </div>
  </div>
);

/**
 * Mimics room card in RoomsView.tsx (with bed matrix placeholders).
 */
export const RoomCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading room..."
    className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between"
  >
    <div>
      <div className="flex items-start justify-between pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <SkeletonBox className="h-6 w-24 rounded-lg" />
            <SkeletonBox className="h-4 w-14 rounded-full" />
          </div>
          <div className="flex items-center gap-2 mt-2">
            <SkeletonBox className="h-3 w-16" />
            <SkeletonBox className="h-3 w-20" />
          </div>
        </div>
        <SkeletonBox className="h-6 w-20 rounded-full" />
      </div>

      {/* Beds visual layout 2x2 grid */}
      <div className="grid grid-cols-2 gap-2.5 my-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="p-3 rounded-2xl border border-slate-100 bg-slate-50 min-h-[74px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <SkeletonBox className="h-2.5 w-12" />
              <SkeletonBox className="h-3.5 w-3.5 rounded-full" />
            </div>
            <SkeletonBox className="h-3 w-20 mt-1" />
          </div>
        ))}
      </div>
    </div>

    <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
      <SkeletonBox className="h-4 w-24" />
      <div className="flex items-center gap-2">
        <SkeletonBox className="h-7 w-16 rounded-lg" />
        <SkeletonBox className="h-7 w-7 rounded-lg" />
      </div>
    </div>
  </div>
);

/** List of room card skeletons (mobile single-column). */
export const RoomsGridSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading rooms and bed status..."
    className="grid grid-cols-1 gap-3.5"
  >
    {Array.from({ length: 4 }).map((_, i) => (
      <RoomCardSkeleton key={i} />
    ))}
  </div>
);

/**
 * Notice card skeleton matching NoticesView.tsx.
 */
export const NoticeCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading announcement..."
    className="p-6 rounded-3xl border border-slate-200 bg-white shadow-sm space-y-3"
  >
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2">
        <SkeletonBox className="w-5 h-5 rounded-lg" />
        <SkeletonBox className="h-5 w-40 rounded-lg" />
      </div>
      <SkeletonBox className="h-5 w-16 rounded-md" />
    </div>
    <SkeletonBox className="h-3 w-full" />
    <SkeletonBox className="h-3 w-4/5" />
    <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
      <SkeletonBox className="w-3.5 h-3.5 rounded" />
      <SkeletonBox className="h-3 w-28" />
    </div>
  </div>
);

/**
 * Complaint card skeleton matching ComplaintsView.tsx.
 */
export const ComplaintCardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading maintenance request..."
    className="p-6 rounded-3xl border border-slate-200 bg-white shadow-sm space-y-4"
  >
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1.5 flex-1">
        <div className="flex items-center gap-2">
          <SkeletonBox className="h-5 w-48 rounded-lg" />
          <SkeletonBox className="h-4 w-16 rounded-md" />
        </div>
        <SkeletonBox className="h-3 w-64" />
      </div>
      <SkeletonBox className="h-6 w-24 rounded-full" />
    </div>
    <div className="p-3.5 rounded-2xl bg-slate-50 space-y-1.5">
      <SkeletonBox className="h-3 w-full" />
      <SkeletonBox className="h-3 w-3/4" />
    </div>
    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
      <SkeletonBox className="h-3 w-32" />
      <div className="flex items-center gap-2">
        <SkeletonBox className="h-7 w-28 rounded-lg" />
        <SkeletonBox className="h-7 w-28 rounded-lg" />
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Page-level skeletons
// ---------------------------------------------------------------------------

/** Full dashboard page skeleton (mobile-only layout). */
export const DashboardSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading property dashboard..."
    className="space-y-4"
  >
    {/* Welcome Banner Skeleton */}
    <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-3xl p-4 text-white shadow-xl flex flex-col gap-4">
      <div className="space-y-2">
        <div className="h-4 w-28 rounded-full bg-brand-700/60 motion-safe:animate-pulse" />
        <div className="h-6 w-52 rounded-xl bg-brand-700/40 motion-safe:animate-pulse" />
        <div className="h-3.5 w-64 max-w-full rounded bg-brand-700/20 motion-safe:animate-pulse" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="h-9 w-28 rounded-xl bg-white/20 motion-safe:animate-pulse" />
        <div className="h-9 w-28 rounded-xl bg-emerald-500/30 motion-safe:animate-pulse" />
      </div>
    </div>

    {/* Metric Cards Skeleton (2-column compact grid) */}
    <div className="grid grid-cols-2 gap-2.5">
      {Array.from({ length: 4 }).map((_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>

    {/* Collection & Requests Skeleton */}
    <div className="space-y-4">
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm space-y-3">
        <div className="flex justify-between items-center">
          <SkeletonBox className="h-4 w-36" />
          <SkeletonBox className="h-3 w-24" />
        </div>
        <div className="grid grid-cols-3 gap-2 pt-1">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="p-3 rounded-2xl bg-slate-50 space-y-1.5">
              <SkeletonBox className="h-2.5 w-14" />
              <SkeletonBox className="h-5 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>

    {/* Outstanding Rent Cards Skeleton */}
    <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm space-y-3">
      <SkeletonBox className="h-4 w-44" />
      {Array.from({ length: 3 }).map((_, i) => (
        <CardSkeleton key={i} className="p-3.5" />
      ))}
    </div>
  </div>
);

/**
 * TenantPortal skeleton (mobile-only layout).
 */
export const TenantPortalSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading your personal tenant portal..."
    className="max-w-lg mx-auto space-y-4 pb-12"
  >
    {/* Banner */}
    <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-3xl p-4 text-white shadow-xl space-y-3">
      <div className="h-4 w-32 rounded-full bg-brand-700/60 motion-safe:animate-pulse" />
      <div className="h-6 w-44 rounded-xl bg-brand-700/40 motion-safe:animate-pulse" />
      <div className="h-3.5 w-60 rounded bg-brand-700/20 motion-safe:animate-pulse" />
    </div>

    {/* 3 Overview Cards */}
    <div className="grid grid-cols-1 gap-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>

    {/* Roommates Card Skeleton */}
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
      <SkeletonBox className="h-4 w-40" />
      <div className="grid grid-cols-1 gap-2.5">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
            <SkeletonBox className="h-4 w-28" />
            <SkeletonBox className="h-3 w-32" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

/**
 * SuperAdmin skeleton (mobile-only layout).
 */
export const SuperAdminSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading platform administrator dashboard..."
    className="max-w-lg mx-auto space-y-4 pb-12"
  >
    {/* Header Banner */}
    <div className="bg-gradient-to-r from-purple-950 via-purple-900 to-slate-900 rounded-3xl p-4 text-white shadow-xl space-y-3">
      <div className="h-4 w-32 rounded-full bg-purple-800/60 motion-safe:animate-pulse" />
      <div className="h-6 w-52 rounded-xl bg-purple-800/40 motion-safe:animate-pulse" />
      <div className="h-9 w-40 rounded-xl bg-purple-500/30 motion-safe:animate-pulse" />
    </div>

    {/* Platform Metric Cards */}
    <div className="grid grid-cols-2 gap-2.5">
      {Array.from({ length: 4 }).map((_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>

    {/* Properties Cards Skeleton */}
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
      <SkeletonBox className="h-4 w-36" />
      {Array.from({ length: 3 }).map((_, i) => (
        <CardSkeleton key={i} className="p-3.5" />
      ))}
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Spinners
// ---------------------------------------------------------------------------

interface InlineSpinnerProps {
  className?: string;
  size?: number;
}

/** Tiny spin-only SVG, no label. */
export const InlineSpinner: React.FC<InlineSpinnerProps> = ({
  className = '',
  size = 16,
}) => (
  <svg
    aria-hidden="true"
    focusable="false"
    className={`motion-safe:animate-spin text-current shrink-0 ${className}`}
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    width={size}
    height={size}
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
    />
  </svg>
);

interface ButtonSpinnerProps {
  label: string;
  className?: string;
  spinnerSize?: number;
}

/** Inline spinner + text label, suitable for loading button states. */
export const ButtonSpinner: React.FC<ButtonSpinnerProps> = ({
  label,
  className = '',
  spinnerSize = 16,
}) => (
  <span
    role="status"
    aria-busy="true"
    aria-label={label}
    className={`inline-flex items-center justify-center gap-2 ${className}`}
  >
    <InlineSpinner size={spinnerSize} />
    <span>{label}</span>
  </span>
);

// ---------------------------------------------------------------------------
// App init / splash skeleton
// ---------------------------------------------------------------------------

/**
 * Full-screen splash skeleton shown while the session is being restored.
 * Dark background (`bg-slate-900`) matching the real app init screen.
 */
export const AppInitSkeleton: React.FC<{ connectionError?: boolean; onRetry?: () => void }> = ({ connectionError = false, onRetry }) => (
  <div
    role={connectionError ? 'alert' : 'status'}
    aria-busy={!connectionError}
    className="min-h-screen bg-gradient-to-br from-slate-950 via-brand-950 to-brand-900 flex flex-col items-center justify-center text-white px-6 text-center"
  >
    <BrandLogo className="flex flex-col items-center gap-3" iconClassName="w-20 h-20 object-contain" textClassName="text-2xl font-extrabold tracking-tight text-white" />
    <p className="mt-2 text-sm text-brand-100">A little more ease in every stay.</p>
    {connectionError ? (
      <div className="mt-10 max-w-xs">
        <p className="font-bold">We couldn't reach StayDesk.</p>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">Check your connection or try again in a moment. If you have a session, it has not been removed.</p>
        <button type="button" onClick={onRetry} className="mt-6 min-h-[44px] rounded-xl bg-white px-6 text-sm font-bold text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Try again</button>
      </div>
    ) : (
      <div className="mt-10 flex items-center gap-2 text-slate-300 text-sm">
        <InlineSpinner size={16} className="text-brand-300" />
        <span>Getting everything ready...</span>
      </div>
    )}
  </div>
);
