import type { PlanTier, ReleaseRecord, ReleaseStatus } from '../src/types.ts';

const BRAND_NAME = 'WAVORA LIVE';
const DEFAULT_FROM = 'WAVORA LIVE <distribution@wavora.live>';
const DEFAULT_ADMIN_EMAIL = 'wavoralive@gmail.com';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || DEFAULT_FROM).trim();
  const adminEmail = (process.env.ADMIN_NOTIFY_EMAIL || DEFAULT_ADMIN_EMAIL).trim();
  return { apiKey, from, adminEmail };
}

export function isEmailConfigured(): boolean {
  return Boolean(getEmailConfig().apiKey);
}

function getPlanSummary(plan?: PlanTier) {
  if (plan === 'Pro') {
    return {
      label: 'Pro Plan',
      royaltyPercent: 90,
      releaseDays: 7,
      summary: 'Pro Plan · 90% royalties to artist · 7-day release time',
      rowValue: 'Pro Plan (90% royalties · 7-day release)',
    };
  }
  return {
    label: 'Free Plan',
    royaltyPercent: 70,
    releaseDays: 10,
    summary: 'Free Plan (₹0 / Forever) · 70% royalties to artist · 10-day release time',
    rowValue: 'Free Plan (₹0 / Forever · 70% royalties)',
  };
}

function buildEmailLayout({
  badge,
  badgeColor,
  heading,
  intro,
  rows,
  note,
  plan,
}: {
  badge: string;
  badgeColor: string;
  heading: string;
  intro: string;
  rows: Array<{ label: string; value: string }>;
  note?: string;
  plan?: PlanTier;
}): string {
  const rowsHtml = rows
    .map(
      (r) => `
        <tr>
          <td style="padding:8px 0;color:#a198ac;font-size:13px;border-bottom:1px solid #2e293d;width:150px;">${escapeHtml(r.label)}</td>
          <td style="padding:8px 0;color:#e4dfe9;font-size:13px;font-weight:600;border-bottom:1px solid #2e293d;">${escapeHtml(r.value)}</td>
        </tr>`,
    )
    .join('');

  const noteHtml = note
    ? `<div style="margin-top:18px;padding:12px 14px;border-radius:12px;background:#14121b;border:1px solid #3c334b;color:#e4dfe9;font-size:13px;line-height:1.5;">
         <div style="font-size:11px;font-weight:700;color:#cfa7b8;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">Reviewer Note</div>
         ${escapeHtml(note)}
       </div>`
    : '';

  const planMeta = getPlanSummary(plan);

  return `
  <div style="margin:0;padding:24px;background:#16141d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e4dfe9;">
    <div style="max-width:560px;margin:0 auto;background:#1e1b27;border:1px solid #2f2a3d;border-radius:20px;padding:28px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
        <span style="font-size:16px;font-weight:800;letter-spacing:0.02em;color:#e4dfe9;">${BRAND_NAME}</span>
      </div>
      <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:${badgeColor};color:#16141d;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">
        ${escapeHtml(badge)}
      </div>
      <h1 style="margin:14px 0 8px;font-size:22px;line-height:1.25;color:#e4dfe9;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#a198ac;">${escapeHtml(intro)}</p>
      <table style="width:100%;border-collapse:collapse;">${rowsHtml}</table>
      ${noteHtml}
      <p style="margin:22px 0 0;font-size:11px;color:#7d7489;line-height:1.5;">
        ${escapeHtml(planMeta.summary)} · Spotify, Apple Music, YouTube &amp; Amazon Music.<br/>
        Sent automatically by ${BRAND_NAME}.
      </p>
    </div>
  </div>`;
}

