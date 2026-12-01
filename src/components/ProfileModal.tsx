import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Phone,
  PhoneCall,
  Mail,
  KeyRound,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  AlertTriangle,
  Pencil,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { api, ApiError } from '../services/api';

interface ProfileModalProps {
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ onClose }) => {
  const { user, activeProperty, updateUser, changePassword } = useAuth();
  const { showToast } = useToast();

  const [profileData, setProfileData] = useState({
    name: user?.name || 'Not provided',
    phone: user?.phone || 'Not provided',
    emergencyPhone: 'Not provided',
    email: user?.email || 'Not provided',
    pgName: activeProperty?.name || 'No property selected',
  });

  // Profile Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    emergencyPhone: '',
    email: user?.email || '',
  });
  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [tenantLoading, setTenantLoading] = useState(user?.role === 'tenant');
  const [tenantAvailable, setTenantAvailable] = useState(false);

  // Password Change Modal state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Delete Account Confirmation state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (user?.role !== 'tenant') return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    let active = true;
    setTenantLoading(true);
    setTenantAvailable(false);
    api.getTenantMe(controller.signal).then((data) => {
      if (!active) return;
      setProfileData({
        name: data.name || user.name || 'Not provided',
        phone: data.phone || user.phone || 'Not provided',
        emergencyPhone: data.emergency_phone || 'Not provided',
        email: user.email || 'Not provided',
        pgName: data.property_name || activeProperty?.name || 'No property selected',
      });
      setTenantAvailable(true);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error('Unable to load tenant profile:', error);
      showToast('Could not load complete profile details.', 'info');
    }).finally(() => {
      window.clearTimeout(timeout);
      if (active) setTenantLoading(false);
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [user?.id, user?.role, user?.name, user?.phone, user?.email, activeProperty?.name, showToast]);

  // Handle password change submission
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');

    if (!currentPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) {
      setPasswordError('All password fields are required.');
      return;
    }

    if (Array.from(newPassword).length < 12 || new TextEncoder().encode(newPassword).length > 72) {
      setPasswordError('Use at least 12 characters and at most 72 UTF-8 bytes.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      showToast('Password changed. Please sign in again.');
    } catch (error) {
      setPasswordError(error instanceof ApiError
        ? error.message
        : 'Could not confirm the change. Try signing in with the new password if your session expires.');
    } finally {
      setPasswordSaving(false);
    }
  };

  // Handle delete account confirmation
  const handleDeleteAccount = () => {
    setShowDeleteConfirm(false);
    showToast('Account deletion is not available yet. No request was submitted.', 'info');
  };

  // Handle start editing
  const handleStartEdit = () => {
    setEditForm({
      name: profileData.name === 'Not provided' ? '' : profileData.name,
      phone: profileData.phone === 'Not provided' ? '' : profileData.phone,
      emergencyPhone: profileData.emergencyPhone === 'Not provided' ? '' : profileData.emergencyPhone,
      email: user?.email || '',
    });
    setFormErrors({});
    setIsEditing(true);
  };

  // Handle cancel editing
  const handleCancelEdit = () => {
    setFormErrors({});
    setIsEditing(false);
  };

  // Handle save profile details
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: { [key: string]: string } = {};

    if (!editForm.name.trim() || editForm.name.trim().length > 150 || /[\x00-\x1f\x7f]/.test(editForm.name)) {
      errors.name = 'Enter a name of at most 150 characters';
    }

    const validPhone = (value: string) => value.length <= 30 && /^\+?[0-9 ()-]+$/.test(value.trim()) &&
      value.replace(/\D/g, '').length >= 10 && value.replace(/\D/g, '').length <= 15;
    if (!validPhone(editForm.phone)) errors.phone = 'Enter a valid phone number with 10–15 digits';
    if (tenantAvailable && editForm.emergencyPhone.trim() && !validPhone(editForm.emergencyPhone)) {
      errors.emergencyPhone = 'Enter a valid phone number with 10–15 digits';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setProfileSaving(true);
    try {
      const { user: savedUser } = await api.updateProfile({
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
        ...(tenantAvailable ? { emergencyPhone: editForm.emergencyPhone.trim() || null } : {}),
      });
      setProfileData((previous) => ({
        ...previous,
        name: savedUser.name,
        phone: savedUser.phone || 'Not provided',
        emergencyPhone: tenantAvailable ? editForm.emergencyPhone.trim() || 'Not provided' : previous.emergencyPhone,
      }));
      updateUser({ name: savedUser.name, phone: savedUser.phone });
      setIsEditing(false);
      setFormErrors({});
      showToast('Profile details saved.');
    } catch (error) {
      setFormErrors({ general: error instanceof Error ? error.message : 'Unable to save profile.' });
    } finally {
      setProfileSaving(false);
    }
  };

  // Keyboard accessibility
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (profileSaving) return;
        if (showPasswordModal) {
          setShowPasswordModal(false);
        } else if (showDeleteConfirm) {
          setShowDeleteConfirm(false);
        } else if (isEditing) {
          setIsEditing(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPasswordModal, showDeleteConfirm, isEditing, profileSaving, onClose]);

  const initials = profileData.name
    ? profileData.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'U';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[88vh] flex flex-col overflow-hidden text-slate-900 relative">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center font-bold text-brand-700 text-xs shadow-sm">
              {initials}
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 tracking-tight leading-tight">My Profile</h2>
              <p className="text-[10px] font-semibold text-slate-500">
                {user?.role === 'tenant'
                  ? 'Tenant Account'
                  : user?.role === 'owner'
                  ? 'PG Owner Account'
                  : 'Super Admin Account'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={profileSaving}
            aria-label="Close Profile"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Content */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* User Overview Card */}
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-slate-900 truncate">
                  {profileData.name}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Account
                </span>
              </div>
              <p className="text-[11px] font-semibold text-brand-600 mt-0.5 truncate">
                {profileData.pgName}
              </p>
            </div>
          </div>

          {/* Profile Details Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                {isEditing ? (
                  <>
                    <Pencil className="w-3 h-3 text-brand-600" />
                    <span className="text-brand-700">Editing Profile Details</span>
                  </>
                ) : (
                  'Profile Details'
                )}
              </h4>
              {!isEditing && (
                <button
                  type="button"
                  onClick={handleStartEdit}
                  disabled={tenantLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100/80 transition border border-brand-200/60 shadow-2xs"
                >
                  <Pencil className="w-3 h-3" />
                  Edit Details
                </button>
              )}
            </div>

            {!isEditing ? (
              /* View Mode - 4 Cards */
              <div className="grid grid-cols-1 gap-2.5">
                {/* Name */}
                <div className="px-3 py-2 bg-slate-50/70 border border-slate-200/70 rounded-xl">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                    Name
                  </span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {profileData.name}
                    </span>
                  </div>
                </div>

                {/* Contact Number */}
                <div className="px-3 py-2 bg-slate-50/70 border border-slate-200/70 rounded-xl">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                    Contact Number
                  </span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {profileData.phone}
                    </span>
                  </div>
                </div>

                {/* Emergency Contact Number */}
                {user?.role === 'tenant' && <div className="px-3 py-2 bg-slate-50/70 border border-slate-200/70 rounded-xl">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                    Emergency Contact
                  </span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <PhoneCall className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {profileData.emergencyPhone}
                    </span>
                  </div>
                </div>}

                {/* Email */}
                <div className="px-3 py-2 bg-slate-50/70 border border-slate-200/70 rounded-xl">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                    Email
                  </span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {profileData.email}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              /* Edit Mode - Interactive Form Fields */
              <form onSubmit={handleSaveEdit} className="space-y-2.5">
                <p className="text-xs text-slate-600">Email changes require verification and are not available yet.</p>
                {formErrors.general && <p role="alert" className="text-xs text-rose-700">{formErrors.general}</p>}
                <div className="grid grid-cols-1 gap-2.5">
                  {/* Name Input */}
                  <div
                    className={`px-3 py-1.5 bg-white border ${
                      formErrors.name
                        ? 'border-rose-400 ring-1 ring-rose-200'
                        : 'border-brand-300 ring-1 ring-brand-100'
                    } rounded-xl shadow-xs transition`}
                  >
                    <label
                      htmlFor="profile-edit-name"
                      className="text-[9px] font-bold text-brand-700 uppercase tracking-wider block"
                    >
                      Name *
                    </label>
                    <div className="mt-0.5 flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      <input
                        id="profile-edit-name"
                        type="text"
                        value={editForm.name}
                        onChange={(e) => {
                          setEditForm({ ...editForm, name: e.target.value });
                          if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
                        }}
                        placeholder="Full Name"
                        className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400 py-0.5"
                        autoFocus
                      />
                    </div>
                    {formErrors.name && (
                      <p className="text-[9px] text-rose-500 font-bold mt-0.5 leading-none">
                        {formErrors.name}
                      </p>
                    )}
                  </div>

                  {/* Contact Number Input */}
                  <div
                    className={`px-3 py-1.5 bg-white border ${
                      formErrors.phone
                        ? 'border-rose-400 ring-1 ring-rose-200'
                        : 'border-brand-300 ring-1 ring-brand-100'
                    } rounded-xl shadow-xs transition`}
                  >
                    <label
                      htmlFor="profile-edit-phone"
                      className="text-[9px] font-bold text-brand-700 uppercase tracking-wider block"
                    >
                      Contact Number *
                    </label>
                    <div className="mt-0.5 flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <input
                        id="profile-edit-phone"
                        type="tel"
                        value={editForm.phone}
                        onChange={(e) => {
                          setEditForm({ ...editForm, phone: e.target.value });
                          if (formErrors.phone) setFormErrors({ ...formErrors, phone: '' });
                        }}
                        placeholder="10-digit phone"
                        className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400 py-0.5"
                      />
                    </div>
                    {formErrors.phone && (
                      <p className="text-[9px] text-rose-500 font-bold mt-0.5 leading-none">
                        {formErrors.phone}
                      </p>
                    )}
                  </div>

                  {/* Emergency Contact Input */}
                  {tenantAvailable && <div
                    className={`px-3 py-1.5 bg-white border ${
                      formErrors.emergencyPhone
                        ? 'border-rose-400 ring-1 ring-rose-200'
                        : 'border-brand-300 ring-1 ring-brand-100'
                    } rounded-xl shadow-xs transition`}
                  >
                    <label
                      htmlFor="profile-edit-emergency"
                      className="text-[9px] font-bold text-brand-700 uppercase tracking-wider block"
                    >
                      Emergency Contact (optional)
                    </label>
                    <div className="mt-0.5 flex items-center gap-2">
                      <PhoneCall className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <input
                        id="profile-edit-emergency"
                        type="tel"
                        value={editForm.emergencyPhone}
                        onChange={(e) => {
                          setEditForm({ ...editForm, emergencyPhone: e.target.value });
                          if (formErrors.emergencyPhone)
                            setFormErrors({ ...formErrors, emergencyPhone: '' });
                        }}
                        placeholder="Emergency contact"
                        className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400 py-0.5"
                      />
                    </div>
                    {formErrors.emergencyPhone && (
                      <p className="text-[9px] text-rose-500 font-bold mt-0.5 leading-none">
                        {formErrors.emergencyPhone}
                      </p>
                    )}
                  </div>}

                  {/* Email Input */}
                  <div
                    className={`px-3 py-1.5 bg-white border ${
                      formErrors.email
                        ? 'border-rose-400 ring-1 ring-rose-200'
                        : 'border-brand-300 ring-1 ring-brand-100'
                    } rounded-xl shadow-xs transition`}
                  >
                    <label
                      htmlFor="profile-edit-email"
                      className="text-[9px] font-bold text-brand-700 uppercase tracking-wider block"
                    >
                      Email
                    </label>
                    <div className="mt-0.5 flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      <input
                        id="profile-edit-email"
                        type="email"
                        value={editForm.email}
                        readOnly
                        placeholder="Email address"
                        className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400 py-0.5"
                      />
                    </div>
                    {formErrors.email && (
                      <p className="text-[9px] text-rose-500 font-bold mt-0.5 leading-none">
                        {formErrors.email}
                      </p>
                    )}
                  </div>
                </div>

                {/* Edit Form Actions */}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={profileSaving}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-sm transition active:scale-[0.98]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {profileSaving ? 'Saving…' : 'Update Profile'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Account Actions Section: Short buttons */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Account Security &amp; Settings
            </h4>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Change Password (short button) */}
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:border-brand-300 bg-white hover:bg-brand-50/50 text-slate-800 transition group shadow-sm active:scale-[0.99]"
              >
                <div className="w-6 h-6 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100 group-hover:bg-brand-600 group-hover:text-white transition">
                  <KeyRound className="w-3 h-3" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-brand-700 transition">
                  Change Password
                </span>
              </button>

              {/* Delete Account (short button) */}
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:border-rose-300 bg-white hover:bg-rose-50/50 text-slate-800 transition group shadow-sm active:scale-[0.99]"
              >
                <div className="w-6 h-6 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 group-hover:bg-rose-600 group-hover:text-white transition">
                  <Trash2 className="w-3 h-3" />
                </div>
                <span className="text-xs font-bold text-rose-700 group-hover:text-rose-800 transition">
                  Delete Account
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Password Change Pop-up Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 text-slate-900 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900">Change Password</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPasswordModal(false);
                  setPasswordError('');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
              <p className="text-xs text-slate-600">Changing your password signs you out on all devices.</p>
              {passwordError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              {/* Current Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Current Password *
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPass ? 'text' : 'password'}
                    required
                    placeholder="Enter current password"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 pr-9 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass(!showCurrentPass)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showCurrentPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  New Password *
                </label>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    required
                    placeholder="Enter new password (min. 12 characters)"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 pr-9 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    required
                    placeholder="Re-enter new password"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 pr-9 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass(!showConfirmPass)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showConfirmPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setPasswordError('');
                  }}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="flex-1 py-2 rounded-xl text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 shadow-sm transition"
                >
                  {passwordSaving ? 'Updating…' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Delete Account Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 text-center text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-base font-extrabold text-slate-900">Delete Account</h3>
            <p className="mt-2 text-xs font-medium text-slate-600 leading-relaxed">
              Account deletion is not available yet. No request will be submitted.
            </p>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
