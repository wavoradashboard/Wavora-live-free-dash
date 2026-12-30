import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Disc3, ExternalLink, Image as ImageIcon, Pencil, Search, Share2, Sparkles } from 'lucide-react';
import { OFFICIAL_SMARTLINK_URL, formatDate, getPlanConfig } from '../lib/format';
import type { ReleaseRecord, ReleaseStatus, UserProfile } from '../types';
import { ReleaseSuccessView } from './ReleaseSuccessView';
import { CoverArt, EmptyState, StatusBadge } from './ui';

const STATUS_FILTERS: Array<'All' | ReleaseStatus> = [
  'All',
  'Submitted',
  'Processing',
  'Approved',
  'Live',
  'Rejected',
];

export function CatalogueView({
  user,
  releases,
  onOpenPoster,
  onEditRejected,
  onGoNewRelease,
  onNotify,
}: {
  user: UserProfile;
  releases: ReleaseRecord[];
  onOpenPoster: (release: ReleaseRecord) => void;
  onEditRejected: (release: ReleaseRecord) => void;
  onGoNewRelease: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ReleaseStatus>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deliveryRelease, setDeliveryRelease] = useState<ReleaseRecord | null>(null);
  const planConfig = getPlanConfig(user.plan);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return releases.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.releaseName.toLowerCase().includes(q) ||
        r.mainArtist.toLowerCase().includes(q) ||
        r.labelName.toLowerCase().includes(q) ||
        r.upc.toLowerCase().includes(q) ||
        r.tracks.some((t) => t.trackName.toLowerCase().includes(q) || t.isrc.toLowerCase().includes(q))
      );
    });
  }, [releases, query, statusFilter]);

  const activeDeliveryRelease = useMemo(() => {
    if (!deliveryRelease) return null;
    return releases.find((r) => r.id === deliveryRelease.id) ?? deliveryRelease;
  }, [deliveryRelease, releases]);

  if (activeDeliveryRelease) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setDeliveryRelease(null)}
          className="rounded-full px-4 py-2 text-xs font-semibold bg-white/8 hover:bg-white/15 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Music Catalogue</span>
        </button>
        <ReleaseSuccessView
          release={activeDeliveryRelease}
          user={user}
          onSubmitAnother={() => {
            setDeliveryRelease(null);
            onGoNewRelease();
          }}
          onViewCatalogue={() => setDeliveryRelease(null)}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Toolbar */}
      <div className="yume-card rounded-[22px] sm:rounded-[26px] p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search releases, artists, labels, ISRC..."
            className="w-full yume-input rounded-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
            {STATUS_FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  statusFilter === status
                    ? 'bg-[#cfa7b8] text-[#16141d]'
                    : 'bg-white/8 text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
          <a
            href={OFFICIAL_SMARTLINK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-[#c4d1ca]/12 hover:bg-[#c4d1ca]/20 border border-[#c4d1ca]/30 text-[#c4d1ca] inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Smartlink Maker</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Disc3 className="w-6 h-6" />}
          title={releases.length === 0 ? 'Your catalogue is empty' : 'No matching releases'}
          description={
            releases.length === 0
              ? `Submit your first single, EP, or album to start distributing on the ${planConfig.label}.`
              : 'Try adjusting your search keywords or clearing the status filter.'
          }
          action={
            releases.length === 0 ? (
              <button
                type="button"
                onClick={onGoNewRelease}
                className="yume-cta rounded-full px-5 min-h-[44px] py-2.5 text-xs font-bold cursor-pointer"
              >
                Distribute New Track
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((rel) => {
            const expanded = expandedId === rel.id;
            return (
              <article key={rel.id} className="yume-panel rounded-[24px] sm:rounded-[28px] overflow-hidden">
                <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                    <CoverArt
                      src={rel.coverArtUrl}
                      thumbnailUrl={rel.thumbnailUrl}
                      fallbackUrl={rel.thumbnailFallbackUrl}
                      alt={rel.releaseName}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl"
                    />
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base sm:text-lg font-bold text-[#e4dfe9] truncate">
                          {rel.releaseName}
                        </h3>
                        <StatusBadge status={rel.status} resubmitted={rel.resubmitted} />
                      </div>
                      <p className="text-sm text-[#cfa7b8] truncate">
                        {rel.mainArtist}
                        {rel.featuredArtists ? ` feat. ${rel.featuredArtists}` : ''}
                      </p>
                      <p className="text-xs text-[#a198ac] font-tabular">
                        {rel.releaseType} · {rel.tracks.length} track{rel.tracks.length === 1 ? '' : 's'} · {rel.labelName} · {formatDate(rel.releaseDate)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    {rel.status === 'Rejected' && (
                      <button
                        type="button"
                        onClick={() => onEditRejected(rel)}
                        className="col-span-2 sm:col-span-1 rounded-full px-4 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-bold bg-[#d49a9e] hover:brightness-105 text-[#16141d] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit &amp; Resubmit</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeliveryRelease(rel)}
                      className="yume-cta rounded-full px-4 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Delivery View</span>
                    </button>
                    <a
                      href={OFFICIAL_SMARTLINK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full px-3.5 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-semibold bg-[#c4d1ca]/12 hover:bg-[#c4d1ca]/20 border border-[#c4d1ca]/30 text-[#c4d1ca] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Smartlink</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenPoster(rel)}
                      className="rounded-full px-3.5 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 border border-white/12 text-[#e4dfe9] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Poster</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : rel.id)}
                      className="rounded-full px-3.5 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-semibold bg-white/8 hover:bg-white/14 border border-white/12 text-[#e4dfe9] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Details</span>
                      {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {rel.status === 'Rejected' && (
                  <div className="mx-4 sm:mx-6 mb-4 rounded-2xl bg-[#d49a9e]/12 border border-[#d49a9e]/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[#dfb0b3]">Track Rejected — Action Needed</p>
                      <p className="text-[#e4dfe9]/90 leading-relaxed break-words">
                        {rel.reviewerFeedback
                          ? rel.reviewerFeedback
                          : 'Please review your release details, cover art, or audio master and resubmit.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditRejected(rel)}
                      className="shrink-0 rounded-full px-4 min-h-[38px] py-1.5 text-xs font-bold bg-[#dfb0b3] hover:brightness-105 text-[#16141d] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Fix &amp; Resubmit</span>
                    </button>
                  </div>
                )}

                {expanded && (
                  <div className="px-4 sm:px-6 pb-5 sm:pb-6 pt-4 border-t border-white/10 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 text-xs">
                      <div>
                        <p className="text-[#a198ac]">Genre</p>
                        <p className="mt-0.5 font-semibold text-[#e4dfe9]">
                          {rel.primaryGenre}{rel.subGenre ? ` / ${rel.subGenre}` : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#a198ac]">Language / Type</p>
                        <p className="mt-0.5 font-semibold text-[#e4dfe9]">
                          {rel.language} · {rel.contentType}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#a198ac]">UPC</p>
                        <p className="mt-0.5 font-mono text-[#c4d1ca] font-tabular break-all">
                          {rel.upc || 'Pending assignment'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#a198ac]">Content ID</p>
                        <p className="mt-0.5 font-semibold text-[#e4dfe9]">
                          {rel.contentId ? 'Enabled' : 'Disabled'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-[#14121b]/55 border border-white/10 px-3.5 py-2.5">
                        <span className="text-[#cfa7b8] font-semibold">C-Line:</span>{' '}
                        <span className="text-[#e4dfe9]">{rel.cLine}</span>
                      </div>
                      <div className="rounded-xl bg-[#14121b]/55 border border-white/10 px-3.5 py-2.5">
                        <span className="text-[#c4d1ca] font-semibold">P-Line:</span>{' '}
                        <span className="text-[#e4dfe9]">{rel.pLine}</span>
                      </div>
                    </div>

                    {rel.reviewerFeedback && (
                      <div className="rounded-2xl bg-[#4b3f5e]/24 border border-[#b1a2c9]/30 px-4 py-3 text-xs">
                        <p className="font-semibold text-[#cfa7b8]">Reviewer Feedback</p>
                        <p className="mt-1 text-[#e4dfe9] leading-relaxed">{rel.reviewerFeedback}</p>
                      </div>
                    )}

                    {/* Mobile Stacked Track Cards */}
                    <div className="sm:hidden space-y-2.5">
                      {rel.tracks.map((t, i) => (
                        <div key={t.id} className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#e4dfe9]">
                              <span className="text-[#a198ac] font-tabular mr-1.5">{i + 1}.</span>
                              {t.trackName}
                              {t.featuredArtists && (
                                <span className="font-normal text-[#a198ac]"> (feat. {t.featuredArtists})</span>
                              )}
                            </p>
                            <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-white/8 text-[#e4dfe9] shrink-0">
                              {t.explicit ? 'Explicit' : 'Clean'}
                            </span>
                          </div>
                          <p className="font-mono text-[#c4d1ca] font-tabular text-[11px]">
                            ISRC: {t.isrc || <span className="font-sans text-[#a198ac]">Pending Admin ISRC</span>}
                            {t.crbtCut ? <span className="text-[#cfa7b8]"> · CRBT: {t.crbtCut}</span> : null}
                          </p>
                          <p className="text-[11px] text-[#a198ac]">
                            {[t.producer && `Prod. ${t.producer}`, t.lyricist && `Lyrics ${t.lyricist}`]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Track Table */}
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-[#a198ac]">
                            <th className="py-2 pr-3 font-medium">#</th>
                            <th className="py-2 pr-3 font-medium">Track</th>
                            <th className="py-2 pr-3 font-medium">ISRC</th>
                            <th className="py-2 pr-3 font-medium">CRBT Cut</th>
                            <th className="py-2 pr-3 font-medium">Credits</th>
                            <th className="py-2 font-medium text-right">Explicit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6">
                          {rel.tracks.map((t, i) => (
                            <tr key={t.id}>
                              <td className="py-2.5 pr-3 text-[#a198ac] font-tabular">{i + 1}</td>
                              <td className="py-2.5 pr-3 font-semibold text-[#e4dfe9]">
                                {t.trackName}
                                {t.featuredArtists && (
                                  <span className="font-normal text-[#a198ac]"> (feat. {t.featuredArtists})</span>
                                )}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[#c4d1ca] font-tabular">
                                {t.isrc || <span className="font-sans text-[#a198ac]">Pending Admin ISRC</span>}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[#cfa7b8] font-tabular">
                                {t.crbtCut || '—'}
                              </td>
                              <td className="py-2.5 pr-3 text-[#a198ac]">
                                {[t.producer && `Prod. ${t.producer}`, t.lyricist && `Lyrics ${t.lyricist}`]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </td>
                              <td className="py-2.5 text-right text-[#e4dfe9]">{t.explicit ? 'Yes' : 'No'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
