import React, { useEffect, useState } from 'react';
import { Property, FinancialSummary, ReminderTenant, Complaint } from '../../types';
import { api } from '../../services/api';
import { StatCard } from '../../components/StatCard';
import { DashboardSkeleton } from '../../components/LoadingStates';
import { Users, BedDouble, IndianRupee, AlertCircle, Receipt, MessageCircle, UserPlus, Wrench } from 'lucide-react';

// Placeholder values for the check-in request dashboard card until request data is available.
const checkInRequestPreview = {
  awaitingReview: 3,
  oldestRequestAge: '2 days ago',
};

interface DashboardProps {
  property: Property;
  onNavigate: (tab: any) => void;
  onOpenAddExpense: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  property,
  onNavigate,
  onOpenAddExpense,
}) => {
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [reminders, setReminders] = useState<ReminderTenant[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const currentMonthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${currentMonth}-01T00:00:00`));

  const loadData = async () => {
    try {
      const [sumData, remData, complaintData] = await Promise.all([
        api.getSummary(property.id, currentMonth),
        api.getReminders(property.id, currentMonth),
        api.getComplaints(property.id).catch((err) => {
          console.error('Error loading maintenance ticket summary:', err);
          return [];
        }),
      ]);
      setSummary(sumData);
      setReminders(remData.filter((r) => r.balance > 0).slice(0, 5));
      setComplaints(complaintData);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [property.id]);

  const formatCurrency = (n: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);
  };

  const pendingTickets = complaints.filter((complaint) => complaint.status === 'pending').length;
  const inProgressTickets = complaints.filter((complaint) => complaint.status === 'in_progress').length;
  const openTickets = pendingTickets + inProgressTickets;

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Welcome Banner & Quick Action Buttons */}
      <div className="staydesk-panel rounded-2xl p-5 text-white flex flex-col gap-3.5">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Property Overview</h1>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate('tenants')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 text-white font-bold text-[11px] hover:bg-brand-700 shadow-sm transition active:scale-95"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Check-in Requests</span>
          </button>
          <button
            onClick={onOpenAddExpense}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 hover:text-white font-bold text-[11px] hover:bg-slate-700 border border-slate-700 shadow-sm transition active:scale-95"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                Occupancy Rate
              </span>
              <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                <BedDouble className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2 px-2 py-2 rounded-xl bg-brand-50/60 border border-brand-100 text-center">
              <span className="text-xl font-black text-brand-700 block">
                {summary?.occupancyRate || 0}%
              </span>
              <span className="text-[9px] font-bold text-brand-900 mt-0.5 block leading-tight">
                {summary?.occupiedBeds || 0} Occupied · {summary?.vacantBeds || 0} Vacant
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="mt-2 inline-flex h-7 w-full items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-[10px] font-bold text-brand-700 transition hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            View rooms
          </button>
        </div>

        <StatCard
          label="Rent Collected"
          value={formatCurrency(summary?.collectedRent || 0)}
          subtitle={`For ${currentMonthLabel}`}
          icon={IndianRupee}
          accentColor="emerald"
        />

        <StatCard
          label="Rent Outstanding"
          value={formatCurrency(summary?.outstandingRent || 0)}
          subtitle={`${reminders.length} tenant(s) with dues`}
          icon={AlertCircle}
          accentColor={summary?.outstandingRent ? 'amber' : 'emerald'}
        />

        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                Maintenance Tickets
              </span>
              <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                <Wrench className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-brand-100 bg-brand-50">
                <span className="text-lg font-black leading-none text-brand-700">{openTickets}</span>
                <span className="mt-0.5 text-[8px] font-extrabold uppercase tracking-wide text-brand-700">
                  Open
                </span>
              </div>
              <div className="min-w-0 flex flex-1 flex-col justify-center">
                <div className="flex flex-col items-start gap-1">
                  <span className="whitespace-nowrap rounded-md border border-amber-100 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">
                    {pendingTickets} Pending
                  </span>
                  <span className="whitespace-nowrap rounded-md border border-blue-100 bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700">
                    {inProgressTickets} In progress
                  </span>
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('complaints')}
            className="mt-2 inline-flex h-7 w-full items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-[10px] font-bold text-brand-700 transition hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            View tickets
          </button>
        </div>
      </div>

      {/* Progress & Check-in Section */}
      <div className="grid grid-cols-1 gap-4">
        {/* Collection & Cash Flow Health Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Monthly Rent Collection Progress
              </h2>
              <p className="text-[11px] text-slate-500">Selected period: {currentMonthLabel}</p>
            </div>
            <button
              onClick={() => onNavigate('rent')}
              className="inline-flex items-center justify-center rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11px] font-bold text-brand-700 transition-colors hover:bg-brand-100 shrink-0"
            >
              View All
            </button>
          </div>

          {/* Progress Bar */}
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-700 mb-1.5">
              <span>
                Collected: <strong className="text-emerald-600">{formatCurrency(summary?.collectedRent || 0)}</strong>
              </span>
              <span>
                Expected: <strong>{formatCurrency(summary?.expectedRent || 0)}</strong>
              </span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex border border-slate-200">
              <div
                className="bg-emerald-500 transition-all duration-500 rounded-full"
                style={{
                  width: `${
                    summary?.expectedRent
                      ? Math.min(100, Math.round((summary.collectedRent / summary.expectedRent) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          {/* Key Stat Blocks */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
              <span className="text-[9px] font-bold text-emerald-800 uppercase block leading-tight">
                Received
              </span>
              <span className="text-xs font-black text-emerald-700 block mt-1 truncate">
                {formatCurrency(summary?.collectedRent || 0)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-100 text-center">
              <span className="text-[9px] font-bold text-amber-800 uppercase block leading-tight">
                Pending
              </span>
              <span className="text-xs font-black text-amber-700 block mt-1 truncate">
                {formatCurrency(summary?.outstandingRent || 0)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <span className="text-[9px] font-bold text-slate-600 uppercase block leading-tight">
                Deposits
              </span>
              <span className="text-xs font-black text-slate-800 block mt-1 truncate">
                {formatCurrency(summary?.totalDeposits || 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Tenant check-in request preview */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-extrabold text-slate-900">Tenant Check-in Requests</h2>
            </div>

            <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50/60 p-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-brand-100 bg-white">
                  <span className="text-xl font-black leading-none text-brand-700">
                    {checkInRequestPreview.awaitingReview}
                  </span>
                  <span className="mt-0.5 text-[8px] font-extrabold uppercase tracking-wide text-brand-700">
                    Pending
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">Awaiting review</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    Tenant check-in requests need your attention.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('tenants')}
            className="mt-3 inline-flex h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 text-xs font-bold text-brand-700 transition hover:bg-brand-100"
          >
            <UserPlus className="h-3.5 w-3.5" />
            View requests
          </button>
        </div>
      </div>

      {/* Outstanding Rent Attention Cards */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Rent Requiring Attention</h2>
            <p className="text-[11px] text-slate-500">
              Tenants with unpaid or partial balances this month
            </p>
          </div>
          <button
            onClick={() => onNavigate('reminders')}
            className="inline-flex items-center justify-center rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11px] font-bold text-brand-700 transition-colors hover:bg-brand-100 shrink-0"
          >
            Reminders Hub
          </button>
        </div>

        {reminders.length === 0 ? (
          <div className="py-6 text-center text-slate-400 text-xs font-medium">
            🎉 All active tenants have cleared their rent for this month!
          </div>
        ) : (
          <div className="space-y-2.5">
            {reminders.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs text-slate-900 truncate">{t.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{t.phone}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Room {t.room_number || '—'} · Bed {t.bed_number || '—'} · Rent {formatCurrency(t.rent)}
                  </div>
                  <div className="text-[11px] font-extrabold text-rose-600 mt-1">
                    Due: {formatCurrency(t.balance)}
                    <span className="text-emerald-600 font-semibold ml-1.5">
                      (Paid {formatCurrency(t.paid_amount || 0)})
                    </span>
                  </div>
                </div>
                <a
                  href={t.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[11px] border border-emerald-200 transition shrink-0 active:scale-95"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Remind</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
