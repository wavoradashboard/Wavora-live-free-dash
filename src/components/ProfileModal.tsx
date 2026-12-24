import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { PayoutDetails, UserProfile } from '../types';
import { Modal } from './ui';

export function ProfileModal({
  open,
  onClose,
  user,
  impersonatingUserId,
  onUpdated,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  impersonatingUserId: string | null;
  onUpdated: (user: UserProfile) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [name, setName] = useState(user.name);
  const [stageName, setStageName] = useState(user.stageName);
  const [payout, setPayout] = useState<PayoutDetails>(user.payoutDetails);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(user.name);
      setStageName(user.stageName);
      setPayout(user.payoutDetails);
    }
  }, [open, user]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          name,
          stageName,
          payoutDetails: payout,
        }),
      });
      onUpdated(res.user);
      onNotify('success', 'Profile and payout details saved.');
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Account Profile & Payout Setup"
      subtitle="Free plan membership details and default withdrawal destination."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSave} className="space-y-6">
        {/* Plan overview */}
        <div className="yume-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-[11px] font-medium text-[#a198ac]">Active Plan</p>
              <p className="mt-1 inline-flex items-center rounded-full bg-[#cfa7b8] text-[#16141d] px-2.5 py-0.5 text-xs font-bold">
                Free Plan · ₹0 / Forever
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#a198ac]">Plan Start</p>
              <p className="mt-1 text-sm font-semibold text-[#e4dfe9] font-tabular">
                {formatDate(user.planStartDate)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#a198ac]">Plan End</p>
              <p className="mt-1 text-sm font-semibold text-[#e4dfe9] font-tabular">
                {formatDate(user.planEndDate)}
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-white/8 text-[11px] text-[#a198ac] flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[#c4d1ca] font-medium">70% royalties to artist</span>
            <span>·</span>
            <span>10-day release time</span>
            <span>·</span>
            <span>No hidden setup fees</span>
            <span>·</span>
            <span>Spotify, Apple Music, YouTube & Amazon Music</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Full Legal Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Stage / Artist Name</span>
            <input
              type="text"
              required
              value={stageName}
              onChange={(e) => setStageName(e.target.value)}
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>
        </div>

        <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-3 text-xs text-[#a198ac] flex flex-wrap items-center justify-between gap-2">
          <span>Email: <strong className="text-[#e4dfe9]">{user.email}</strong></span>
          <span>Account Role: <strong className="text-[#cfa7b8] capitalize">{user.role}</strong></span>
        </div>

        {/* Payout section */}
        <div className="pt-4 border-t border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-[#e4dfe9]">Saved Payout Details</h3>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#14121b]/70 border border-white/10">
              {(['UPI', 'Bank Transfer'] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPayout((p) => ({ ...p, preferredMethod: method }))}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    payout.preferredMethod === method
                      ? 'bg-[#cfa7b8] text-[#16141d]'
                      : 'text-[#a198ac] hover:text-[#e4dfe9]'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">UPI ID</span>
            <input
              type="text"
              value={payout.upiId}
              onChange={(e) => setPayout((p) => ({ ...p, upiId: e.target.value }))}
              placeholder="name@okaxis"
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Bank Name</span>
              <input
                type="text"
                value={payout.bankName}
                onChange={(e) => setPayout((p) => ({ ...p, bankName: e.target.value }))}
                placeholder="HDFC Bank"
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Account Holder Name</span>
              <input
                type="text"
                value={payout.accountHolderName}
                onChange={(e) => setPayout((p) => ({ ...p, accountHolderName: e.target.value }))}
                placeholder="Full account holder name"
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Account Number</span>
              <input
                type="text"
                value={payout.accountNumber}
                onChange={(e) => setPayout((p) => ({ ...p, accountNumber: e.target.value }))}
                placeholder="000000000000"
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm font-mono font-tabular"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">IFSC Code</span>
              <input
                type="text"
                value={payout.ifscCode}
                onChange={(e) => setPayout((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))}
                placeholder="HDFC0001204"
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-5 py-2.5 text-xs font-semibold text-[#a198ac] hover:text-[#e4dfe9] bg-white/8 hover:bg-white/12 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="yume-cta rounded-full px-6 py-2.5 text-xs font-bold disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
