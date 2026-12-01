import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { Property, AuditLog } from '../../types';
import { useToast } from '../../components/Toast';
import { StatCard } from '../../components/StatCard';
import { SuperAdminSkeleton, ButtonSpinner } from '../../components/LoadingStates';
import {
  Building2,
  Users,
  ShieldCheck,
  BedDouble,
  Plus,
  History,
  X,
} from 'lucide-react';

export const SuperAdminPortal: React.FC = () => {
  const { showToast } = useToast();
  const [stats, setStats] = useState<any>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingProperty, setCreatingProperty] = useState(false);

  const [showAddPropertyModal, setShowAddPropertyModal] = useState(false);
  const [propForm, setPropForm] = useState({
    name: '',
    address: '',
    city: 'Vellore',
  });

  const loadData = async () => {
    try {
      const [statsData, propsData, logsData] = await Promise.all([
        api.getSuperAdminStats(),
        api.getProperties(),
        api.getAuditLogs(),
      ]);
      setStats(statsData);
      setProperties(propsData);
      setAuditLogs(logsData);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propForm.name.trim()) {
      showToast('Property name is required', 'error');
      return;
    }

    setCreatingProperty(true);
    try {
      await api.createProperty({
        name: propForm.name.trim(),
        address: propForm.address.trim(),
        city: propForm.city.trim(),
      });
      showToast(`Property ${propForm.name} created successfully!`);
      setShowAddPropertyModal(false);
      setPropForm({ name: '', address: '', city: 'Vellore' });
      loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setCreatingProperty(false);
    }
  };

  if (loading) {
    return <SuperAdminSkeleton />;
  }

  return (
    <>
      <div className="max-w-lg mx-auto space-y-4 pb-6">
      {/* Header Banner */}
      <div className="staydesk-panel rounded-2xl p-5 text-white flex flex-col gap-3.5">
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-950/30 text-teal-100 text-[10px] font-bold uppercase tracking-wider inline-block mb-2 border border-teal-200/25">
            Organization workspace
          </span>
          <h1 className="text-lg font-extrabold tracking-tight">
            Super Admin Control Center
          </h1>
          <p className="text-slate-200 text-xs mt-1">
            Manage your properties, track occupancy and view recent activity.
          </p>
        </div>

        <button
          onClick={() => setShowAddPropertyModal(true)}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-100 hover:bg-teal-200 text-teal-950 font-bold text-sm shadow-sm transition active:scale-95 w-full focus-visible:ring-2 focus-visible:ring-white"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Property</span>
        </button>
      </div>

      {/* Platform Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <StatCard
          label="Total Properties"
          value={stats?.totalProperties || 0}
          subtitle="Active PG facilities"
          icon={Building2}
          accentColor="purple"
        />

        <StatCard
          label="PG Owners / Managers"
          value={stats?.totalOwners || 0}
          subtitle="Assigned admins"
          icon={ShieldCheck}
          accentColor="brand"
        />

        <StatCard
          label="Total Active Tenants"
          value={stats?.activeTenants || 0}
          subtitle="Enrolled residents"
          icon={Users}
          accentColor="emerald"
        />

        <StatCard
          label="Platform Occupancy"
          value={`${stats?.occupancyRate || 0}%`}
          subtitle={`${stats?.occupiedBeds || 0} / ${stats?.totalBeds || 0} beds`}
          icon={BedDouble}
          accentColor="brand"
        />
      </div>

      {/* Properties Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900">Properties (PG Facilities)</h2>
          <p className="text-[11px] text-slate-500">All registered PG properties and assigned owners</p>
        </div>

        <div className="space-y-2.5">
          {properties.map((p) => (
            <div key={p.id} className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900">{p.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {[p.address, p.city].filter(Boolean).join(', ') || '—'}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  Active
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/60 gap-2">
                <div className="min-w-0">
                  <span className="text-slate-600 block truncate">
                    Owner: <strong className="text-slate-800">{p.owner_name || 'Owner'}</strong>
                  </span>
                  {p.owner_email && (
                    <span className="text-[10px] text-slate-400 block truncate">{p.owner_email}</span>
                  )}
                </div>
                <span className="font-bold text-slate-700 shrink-0">
                  {p.room_count || 0} Rooms · <span className="text-emerald-600">{p.active_tenants || 0} Tenants</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log Stream */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-purple-600 shrink-0" />
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Platform Security Audit Log</h2>
            <p className="text-[11px] text-slate-500">Real-time log of administrative operations</p>
          </div>
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-[11px] text-brand-700 truncate">{log.action}</span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {log.created_at.replace('T', ' ').slice(0, 19)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span className="font-bold text-slate-800">{log.user_name || 'System'}</span>
                <span className="uppercase text-[9px] font-extrabold text-slate-500">{log.user_role || '—'}</span>
              </div>
              {log.details && <p className="text-[11px] text-slate-600 leading-snug">{log.details}</p>}
            </div>
          ))}
        </div>
      </div>
      </div>

      {/* Add Property Bottom Sheet */}
      {showAddPropertyModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60">
          <div className="bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 max-w-lg w-full overflow-hidden pb-[env(safe-area-inset-bottom)]">
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-2.5" />
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-purple-100 text-purple-700 rounded-lg">
                  <Building2 className="w-5 h-5" />
                </span>
                <h3 className="font-bold text-slate-800 text-sm">Add New PG Property</h3>
              </div>
              <button
                onClick={() => setShowAddPropertyModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProperty} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Property Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. StayDesk Silicon Valley PG"
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-purple-500"
                  value={propForm.name}
                  onChange={(e) => setPropForm({ ...propForm, name: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">City</label>
                <input
                  type="text"
                  required
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-purple-500"
                  value={propForm.city}
                  onChange={(e) => setPropForm({ ...propForm, city: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Physical Address
                </label>
                <input
                  type="text"
                  placeholder="Street / Landmark / Area"
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-purple-500"
                  value={propForm.address}
                  onChange={(e) => setPropForm({ ...propForm, address: e.target.value })}
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddPropertyModal(false)}
                  className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProperty}
                  className="w-full px-5 py-3 text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {creatingProperty ? <ButtonSpinner label="Creating Property..." /> : 'Create Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