async function sendResendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const { apiKey, from } = getEmailConfig();
  if (!apiKey || !to || !to.includes('@')) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
        text,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`Resend email failed (${res.status}) to ${to}:`, body.slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Resend email error to ${to}:`, err instanceof Error ? err.message : err);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function notifyReleaseSubmitted(
  release: ReleaseRecord,
  submitterName: string,
  submitterPlan?: PlanTier,
): Promise<void> {
  if (!isEmailConfigured()) return;
  const { adminEmail } = getEmailConfig();
  const planMeta = getPlanSummary(submitterPlan);

  const rows = [
    { label: 'Release Title', value: release.releaseName },
    { label: 'Format', value: `${release.releaseType} (${release.tracks.length} track${release.tracks.length === 1 ? '' : 's'})` },
    { label: 'Main Artist', value: release.mainArtist },
    { label: 'Label / Imprint', value: release.labelName },
    { label: 'Release Date', value: release.releaseDate },
    { label: 'C-Line / P-Line', value: `${release.cLine} | ${release.pLine}` },
    { label: 'Reference ID', value: release.id },
  ];

  const isResubmitted = Boolean(release.resubmitted);

  const artistTask = sendResendEmail({
    to: release.artistEmail,
    subject: isResubmitted
      ? `Release Re-Submitted: ${release.releaseName} (${BRAND_NAME})`
      : `Release Submitted: ${release.releaseName} (${BRAND_NAME})`,
    html: buildEmailLayout({
      badge: isResubmitted ? 'Re-Submission Received' : 'Submission Received',
      badgeColor: '#cfa7b8',
      heading: isResubmitted
        ? `${release.releaseName} has been re-submitted`
        : `${release.releaseName} is in review`,
      intro: isResubmitted
        ? `Hi ${submitterName || release.mainArtist}, we received your updated ${release.releaseType.toLowerCase()} submission. Our team reviews updated releases within the ${planMeta.releaseDays}-day release window.`
        : `Hi ${submitterName || release.mainArtist}, we received your ${release.releaseType.toLowerCase()} submission. Our team reviews releases within the ${planMeta.releaseDays}-day release window.`,
      rows,
      plan: submitterPlan,
    }),
    text: isResubmitted
      ? `Hi ${submitterName || release.mainArtist},\n\nYour updated release "${release.releaseName}" (${release.releaseType}) by ${release.mainArtist} has been re-submitted to ${BRAND_NAME}.\nReference ID: ${release.id}\nLabel: ${release.labelName}\nTarget Release Date: ${release.releaseDate}\n\nWe will email you again once it is approved, live, or needs updates.`
      : `Hi ${submitterName || release.mainArtist},\n\nYour release "${release.releaseName}" (${release.releaseType}) by ${release.mainArtist} has been submitted to ${BRAND_NAME}.\nReference ID: ${release.id}\nLabel: ${release.labelName}\nTarget Release Date: ${release.releaseDate}\n\nWe will email you again once it is approved, live, or needs updates.`,
  });

  const adminTask =
    adminEmail.toLowerCase() !== release.artistEmail.toLowerCase()
      ? sendResendEmail({
          to: adminEmail,
          subject: isResubmitted
            ? `Release Re-Submitted for Review: ${release.releaseName} — ${release.mainArtist}`
            : `New Release Pending Review: ${release.releaseName} — ${release.mainArtist}`,
          html: buildEmailLayout({
            badge: isResubmitted ? 'Admin Alert · Re-Submitted Release' : 'Admin Alert · New Release',
            badgeColor: isResubmitted ? '#b1a2c9' : '#c4d1ca',
            heading: isResubmitted
              ? `Re-Submitted ${release.releaseType}: ${release.releaseName}`
              : `New ${release.releaseType}: ${release.releaseName}`,
            intro: isResubmitted
              ? `Updated and re-submitted after rejection by ${submitterName} (${release.artistEmail}). Open Admin Suite to review the changes and approve or reject.`
              : `Submitted by ${submitterName} (${release.artistEmail}). Open Admin Suite to review tracks, assign ISRC/UPC, and approve or reject.`,
            rows,
            plan: submitterPlan,
          }),
          text: `${isResubmitted ? 'Release re-submitted' : 'New release submitted'} on ${BRAND_NAME}.\nTitle: ${release.releaseName}\nArtist: ${release.mainArtist}\nAccount: ${submitterName} (${release.artistEmail})\nRef: ${release.id}\nLabel: ${release.labelName}\nTarget Date: ${release.releaseDate}`,
        })
      : Promise.resolve(false);

  await Promise.allSettled([artistTask, adminTask]);
}

export async function notifyReleaseStatusChanged(
  release: ReleaseRecord,
  newStatus: ReleaseStatus,
): Promise<void> {
  if (!isEmailConfigured()) return;
  if (
    newStatus !== 'Processing' &&
    newStatus !== 'Approved' &&
    newStatus !== 'Live' &&
    newStatus !== 'Rejected'
  ) {
    return;
  }

  const { adminEmail } = getEmailConfig();
  const isRejected = newStatus === 'Rejected';
  const isProcessing = newStatus === 'Processing';
  const isLive = newStatus === 'Live';

  const badge = isRejected
    ? 'Needs Updates · Rejected'
    : isProcessing
      ? 'In Review · Processing'
      : isLive
        ? 'Out Now · Live'
        : 'Approved';
  const badgeColor = isRejected ? '#dfb0b3' : isProcessing ? '#edd2a4' : '#c4d1ca';
  const heading = isRejected
    ? `${release.releaseName} was rejected`
    : isProcessing
      ? `${release.releaseName} is now processing`
      : isLive
        ? `${release.releaseName} is now live`
        : `${release.releaseName} is approved`;
  const intro = isRejected
    ? `Your submission "${release.releaseName}" could not be approved as submitted. Review the feedback below, fix the details, and resubmit.`
    : isProcessing
      ? `Your release "${release.releaseName}" is now in Processing. Our team is checking audio masters, CRBT cut, and metadata before approval.`
      : isLive
        ? `Congratulations! "${release.releaseName}" is now live across Spotify, Apple Music, YouTube & Amazon Music.`
        : `Good news! "${release.releaseName}" has been approved and queued for DSP delivery on your target release date.`;

  const isrcSummary =
    release.tracks
      .map((t, i) => `${i + 1}. ${t.trackName}: ${t.isrc || 'Pending'}`)
      .join(' | ') || 'Pending';

  const rows = [
    { label: 'Release Title', value: release.releaseName },
    { label: 'Main Artist', value: release.mainArtist },
    { label: 'Status', value: newStatus },
    { label: 'UPC', value: release.upc || 'Pending Admin Assignment' },
    { label: 'Track ISRCs', value: isrcSummary },
    { label: 'Release Date', value: release.releaseDate },
    { label: 'Reference ID', value: release.id },
  ];

  const artistTask = sendResendEmail({
    to: release.artistEmail,
    subject: `${badge}: ${release.releaseName} (${BRAND_NAME})`,
    html: buildEmailLayout({
      badge,
      badgeColor,
      heading,
      intro,
      rows,
      note: release.reviewerFeedback || undefined,
    }),
    text: `${heading}\n\n${intro}\nStatus: ${newStatus}\nUPC: ${release.upc || 'Pending'}\nISRCs: ${isrcSummary}\n${release.reviewerFeedback ? `Note: ${release.reviewerFeedback}\n` : ''}\nRef: ${release.id}`,
  });

  const adminTask =
    adminEmail.toLowerCase() !== release.artistEmail.toLowerCase()
      ? sendResendEmail({
          to: adminEmail,
          subject: `[Admin Log] ${newStatus}: ${release.releaseName} — ${release.mainArtist}`,
          html: buildEmailLayout({
            badge: `Status Updated · ${newStatus}`,
            badgeColor,
            heading: `${release.releaseName} marked as ${newStatus}`,
            intro: `Artist (${release.artistEmail}) has been notified automatically.`,
            rows,
            note: release.reviewerFeedback || undefined,
          }),
          text: `Release "${release.releaseName}" (${release.id}) marked as ${newStatus}. Artist notified: ${release.artistEmail}.`,
        })
      : Promise.resolve(false);

  await Promise.allSettled([artistTask, adminTask]);
}

export async function notifyUserAccountStatusChanged(
  user: { id: string; name: string; stageName?: string; email: string; plan?: PlanTier },
  newStatus: 'approved' | 'rejected',
  options?: { preApproved?: boolean },
): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  if (newStatus !== 'approved' && newStatus !== 'rejected') return false;

  const { adminEmail } = getEmailConfig();
  const isApproved = newStatus === 'approved';
  const isPreApproved = isApproved && Boolean(options?.preApproved);
  const displayName = (user.stageName || user.name || 'Artist').trim();
  const planMeta = getPlanSummary(user.plan);

  const badge = isPreApproved
    ? 'Account Pre-Approved'
    : isApproved
      ? 'Account Approved'
      : 'Application Rejected';
  const badgeColor = isApproved ? '#c4d1ca' : '#dfb0b3';
  const heading = isApproved
    ? `Welcome to ${BRAND_NAME}, ${displayName}`
    : `Update on your ${BRAND_NAME} application`;
  const intro = isPreApproved
    ? `Your ${BRAND_NAME} artist account has been created and pre-approved by our team. You can sign in using this email and the password shared by your admin, then start releasing music to Spotify, Apple Music, YouTube & Amazon Music on our ${planMeta.summary}.`
    : isApproved
      ? `Great news! Your ${BRAND_NAME} account has been approved. You can now sign in and start releasing music to Spotify, Apple Music, YouTube & Amazon Music on our ${planMeta.summary}.`
      : `Hi ${displayName}, we could not approve your ${BRAND_NAME} account application at this time. If you believe this is a mistake or want to share more details, please reach out to our team at distribution@wavora.live.`;

  const rows = [
    { label: 'Account Name', value: user.name || displayName },
    ...(user.stageName ? [{ label: 'Stage Name', value: user.stageName }] : []),
    { label: 'Email', value: user.email },
    { label: 'Account Status', value: isPreApproved ? 'Pre-Approved' : isApproved ? 'Approved' : 'Rejected' },
    { label: 'Plan', value: planMeta.rowValue },
    { label: 'Account ID', value: user.id },
  ];

  const userTask = sendResendEmail({
    to: user.email,
    subject: isApproved
      ? `Account Approved: Welcome to ${BRAND_NAME}`
      : `Account Application Update: ${BRAND_NAME}`,
    html: buildEmailLayout({
      badge,
      badgeColor,
      heading,
      intro,
      rows,
      plan: user.plan,
    }),
    text: `${heading}\n\n${intro}\nAccount Name: ${user.name || displayName}\nEmail: ${user.email}\nStatus: ${isPreApproved ? 'Pre-Approved' : isApproved ? 'Approved' : 'Rejected'}\nAccount ID: ${user.id}`,
  });

  const adminTask =
    adminEmail.toLowerCase() !== user.email.toLowerCase()
      ? sendResendEmail({
          to: adminEmail,
          subject: `[Admin Log] Account ${isApproved ? 'Approved' : 'Rejected'}: ${displayName}`,
          html: buildEmailLayout({
            badge: `User ${isApproved ? 'Approved' : 'Rejected'}`,
            badgeColor,
            heading: `${displayName} marked as ${isApproved ? 'Approved' : 'Rejected'}`,
            intro: `User (${user.email}) has been notified automatically via email.`,
            rows,
          }),
          text: `Account "${displayName}" (${user.email}) marked as ${newStatus}. User notified automatically.`,
        })
      : Promise.resolve(false);

  const [userRes] = await Promise.allSettled([userTask, adminTask]);
  return userRes.status === 'fulfilled' && Boolean(userRes.value);
}

export async function notifyNewArtistApplication(user: {
  id: string;
  name: string;
  stageName?: string;
  email: string;
  createdAt?: string;
}): Promise<void> {
  if (!isEmailConfigured()) return;
  const { adminEmail } = getEmailConfig();
  const displayName = (user.stageName || user.name || 'Artist').trim();

  const rows = [
    { label: 'Full Name', value: user.name || displayName },
    ...(user.stageName ? [{ label: 'Stage Name', value: user.stageName }] : []),
    { label: 'Email', value: user.email },
    { label: 'Account Status', value: 'Pending Approval' },
    { label: 'Plan', value: 'Free Plan (₹0 / Forever · 70% royalties)' },
    { label: 'Account ID', value: user.id },
  ];

  const adminTask = sendResendEmail({
    to: adminEmail,
    subject: `New Artist Application Pending Review: ${displayName}`,
    html: buildEmailLayout({
      badge: 'Admin Alert · New Application',
      badgeColor: '#cfa7b8',
      heading: `New application from ${displayName}`,
      intro: `A new artist just applied to join ${BRAND_NAME}. Open Admin Suite to review and approve or reject this account.`,
      rows,
    }),
    text: `New artist application on ${BRAND_NAME}.\nName: ${user.name || displayName}\n${user.stageName ? `Stage Name: ${user.stageName}\n` : ''}Email: ${user.email}\nStatus: Pending Approval\nAccount ID: ${user.id}\n\nOpen Admin Suite to approve or reject.`,
  });

  const applicantTask =
    adminEmail.toLowerCase() !== user.email.toLowerCase()
      ? sendResendEmail({
          to: user.email,
          subject: `Application Received: ${BRAND_NAME}`,
          html: buildEmailLayout({
            badge: 'Application Received',
            badgeColor: '#cfa7b8',
            heading: `We received your application, ${displayName}`,
            intro: `Thanks for applying to ${BRAND_NAME}. Your account is now pending admin approval. We will email you again as soon as your application is reviewed.`,
            rows,
          }),
          text: `Hi ${displayName},\n\nThanks for applying to ${BRAND_NAME}. Your account (${user.email}) is pending admin approval. We will email you once your application is approved or reviewed.\nAccount ID: ${user.id}`,
        })
      : Promise.resolve(false);

  await Promise.allSettled([adminTask, applicantTask]);
}

export async function sendVerificationOtpEmail({
  purpose,
  to,
  name,
  otp,
  expiresMinutes = 10,
}: {
  purpose: 'register' | 'forgot-password';
  to: string;
  name?: string;
  otp: string;
  expiresMinutes?: number;
}): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  const displayName = (name || 'Artist').trim();
  const isReset = purpose === 'forgot-password';

  const badge = isReset ? 'Password Reset OTP' : 'Email Verification OTP';
  const heading = isReset
    ? `Reset your password, ${displayName}`
    : `Verify your email, ${displayName}`;
  const intro = isReset
    ? `Use the 6-digit code below to reset your ${BRAND_NAME} account password. This code expires in ${expiresMinutes} minutes.`
    : `Use the 6-digit code below to verify your email address and submit your ${BRAND_NAME} Free Plan application. This code expires in ${expiresMinutes} minutes.`;
  const securityNote = isReset
    ? 'For your security, do not share this code with anyone. If you did not request a password reset, you can safely ignore this email.'
    : 'For your security, do not share this code with anyone. After verifying your email, our admin team will review your application.';
  const subject = isReset
    ? `${otp} is your ${BRAND_NAME} password reset OTP`
    : `${otp} is your ${BRAND_NAME} application OTP`;

  const html = `
  <div style="margin:0;padding:24px;background:#16141d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e4dfe9;">
    <div style="max-width:520px;margin:0 auto;background:#1e1b27;border:1px solid #2f2a3d;border-radius:20px;padding:28px;">
      <div style="margin-bottom:18px;">
        <span style="font-size:16px;font-weight:800;letter-spacing:0.02em;color:#e4dfe9;">${BRAND_NAME}</span>
      </div>
      <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:#cfa7b8;color:#16141d;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">
        ${escapeHtml(badge)}
      </div>
      <h1 style="margin:14px 0 8px;font-size:22px;line-height:1.25;color:#e4dfe9;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#a198ac;">
        ${escapeHtml(intro)}
      </p>
      <div style="margin:18px 0;padding:18px 20px;border-radius:16px;background:#14121b;border:1px solid #3c334b;text-align:center;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#a198ac;margin-bottom:6px;">Your 6-Digit Code</div>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0.28em;color:#cfa7b8;padding-left:0.28em;">
          ${escapeHtml(otp)}
        </div>
      </div>
      <p style="margin:18px 0 0;font-size:12px;color:#a198ac;line-height:1.55;">
        ${escapeHtml(securityNote)}
      </p>
      <p style="margin:18px 0 0;font-size:11px;color:#7d7489;line-height:1.5;">
        Sent automatically by ${BRAND_NAME}.
      </p>
    </div>
  </div>`;

  const text = `Hi ${displayName},\n\n${intro}\n\nYour 6-Digit OTP: ${otp}\n\n${securityNote}`;

  return sendResendEmail({
    to,
    subject,
    html,
    text,
  });
}



