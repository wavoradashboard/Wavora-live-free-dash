import { ArrowRight, Bell, Disc3, ExternalLink, Pencil, ShieldCheck, Timer, TrendingUp, UploadCloud } from 'lucide-react';
import {
  OFFICIAL_SMARTLINK_URL,
  formatCurrency,
  formatDate,
  formatMonth,
  getPlanConfig,
  severityClasses,
} from '../lib/format';
import type {
  ArtistViewId,
  BroadcastMessage,
  ReleaseRecord,
  RoyaltyStatement,
  UserProfile,
} from '../types';
import { CoverArt, StatusBadge } from './ui';

export function HomeView({
  user,
  releases,
  statements,
  broadcasts,
  onNavigate,
  onOpenRevenueModal,
  onOpenPoster,
  onEditRejected,
}: {
  user: UserProfile;
  releases: ReleaseRecord[];
  statements: RoyaltyStatement[];
  broadcasts: BroadcastMessage[];
  onNavigate: (view: ArtistViewId) => void;
  onOpenRevenueModal: () => void;
  onOpenPoster: (release: ReleaseRecord) => void;
  onEditRejected: (release: ReleaseRecord) => void;
}) {
  const liveCount = releases.filter((r) => r.status === 'Live').length;
  const reviewCount = releases.filter(
    (r) => r.status === 'Submitted' || r.status === 'Processing' || r.status === 'Approved',
  ).length;
  const totalTracks = releases.reduce((sum, r) => sum + r.tracks.length, 0);

  const inrTotal = statements
    .filter((s) => s.currency === 'INR')
    .reduce((sum, s) => sum + s.amount, 0);
  const usdTotal = statements
    .filter((s) => s.currency === 'USD')
    .reduce((sum, s) => sum + s.amount, 0);

  const latestStatement = statements[0] ?? null;
  const recentReleases = releases.slice(0, 5);
  const activeAnnouncements = broadcasts.slice(0, 3);
  const planConfig = getPlanConfig(user.plan);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Hero welcome split inspired directly by the reference image */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="xl:col-span-7 yume-panel rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 font-bold ${
                  planConfig.tier === 'Pro'
                    ? 'bg-[#c4d1ca] text-[#16141d]'
                    : 'bg-[#cfa7b8] text-[#16141d]'
                }`}
              >
                {planConfig.badgeLabel}
              </span>
              <span className="text-[#a198ac]">·</span>
              <span className="text-[#c4d1ca] font-medium">{planConfig.releaseTimeText}</span>
              <span className="text-[#a198ac]">·</span>
              <span className="text-[#e4dfe9] font-medium">{planConfig.royaltyText}</span>
              {user.status === 'pending' && (
                <>
                  <span className="text-[#a198ac]">·</span>
                  <span className="text-[#cfa7b8] font-semibold">Account awaiting approval</span>
                </>
              )}
            </div>

            <h1 className="font-display font-extrabold text-[clamp(1.75rem,3.6vw,3.15rem)] leading-[1.04] tracking-[-0.03em] text-[#e4dfe9] [text-wrap:balance]">
              Welcome back, {user.stageName}
            </h1>
            <p className="max-w-xl text-sm sm:text-base text-[#a198ac] leading-relaxed">
              Deliver singles, EPs, and albums to Spotify, Apple Music, YouTube & Amazon Music with no hidden setup fees. Track INR and USD statements right in your workspace.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigate('new-release')}
              className="yume-cta rounded-full px-6 min-h-[46px] py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Distribute New Track</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('catalogue')}
              className="rounded-full px-5 min-h-[46px] py-3 text-sm font-semibold text-[#e4dfe9] bg-white/8 hover:bg-white/14 border border-white/12 transition-colors inline-flex items-center justify-center cursor-pointer"
            >
              View Full Catalogue
            </button>
            <a
              href={OFFICIAL_SMARTLINK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full px-5 min-h-[46px] py-3 text-sm font-semibold text-[#c4d1ca] bg-[#c4d1ca]/10 hover:bg-[#c4d1ca]/18 border border-[#c4d1ca]/25 transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>Smartlink Maker</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Visual spotlight card mimicking the reference eye media player */}
        <div className="xl:col-span-5 yume-card rounded-[24px] sm:rounded-[32px] p-4 sm:p-6 flex flex-col justify-center gap-4">
          <div className="relative w-full aspect-video rounded-2xl bg-[#13111a] border border-white/10 overflow-hidden">
            <video
              src="/assets/aistudio/clean_by_devriq_tools_generated_video_65ebe5c6_e25adac2.mp4"
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              aria-label="WAVORA LIVE studio preview"
              className="w-full h-full object-cover"
            />
          </div>
          {latestStatement || recentReleases[0] ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#a198ac]">Latest release in studio</p>
                <p className="text-sm font-bold text-[#e4dfe9] truncate mt-0.5">
                  {recentReleases[0]?.releaseName || 'Start your first release'}
                </p>
                <div className="mt-2 h-2 w-full rounded-full yume-progress-track overflow-hidden">
                  <div
                    className={`h-full rounded-full yume-progress-fill ${
                      recentReleases[0]?.status === 'Live'
                        ? 'w-full'
                        : recentReleases[0]?.status === 'Approved'
                          ? 'w-3/4'
                          : recentReleases[0]?.status === 'Processing'
                            ? 'w-1/2'
                            : 'w-2/5'
                    }`}
                  />
                </div>
              </div>
              {recentReleases[0] && (
                <button
                  type="button"
                  onClick={() => onOpenPoster(recentReleases[0])}
                  className="rounded-full px-4 min-h-[42px] py-2 text-xs font-semibold bg-white/10 hover:bg-white/18 text-[#e4dfe9] border border-white/12 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Poster
                </button>
              )}
            </div>
          ) : null}
        </div>
      </section>

      {/* 4 KPI Cards Row */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('catalogue')}
          className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 text-left hover:border-[#cfa7b8]/40 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-2 text-[#a198ac]">
            <span className="text-[11px] sm:text-xs font-medium truncate">Total Releases</span>
            <Disc3 className="w-4 h-4 text-[#cfa7b8] shrink-0" />
          </div>
          <p className="mt-2.5 sm:mt-3 font-display text-2xl sm:text-3xl font-extrabold text-[#e4dfe9] font-tabular truncate">
            {releases.length}
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#a198ac] font-tabular truncate">
            {liveCount} Live · {reviewCount} Review
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenRevenueModal}
          className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 text-left hover:border-[#c4d1ca]/45 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-2 text-[#a198ac]">
            <span className="text-[11px] sm:text-xs font-medium truncate">Artist Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#c4d1ca] shrink-0" />
          </div>
          <p className="mt-2.5 sm:mt-3 font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9] font-tabular leading-tight truncate">
            {formatCurrency(inrTotal, 'INR')}
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#c4d1ca] font-tabular truncate">
            {formatCurrency(usdTotal, 'USD')} · View
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenRevenueModal}
          className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 text-left hover:border-[#b1a2c9]/45 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-2 text-[#a198ac]">
            <span className="text-[11px] sm:text-xs font-medium truncate">Latest Statement</span>
            <ShieldCheck className="w-4 h-4 text-[#b1a2c9] shrink-0" />
          </div>
          {latestStatement ? (
            <>
              <p className="mt-2.5 sm:mt-3 font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9] font-tabular leading-tight truncate">
                {formatCurrency(latestStatement.amount, latestStatement.currency)}
              </p>
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#a198ac] truncate">
                {formatMonth(latestStatement.month)} · {latestStatement.releaseName}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2.5 sm:mt-3 font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">None yet</p>
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#a198ac] truncate">Monthly posts</p>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('new-release')}
          className="yume-card rounded-[22px] sm:rounded-[26px] p-4 sm:p-5 text-left hover:border-[#cfa7b8]/45 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-2 text-[#a198ac]">
            <span className="text-[11px] sm:text-xs font-medium truncate">Delivery Speed</span>
            <Timer className="w-4 h-4 text-[#cfa7b8] shrink-0" />
          </div>
          <p className="mt-2.5 sm:mt-3 font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9] truncate">
            {planConfig.label}
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#a198ac] font-tabular truncate">
            {planConfig.releaseDays}-day · {totalTracks} track{totalTracks === 1 ? '' : 's'}
          </p>
        </button>
      </section>

      {/* Authorized C-Line & P-Line + Bulletin row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-5 yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#e4dfe9]">Authorized Rights Lines</h2>
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-4">
              <p className="text-[11px] font-semibold text-[#cfa7b8]">C-Line (©)</p>
              {user.authorizedCLines.length > 0 ? (
                <ul className="mt-1.5 space-y-1 text-sm text-[#e4dfe9]">
                  {user.authorizedCLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-[#a198ac]">
                  Open entry enabled — enter your own © line inside New Release.
                </p>
              )}
            </div>
            <div className="rounded-2xl bg-[#14121b]/55 border border-white/10 p-4">
              <p className="text-[11px] font-semibold text-[#c4d1ca]">P-Line (℗)</p>
              {user.authorizedPLines.length > 0 ? (
                <ul className="mt-1.5 space-y-1 text-sm text-[#e4dfe9]">
                  {user.authorizedPLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-[#a198ac]">
                  Open entry enabled — enter your own ℗ line inside New Release.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#e4dfe9] inline-flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#cfa7b8]" />
              <span>Studio Bulletin</span>
            </h2>
            <span className="text-xs text-[#a198ac]">{broadcasts.length} announcement{broadcasts.length === 1 ? '' : 's'}</span>
          </div>
          {activeAnnouncements.length === 0 ? (
            <p className="text-sm text-[#a198ac] py-4">No targeted announcements right now.</p>
          ) : (
            <div className="space-y-3">
              {activeAnnouncements.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl bg-[#14121b]/50 border border-white/10 p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#e4dfe9]">{b.title}</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${severityClasses(b.severity)}`}>
                      {b.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#a198ac] leading-relaxed">{b.message}</p>
                  <p className="text-[11px] text-[#a198ac]/70">
                    {b.targetName} · {formatDate(b.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Releases Preview */}
      <section className="yume-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#e4dfe9]">Recent Releases</h2>
          <button
            type="button"
            onClick={() => onNavigate('catalogue')}
            className="min-h-[40px] sm:min-h-0 px-2 -mr-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#cfa7b8] hover:text-[#c4d1ca] transition-colors cursor-pointer"
          >
            <span>Full Catalogue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentReleases.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-[#a198ac]">You have not submitted a release yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('new-release')}
              className="mt-4 yume-cta rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
            >
              Submit Your First Track
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {recentReleases.map((rel) => (
              <div
                key={rel.id}
                className="py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <CoverArt
                    src={rel.coverArtUrl}
                    thumbnailUrl={rel.thumbnailUrl}
                    fallbackUrl={rel.thumbnailFallbackUrl}
                    alt={rel.releaseName}
                    className="w-12 h-12 rounded-xl"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#e4dfe9] truncate">{rel.releaseName}</p>
                    <p className="text-xs text-[#a198ac] truncate">
                      {rel.releaseType} · {rel.tracks.length} track{rel.tracks.length === 1 ? '' : 's'} · {rel.labelName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                  <span className="hidden md:inline text-xs text-[#a198ac] font-tabular">
                    {formatDate(rel.submittedAt)}
                  </span>
                  {rel.status === 'Rejected' && (
                    <button
                      type="button"
                      onClick={() => onEditRejected(rel)}
                      className="rounded-full px-3 min-h-[34px] py-1 text-[11px] font-bold bg-[#d49a9e] hover:brightness-105 text-[#16141d] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  <StatusBadge status={rel.status} resubmitted={rel.resubmitted} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
