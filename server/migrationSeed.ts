import type {
  ArtistProfile,
  ContentType,
  LabelRecord,
  PlanTier,
  ReleaseRecord,
  ReleaseStatus,
  ReleaseType,
  TrackItem,
} from '../src/types.ts';
import type { DbCollectionKey } from './cloud.ts';
import type { DatabaseState, StoredFileMeta, StoredUser } from './store.ts';

interface LegacyUserSeed {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  stageName: string;
  role: 'admin' | 'artist';
  status: 'approved' | 'pending' | 'rejected';
  planName: string;
  planStartDate: string | null;
  planEndDate: string | null;
  authorizedCLines: string[];
  authorizedPLines: string[];
  payoutDetails: { method?: string };
  applicationNote?: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

interface LegacyLabelSeed {
  id: string;
  ownerId: string | null;
  name: string;
  isGlobal: boolean;
  createdAt: string;
}

interface LegacyArtistSeed {
  id: string;
  ownerId: string;
  name: string;
  spotifyUrl: string;
  appleMusicUrl: string;
  instagramUrl: string;
  createdAt: string;
}

export interface MigratedCoverAssetSpec {
  releaseId: string;
  fileId: string;
  ownerId: string;
  localAssetPath: string;
  fallbackPublicUrl: string;
  storageKey: string;
  safeFilename: string;
  mimeType: string;
}

export const MIGRATED_COVER_ASSETS: MigratedCoverAssetSpec[] = [
  {
    releaseId: '97d6b47f-63fd-4981-9a8c-68b16f4f70c8', // Gaadi Chale
    fileId: 'fil_cov_97d6b47f-63f',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    localAssetPath: 'public/assets/aistudio/Picsart_26-11-18_12-11-36-424_jpg_3000x3000_1794984532287_7335daad.jpg',
    fallbackPublicUrl: '/assets/aistudio/Picsart_26-11-18_12-11-36-424_jpg_3000x3000_1794984532287_7335daad.jpg',
    storageKey: 'c655100a-a530-402e-98e2-963cd02f216e/Narak_Dwar/Gaadi_Chale/cover/cover_1794293601058.jpg',
    safeFilename: 'Gaadi_Chale_cover.jpg',
    mimeType: 'image/jpeg',
  },
  {
    releaseId: '357c15be-8bec-47bb-a4b8-c4a391c22134', // take you high
    fileId: 'fil_cov_357c15be-8be',
    ownerId: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    localAssetPath: 'public/assets/aistudio/cover_1795107882039_61f0f879.jpg',
    fallbackPublicUrl: '/assets/aistudio/cover_1795107882039_61f0f879.jpg',
    storageKey: '0934138d-4ee5-48d3-beea-836fdf2b3147/Xtink/take_you_high_/cover/cover_1795107882039.jpg',
    safeFilename: 'take_you_high_cover.jpg',
    mimeType: 'image/jpeg',
  },
  {
    releaseId: '2e59817e-2b08-4a94-9af9-983748c33d87', // WELCOME ME
    fileId: 'fil_cov_2e59817e-2b0',
    ownerId: '3928eb8f-ad33-4912-8936-13f969b26079',
    localAssetPath: 'public/assets/aistudio/cover_1796715876010_d3ea14b4.jpeg',
    fallbackPublicUrl: '/assets/aistudio/cover_1796715876010_d3ea14b4.jpeg',
    storageKey: '3928eb8f-ad33-4912-8936-13f969b26079/Anudeep/WELCOME_ME/cover/cover_1796715876010.jpeg',
    safeFilename: 'WELCOME_ME_cover.jpeg',
    mimeType: 'image/jpeg',
  },
];

interface LegacyFileSeed {
  id: string;
  ownerId: string;
  provider: 'supabase';
  storageKey: string;
  originalName: string;
  safeFilename: string;
  mimeType: string;
  kind: 'cover' | 'audio';
  publicUrl: string;
  sizeBytes: number;
  createdAt: string;
}

interface LegacyTrackSeed {
  id: string;
  title: string;
  mainArtist: string;
  featuredArtists?: string;
  otherArtists?: string;
  genre: string;
  subGenre: string;
  language: string;
  producer: string;
  lyricist: string;
  composer: string;
  isrc?: string;
  explicit: boolean;
  contentIdOptIn: boolean;
  lyrics: string;
  audioFileId: string;
  googleDriveLink?: string;
}

interface LegacyReleaseSeed {
  id: string;
  ownerId: string;
  releaseName: string;
  releaseType: ReleaseType;
  mainArtist: string;
  featuredArtists?: string;
  otherArtists?: string;
  language: string;
  contentType: ContentType;
  primaryGenre: string;
  subGenre: string;
  labelName: string;
  upc?: string;
  contentIdOptIn: boolean;
  cLine: string;
  pLine: string;
  releaseDate: string;
  coverFileId: string;
  pitchingNote?: string;
  status: string;
  reviewerFeedback?: string;
  createdAt: string;
  updatedAt?: string;
  tracks: LegacyTrackSeed[];
}

const LEGACY_USERS: LegacyUserSeed[] = [
  {
    id: 'usr_9282bb3dce408a83',
    email: 'admin@g.g',
    passwordHash:
      'scrypt:65d089f1874aa7fb260af4b26d831d24:0fe6a2611eea45733c8d879c2462cc993ec19c1d631156748aae5a5772474f892d46304dead02af7f8a71d023f075c5b7a66cfe7f812e6cd1af54f6730a432d4',
    fullName: 'Wavora Admin',
    stageName: 'Wavora Admin',
    role: 'admin',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: '2026-12-27',
    planEndDate: '2031-12-27',
    authorizedCLines: ['2026 Wavora Live'],
    authorizedPLines: ['2026 Wavora Live'],
    payoutDetails: { method: 'upi' },
    emailVerified: true,
    createdAt: '2026-12-27T17:59:52.473Z',
    updatedAt: '2026-12-27T17:59:52.473Z',
  },
  {
    id: '647968db-5de8-46c3-96c3-7f8f4b342c86',
    email: 'wavoradashboard@gmail.com',
    passwordHash:
      'scrypt:e746426d16d17e83007d0a2dd4bcca42:050df83cf0dfa98007d3739a42b4f87f73b9bc70b40a402d75706df2731d0c1b48c025ec45903f2939430cfb158d8ab3ec96944c5f1439776fea9d5e3c07fda1',
    fullName: 'llll',
    stageName: 'llll',
    role: 'artist',
    status: 'approved',
    planName: 'Free',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Basic -> Free)',
    emailVerified: true,
    createdAt: '2026-06-12T09:33:18.049+00:00',
    updatedAt: '2026-06-12T09:33:18.049+00:00',
  },
  {
    id: '84ae5703-5415-4ca2-8ca4-406ce559fc66',
    email: 'dcmlniget@gmail.com',
    passwordHash:
      'scrypt:2eb486b974639c16b2bfdc53bd599d37:e03e6900cf96390553820dc767143b9a2ba98203eb8f720b7a399b91c25399991086a478469e0ecedad570dea44ea9c50ac801b2d7bca7c83d71651ec9305188',
    fullName: 'Thiryfive',
    stageName: 'Thiryfive',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Elite -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-06-12T11:30:15.017+00:00',
    updatedAt: '2026-06-12T11:30:15.017+00:00',
  },
  {
    id: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    email: 'naugyara@gmail.com',
    passwordHash:
      'scrypt:49a60716c222f67c20668c85af903ed0:5700630cd40c3abb178605cc4ef16c0d0e51c462e9baf6c6178fe2c5c2a2cd09ea6e4b58911023e926b2d4f476a1366f4a4f664b75ac3c4dba289b2601453e2f',
    fullName: 'The9Eleven',
    stageName: 'The9Eleven',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: '2027-06-12',
    authorizedCLines: ['The9Eleven'],
    authorizedPLines: ['The9Eleven'],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Elite -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-06-12T06:30:00+00:00',
    updatedAt: '2026-06-12T06:30:00+00:00',
  },
  {
    id: 'fd6bfb09-3bb3-413b-9a8d-1e4e1f1f58cb',
    email: 'demisedamn@gmail.com',
    passwordHash:
      'scrypt:cd6e9c435d61cbc8fc6979fed66bf425:2cfc49a1f448e0c5041803f988ef9a0bc410f16fb64264c03b1bf8a58ffff84d8aa0203b246468810e90526cdadf7fbe651ce2566d5f80caa16cb50837a20c9e',
    fullName: 'DEMISE',
    stageName: 'DEMISE',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: '2030-06-15',
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Elite -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-06-13T16:46:19.49+00:00',
    updatedAt: '2026-06-13T16:46:19.49+00:00',
  },
  {
    id: 'c0b93e7c-356f-4cb2-be1d-3fe5444f2000',
    email: 'wavoralive@gmail.com',
    passwordHash:
      'scrypt:fdbd7859e78e150a6e1cc81ec8b93504:e7a23d26af91d4b85340a27aa78ac9cd0803cfaf6640944763113aa0995995b813d0958857565718cc5f7bfd5738953bd297875f9bcff724c384b939b562baf7',
    fullName: 'ccc',
    stageName: 'ccc',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: ['cccccc', 'kk'],
    authorizedPLines: ['cccccc', 'kk'],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Pro -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-06-12T09:08:13.323+00:00',
    updatedAt: '2026-06-12T09:08:13.323+00:00',
  },
  {
    id: 'c655100a-a530-402e-98e2-963cd02f216e',
    email: 'editar420@gmail.com',
    passwordHash:
      'scrypt:2dcc039a5cb14cc017b1a60d6b9ae3cb:77ec2e418969e76c28088bcf52c87f06073fc097ae299cb075e39572d3c232bd3fa011eb4d22df431d8aa79082cb805643de5eb6942de01594057140483925b0',
    fullName: 'Narak Dwar',
    stageName: 'Narak Dwar',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Elite -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-11-10T06:07:27.463+00:00',
    updatedAt: '2026-11-10T06:07:27.463+00:00',
  },
  {
    id: '2c8c5a3f-6939-4087-9f3f-681c7348a893',
    email: 'officialkrrishsaini@gmail.com',
    passwordHash:
      'scrypt:339f1beecac6f1bb114e0c4f0efb4efe:4dd4a85ec0423d273f75a3d2791f2dd290ba740e5af9eb2ba424cf1c906f3f3ba27859733c936eb9fd40c206fb4f8852d95dab3552c7494cfec5479b1ba53048',
    fullName: 'KRRISH SAINI',
    stageName: 'KRRISH SAINI',
    role: 'artist',
    status: 'approved',
    planName: 'Free',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Free -> Free)',
    emailVerified: true,
    createdAt: '2026-11-10T08:01:57.79+00:00',
    updatedAt: '2026-11-10T08:01:57.79+00:00',
  },
  {
    id: '3e51528b-af37-4538-9ae0-d1898e22ec70',
    email: 'simonanthony7777@gmail.com',
    passwordHash:
      'scrypt:1d9f5ed4fea04a75b57c178c6f4d79b2:28a63328d2d88d10f00e9ccc973bc7cd373b7e2e122580e780a303282b64dfe5c7dac3ca9a955034910d48edd76097121491e77f3245082dba5d1360e9b91282',
    fullName: 'Simon Anthony',
    stageName: 'Simon Anthony',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Pro -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-11-10T08:52:22.874+00:00',
    updatedAt: '2026-11-10T08:52:22.874+00:00',
  },
  {
    id: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    email: 'infomxtrbusiness@gmail.com',
    passwordHash:
      'scrypt:f5508c3e2b4b9cf241a479cee3f799d9:7baaa8b297e64b4a11b1d0c0f36d60daad69db0d9923613af8b422557572b76f0e9a653127ca1c39817bba27957467da86e0ac247a34bfde83eb4b804b60ece0',
    fullName: 'Xtink',
    stageName: 'Xtink',
    role: 'artist',
    status: 'approved',
    planName: 'Pro Plan',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Elite -> Pro Plan)',
    emailVerified: true,
    createdAt: '2026-11-16T09:41:46.374+00:00',
    updatedAt: '2026-11-16T09:41:46.374+00:00',
  },
  {
    id: '3928eb8f-ad33-4912-8936-13f969b26079',
    email: 'anudeepshere4rap@gmail.com',
    passwordHash:
      'scrypt:21d338cc1935c87428f3e6d2ca744fd5:dab9f30c17711b59e18a20c8bebe7faeffc6650491b47db627260655f4cb51fc0bd85db3d12b0ce8e40ff7471d23fecaf12802e35e14b62a9d2af6b0d5c8005c',
    fullName: 'Anudeep',
    stageName: 'Anudeep',
    role: 'artist',
    status: 'approved',
    planName: 'Free',
    planStartDate: null,
    planEndDate: null,
    authorizedCLines: [],
    authorizedPLines: [],
    payoutDetails: { method: 'upi' },
    applicationNote: 'Migrated user (Legacy: Free -> Free)',
    emailVerified: true,
    createdAt: '2026-12-03T13:00:57.243+00:00',
    updatedAt: '2026-12-03T13:00:57.243+00:00',
  },
];

