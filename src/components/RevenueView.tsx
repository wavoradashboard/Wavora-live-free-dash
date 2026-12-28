import { useState, type FormEvent } from 'react';
import { ArrowDownToLine, IndianRupee } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate, formatMonth } from '../lib/format';
import type {
  CurrencyCode,
  PayoutDetails,
  PayoutRequest,
  RoyaltyStatement,
  UserProfile,
} from '../types';
import { Modal, StatusBadge } from './ui';

export function RevenueDetailsModal({
  open,
  onClose,
  statements,
}: {
  open: boolean;
  onClose: () => void;
  statements: RoyaltyStatement[];
}) {
  const inrTotal = statements.filter((s) => s.currency === 'INR').reduce((sum, s) => sum + s.amount, 0);
  const usdTotal = statements.filter((s) => s.currency === 'USD').reduce((sum, s) => sum + s.amount, 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detailed Revenue Statements"
      subtitle="Monthly breakdown across INR (₹) and USD ($)."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4 sm:space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="yume-card rounded-2xl p-3.5 sm:p-4 min-w-0">
            <p className="text-[11px] sm:text-xs text-[#a198ac]">Total INR Earnings</p>
            <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-[#c4d1ca] font-tabular truncate">
              {formatCurrency(inrTotal, 'INR')}
            </p>
          </div>
          <div className="yume-card rounded-2xl p-3.5 sm:p-4 min-w-0">
            <p className="text-[11px] sm:text-xs text-[#a198ac]">Total USD Earnings</p>
            <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-[#cfa7b8] font-tabular truncate">
              {formatCurrency(usdTotal, 'USD')}
            </p>
          </div>
        </div>

        {statements.length === 0 ? (
          <p className="text-sm text-[#a198ac] text-center py-6">No royalty statements posted yet.</p>
        ) : (
          <>
            <div className="sm:hidden space-y-2.5">
              {statements.map((s) => (
                <div key={s.id} className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#e4dfe9] truncate">{s.releaseName}</span>
                    <span className="font-mono font-bold text-[#c4d1ca] font-tabular shrink-0">
                      {formatCurrency(s.amount, s.currency)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#a198ac]">{formatMonth(s.month)}</p>
                  {s.note && <p className="text-[11px] text-[#a198ac]/85">{s.note}</p>}
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[#a198ac]">
                    <th className="py-2.5 pr-3 font-medium">Month</th>
                    <th className="py-2.5 pr-3 font-medium">Release</th>
                    <th className="py-2.5 pr-3 font-medium">Note</th>
                    <th className="py-2.5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {statements.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 pr-3 text-[#a198ac] whitespace-nowrap">{formatMonth(s.month)}</td>
                      <td className="py-3 pr-3 font-semibold text-[#e4dfe9]">{s.releaseName}</td>
                      <td className="py-3 pr-3 text-[#a198ac]">{s.note || '—'}</td>
                      <td className="py-3 text-right font-mono font-bold text-[#c4d1ca] font-tabular whitespace-nowrap">
                        {formatCurrency(s.amount, s.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export function RevenueView({
  user,
  statements,
  payouts,
  impersonatingUserId,
  onChanged,
  onNotify,
}: {
  user: UserProfile;
  statements: RoyaltyStatement[];
  payouts: PayoutRequest[];
  impersonatingUserId: string | null;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [method, setMethod] = useState<'UPI' | 'Bank Transfer'>(user.payoutDetails.preferredMethod || 'UPI');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState<PayoutDetails>(user.payoutDetails);
  const [submitting, setSubmitting] = useState(false);

  const inrTotal = statements.filter((s) => s.currency === 'INR').reduce((sum, s) => sum + s.amount, 0);
  const usdTotal = statements.filter((s) => s.currency === 'USD').reduce((sum, s) => sum + s.amount, 0);

  const filteredStatements =
    currencyFilter === 'ALL'
      ? statements
      : statements.filter((s) => s.currency === currencyFilter);

  async function handleRequestPayout(e: FormEvent) {
    e.preventDefault();
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      onNotify('error', 'Enter a valid payout amount.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/payouts', {
        method: 'POST',
        body: JSON.stringify({
          asUserId: impersonatingUserId || undefined,
          method,
          currency,
          amount: numeric,
          details: { ...details, preferredMethod: method },
        }),
      });
      setAmount('');
      onNotify('success', 'Withdrawal request submitted for admin settlement.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to submit payout request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Totals */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#a198ac]">Total Earnings (INR)</p>
          <p className="mt-1.5 sm:mt-2 font-display text-xl sm:text-3xl font-extrabold text-[#c4d1ca] font-tabular truncate">
            {formatCurrency(inrTotal, 'INR')}
          </p>
        </div>
        <div className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#a198ac]">Total Earnings (USD)</p>
          <p className="mt-1.5 sm:mt-2 font-display text-xl sm:text-3xl font-extrabold text-[#cfa7b8] font-tabular truncate">
            {formatCurrency(usdTotal, 'USD')}
          </p>
        </div>
        <div className="col-span-2 md:col-span-1 yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#a198ac]">Payout Requests</p>
          <div className="mt-1.5 sm:mt-2 flex items-baseline justify-between md:block gap-2">
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#e4dfe9] font-tabular">
              {payouts.length}
            </p>
            <p className="md:mt-1 text-xs text-[#a198ac]">
              {payouts.filter((p) => p.status === 'Pending').length} pending review
            </p>
          </div>
        </div>
      </div>

      {/* Statements + Withdrawal form */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        <section className="xl:col-span-7 yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">Monthly Royalty Statements</h2>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#14121b]/70 border border-white/10">
              {(['ALL', 'INR', 'USD'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrencyFilter(code)}
                  className={`min-h-[42px] sm:min-h-[36px] px-3.5 sm:px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    currencyFilter === code
                      ? 'bg-[#cfa7b8] text-[#16141d]'
                      : 'text-[#a198ac] hover:text-[#e4dfe9]'
                  }`}
                >
                  {code === 'ALL' ? 'All' : code}
                </button>
              ))}
            </div>
          </div>

          {filteredStatements.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#a198ac]">
              <IndianRupee className="w-6 h-6 mx-auto mb-2 text-[#cfa7b8]/70" />
              No statements available for this filter.
            </div>
          ) : (
            <>
              <div className="sm:hidden space-y-2.5">
                {filteredStatements.map((s) => (
                  <div key={s.id} className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#e4dfe9] truncate">{s.releaseName}</span>
                      <span className="font-mono font-bold text-[#c4d1ca] font-tabular shrink-0">
                        {formatCurrency(s.amount, s.currency)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#a198ac]">{formatMonth(s.month)}</p>
                    {s.note && <p className="text-[11px] text-[#a198ac]/85">{s.note}</p>}
                  </div>
                ))}
              </div>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#a198ac]">
                      <th className="py-2.5 pr-3 font-medium">Month</th>
                      <th className="py-2.5 pr-3 font-medium">Release</th>
                      <th className="py-2.5 pr-3 font-medium">Details</th>
                      <th className="py-2.5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {filteredStatements.map((s) => (
                      <tr key={s.id} className="hover:bg-white/4">
                        <td className="py-3 pr-3 text-[#a198ac] whitespace-nowrap">{formatMonth(s.month)}</td>
                        <td className="py-3 pr-3 font-semibold text-[#e4dfe9]">{s.releaseName}</td>
                        <td className="py-3 pr-3 text-[#a198ac]">{s.note || '—'}</td>
                        <td className="py-3 text-right font-mono font-bold text-[#c4d1ca] font-tabular whitespace-nowrap">
                          {formatCurrency(s.amount, s.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* Payout request form */}
        <section className="xl:col-span-5 yume-panel rounded-[24px] sm:rounded-[30px] p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ArrowDownToLine className="w-5 h-5 text-[#cfa7b8]" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">Request Payout</h2>
          </div>

          <form onSubmit={handleRequestPayout} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#14121b]/70 border border-white/10">
                {(['UPI', 'Bank Transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`flex-1 min-h-[40px] sm:min-h-0 py-1.5 rounded-lg text-xs sm:text-[11px] font-bold cursor-pointer ${
                      method === m ? 'bg-[#cfa7b8] text-[#16141d]' : 'text-[#a198ac]'
                    }`}
                  >
                    {m === 'Bank Transfer' ? 'Bank' : 'UPI'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#14121b]/70 border border-white/10">
                {(['INR', 'USD'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCurrency(c)}
                    className={`flex-1 min-h-[40px] sm:min-h-0 py-1.5 rounded-lg text-xs sm:text-[11px] font-bold cursor-pointer ${
                      currency === c ? 'bg-[#c4d1ca] text-[#16141d]' : 'text-[#a198ac]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Withdrawal Amount ({currency}) *</span>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={currency === 'INR' ? '2500' : '50'}
                className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm font-mono font-tabular"
              />
            </label>

            {method === 'UPI' ? (
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">UPI ID *</span>
                <input
                  type="text"
                  required
                  value={details.upiId}
                  onChange={(e) => setDetails((d) => ({ ...d, upiId: e.target.value }))}
                  placeholder="artist@okaxis"
                  className="mt-1.5 w-full yume-input rounded-xl px-4 py-2.5 text-sm"
                />
              </label>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Bank Name *</span>
                  <input
                    type="text"
                    required
                    value={details.bankName}
                    onChange={(e) => setDetails((d) => ({ ...d, bankName: e.target.value }))}
                    className="mt-1 w-full yume-input rounded-xl px-3.5 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Holder Name *</span>
                  <input
                    type="text"
                    required
                    value={details.accountHolderName}
                    onChange={(e) => setDetails((d) => ({ ...d, accountHolderName: e.target.value }))}
                    className="mt-1 w-full yume-input rounded-xl px-3.5 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">Account No. *</span>
                  <input
                    type="text"
                    required
                    value={details.accountNumber}
                    onChange={(e) => setDetails((d) => ({ ...d, accountNumber: e.target.value }))}
                    className="mt-1 w-full yume-input rounded-xl px-3.5 py-2 text-sm font-mono font-tabular"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#a198ac]">IFSC *</span>
                  <input
                    type="text"
                    required
                    value={details.ifscCode}
                    onChange={(e) => setDetails((d) => ({ ...d, ifscCode: e.target.value.toUpperCase() }))}
                    className="mt-1 w-full yume-input rounded-xl px-3.5 py-2 text-sm font-mono uppercase"
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full yume-cta rounded-full min-h-[48px] py-3 text-sm font-bold disabled:opacity-65 cursor-pointer"
            >
              {submitting ? 'Submitting Request...' : 'Submit Withdrawal Request'}
            </button>
          </form>
        </section>
      </div>

      {/* Payout History */}
      <section className="yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#e4dfe9]">Payout Request History</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-[#a198ac]">No payout requests submitted yet.</p>
        ) : (
          <>
            <div className="sm:hidden space-y-2.5">
              {payouts.map((p) => (
                <div key={p.id} className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sm text-[#c4d1ca] font-tabular">
                      {formatCurrency(p.amount, p.currency)}
                    </span>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#a198ac]">
                    <span>{p.method}</span>
                    <span className="font-tabular">{formatDate(p.createdAt)}</span>
                  </div>
                  {p.transactionId && (
                    <p className="text-[11px] font-mono text-[#a198ac] break-all">UTR: {p.transactionId}</p>
                  )}
                  {p.adminRemark && <p className="text-[11px] text-[#e4dfe9]/90">{p.adminRemark}</p>}
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[#a198ac]">
                    <th className="py-2.5 pr-3 font-medium">Date</th>
                    <th className="py-2.5 pr-3 font-medium">Method</th>
                    <th className="py-2.5 pr-3 font-medium">Amount</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 pr-3 font-medium">Transaction ID</th>
                    <th className="py-2.5 font-medium">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-3 text-[#a198ac] font-tabular whitespace-nowrap">{formatDate(p.createdAt)}</td>
                      <td className="py-3 pr-3 text-[#e4dfe9]">{p.method}</td>
                      <td className="py-3 pr-3 font-mono font-bold text-[#c4d1ca] font-tabular">
                        {formatCurrency(p.amount, p.currency)}
                      </td>
                      <td className="py-3 pr-3"><StatusBadge status={p.status} /></td>
                      <td className="py-3 pr-3 font-mono text-[#a198ac]">{p.transactionId || '—'}</td>
                      <td className="py-3 text-[#a198ac]">{p.adminRemark || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
