import { useState } from 'react';
import { Copy, ExternalLink, LogIn, Search, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate, getPlanConfig } from '../lib/format';
import type { DashboardSnapshot, PlanTier, UserProfile } from '../types';
import { EmptyState, StatusBadge } from './ui';

type MemberFilter = 'all' | 'pending' | 'approved' | 'pro' | 'free';

export function MemberPoolView({
  snapshot,
  onImpersonate,
  onRefresh,
  onNotify,
}: {
  snapshot: DashboardSnapshot;
  onImpersonate: (user: UserProfile) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MemberFilter>('all');

  const counts = {
    all: snapshot.users.length,
    pending: snapshot.users.filter((u) => u.status === 'pending').length,
    approved: snapshot.users.filter((u) => u.status === 'approved').length,
    pro: snapshot.users.filter((u) => u.role !== 'admin' && u.plan === 'Pro').length,
    free: snapshot.users.filter((u) => u.role !== 'admin' && u.plan !== 'Pro').length,
  };

  const members = snapshot.users.filter((u) => {
    if (filter === 'pending' && u.status !== 'pending') return false;
    if (filter === 'approved' && u.status !== 'approved') return false;
    if (filter === 'pro' && (u.role === 'admin' || u.plan !== 'Pro')) return false;
    if (filter === 'free' && (u.role === 'admin' || u.plan === 'Pro')) return false;

    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      u.stageName.toLowerCase().includes(q) ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  async function setStatus(u: UserProfile, status: UserProfile['status']) {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify('success', `${u.stageName} updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function setPlan(u: UserProfile, plan: PlanTier) {
    if ((u.plan || 'Free') === plan) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ plan }),
      });
      const cfg = getPlanConfig(plan);
      onNotify(
        'success',
        `${u.stageName} switched to ${cfg.label} (${cfg.releaseDays}-day · ${cfg.royaltyPercent}% royalty).`,
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Plan update failed.');
    }
  }

  const filterOptions: Array<{ id: MemberFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'pro', label: 'Pro Plan', count: counts.pro },
    { id: 'free', label: 'Free Plan', count: counts.free },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">Member Pool</h1>
          <p className="text-xs sm:text-sm text-[#a198ac] mt-0.5">
            Searchable directory of all Free &amp; Pro accounts, plans, durations, and approvals.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Free & Pro users..."
            className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
      </div>

      {/* Filter Bar — horizontal thumb-friendly scroller on phone */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {filterOptions.map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[42px] sm:min-h-[36px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#cfa7b8] text-[#16141d]'
                  : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9]'
              }`}
            >
              <span>{opt.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold font-tabular ${
                  active ? 'bg-[#16141d]/20 text-[#16141d]' : 'bg-white/10 text-[#c4d1ca]'
                }`}
              >
                {opt.count}
              </span>
            </button>
          );
        })}
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No matching members"
          description="Try clearing the search query or switching the status/plan filter."
          action={
            (query || filter !== 'all') ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
                className="yume-cta rounded-full px-5 min-h-[44px] py-2 text-xs font-bold cursor-pointer"
              >
                Show All Members
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Phone-Optimized Member Cards */}
          <div className="md:hidden space-y-3">
            {members.map((u) => {
              const planCfg = getPlanConfig(u.plan);
              const initial = (u.stageName || u.name || u.email || 'A').trim().charAt(0).toUpperCase();
              const isPro = planCfg.tier === 'Pro';
              return (
                <article key={u.id} className="yume-panel rounded-[24px] p-4 space-y-3.5">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-sm shrink-0 border ${
                          u.role === 'admin'
                            ? 'bg-white/12 border-white/20 text-[#e4dfe9]'
                            : isPro
                              ? 'bg-[#c4d1ca]/20 border-[#c4d1ca]/40 text-[#c4d1ca]'
                              : 'bg-[#cfa7b8]/20 border-[#cfa7b8]/40 text-[#cfa7b8]'
                        }`}
                        aria-hidden="true"
                      >
                        {initial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-base font-bold text-[#e4dfe9] truncate leading-tight">
                          {u.stageName}
                        </p>
                        <p className="text-xs text-[#a198ac] truncate mt-0.5">{u.name}</p>
                        <p className="text-xs text-[#a198ac]/80 truncate mt-0.5">{u.email}</p>
                      </div>
                    </div>
                    <StatusBadge status={u.status} />
                  </div>

                  {/* Clean Hairline Metadata Strip */}
                  <div className="grid grid-cols-2 gap-3 py-2.5 border-y border-white/10 text-xs">
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">Registered</p>
                      <p className="text-[#e4dfe9] font-tabular font-medium mt-0.5 truncate">
                        {formatDate(u.createdAt)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">
                        {u.role === 'admin'
                          ? 'Administrator'
                          : `${planCfg.label} · ${planCfg.releaseDays}d · ${planCfg.royaltyPercent}%`}
                      </p>
                      <p className="text-[#e4dfe9] font-tabular font-medium mt-0.5 truncate">
                        {u.role === 'admin' ? 'Studio Admin' : `${u.planStartDate} → ${u.planEndDate}`}
                      </p>
                    </div>
                  </div>

                  {/* Dedicated Thumb-Zone Controls */}
                  {(u.status === 'pending' || u.role !== 'admin') && (
                    <div className="space-y-2.5">
                      {u.role !== 'admin' && (
                        <div className="space-y-1">
                          <span className="text-[10px] uppercase tracking-wider text-[#a198ac]">
                            Artist Plan Tier
                          </span>
                          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#14121b]/75 border border-white/10">
                            {(['Free', 'Pro'] as PlanTier[]).map((tier) => {
                              const cfg = getPlanConfig(tier);
                              const active = planCfg.tier === tier;
                              return (
                                <button
                                  key={tier}
                                  type="button"
                                  onClick={() => void setPlan(u, tier)}
                                  className={`min-h-[44px] rounded-xl px-2.5 py-1.5 text-center transition-colors cursor-pointer ${
                                    active
                                      ? tier === 'Pro'
                                        ? 'bg-[#c4d1ca] text-[#16141d]'
                                        : 'bg-[#cfa7b8] text-[#16141d]'
                                      : 'text-[#a198ac] hover:text-[#e4dfe9]'
                                  }`}
                                >
                                  <span className="block text-xs font-bold leading-tight">{cfg.label}</span>
                                  <span
                                    className={`block text-[10px] leading-tight mt-0.5 ${
                                      active ? 'text-[#16141d]/80' : 'text-[#a198ac]/75'
                                    }`}
                                  >
                                    {cfg.releaseDays}d · {cfg.royaltyPercent}% royalty
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {u.status === 'pending' && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setStatus(u, 'approved')}
                            className="min-h-[44px] rounded-full px-3 py-2 text-xs font-bold bg-[#c4d1ca] text-[#16141d] cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatus(u, 'rejected')}
                            className="min-h-[44px] rounded-full px-3 py-2 text-xs font-bold bg-[#d49a9e]/25 border border-[#d49a9e]/35 text-[#dfb0b3] cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}

                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => onImpersonate(u)}
                          className="w-full min-h-[44px] rounded-full px-4 py-2 text-xs font-bold bg-[#cfa7b8] text-[#16141d] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <LogIn className="w-4 h-4" />
                          <span>Impersonate Studio</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Desktop Member Table */}
          <div className="hidden md:block yume-panel rounded-[28px] p-4 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead>
                <tr className="border-b border-white/10 text-[#a198ac]">
                  <th className="py-3 pr-3 font-medium">Artist</th>
                  <th className="py-3 pr-3 font-medium">Email</th>
                  <th className="py-3 pr-3 font-medium">Plan</th>
                  <th className="py-3 pr-3 font-medium">Status</th>
                  <th className="py-3 pr-3 font-medium">Registered</th>
                  <th className="py-3 pr-3 font-medium">Plan Duration</th>
                  <th className="py-3 font-medium text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {members.map((u) => {
                  const planCfg = getPlanConfig(u.plan);
                  return (
                    <tr key={u.id} className="hover:bg-white/4">
                      <td className="py-3.5 pr-3">
                        <p className="font-bold text-[#e4dfe9]">{u.stageName}</p>
                        <p className="text-[11px] text-[#a198ac]">{u.name}</p>
                      </td>
                      <td className="py-3.5 pr-3 text-[#a198ac]">{u.email}</td>
                      <td className="py-3.5 pr-3">
                        {u.role === 'admin' ? (
                          <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-white/10 text-[#a198ac]">
                            Admin
                          </span>
                        ) : (
                          <div className="inline-flex items-center rounded-full bg-[#14121b]/75 border border-white/10 p-0.5">
                            {(['Free', 'Pro'] as PlanTier[]).map((tier) => (
                              <button
                                key={tier}
                                type="button"
                                onClick={() => void setPlan(u, tier)}
                                title={tier === 'Pro' ? '7-day release · 90% royalty' : '10-day release · 70% royalty'}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                                  planCfg.tier === tier
                                    ? tier === 'Pro'
                                      ? 'bg-[#c4d1ca] text-[#16141d]'
                                      : 'bg-white/16 text-[#e4dfe9]'
                                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                                }`}
                              >
                                {tier}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 pr-3"><StatusBadge status={u.status} /></td>
                      <td className="py-3.5 pr-3 text-[#a198ac] font-tabular">{formatDate(u.createdAt)}</td>
                      <td className="py-3.5 pr-3 text-[#e4dfe9] font-tabular">
                        <span className="block">{u.planStartDate} → {u.planEndDate}</span>
                        <span className="text-[10px] text-[#a198ac]">
                          {planCfg.releaseDays}d release · {planCfg.royaltyPercent}% royalty
                        </span>
                      </td>
                      <td className="py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        {u.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setStatus(u, 'approved')}
                              className="min-h-[34px] rounded-full px-3 py-1.5 text-[11px] font-bold bg-[#c4d1ca] text-[#16141d] cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatus(u, 'rejected')}
                              className="min-h-[34px] rounded-full px-3 py-1.5 text-[11px] font-bold bg-[#d49a9e]/25 text-[#dfb0b3] cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => onImpersonate(u)}
                            className="min-h-[34px] rounded-full px-3 py-1.5 text-[11px] font-bold bg-[#cfa7b8] text-[#16141d] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <LogIn className="w-3 h-3" />
                            <span>Impersonate</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function ArtistDBView({
  snapshot,
  onImpersonate,
  onNotify,
}: {
  snapshot: DashboardSnapshot;
  onImpersonate: (user: UserProfile) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const list = snapshot.artists.filter((a) =>
    a.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  async function copyField(value: string, label: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      onNotify('success', `Copied ${label}.`);
    } catch {
      onNotify('error', 'Clipboard unavailable.');
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">Artist DB</h1>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search artists..."
            className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
      </div>
      {list.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No artist profiles found"
          description="Try adjusting your search or wait for artists to create profiles."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((a) => {
            const owner = snapshot.users.find((u) => u.id === a.userId);
            const copyRows = [
              { label: 'Spotify', value: a.spotifyUrl, isLink: true },
              { label: 'Apple Music', value: a.appleMusicUrl, isLink: true },
              { label: 'Instagram', value: a.instagramUrl, isLink: true },
              { label: 'Default C-Line', value: a.defaultCLine, isLink: false },
              { label: 'Default P-Line', value: a.defaultPLine, isLink: false },
            ];
            const allText = [
              `Artist: ${a.name}`,
              `Owner Email: ${owner?.email || '—'}`,
              `Spotify: ${a.spotifyUrl || '—'}`,
              `Apple Music: ${a.appleMusicUrl || '—'}`,
              `Instagram: ${a.instagramUrl || '—'}`,
              `Default C-Line: ${a.defaultCLine || '—'}`,
              `Default P-Line: ${a.defaultPLine || '—'}`,
            ].join('\n');

            return (
              <div key={a.id} className="yume-panel rounded-[24px] sm:rounded-[26px] p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold text-[#e4dfe9] truncate">{a.name}</p>
                    <p className="text-xs text-[#a198ac] truncate">{owner?.email || '—'}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyField(allText, `${a.name} details`)}
                      className="min-h-[42px] sm:min-h-[34px] rounded-full px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/16 text-[#e4dfe9] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>All</span>
                    </button>
                    {owner && owner.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => onImpersonate(owner)}
                        className="min-h-[42px] sm:min-h-[34px] rounded-full px-3.5 py-1.5 text-[11px] font-bold bg-[#cfa7b8] text-[#16141d] cursor-pointer"
                      >
                        Access
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {copyRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#14121b]/55 border border-white/8 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider text-[#a198ac]">{row.label}</p>
                        <p className="text-xs text-[#e4dfe9] truncate">{row.value || 'Not added'}</p>
                      </div>
                      {row.value && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {row.isLink && (
                            <a
                              href={row.value}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${row.label}`}
                              className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl sm:rounded-lg bg-white/8 hover:bg-white/16 text-[#c4d1ca]"
                            >
                              <ExternalLink className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => copyField(row.value, `${a.name} ${row.label}`)}
                            aria-label={`Copy ${row.label}`}
                            className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl sm:rounded-lg bg-white/8 hover:bg-white/16 text-[#e4dfe9] cursor-pointer"
                          >
                            <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LabelDBView({
  snapshot,
  onRefresh,
  onNotify,
}: {
  snapshot: DashboardSnapshot;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const list = snapshot.labels.filter((l) =>
    l.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  async function remove(id: string) {
    try {
      await apiRequest(`/api/labels/${id}`, { method: 'DELETE' });
      onNotify('success', 'Label deleted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete label.');
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">Label DB</h1>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search labels..."
            className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
        {list.map((l) => (
          <div key={l.id} className="yume-card rounded-[24px] p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-[#e4dfe9] truncate">{l.name}</p>
              <p className="text-xs text-[#a198ac] truncate">
                {l.isGlobal ? 'Global Imprint' : l.ownerName} · {formatDate(l.createdAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => remove(l.id)}
              aria-label={`Delete ${l.name}`}
              className="w-11 h-11 sm:w-8 sm:h-8 shrink-0 rounded-full bg-white/8 hover:bg-[#d49a9e]/20 flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] cursor-pointer"
            >
              <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
