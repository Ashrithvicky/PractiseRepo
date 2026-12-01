import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { MobileNav } from './components/MobileNav';
import { SignIn } from './pages/SignIn';
import { Dashboard } from './pages/owner/Dashboard';
import { RoomsView } from './pages/owner/RoomsView';
import { TenantsView } from './pages/owner/TenantsView';
import { RentPaymentsView } from './pages/owner/RentPaymentsView';
import { RemindersView } from './pages/owner/RemindersView';
import { ExpensesReportsView } from './pages/owner/ExpensesReportsView';
import { ComplaintsView } from './pages/owner/ComplaintsView';
import { NoticesView } from './pages/owner/NoticesView';
import { BackupView } from './pages/owner/BackupView';
import { TenantPortal } from './pages/tenant/TenantPortal';
import { SuperAdminPortal } from './pages/superadmin/SuperAdminPortal';

// Modals
import { RoomModal } from './components/RoomModal';
import { TenantModal } from './components/TenantModal';
import { PaymentModal } from './components/PaymentModal';
import { ExpenseModal } from './components/ExpenseModal';
import { NoticeModal } from './components/NoticeModal';
import { ReceiptModal } from './components/ReceiptModal';
import { AppInitSkeleton } from './components/LoadingStates';
import { api } from './services/api';
import { OwnerTab, Payment, Room, Tenant } from './types';
import { BellRing, PieChart, Wrench, Megaphone, Download, Plus, X } from 'lucide-react';

