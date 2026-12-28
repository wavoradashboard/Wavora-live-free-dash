import type {
  AccountStatus,
  BroadcastSeverity,
  CurrencyCode,
  OACStatus,
  PayoutStatus,
  PlanTier,
  ReleaseStatus,
  TicketStatus,
} from '../types';

export const OFFICIAL_SMARTLINK_URL = 'https://www.wavora.live/smartlink';

export interface PlanConfig {
  tier: PlanTier;
  label: string;
  shortLabel: string;
  badgeLabel: string;
  royaltyPercent: number;
  releaseDays: number;
  royaltyText: string;
  releaseTimeText: string;
}

export const PLAN_TIERS: Record<PlanTier, PlanConfig> = {
  Free: {
    tier: 'Free',
    label: 'Free Plan',
    shortLabel: 'Free',
    badgeLabel: 'Free Plan · ₹0 / Forever',
    royaltyPercent: 70,
    releaseDays: 10,
    royaltyText: '70% royalties to artist',
    releaseTimeText: '10-day release time',
  },
  Pro: {
    tier: 'Pro',
    label: 'Pro Plan',
    shortLabel: 'Pro',
    badgeLabel: 'Pro Plan · Priority',
    royaltyPercent: 90,
    releaseDays: 7,
    royaltyText: '90% royalties to artist',
    releaseTimeText: '7-day release time',
  },
};

