import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Payment, Complaint, StayRequest } from '../../types';
import { ReceiptModal } from '../../components/ReceiptModal';
import { ComplaintModal } from '../../components/ComplaintModal';
import { TicketDetailModal } from '../../components/TicketDetailModal';
import { RaiseRequestModal } from '../../components/RaiseRequestModal';
import { RequestDetailModal } from '../../components/RequestDetailModal';
import { formatIndianDate, formatRentPeriod } from '../../utils/validation';
import { TenantPortalSkeleton } from '../../components/LoadingStates';
import {
  LayoutDashboard,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Users,
  Printer,
  Wrench,
  Megaphone,
  ShieldCheck,
  UserCheck,
  Phone,
  Eye,
  Clock,
  Plus,
  ClipboardList,
  ArrowRightLeft,
  LogOut,
} from 'lucide-react';

export const TenantPortal: React.FC = () => {
  const { user } = useAuth();
  const [stay, setStay] = useState<any>(null);
  const [roommates, setRoommates] = useState<any[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [notices, setNotices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<Complaint | null>(null);
  const [ticketFilter, setTicketFilter] = useState<'all' | 'active'>('all');

  const [stayRequests, setStayRequests] = useState<StayRequest[]>([]);
  const [selectedStayRequest, setSelectedStayRequest] = useState<StayRequest | null>(null);
  const [requestFilter, setRequestFilter] = useState<'all' | 'active'>('all');
  const [showRaiseRequestModal, setShowRaiseRequestModal] = useState(false);

  const [activeReceipt, setActiveReceipt] = useState<Payment | null>(null);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [activeMobileSection, setActiveMobileSection] = useState<'overview' | 'tickets' | 'payments' | 'requests' | 'notices'>('overview');

  const jumpToSection = (section: 'overview' | 'tickets' | 'payments' | 'requests' | 'notices') => {
    setActiveMobileSection(section);
    const el = document.getElementById(`tenant-${section}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const loadTenantData = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [stayData, roomData, payData, complaintData, requestData] = await Promise.all([
        api.getTenantMe(),
        api.getTenantRoommates(),
        api.getTenantPayments(),
        api.getTenantComplaints(),
        api.getTenantStayRequests(),
      ]);
      setStay(stayData);
      setRoommates(roomData);
      setPayments(payData);
      setComplaints(complaintData);
      setStayRequests(requestData);

      if (stayData?.property_id) {
        const noticeData = await api.getNotices(stayData.property_id);
        setNotices(noticeData);
      }
    } catch (err: any) {
      console.error('Error loading tenant portal:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  };

  const handleComplaintSuccess = async () => {
    try {
      const fresh = await api.getTenantComplaints();
      if (fresh && fresh.length > 0) {
        setComplaints(fresh);
      } else {
        loadTenantData();
      }
    } catch {
      loadTenantData();
    }
  };

  const handleRequestSuccess = async () => {
    try {
      const fresh = await api.getTenantStayRequests();
      if (fresh && fresh.length > 0) {
        setStayRequests(fresh);
      } else {
        loadTenantData();
      }
    } catch {
      loadTenantData();
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    loadTenantData();
  }, []);

  const formatCurrency = (n: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);
  };

  const getSharingType = (stayData: any): string => {
    if (stayData?.room_sharing_type) return stayData.room_sharing_type;
    if (stayData?.sharing_type) return stayData.sharing_type;
    if (stayData?.capacity === 1) return 'Single';
    if (stayData?.capacity === 2) return 'Double';
    if (stayData?.capacity === 3) return 'Triple';
    if (stayData?.capacity && stayData.capacity > 3) return 'Shared';
    if (
      stayData?.room_type &&
      ['Single', 'Double', 'Triple', 'Shared'].includes(stayData.room_type)
    ) {
      return stayData.room_type;
    }
    return 'Single';
  };

  if (loading) {
    return <TenantPortalSkeleton />;
  }

  if (loadError) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="font-bold text-slate-900">We couldn't load your stay.</p>
        <p className="mt-2 text-sm text-slate-600">Check your connection and try again.</p>
        <button type="button" onClick={loadTenantData} className="mt-4 min-h-[44px] rounded-xl bg-brand-600 px-5 text-sm font-bold text-white">Try again</button>
      </div>
    );
  }

  if (!stay) {
    return (
      <div className="p-8 text-center text-slate-500">
        No active stay found for this account. Please contact your property representative.
      </div>
    );
  }

  const isRentCleared = stay.currentMonthDue === 0;
  const currentMonthName = stay.currentPeriod
    ? new Date(`${stay.currentPeriod}-01T00:00:00`).toLocaleString('en-US', { month: 'long' })
    : new Date().toLocaleString('en-US', { month: 'long' });

  const activeTicketCount = complaints.filter(
    (c) => c.status === 'pending' || c.status === 'in_progress'
  ).length;

  const displayedComplaints =
    ticketFilter === 'active'
      ? complaints.filter((c) => c.status === 'pending' || c.status === 'in_progress')
      : complaints;

  const activeRequestCount = stayRequests.filter(
    (r) => r.status === 'pending' || r.status === 'in_progress'
  ).length;

  const displayedRequests =
    requestFilter === 'active'
      ? stayRequests.filter((r) => r.status === 'pending' || r.status === 'in_progress')
      : stayRequests;

  const getRequestTypeBadge = (type: string) => {
    switch (type) {
      case 'Bed Change':
        return (
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60">
            Bed Change
          </span>
        );
      case 'Room Change':
        return (
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
            Room Change
          </span>
        );
      case 'Visitor':
        return (
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
            Visitor
          </span>
        );
      case 'Move Out':
        return (
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/60">
            Move Out
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200/60">
            {type}
          </span>
        );
    }
  };

  const getRequestStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
      case 'completed':
        return (
          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            {status === 'completed' ? 'Completed' : 'Approved'}
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
            <Clock className="w-3 h-3 text-blue-600" />
            In Review
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
            <AlertCircle className="w-3 h-3 text-rose-600" />
            Declined
          </span>
        );
      case 'pending':
      default:
        return (
          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3 h-3 text-amber-600" />
            Pending
          </span>
        );
    }
  };

  return (
    <>
      <div className="max-w-lg mx-auto space-y-4 pb-4">
      {/* Welcome Banner */}
      <div
        id="tenant-overview"
        className="staydesk-panel scroll-mt-16 rounded-2xl p-5 text-white flex flex-col gap-3"
      >
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-brand-700/60 text-brand-200 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 mb-2 border border-brand-500/30">
            <UserCheck className="w-3 h-3" />
            Tenant Portal
          </span>
          <h1 className="text-lg font-extrabold tracking-tight">
            Hello, {(user?.name || stay.name).split(' ')[0]} 👋
          </h1>
          <p className="text-slate-300 text-[11px] mt-0.5">
            {stay.property_name} · Room {stay.room_number} (Bed {stay.bed_number})
          </p>
        </div>
      </div>

      {/* Quick Actions Compact Button Bar */}
      <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-sm grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowComplaintModal(true)}
          className="py-2 px-3 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5"
        >
          <Wrench className="w-3.5 h-3.5 text-white shrink-0" />
          <span>Raise Ticket</span>
        </button>

        <button
          type="button"
          onClick={() => setShowRaiseRequestModal(true)}
          className="py-2 px-3 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5"
        >
          <ClipboardList className="w-3.5 h-3.5 text-white shrink-0" />
          <span>Stay Request</span>
        </button>
      </div>

      {/* Stay & Payment Overview Cards */}
      <div className="grid grid-cols-1 gap-3.5">
        {/* Rent Status Card */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Rent Status
            </span>

            <div className="mt-2 sm:mt-2.5 flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[11px] sm:text-xs font-extrabold border ${
                  isRentCleared
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'bg-rose-100 text-rose-800 border-rose-200'
                }`}
              >
                {isRentCleared ? (
                  <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-600" />
                )}
                {currentMonthName} - {isRentCleared ? 'Paid' : 'Not Paid'}
              </span>
            </div>

            <div className="mt-3 sm:mt-4 text-xs text-slate-600 space-y-1.5 sm:space-y-2 font-medium">
              <div className="flex justify-between items-center">
                <span>Rent Amount:</span>
                <span className="font-bold text-slate-800">{formatCurrency(stay.rent || 8000)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>{currentMonthName}:</span>
                <span
                  className={`font-bold ${
                    isRentCleared ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {isRentCleared ? 'Paid' : 'Not Paid'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-slate-100">
            <div className="rounded-xl border border-brand-100 bg-brand-50 p-3">
              <p className="text-xs font-bold text-brand-900">Online payments are coming soon</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">Please arrange payment with your property manager. Payments appear here after they are recorded.</p>
            </div>
          </div>
        </div>

        {/* Stay Details Card */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm space-y-3 sm:space-y-4">
          <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Stay Details
          </span>
          <div className="space-y-2 sm:space-y-3 text-xs font-medium text-slate-600">
            <div className="flex justify-between pb-1.5 sm:pb-2 border-b border-slate-100">
              <span>Room Number:</span>
              <span className="font-bold text-slate-800">Room {stay.room_number}</span>
            </div>
            <div className="flex justify-between pb-1.5 sm:pb-2 border-b border-slate-100">
              <span>Bed Allocation:</span>
              <span className="font-bold text-slate-800">Bed {stay.bed_number}</span>
            </div>
            <div className="flex justify-between pb-1.5 sm:pb-2 border-b border-slate-100">
              <span>Room Sharing Type:</span>
              <span className="font-bold text-slate-800">{getSharingType(stay)}</span>
            </div>
            <div className="flex justify-between pb-1.5 sm:pb-2 border-b border-slate-100">
              <span>Joining Date:</span>
              <span className="font-bold text-slate-800">{formatIndianDate(stay.joined_date)}</span>
            </div>
            <div className="flex justify-between">
              <span>Security Deposit:</span>
              <span className="font-bold text-slate-800">{formatCurrency(stay.deposit)}</span>
            </div>
          </div>
        </div>

        {/* Roommates Card (Privacy Enforced!) */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2.5 sm:mb-3">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                My Roommates
              </span>
              <span className="text-[10px] font-bold text-brand-600 bg-brand-50 px-2 py-0.5 rounded-full">
                Room {stay.room_number}
              </span>
            </div>

            {roommates.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-3 sm:py-4">No other active roommates in this room.</p>
            ) : (
              <div className="space-y-2 sm:space-y-3">
                {roommates.map((rm) => (
                  <div
                    key={rm.id}
                    className="flex items-center justify-between p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-slate-50 border border-slate-100"
                  >
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-brand-100 text-brand-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {rm.name[0]}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-xs truncate">{rm.name}</div>
                        <div className="text-[10px] text-slate-400">Bed {rm.bedNumber}</div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {rm.phone ? <a
                        href={`tel:${rm.phone}`}
                        className="inline-flex items-center gap-1 sm:gap-1.5 text-xs font-bold text-slate-700 hover:text-brand-600 transition"
                      >
                        <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600" />
                        <span>{rm.phone}</span>
                      </a> : <span className="text-xs text-slate-500">Contact not shared</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Maintenance Ticket History Section */}
      <div id="tenant-tickets" className="scroll-mt-16 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Maintenance Ticket History</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Track maintenance requests, view current status, and inspect resolution details
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {/* Filter pills: Link to full ticket history or active tickets */}
            <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/60 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setTicketFilter('all')}
                className={`px-2.5 py-1 rounded-lg whitespace-nowrap transition ${
                  ticketFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({complaints.length})
              </button>
              <button
                type="button"
                onClick={() => setTicketFilter('active')}
                className={`px-2.5 py-1 rounded-lg whitespace-nowrap transition ${
                  ticketFilter === 'active'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Active ({activeTicketCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowComplaintModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] shadow-xs transition active:scale-[0.99] shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Raise Ticket</span>
            </button>
          </div>
        </div>

        {displayedComplaints.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-medium">
            {ticketFilter === 'active'
              ? 'No active maintenance tickets at this moment.'
              : 'No maintenance tickets recorded yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedComplaints.map((ticket, index) => (
              <div
                key={ticket.id}
                className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-bold text-slate-400 mr-1.5">
                      #{index + 1}
                    </span>
                    <span className="font-bold text-xs text-slate-900 leading-snug">{ticket.title}</span>
                  </div>
                  {ticket.status === 'resolved' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                      Resolved
                    </span>
                  ) : ticket.status === 'in_progress' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                      <Wrench className="w-2.5 h-2.5 text-blue-600" />
                      In Progress
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                      <Clock className="w-2.5 h-2.5 text-amber-600" />
                      Pending
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-slate-700 border border-slate-200">
                      {ticket.category}
                    </span>
                    <span className="text-[10px] text-slate-400">{formatIndianDate(ticket.created_at)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(ticket)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-[11px] transition active:scale-[0.98]"
                  >
                    <Eye className="w-3 h-3" />
                    <span>View</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rent Payment History & Printable Receipts */}
      <div id="tenant-payments" className="scroll-mt-16 bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-3 sm:space-y-4">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900">Rent Payment History</h2>
          <p className="text-[11px] sm:text-xs text-slate-500">You can find your previous rent payments here</p>
        </div>

        {payments.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-medium">
            No payments recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {payments.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-xs text-slate-900">{formatRentPeriod(p.period)}</span>
                    <span className="font-mono font-bold text-[10px] text-brand-700">{p.receipt_no}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="font-black text-emerald-600">{formatCurrency(p.amount)}</span>
                    <span>·</span>
                    <span>{formatIndianDate(p.date)}</span>
                    <span>·</span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[9px] font-bold text-slate-700">
                      {p.method}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setActiveReceipt(p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-[11px] shrink-0 transition active:scale-[0.98]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Receipt</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Stay Requests & Tracker (Bed Change, Room Change, Visitor, Move Out) */}
      <div id="tenant-requests" className="scroll-mt-16 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Stay Requests & Tracker</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Raise requests for Bed Change, Room Change, Visitor, or Move Out and track approval status
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {/* Filter pills: Link to full request history or active requests */}
            <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/60 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setRequestFilter('all')}
                className={`px-2.5 py-1 rounded-lg whitespace-nowrap transition ${
                  requestFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({stayRequests.length})
              </button>
              <button
                type="button"
                onClick={() => setRequestFilter('active')}
                className={`px-2.5 py-1 rounded-lg whitespace-nowrap transition ${
                  requestFilter === 'active'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Active ({activeRequestCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowRaiseRequestModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] shadow-xs transition active:scale-[0.99] shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Raise Request</span>
            </button>
          </div>
        </div>

        {displayedRequests.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-medium">
            {requestFilter === 'active'
              ? 'No active stay requests at this moment.'
              : 'No stay requests recorded yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedRequests.map((reqItem, index) => (
              <div
                key={reqItem.id}
                className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-bold text-slate-400 mr-1.5">
                      #{index + 1}
                    </span>
                    <span className="font-bold text-xs text-slate-900 leading-snug">{reqItem.title}</span>
                  </div>
                  <div className="shrink-0">{getRequestStatusBadge(reqItem.status)}</div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                  <div className="flex items-center gap-1.5">
                    {getRequestTypeBadge(reqItem.request_type)}
                    <span className="text-[10px] text-slate-400">{formatIndianDate(reqItem.created_at)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStayRequest(reqItem)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-[11px] transition active:scale-[0.98]"
                  >
                    <Eye className="w-3 h-3" />
                    <span>View</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Notices from Management */}
      <div id="tenant-notices" className="scroll-mt-16 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-extrabold text-slate-900">Notices from Management</h2>
        </div>

        {notices.length === 0 ? (
          <div className="py-6 text-center text-slate-400 text-xs font-medium">
            No notices from management yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {notices.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/60 space-y-1.5">
                <span className="font-extrabold text-slate-900 text-xs block">{n.title}</span>
                <p className="text-[11px] text-slate-700 leading-relaxed">{n.message}</p>
                <span className="text-[10px] text-slate-400 block pt-0.5">{formatIndianDate(n.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>

      {/* Tenant Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Tenant Mobile Navigation"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-40 bg-white border-t border-slate-200 px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-stretch justify-around gap-0.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] select-none"
      >
        {[
          { id: 'overview' as const, label: 'Dashboard', icon: LayoutDashboard },
          { id: 'tickets' as const, label: 'Tickets', icon: Wrench },
          { id: 'payments' as const, label: 'Payment History', icon: CreditCard },
          { id: 'requests' as const, label: 'Requests', icon: ClipboardList },
          { id: 'notices' as const, label: 'Notices', icon: Megaphone },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeMobileSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToSection(item.id)}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition active:scale-95 ${
                isActive
                  ? 'text-brand-700 font-bold'
                  : 'text-slate-500 hover:text-brand-700 font-medium'
              }`}
            >
              <Icon className="w-[18px] h-[18px] mb-0.5 shrink-0" />
              <span className="text-[9.5px] leading-[1.15] text-center">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Receipt Modal */}
      <ReceiptModal payment={activeReceipt} onClose={() => setActiveReceipt(null)} />

      {/* Ticket Description Popup Modal */}
      <TicketDetailModal
        ticket={selectedTicket}
        onClose={() => setSelectedTicket(null)}
      />

      {/* Complaint Modal */}
      {showComplaintModal && (
        <ComplaintModal
          onClose={() => setShowComplaintModal(false)}
          onSuccess={handleComplaintSuccess}
        />
      )}

      {/* Raise Stay Request Modal */}
      {showRaiseRequestModal && (
        <RaiseRequestModal
          onClose={() => setShowRaiseRequestModal(false)}
          onSuccess={handleRequestSuccess}
        />
      )}

      {/* Stay Request Detail Modal */}
      <RequestDetailModal
        request={selectedStayRequest}
        onClose={() => setSelectedStayRequest(null)}
      />

    </>
  );
};