const LEGACY_LABELS: LegacyLabelSeed[] = [
  {
    id: 'lbl_global_wavora',
    ownerId: null,
    name: 'Wavora Records',
    isGlobal: true,
    createdAt: '2026-12-27T17:55:37.831Z',
  },
  {
    id: 'lbl_global_indie',
    ownerId: null,
    name: 'Wavora Indie Collective',
    isGlobal: true,
    createdAt: '2026-12-27T17:55:37.831Z',
  },
  {
    id: 'lbl_global_wavora_live',
    ownerId: null,
    name: 'Wavora Live',
    isGlobal: true,
    createdAt: '2026-12-27T17:55:37.831Z',
  },
  {
    id: 'a64e7f17-4a81-448b-97bd-5a2ba688da35',
    ownerId: 'c0b93e7c-356f-4cb2-be1d-3fe5444f2000',
    name: 'wave',
    isGlobal: false,
    createdAt: '2026-06-13T09:16:01.413463+00:00',
  },
  {
    id: 'c6aae0fa-8e62-4b1b-b6a3-450a451f18c7',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'The9Eleven',
    isGlobal: false,
    createdAt: '2026-06-13T11:34:13.900967+00:00',
  },
  {
    id: '850dab66-f5a9-4341-850c-aa947b55d026',
    ownerId: 'fd6bfb09-3bb3-413b-9a8d-1e4e1f1f58cb',
    name: 'DEMISE',
    isGlobal: false,
    createdAt: '2026-08-26T09:20:58.644567+00:00',
  },
  {
    id: '8505a59c-9995-4a35-9d55-596045251262',
    ownerId: 'fd6bfb09-3bb3-413b-9a8d-1e4e1f1f58cb',
    name: 'DAMN STUDIOS',
    isGlobal: false,
    createdAt: '2026-11-09T20:26:19.817554+00:00',
  },
  {
    id: '8e4419d8-af62-43c8-bac9-28b0aa075349',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    name: 'Narak Dwar',
    isGlobal: false,
    createdAt: '2026-11-10T06:10:35.447906+00:00',
  },
  {
    id: '4b4dc3ef-b6eb-4deb-86d7-4ea357f8cf1b',
    ownerId: '3e51528b-af37-4538-9ae0-d1898e22ec70',
    name: 'Simon Sound Lab',
    isGlobal: false,
    createdAt: '2026-11-10T08:54:32.885246+00:00',
  },
];