export const App: React.FC = () => {
  const { user, token, activeProperty, loading, restoreError, retryRestore } = useAuth();
  const [currentTab, setCurrentTab] = useState<OwnerTab>('dashboard');
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    return () => {
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
    };
  }, []);

  // Modals state
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [presetRoomId, setPresetRoomId] = useState<number | undefined>();
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<Payment | null>(null);

  // Loaded rooms & tenants for modal dropdowns
  const [modalRooms, setModalRooms] = useState<Room[]>([]);
  const [modalTenants, setModalTenants] = useState<Tenant[]>([]);

  // Mobile 'More' menu drawer
  const [showMobileMore, setShowMobileMore] = useState(false);

  const fetchModalData = async () => {
    if (!activeProperty) return;
    try {
      const [r, t] = await Promise.all([
        api.getRooms(activeProperty.id),
        api.getTenants(activeProperty.id, 'active'),
      ]);
      setModalRooms(r);
      setModalTenants(t);
    } catch (e) {
      console.error('Error fetching modal reference data:', e);
    }
  };

  const handleOpenAddTenant = (roomId?: number) => {
    setEditingTenant(null);
    setPresetRoomId(roomId);
    fetchModalData().then(() => setShowTenantModal(true));
  };

  const handleOpenEditTenant = (tenant: Tenant) => {
    setEditingTenant(tenant);
    setPresetRoomId(tenant.room_id);
    fetchModalData().then(() => setShowTenantModal(true));
  };

  const handleOpenRecordPayment = () => {
    fetchModalData().then(() => setShowPaymentModal(true));
  };

  if (loading) {
    return <AppInitSkeleton />;
  }

  if (!online || restoreError) {
    return <AppInitSkeleton connectionError onRetry={() => {
      setOnline(navigator.onLine);
      if (navigator.onLine) retryRestore();
    }} />;
  }

  if (!token || !user) {
    return <SignIn />;
  }

  // Tenant Resident Portal View (Profile creation placeholder on sign-in)
  if (user.role === 'tenant') {
    return (
      <div className="staydesk-canvas min-h-screen flex justify-center">
        <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
          <Navbar />
          <main className="flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
            <TenantPortal />
          </main>
        </div>
      </div>
    );
  }

  // Super Admin Platform Administration View
  if (user.role === 'superadmin') {
    return (
      <div className="staydesk-canvas min-h-screen flex justify-center">
        <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
          <Navbar />
          <main className="flex-1 p-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <SuperAdminPortal />
          </main>
        </div>
      </div>
    );
  }

  const mobileMoreItems: { id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'expenses', label: 'Expenses & Cash Flow', icon: PieChart },
    { id: 'reminders', label: 'Reminders & Receipts', icon: BellRing },
    { id: 'complaints', label: 'Maintenance Tickets', icon: Wrench },
    { id: 'notices', label: 'Notices & Board', icon: Megaphone },
    { id: 'backup', label: 'Backup & Export', icon: Download },
  ];

  const mobileFabConfig: Partial<Record<OwnerTab, { label: string; onClick: () => void }>> = {
    rooms: { label: 'Add New Room', onClick: () => setShowRoomModal(true) },
    tenants: { label: 'Check-In New Tenant', onClick: () => handleOpenAddTenant() },
    rent: { label: 'Record New Payment', onClick: handleOpenRecordPayment },
    expenses: { label: 'Add Expense', onClick: () => setShowExpenseModal(true) },
    notices: { label: 'Post Announcement', onClick: () => setShowNoticeModal(true) },
  };
  const activeFab = activeProperty ? mobileFabConfig[currentTab] : undefined;

  // PG Owner Multi-Property Management View
  return (
    <div className="staydesk-canvas min-h-screen flex justify-center">
      <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
        {/* Mobile-only top bar */}
        <Navbar />

        <main className="flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
          {!activeProperty ? (
            <div className="text-center py-16 bg-white rounded-3xl border border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">No properties assigned</h2>
              <p className="text-xs text-slate-500 mt-1">Please contact the platform super administrator to assign a PG property.</p>
            </div>
          ) : (
            <>
              {currentTab === 'dashboard' && (
                <Dashboard
                  property={activeProperty}
                  onNavigate={setCurrentTab}
                  onOpenAddExpense={() => setShowExpenseModal(true)}
                />
              )}

              {currentTab === 'rooms' && (
                <RoomsView
                  property={activeProperty}
                  onOpenAddRoom={() => setShowRoomModal(true)}
                  onAssignBed={(roomId) => handleOpenAddTenant(roomId)}
                />
              )}

              {currentTab === 'tenants' && (
                <TenantsView
                  property={activeProperty}
                  onOpenAddTenant={() => handleOpenAddTenant()}
                  onEditTenant={handleOpenEditTenant}
                />
              )}

              {currentTab === 'rent' && (
                <RentPaymentsView
                  property={activeProperty}
                  onOpenRecordPayment={handleOpenRecordPayment}
                  onViewReceipt={setActiveReceipt}
                />
              )}

              {currentTab === 'reminders' && (
                <RemindersView
                  property={activeProperty}
                  onViewReceipt={setActiveReceipt}
                />
              )}

              {currentTab === 'expenses' && (
                <ExpensesReportsView
                  property={activeProperty}
                  onOpenAddExpense={() => setShowExpenseModal(true)}
                />
              )}

              {currentTab === 'complaints' && (
                <ComplaintsView property={activeProperty} />
              )}

              {currentTab === 'notices' && (
                <NoticesView
                  property={activeProperty}
                  onOpenAddNotice={() => setShowNoticeModal(true)}
                />
              )}

              {currentTab === 'backup' && (
                <BackupView property={activeProperty} />
              )}
            </>
          )}
        </main>

        {/* Mobile Quick Action FAB */}
        {activeFab && (
          <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-full max-w-lg px-4 flex justify-end pointer-events-none z-30">
            <button
              type="button"
              onClick={activeFab.onClick}
              aria-label={activeFab.label}
              title={activeFab.label}
              className="pointer-events-auto w-12 h-12 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white shadow-lg shadow-brand-600/30 flex items-center justify-center transition active:scale-95"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Mobile Bottom Navigation */}
        <MobileNav
          currentTab={currentTab}
          onTabChange={setCurrentTab}
          onOpenMore={() => setShowMobileMore(true)}
        />
      </div>

      {/* Mobile More Sheet / Drawer */}
      {showMobileMore && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60"
          onClick={() => setShowMobileMore(false)}
        >
          <div
            className="bg-white rounded-t-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] w-full max-w-lg space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-2" />
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-100">
              <span className="font-extrabold text-sm text-slate-900">More Management Views</span>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                aria-label="Close menu"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 pt-1">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCurrentTab(item.id);
                      setShowMobileMore(false);
                    }}
                    className={`w-full flex items-center gap-3 py-2.5 px-3 rounded-xl text-xs font-bold transition active:scale-[0.99] ${
                      isActive
                        ? 'bg-brand-50 text-brand-700 border border-brand-200/70'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand-600' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Global Modals */}
      {activeProperty && showRoomModal && (
        <RoomModal
          propertyId={activeProperty.id}
          onClose={() => setShowRoomModal(false)}
          onSuccess={() => {
            fetchModalData();
          }}
        />
      )}

      {activeProperty && showTenantModal && (
        <TenantModal
          propertyId={activeProperty.id}
          rooms={modalRooms}
          editingTenant={editingTenant}
          presetRoomId={presetRoomId}
          onClose={() => setShowTenantModal(false)}
          onSuccess={() => {
            fetchModalData();
          }}
        />
      )}

      {activeProperty && showPaymentModal && (
        <PaymentModal
          propertyId={activeProperty.id}
          tenants={modalTenants}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={(receipt) => {
            if (receipt) setActiveReceipt(receipt);
            fetchModalData();
          }}
        />
      )}

      {activeProperty && showExpenseModal && (
        <ExpenseModal
          propertyId={activeProperty.id}
          onClose={() => setShowExpenseModal(false)}
          onSuccess={() => {}}
        />
      )}

      {activeProperty && showNoticeModal && (
        <NoticeModal
          propertyId={activeProperty.id}
          onClose={() => setShowNoticeModal(false)}
          onSuccess={() => {}}
        />
      )}

      <ReceiptModal
        payment={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
