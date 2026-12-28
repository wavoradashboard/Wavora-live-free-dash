export type UserRole = 'artist' | 'admin';
export type AccountStatus = 'pending' | 'approved' | 'rejected';
export type PlanTier = 'Free' | 'Pro';

export interface PayoutDetails {
  preferredMethod: 'UPI' | 'Bank Transfer';
  upiId: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  accountHolderName: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  stageName: string;
  role: UserRole;
  plan: PlanTier;
  status: AccountStatus;
  planStartDate: string;
  planEndDate: string;
  authorizedCLines: string[];
  authorizedPLines: string[];
  payoutDetails: PayoutDetails;
  emailVerified?: boolean;
  applicationNote?: string;
  createdAt: string;
}

export type ReleaseType = 'Single' | 'EP' | 'Album';
export type ReleaseStatus = 'Submitted' | 'Processing' | 'Approved' | 'Rejected' | 'Live';
export type ContentType = 'Original' | 'Non-Exclusive' | 'Licensed' | 'AI Music';

export interface TrackItem {
  id: string;
  trackName: string;
  mainArtist: string;
  featuredArtists: string;
  otherArtists: string;
  genre: string;
  subGenre: string;
  language: string;
  producer: string;
  lyricist: string;
  composer: string;
  isrc: string;
  crbtCut?: string;
  explicit: boolean;
  contentId: boolean;
  lyrics: string;
  audioUrl: string;
  audioFileName: string;
  driveLink: string;
}

export interface ReleaseRecord {
  id: string;
  userId: string;
  artistEmail: string;
  releaseName: string;
  releaseType: ReleaseType;
  mainArtist: string;
  featuredArtists: string;
  otherArtists: string;
  language: string;
  contentType: ContentType;
  primaryGenre: string;
  subGenre: string;
  labelName: string;
  upc: string;
  contentId: boolean;
  cLine: string;
  pLine: string;
  releaseDate: string;
  coverArtUrl: string;
  thumbnailUrl?: string; // Tiny px backup URL (Google Drive or persistent thumbnail)
  driveFileId?: string; // Google Drive file ID for the tiny thumbnail
  thumbnailFallbackUrl?: string; // Ultra-tiny (~4-8 KB) inline JPEG backup data URL
  pitchingNote: string;
  tracks: TrackItem[];
  status: ReleaseStatus;
  reviewerFeedback: string;
  submittedAt: string;
  updatedAt: string;
}

export interface ArtistProfile {
  id: string;
  userId: string;
  name: string;
  spotifyUrl: string;
  appleMusicUrl: string;
  instagramUrl: string;
  defaultCLine: string;
  defaultPLine: string;
  createdAt: string;
}

export interface LabelRecord {
  id: string;
  userId: string | null; // null means global label
  name: string;
  ownerName: string;
  isGlobal: boolean;
  createdAt: string;
}

export type CurrencyCode = 'INR' | 'USD';

export interface RoyaltyStatement {
  id: string;
  userId: string;
  releaseId: string;
  releaseName: string;
  month: string; // e.g. "2026-11"
  currency: CurrencyCode;
  amount: number;
  note: string;
  createdAt: string;
}

export type PayoutStatus = 'Pending' | 'Approved' | 'Rejected';

export interface PayoutRequest {
  id: string;
  userId: string;
  artistName: string;
  artistEmail: string;
  method: 'UPI' | 'Bank Transfer';
  currency: CurrencyCode;
  amount: number;
  details: PayoutDetails;
  status: PayoutStatus;
  adminRemark: string;
  transactionId: string;
  createdAt: string;
  updatedAt: string;
}

export type TicketStatus = 'Pending' | 'Resolved';

export interface SupportTicket {
  id: string;
  userId: string;
  artistName: string;
  artistEmail: string;
  subject: string;
  category: string;
  message: string;
  status: TicketStatus;
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export type OACStatus = 'Pending' | 'Approved' | 'Rejected';

export interface OACRequest {
  id: string;
  userId: string;
  artistName: string;
  legalName: string;
  spotifyUrl: string;
  youtubeUrl: string;
  status: OACStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export type SpotifyMappingStatus = 'Pending' | 'Approved' | 'Rejected';

export interface SpotifyMappingRequest {
  id: string;
  userId: string;
  registeredEmail: string;
  songName: string;
  songUrl: string;
  isrc: string;
  spotifyArtistUrl: string;
  artistName: string;
  termsAccepted: boolean;
  status: SpotifyMappingStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export type BroadcastSeverity = 'Info' | 'Success' | 'Warning' | 'Critical';

export interface BroadcastMessage {
  id: string;
  title: string;
  message: string;
  severity: BroadcastSeverity;
  targetUserId: string | null; // null = Everyone
  targetName: string;
  createdBy: string;
  createdAt: string;
}

export interface DashboardSnapshot {
  users: UserProfile[];
  releases: ReleaseRecord[];
  artists: ArtistProfile[];
  labels: LabelRecord[];
  statements: RoyaltyStatement[];
  payouts: PayoutRequest[];
  tickets: SupportTicket[];
  oacRequests: OACRequest[];
  spotifyMappings: SpotifyMappingRequest[];
  broadcasts: BroadcastMessage[];
}

export type ArtistViewId =
  | 'home'
  | 'new-release'
  | 'artists'
  | 'labels'
  | 'catalogue'
  | 'revenue'
  | 'spotify-mapping'
  | 'support';

export type AdminViewId =
  | 'admin-suite'
  | 'admin-spotify-mapping'
  | 'member-pool'
  | 'artist-db'
  | 'label-db';

export type AppViewId = ArtistViewId | AdminViewId;

export type AdminTabId =
  | 'releases'
  | 'members'
  | 'oac'
  | 'spotify-mapping'
  | 'support'
  | 'payouts'
  | 'royalties'
  | 'broadcasts'
  | 'cp-lines'
  | 'labels'
  | 'artists';