const LEGACY_ARTISTS: LegacyArtistSeed[] = [
  {
    id: 'd79d758e-0f48-406e-bd45-e9dbddd155f9',
    ownerId: '84ae5703-5415-4ca2-8ca4-406ce559fc66',
    name: 'Thiryfive',
    spotifyUrl: 'https://open.spotify.com/user/31jfu4axcfmd2nbamz3inetvlaku?si=ZYGNnvAER4u2TRaZkX_uYg',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/thiryfive?igsh=MWF0empqNnEyOG9nZw==',
    createdAt: '2026-06-12T11:46:45.666477+00:00',
  },
  {
    id: '79da9b34-d29a-4a52-95c0-58f5c8195d17',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'The9Eleven',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/the9elevenn/?utm_source=ig_web_button_share_sheet',
    createdAt: '2026-06-12T14:24:38.089842+00:00',
  },
  {
    id: 'fc35daab-65f2-4f63-a16d-5fdc05ca16e5',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'SAYAM',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/t9egoatsayam_?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw==',
    createdAt: '2026-06-13T05:49:57.785295+00:00',
  },
  {
    id: '3a787d8a-e25d-410a-9e25-24a3ff59e0c6',
    ownerId: 'c0b93e7c-356f-4cb2-be1d-3fe5444f2000',
    name: 'ccc',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: '',
    createdAt: '2026-06-13T08:01:33.094952+00:00',
  },
  {
    id: '96239d1e-147b-4119-aa3e-1fae951b5d3f',
    ownerId: '647968db-5de8-46c3-96c3-7f8f4b342c86',
    name: 'llll',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: '',
    createdAt: '2026-06-13T08:20:34.559203+00:00',
  },
  {
    id: '8c4a121c-3251-4d64-b127-0349f06ba829',
    ownerId: 'c0b93e7c-356f-4cb2-be1d-3fe5444f2000',
    name: 'kaale laal',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: '',
    createdAt: '2026-06-13T09:35:51.733359+00:00',
  },
  {
    id: '4413b7e5-203b-4bfb-88ae-0648384ce56f',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'Demise ',
    spotifyUrl: 'https://open.spotify.com/artist/3f6NadCgX1bxa1BD5nlaAd?si=jqTR9B25QCyMaZu7Z9OGeQ',
    appleMusicUrl: 'https://music.apple.com/us/artist/demise/1727114982',
    instagramUrl: 'https://www.instagram.com/demise_damn/',
    createdAt: '2026-06-13T11:34:22.248236+00:00',
  },
  {
    id: '44249677-105b-4c59-aa10-9a916ee34cbd',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'Eagle Eye',
    spotifyUrl: 'https://open.spotify.com/artist/3gVTwZfdocfnIPNG6nvzr0?si=bYE_6lp3Tu2DefDLnaJ7kw',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/eagle_eyes_78?igsh=d3R2Y3Q3MTFlaHho',
    createdAt: '2026-06-13T11:35:12.448514+00:00',
  },
  {
    id: 'b0811ad2-69d4-43ed-bd89-128cc698a06f',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'Advait.',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/strawhat0.0advait?igsh=MW40MHhqaWxnbWJvNQ==',
    createdAt: '2026-06-13T11:35:40.44871+00:00',
  },
  {
    id: 'bb54257a-e992-42e5-9d18-60885aa32641',
    ownerId: 'c0b93e7c-356f-4cb2-be1d-3fe5444f2000',
    name: 'e',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: '',
    createdAt: '2026-06-13T14:38:20.625735+00:00',
  },
  {
    id: '16967527-5bac-4d7d-8a04-de33409fa3df',
    ownerId: 'fd6bfb09-3bb3-413b-9a8d-1e4e1f1f58cb',
    name: 'DEMISE',
    spotifyUrl: 'https://open.spotify.com/artist/3f6NadCgX1bxa1BD5nlaAd?si=jqTR9B25QCyMaZu7Z9OGeQ',
    appleMusicUrl: 'https://music.apple.com/us/artist/demise/1727114982',
    instagramUrl: 'https://www.instagram.com/demise_damn/',
    createdAt: '2026-06-13T16:49:46.414257+00:00',
  },
  {
    id: '4636ff2d-a750-4ac8-bba2-ab1949c1bd1c',
    ownerId: '09f52176-7fd1-4e05-95e3-d686afc38ae6',
    name: 'Kafan',
    spotifyUrl: 'https://open.spotify.com/artist/0g5jww8zAtCq7bHVO62amk?si=P3ZkjycrRMenfiEe1Qdrqg',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/kafanmusic?igsh=a2c1dGh4ZHZuN3By',
    createdAt: '2026-06-20T09:22:41.624735+00:00',
  },
  {
    id: '59e386f6-e1bc-4ea8-8bb6-1dcb6bda7d84',
    ownerId: 'usr_9282bb3dce408a83',
    name: 'divyanshdrace',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://pub-2430f3b3d1ef49adb5748b5419f0ab71.r2.dev',
    createdAt: '2026-08-22T19:20:32.492476+00:00',
  },
  {
    id: 'b9a98029-3c67-494c-a726-44f7e0633388',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    name: 'Narak Dwar',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/narak_dwar.03?srtk=b3Nlajh6MWhwdWoz',
    createdAt: '2026-11-10T06:35:11.964755+00:00',
  },
  {
    id: '685dd849-4826-439d-b288-a263ddb7fdeb',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    name: 'Happy on the Stage',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/happyonthestage78/',
    createdAt: '2026-11-10T06:37:37.838092+00:00',
  },
  {
    id: '1ce1d3a8-6b0a-480e-af2a-fbbc2a7617ac',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    name: 'Avatar',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/avatar_on_mic.78/',
    createdAt: '2026-11-10T06:48:57.01538+00:00',
  },
  {
    id: '5c70643b-02c6-485f-acfe-40680ff425d1',
    ownerId: '2c8c5a3f-6939-4087-9f3f-681c7348a893',
    name: 'KRRISH SAINI',
    spotifyUrl:
      'https://open.spotify.com/artist/73wpU7T5eOX1CdfALVsEvs?si=l7bmPBcARrW0772W9MZcyw&utm_source=copy-link',
    appleMusicUrl: 'https://music.apple.com/in/artist/krrish-saini/1615011321',
    instagramUrl: 'https://www.instagram.com/krrishssaini',
    createdAt: '2026-11-10T08:09:02.768805+00:00',
  },
  {
    id: '75428430-f427-4b59-b224-093300be56af',
    ownerId: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    name: 'Xtink',
    spotifyUrl:
      'https://open.spotify.com/artist/3x7WQmbyJXAxBgCdA703pX?si=PKbJTAtWT8-VJOl-7jk6Iw&utm_source=copy-link',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/xtink.music?vrfl=cWZpM3ZoY2d2MnVy',
    createdAt: '2026-11-16T09:49:03.054095+00:00',
  },
  {
    id: '8fc705a4-ad1f-4bf0-9466-f246a7883d78',
    ownerId: '3928eb8f-ad33-4912-8936-13f969b26079',
    name: 'Anudeep',
    spotifyUrl: '',
    appleMusicUrl: '',
    instagramUrl: 'https://www.instagram.com/lavvyyyyyy?dmpr=MXY2b3ZwczhmazdoMg%3D%3D&utm_source=qr',
    createdAt: '2026-12-08T06:59:08.509577+00:00',
  },
];