export function getPlanConfig(plan?: string | null): PlanConfig {
  return plan === 'Pro' ? PLAN_TIERS.Pro : PLAN_TIERS.Free;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(safe);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDate(input: string): string {
  if (!input) return '—';
  const date = new Date(input.length === 10 ? `${input}T00:00:00` : input);
  if (Number.isNaN(date.getTime())) return input;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonth(ym: string): string {
  if (!ym) return '—';
  const [y, m] = ym.split('-');
  if (!y || !m) return ym;
  const date = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(date.getTime())) return ym;
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function statusBadgeClasses(
  status: ReleaseStatus | PayoutStatus | TicketStatus | OACStatus | AccountStatus,
): string {
  switch (status) {
    case 'Live':
    case 'Approved':
    case 'Resolved':
    case 'approved':
      return 'bg-[#a6c4b5]/14 text-[#b7d1c4] border border-[#a6c4b5]/26';
    case 'Processing':
      return 'bg-[#e3c38f]/15 text-[#edd2a4] border border-[#e3c38f]/30';
    case 'Submitted':
    case 'Pending':
    case 'pending':
      return 'bg-[#cfa7b8]/14 text-[#d8b7c5] border border-[#cfa7b8]/26';
    case 'Rejected':
    case 'rejected':
      return 'bg-[#d49a9e]/14 text-[#dfb0b3] border border-[#d49a9e]/28';
    default:
      return 'bg-white/8 text-[#e4dfe9] border border-white/12';
  }
}

export function severityClasses(severity: BroadcastSeverity): string {
  switch (severity) {
    case 'Success':
      return 'bg-[#a6c4b5]/14 text-[#b7d1c4] border border-[#a6c4b5]/26';
    case 'Warning':
      return 'bg-[#d4c0b4]/14 text-[#ddccc1] border border-[#d4c0b4]/28';
    case 'Critical':
      return 'bg-[#d49a9e]/16 text-[#dfb0b3] border border-[#d49a9e]/32';
    default:
      return 'bg-[#5d4f73]/28 text-[#d6cde0] border border-[#8f80a6]/26';
  }
}

export const GENRES = [
  'Pop',
  'Hip-Hop / Rap',
  'Electronic',
  'Indie',
  'R&B',
  'Lo-Fi',
  'Rock',
  'Folk',
  'Classical',
  'Ambient',
  'Soundtrack',
  'Devotional',
];

export const SUB_GENRES_BY_GENRE: Record<string, string[]> = {
  Pop: [
    'Synth-Pop',
    'Dream Pop',
    'Indie Pop',
    'Electropop',
    'Dance-Pop',
    'Bedroom Pop',
    'Bollywood Pop',
    'Indi-Pop',
    'Acoustic Pop',
    'K-Pop',
    'J-Pop',
    'Dark Pop',
    'Art Pop',
    'Teen Pop',
  ],
  'Hip-Hop / Rap': [
    'Trap',
    'Desi Hip-Hop',
    'Boom Bap',
    'Melodic Rap',
    'Drill',
    'UK Drill',
    'Gully Rap',
    'Conscious Rap',
    'Cloud Rap',
    'Phonk',
    'Old School',
    'Alternative Hip-Hop',
    'Southern Rap',
  ],
  Electronic: [
    'House',
    'Deep House',
    'Tech House',
    'Progressive House',
    'Techno',
    'Melodic Techno',
    'Trance',
    'Dubstep',
    'Future Bass',
    'Drum & Bass',
    'Synthwave',
    'EDM',
    'Tropical House',
    'Downtempo',
    'Hyperpop',
  ],
  Indie: [
    'Indie Rock',
    'Indie Folk',
    'Dream Pop',
    'Shoegaze',
    'Bedroom Pop',
    'Post-Punk',
    'Indie Electronic',
    'Lo-Fi Indie',
    'Math Rock',
    'Alt-Indie',
    'Singer-Songwriter',
  ],
  'R&B': [
    'Contemporary R&B',
    'Neo-Soul',
    'Alternative R&B',
    'Trap Soul',
    'Bedroom R&B',
    'Punjabi R&B',
    'Classic Soul',
    'Funk R&B',
    'Smooth R&B',
    'Quiet Storm',
  ],
  'Lo-Fi': [
    'Lo-Fi Beats',
    'Chillhop',
    'Study Beats',
    'Ambient Lo-Fi',
    'Lo-Fi Hip-Hop',
    'Slowed & Reverb',
    'Bollywood Lo-Fi',
    'Jazzhop',
    'Sad Lo-Fi',
    'Acoustic Lo-Fi',
  ],
  Rock: [
    'Alternative Rock',
    'Hard Rock',
    'Classic Rock',
    'Soft Rock',
    'Pop Rock',
    'Punk Rock',
    'Post-Rock',
    'Psychedelic Rock',
    'Grunge',
    'Progressive Rock',
    'Garage Rock',
    'Metal',
  ],
  Folk: [
    'Indian Folk',
    'Punjabi Folk',
    'Sufi Folk',
    'Acoustic Folk',
    'Indie Folk',
    'Contemporary Folk',
    'Country Folk',
    'Regional / Traditional',
    'World Folk',
  ],
  Classical: [
    'Hindustani Classical',
    'Carnatic Classical',
    'Instrumental Classical',
    'Orchestral',
    'Piano Solo',
    'Chamber Music',
    'Neo-Classical',
    'Opera',
    'String Quartet',
    'Fusion Classical',
  ],
  Ambient: [
    'Atmospheric',
    'Dark Ambient',
    'Meditative',
    'Soundscape',
    'Drone',
    'Nature Ambient',
    'Space Ambient',
    'Sleep Music',
    'Minimalist',
    'Cinematic Ambient',
  ],
  Soundtrack: [
    'Film Score',
    'Web Series / TV Score',
    'Cinematic',
    'Video Game OST',
    'Anime OST',
    'Trailer Music',
    'Background Score',
    'Orchestral Score',
    'Theme Music',
  ],
  Devotional: [
    'Bhajan',
    'Aarti',
    'Mantra / Chant',
    'Gurbani / Shabad',
    'Sufi / Qawwali',
    'Kirtan',
    'Spiritual',
    'Gospel',
    'Naat / Nasheed',
    'Devotional Instrumental',
  ],
};

export const LANGUAGES = [
  'English',
  'Hindi',
  'Japanese',
  'Punjabi',
  'Tamil',
  'Telugu',
  'Korean',
  'Spanish',
  'Instrumental',
  'Malayalam',
  'Bengali',
];

export const CONTENT_TYPES = [
  'Original',
  'Non-Exclusive',
  'Licensed',
  'AI Music',
] as const;

export const DAILY_MUSIC_FACTS: { title: string; body: string }[] = [
  {
    title: 'The 432-Byte ISRC Legacy',
    body: 'International Standard Recording Codes were introduced in 1986 so radio broadcasters and labels could uniquely fingerprint individual master recordings across borders.',
  },
  {
    title: 'Why 16-Bit/44.1 kHz Won CDs',
    body: 'Sony and Philips selected 44.1 kHz because early digital audio masters were stored on video recorders running NTSC and PAL frame rates.',
  },
  {
    title: 'Earliest Copyright Symbol for Sound',
    body: 'The circled P (℗) stands for "phonogram" and protects the specific recorded master, while © protects the underlying artwork and composition.',
  },
  {
    title: 'Short Intros Drive Completion',
    body: 'Across independent streaming catalogues, tracks that introduce the main vocal or melodic hook within the first 8 seconds see noticeably higher repeat saves.',
  },
];