const LEGACY_FILES: LegacyFileSeed[] = [
  {
    id: 'fil_cov_2e59817e-2b0',
    ownerId: '3928eb8f-ad33-4912-8936-13f969b26079',
    provider: 'supabase',
    storageKey: '3928eb8f-ad33-4912-8936-13f969b26079/Anudeep/WELCOME_ME/cover/cover_1796715876010.jpeg',
    originalName: 'cover_1796715876010.jpeg',
    safeFilename: 'WELCOME_ME_cover.jpeg',
    mimeType: 'image/jpeg',
    kind: 'cover',
    publicUrl: '/assets/aistudio/cover_1796715876010_d3ea14b4.jpeg',
    sizeBytes: 0,
    createdAt: '2026-12-08T07:55:36.314+00:00',
  },
  {
    id: 'fil_aud_2e59817e_1',
    ownerId: '3928eb8f-ad33-4912-8936-13f969b26079',
    provider: 'supabase',
    storageKey: '3928eb8f-ad33-4912-8936-13f969b26079/Anudeep/WELCOME_ME/track 1/WELCOME ME.wav',
    originalName: 'WELCOME ME',
    safeFilename: 'WELCOME ME.wav',
    mimeType: 'audio/wav',
    kind: 'audio',
    publicUrl:
      'https://piqzvuooqdrobqqewgtx.supabase.co/storage/v1/object/public/app-file/3928eb8f-ad33-4912-8936-13f969b26079/Anudeep/WELCOME_ME/track%201/WELCOME%20ME.wav',
    sizeBytes: 0,
    createdAt: '2026-12-08T07:55:36.314+00:00',
  },
  {
    id: 'fil_cov_357c15be-8be',
    ownerId: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    provider: 'supabase',
    storageKey: '0934138d-4ee5-48d3-beea-836fdf2b3147/Xtink/take_you_high_/cover/cover_1795107882039.jpg',
    originalName: 'cover_1795107882039.jpg',
    safeFilename: 'take_you_high_cover.jpg',
    mimeType: 'image/jpeg',
    kind: 'cover',
    publicUrl: '/assets/aistudio/cover_1795107882039_61f0f879.jpg',
    sizeBytes: 0,
    createdAt: '2026-11-16T17:19:25.823+00:00',
  },
  {
    id: 'fil_aud_357c15be_1',
    ownerId: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    provider: 'supabase',
    storageKey: '0934138d-4ee5-48d3-beea-836fdf2b3147/Xtink/take_you_high_/track 1/take you high .wav',
    originalName: 'take you high ',
    safeFilename: 'take you high .wav',
    mimeType: 'audio/wav',
    kind: 'audio',
    publicUrl:
      'https://piqzvuooqdrobqqewgtx.supabase.co/storage/v1/object/public/app-file/0934138d-4ee5-48d3-beea-836fdf2b3147/Xtink/take_you_high_/track%201/take%20you%20high%20.wav',
    sizeBytes: 0,
    createdAt: '2026-11-16T17:19:25.823+00:00',
  },
  {
    id: 'fil_cov_97d6b47f-63f',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    provider: 'supabase',
    storageKey: 'c655100a-a530-402e-98e2-963cd02f216e/Narak_Dwar/Gaadi_Chale/cover/cover_1794293601058.jpg',
    originalName: 'cover_1794293601058.jpg',
    safeFilename: 'Gaadi_Chale_cover.jpg',
    mimeType: 'image/jpeg',
    kind: 'cover',
    publicUrl: '/assets/aistudio/Picsart_26-11-18_12-11-36-424_jpg_3000x3000_1794984532287_7335daad.jpg',
    sizeBytes: 0,
    createdAt: '2026-11-10T06:58:23.333+00:00',
  },
  {
    id: 'fil_aud_97d6b47f_1',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    provider: 'supabase',
    storageKey: 'c655100a-a530-402e-98e2-963cd02f216e/Narak_Dwar/Gaadi_Chale/track 1/Gaadi Chale.wav',
    originalName: 'Gaadi Chale',
    safeFilename: 'Gaadi Chale.wav',
    mimeType: 'audio/wav',
    kind: 'audio',
    publicUrl:
      'https://piqzvuooqdrobqqewgtx.supabase.co/storage/v1/object/public/app-file/c655100a-a530-402e-98e2-963cd02f216e/Narak_Dwar/Gaadi_Chale/track%201/Gaadi%20Chale.wav',
    sizeBytes: 0,
    createdAt: '2026-11-10T06:58:23.333+00:00',
  },
];

const LEGACY_RELEASES: LegacyReleaseSeed[] = [
  {
    id: '2e59817e-2b08-4a94-9af9-983748c33d87',
    ownerId: '3928eb8f-ad33-4912-8936-13f969b26079',
    releaseName: 'WELCOME ME',
    releaseType: 'Single',
    mainArtist: 'Anudeep',
    featuredArtists: '',
    otherArtists: '',
    language: 'Hindi',
    contentType: 'Original',
    primaryGenre: 'Hip-Hop / Rap',
    subGenre: 'Trap',
    labelName: 'Wavora Live',
    upc: '',
    contentIdOptIn: true,
    cLine: '© Wavora Live',
    pLine: '℗ Wavora Live',
    releaseDate: '2026-12-15',
    coverFileId: 'fil_cov_2e59817e-2b0',
    pitchingNote: '',
    status: 'live',
    reviewerFeedback: '',
    createdAt: '2026-12-08T07:55:36.314+00:00',
    updatedAt: '2026-12-08T07:55:36.314+00:00',
    tracks: [
      {
        id: 'trk-temp-1796714654307-0',
        title: 'WELCOME ME',
        mainArtist: 'Anudeep',
        featuredArtists: '',
        otherArtists: '',
        genre: 'Hip-Hop / Rap',
        subGenre: 'Trap',
        language: 'Hindi',
        producer: 'Demise',
        lyricist: 'Anudeep',
        composer: 'Anudeep',
        isrc: '',
        explicit: true,
        contentIdOptIn: true,
        audioFileId: 'fil_aud_2e59817e_1',
        googleDriveLink: '',
        lyrics:
          'Welcome me aagye is khel me Broski,\nTu abhi tak hai iss game me host hi,\nI skiing here with the pen lage Frosty,\nWhen I been here so many dead, got frostbite,\n\nWelcome me aagye is khel me Broski,\nTu abhi tak hai iss game me host hi,\nI skiing here with the pen lage Frosty,\nWhen I been here so many dead, got frostbite,\n\nTu bars ni baas marta, paas na aa,\nKbhi khaas na tha, tbhi last aaya, ghaas khaya, tbhi haafta tha, khaas khaya\nTune fast rkha maine maas khaya,\nTabhi, yeah,\nMera Upasana se faasla tha,\nTbhi Aastha ko paas rakha, Saath rakha,\nPar ab wo degyi daga,\nKoi aur ho na saka,\nPar main na fuka,\nSocha fir kalam uthayi or likhta gya,\n\nNow I’m deep in the game,\nJaha pe sharks hi tikke,\nAb ham bars hi likhe,\nDikhe Khush jaise Indra god ji hai,\nAb poora scene bhi tareef kare,\n-Varuna ji lage,\n\nTu mere pen se karna chahta dosti,\nYou want more but she loves me broski,\nYou are friend zoned she put you in her option list,\nLagega auction you just have to bid your skill,\n\nI never tried to fit in your society,\nFuck your rules and her jo chillati teri tai ji,\nThey judge me when I spent days in writing,\nBut I keep running like I wore these Nike,\nWo deti thi anxiety and I gave her I pill,\nDelivered like a god, \nYe Bars jaise Krishna ji,\n\nSympathy ki bhooki hai wo,\nGhar pe na hai symphony,\n\nSense hi ni only multiply she knows,\nBody count 2x2 in a row,\nIn the bed she wannabe baddy,\nOnly skill she got is to be wild in that pose,\nAb roz khulti bolte roz karti post,\nUsing that beauty filter par andar se wo hoe,\nBanati hai wo naya jab bhi feel krti low,\nAnd then blame game chalu she play like a pro,\nGonna spit the truth jab bhi pen karu hold, now,\n\nWelcome me aagye is khel me Broski,\nTu abhi tak hai iss game me host hi,\nI skiing here with the pen lage Frosty,\nWhen I been here so many dead, got frostbite,\n\nWelcome me aagye is khel me Broski,\nTu abhi tak hai iss game me host hi,\nI skiing here with the pen lage Frosty,\nWhen I been here so many dead, got frostbite…',
      },
    ],
  },
  {
    id: '357c15be-8bec-47bb-a4b8-c4a391c22134',
    ownerId: '0934138d-4ee5-48d3-beea-836fdf2b3147',
    releaseName: 'take you high ',
    releaseType: 'Single',
    mainArtist: 'Xtink',
    featuredArtists: '',
    otherArtists: '',
    language: 'English',
    contentType: 'Original',
    primaryGenre: 'Hip-Hop / Rap',
    subGenre: 'Cloud Rap',
    labelName: 'Wavora Live',
    upc: '',
    contentIdOptIn: true,
    cLine: '© Wavora Live',
    pLine: '℗ Wavora Live',
    releaseDate: '2027-01-05',
    coverFileId: 'fil_cov_357c15be-8be',
    pitchingNote: 'lots of kisses',
    status: 'approved',
    reviewerFeedback: '',
    createdAt: '2026-11-16T17:19:25.823+00:00',
    updatedAt: '2026-11-16T17:19:25.823+00:00',
    tracks: [
      {
        id: 'trk-temp-1794841927297-0',
        title: 'take you high ',
        mainArtist: 'Xtink',
        featuredArtists: '',
        otherArtists: '',
        genre: 'Hip-Hop / Rap',
        subGenre: 'Cloud Rap',
        language: 'English',
        producer: 'GOD XTINK ',
        lyricist: 'Abhinav Gaur',
        composer: 'Abhinav Gaur ',
        isrc: '',
        explicit: true,
        contentIdOptIn: true,
        audioFileId: 'fil_aud_357c15be_1',
        googleDriveLink: '',
        lyrics:
          "Bottle bhi khaali aur neend ni aankhon me mere to \u00a0sapne hai \nIs kala ko sab nyochavar paise kamake ni rakhne hai \nBaap Mera teacher tha maths ka bete ko ghanta ni maths samjh aati hai \nMai jeeta hu kalam ki nokh pe ye duniya bas baatein banati hai \n\nMujhe tabhi rokne ko sabhi aae \nKarle padhai beta rap wap baadme \nGaano se hi bhari padi meri schoolbook \nMaine kabhi nahi choda mera sapna \nKabhi kabhi hota regret skill pe \nKoi dekhta nhi yaha pe hai talent \nSabhi ko bas paise kamane hai \nBole karle tu naukri ya padhle \nMaze ke lie ni chuna maine hip hop \nMaine aakhein ni kabhi bhi jhukai thi \nDiya maine meri kala ko hai sabkuch \nMeri kala mujhe khuda bhi banaegi \n\nKaafi logo ka dil maine toda par kisika bhi sapna nhi \nAankhon me jo aansu chupale baawe kisi se bhi Darna nahi \n\nKabse dhundhu tujhko baby mai awaara hi \nTera Bina mera\u00a0\u00a0koi Sahara bhi \nTere ishq me khaai maine kasme bhot \nTera hua na me milke phir dubaara bhi \n\nIn baaton ka mol hi kya hai \nJab sunne ko tu hi nahi \nMai khuda ke samne baitha tha \nMai pucha kya galti meri \n\nBole na kuch wo saamne aake bataaa\nKehti me layak ni tere par na mai samjhaa\n\nMujhe bas chaiye sukoon ki raat \nNeend ni kabhi aai \nNasho me doobta jaara tha peeche tere \nTune mudke dekha nhi \nKhuda ke saamne baithke roya tab\u00a0\u00a0mai kitna thaa\nNaam bhi leta ni tera tabhi tujhse kehta tha \n\nMujhe bas sukoon aur mujhe bas chaiye sukoon \nMujhe bas sukoon aur mujhe bas chaiye sukoon \nMujhe bas sukoon aur mujhe bas chaiye sukoon\nMujhe bas sukoon mujhe bas chaiye sukoon \nMujhe bas sukoon mujhe bas chaiye sukoon \n\nDaaru bhi saath ni deti hai \nJota bhi sath ni deta hai \nKehne ko pass wo baithi hai \nWo puche na pass me kaisa hai ? \n\nMujhe bhi na farak pade teri baaton ka \nKaise ye baatein banati hai tu \nUn baaton me kaise fasaati uljhaati thi \nSeedhe se bata kyu deti ni tu \n\nIt's 5 in the morning \nTeri yaadon me kabse mai jaga \nTeri aankhon se hara\nTeri aankhon se haraaa\n\nAb mujhko \nSandeshe milte mujhko tu na mil saka \nKaise mai jiyunga tera binaaa\nMujhko ye bata de kaise ho tum \nKaise mai jiyunga tere binaaa \n\nAb mujhko \nSandeshe milte mujhko tu na mil saka \nKaise mai jiyunga tera binaaa\nMujhko ye bata de kaise ho tum \nKaise mai jiyunga tere binaaa \n\nI wanna leave this place \nI wanna hold your hand \nI wanna kiss your lips \nI wanna take you high  \n\nI wanna leave this place \nI wanna hold your hand \nI wanna kiss your lips \nI wanna take you high",
      },
    ],
  },
  {
    id: '97d6b47f-63fd-4981-9a8c-68b16f4f70c8',
    ownerId: 'c655100a-a530-402e-98e2-963cd02f216e',
    releaseName: 'Gaadi Chale',
    releaseType: 'Single',
    mainArtist: 'Narak Dwar',
    featuredArtists: 'Happy on the Stage, Avatar',
    otherArtists: '',
    language: 'Hindi',
    contentType: 'Non-Exclusive',
    primaryGenre: 'Hip-Hop / Rap',
    subGenre: 'Drill',
    labelName: 'Narak Dwar',
    upc: '',
    contentIdOptIn: false,
    cLine: '© Narak Dwar',
    pLine: '℗ Narak Dwar',
    releaseDate: '2026-11-25',
    coverFileId: 'fil_cov_97d6b47f-63f',
    pitchingNote: '',
    status: 'live',
    reviewerFeedback: '',
    createdAt: '2026-11-10T06:58:23.333+00:00',
    updatedAt: '2026-11-10T06:58:23.333+00:00',
    tracks: [
      {
        id: 'trk-temp-1794293340000-0',
        title: 'Gaadi Chale',
        mainArtist: 'Narak Dwar',
        featuredArtists: 'Happy on the Stage, Avatar',
        otherArtists: '',
        genre: 'Hip-Hop / Rap',
        subGenre: 'Drill',
        language: 'Hindi',
        producer: 'Narak Dwar',
        lyricist: 'Narak Dwar',
        composer: 'Narak Dwar',
        isrc: '',
        explicit: false,
        contentIdOptIn: false,
        audioFileId: 'fil_aud_97d6b47f_1',
        googleDriveLink: '',
        lyrics: '',
      },
    ],
  },
];

function normalizePlanTier(planName: string): PlanTier {
  const lower = (planName || '').trim().toLowerCase();
  if (lower === 'pro' || lower === 'pro plan' || lower === 'elite') {
    return 'Pro';
  }
  return 'Free';
}

function normalizeStartDate(planStartDate: string | null, createdAt: string): string {
  if (planStartDate && planStartDate.trim()) return planStartDate.trim().slice(0, 10);
  const parsed = new Date(createdAt);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function normalizeEndDate(planEndDate: string | null, startDate: string): string {
  if (planEndDate && planEndDate.trim()) return planEndDate.trim().slice(0, 10);
  const parsed = new Date(`${startDate}T00:00:00.000Z`);
  if (!Number.isNaN(parsed.getTime())) {
    parsed.setUTCFullYear(parsed.getUTCFullYear() + 1);
    return parsed.toISOString().slice(0, 10);
  }
  return new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
}

function normalizeReleaseStatus(status: string): ReleaseStatus {
  const lower = (status || '').trim().toLowerCase();
  if (lower === 'live') return 'Live';
  if (lower === 'approved') return 'Approved';
  if (lower === 'processing') return 'Processing';
  if (lower === 'rejected') return 'Rejected';
  return 'Submitted';
}

export function mergeWavoraMigrationSeed(db: DatabaseState): {
  changedTables: DbCollectionKey[];
  addedCounts: Record<'users' | 'labels' | 'artists' | 'files' | 'releases', number>;
} {
  const changed = new Set<DbCollectionKey>();
  const addedCounts = {
    users: 0,
    labels: 0,
    artists: 0,
    files: 0,
    releases: 0,
  };

  // Build mapping from legacy user IDs -> active DB user IDs so duplicate emails keep existing IDs and FK links never break.
  const ownerIdMap = new Map<string, string>();
  const userById = new Map<string, StoredUser>();
  const userByEmail = new Map<string, StoredUser>();

  for (const u of db.users) {
    userById.set(u.id, u);
    userByEmail.set(u.email.trim().toLowerCase(), u);
  }

  for (const raw of LEGACY_USERS) {
    const email = raw.email.trim().toLowerCase();
    const existing = userById.get(raw.id) ?? userByEmail.get(email);
    if (existing) {
      ownerIdMap.set(raw.id, existing.id);
      continue;
    }

    const startDate = normalizeStartDate(raw.planStartDate, raw.createdAt);
    const endDate = normalizeEndDate(raw.planEndDate, startDate);
    const created: StoredUser = {
      id: raw.id,
      email,
      name: raw.fullName,
      stageName: raw.stageName,
      role: raw.role === 'admin' ? 'admin' : 'artist',
      plan: normalizePlanTier(raw.planName),
      status: raw.status || 'approved',
      planStartDate: startDate,
      planEndDate: endDate,
      authorizedCLines: [...raw.authorizedCLines],
      authorizedPLines: [...raw.authorizedPLines],
      payoutDetails: {
        preferredMethod: raw.payoutDetails?.method?.toLowerCase() === 'bank' ? 'Bank Transfer' : 'UPI',
        upiId: '',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
        accountHolderName: raw.fullName,
      },
      emailVerified: raw.emailVerified ?? true,
      ...(raw.applicationNote ? { applicationNote: raw.applicationNote } : {}),
      createdAt: raw.createdAt,
      passwordHash: raw.passwordHash,
    };

    db.users.push(created);
    userById.set(created.id, created);
    userByEmail.set(email, created);
    ownerIdMap.set(raw.id, created.id);
    addedCounts.users += 1;
    changed.add('users');
  }

  const labelIds = new Set(db.labels.map((l) => l.id));
  for (const raw of LEGACY_LABELS) {
    if (labelIds.has(raw.id)) continue;
    const mappedOwnerId = raw.ownerId ? ownerIdMap.get(raw.ownerId) ?? raw.ownerId : null;
    const resolvedOwnerId = mappedOwnerId && userById.has(mappedOwnerId) ? mappedOwnerId : null;
    const ownerUser = resolvedOwnerId ? userById.get(resolvedOwnerId) : undefined;
    const record: LabelRecord = {
      id: raw.id,
      userId: raw.isGlobal ? null : resolvedOwnerId,
      name: raw.name,
      ownerName: raw.isGlobal ? raw.name : ownerUser?.stageName || ownerUser?.name || raw.name,
      isGlobal: raw.isGlobal,
      createdAt: raw.createdAt,
    };
    db.labels.push(record);
    labelIds.add(record.id);
    addedCounts.labels += 1;
    changed.add('labels');
  }

  const artistIds = new Set(db.artists.map((a) => a.id));
  for (const raw of LEGACY_ARTISTS) {
    if (artistIds.has(raw.id)) continue;
    const mappedUserId = ownerIdMap.get(raw.ownerId) ?? raw.ownerId;
    if (!userById.has(mappedUserId)) continue;
    const record: ArtistProfile = {
      id: raw.id,
      userId: mappedUserId,
      name: raw.name,
      spotifyUrl: raw.spotifyUrl || '',
      appleMusicUrl: raw.appleMusicUrl || '',
      instagramUrl: raw.instagramUrl || '',
      defaultCLine: '',
      defaultPLine: '',
      createdAt: raw.createdAt,
    };
    db.artists.push(record);
    artistIds.add(record.id);
    addedCounts.artists += 1;
    changed.add('artists');
  }

  const fileById = new Map<string, StoredFileMeta>();
  for (const f of db.files) {
    fileById.set(f.id, f);
  }

  for (const raw of LEGACY_FILES) {
    if (fileById.has(raw.id)) continue;
    const mappedUserId = ownerIdMap.get(raw.ownerId) ?? raw.ownerId;
    const record: StoredFileMeta = {
      id: raw.id,
      originalName: raw.originalName,
      safeFilename: raw.safeFilename,
      mimeType: raw.mimeType,
      diskName: raw.storageKey,
      size: raw.sizeBytes,
      uploadedBy: mappedUserId,
      createdAt: raw.createdAt,
      provider: 'supabase',
      kind: raw.kind,
      publicUrl: raw.publicUrl,
    };
    db.files.push(record);
    fileById.set(record.id, record);
    addedCounts.files += 1;
    changed.add('files');
  }

  const releaseIds = new Set(db.releases.map((r) => r.id));
  for (const raw of LEGACY_RELEASES) {
    if (releaseIds.has(raw.id)) continue;
    const mappedUserId = ownerIdMap.get(raw.ownerId) ?? raw.ownerId;
    const ownerUser = userById.get(mappedUserId);
    if (!ownerUser) continue;

    const coverFile = fileById.get(raw.coverFileId);
    const coverArtUrl = coverFile?.publicUrl || `/api/files/${raw.coverFileId}`;

    const tracks: TrackItem[] = raw.tracks.map((tr) => {
      const audioFile = fileById.get(tr.audioFileId);
      return {
        id: tr.id,
        trackName: tr.title,
        mainArtist: tr.mainArtist,
        featuredArtists: tr.featuredArtists || '',
        otherArtists: tr.otherArtists || '',
        genre: tr.genre,
        subGenre: tr.subGenre,
        language: tr.language,
        producer: tr.producer,
        lyricist: tr.lyricist,
        composer: tr.composer,
        isrc: tr.isrc || '',
        explicit: Boolean(tr.explicit),
        contentId: Boolean(tr.contentIdOptIn),
        lyrics: tr.lyrics || '',
        audioUrl: audioFile?.publicUrl || `/api/files/${tr.audioFileId}`,
        audioFileName: audioFile?.safeFilename || `${tr.title}.wav`,
        driveLink: tr.googleDriveLink || '',
      };
    });

    const record: ReleaseRecord = {
      id: raw.id,
      userId: mappedUserId,
      artistEmail: ownerUser.email,
      releaseName: raw.releaseName,
      releaseType: raw.releaseType,
      mainArtist: raw.mainArtist,
      featuredArtists: raw.featuredArtists || '',
      otherArtists: raw.otherArtists || '',
      language: raw.language,
      contentType: raw.contentType,
      primaryGenre: raw.primaryGenre,
      subGenre: raw.subGenre || '',
      labelName: raw.labelName,
      upc: raw.upc || '',
      contentId: Boolean(raw.contentIdOptIn),
      cLine: raw.cLine,
      pLine: raw.pLine,
      releaseDate: raw.releaseDate,
      coverArtUrl,
      pitchingNote: raw.pitchingNote || '',
      tracks,
      status: normalizeReleaseStatus(raw.status),
      reviewerFeedback: raw.reviewerFeedback || '',
      submittedAt: raw.createdAt,
      updatedAt: raw.updatedAt || raw.createdAt,
    };

    db.releases.push(record);
    releaseIds.add(record.id);
    addedCounts.releases += 1;
    changed.add('releases');
  }

  return {
    changedTables: Array.from(changed),
    addedCounts,
  };
}
