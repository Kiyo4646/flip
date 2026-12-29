import type { Timestamp } from 'firebase/firestore';

export type FlipTopic =
  | 'dinners'
  | 'thrift'
  | 'desks'
  | 'views'
  | 'daily'
  | 'fits'
  | 'other';

export type FlipKind = 'verdict' | 'flip';
export type VoteSide = 'A' | 'B';
export type SideOrNone = 'A' | 'B' | 'none';
export type ThemePreference = 'system' | 'light' | 'dark';
export type NavTab = 'feed' | 'explore' | 'activity' | 'profile';
export type FeedFilter = 'all' | 'friends' | 'flip' | 'verdict';

export interface FlipPost {
  id: string;
  ownerId: string;
  authorHandle: string;
  authorName: string;
  authorInitials: string;
  authorColor: string;
  place: string;
  topic: FlipTopic;
  kind: FlipKind;
  imageUrl: string;
  question: string;
  optA: string;
  optB: string;
  votesA: number;
  votesB: number;
  commentsCount: number;
  isPublic: boolean;
  isFriendSeed: boolean;
  isSeed: boolean;
  privacyBlurred: boolean;
  createdAt: Timestamp | string | number | null;
}

export interface VoteRecord {
  id: string;
  postId: string;
  posterId: string;
  voterId: string;
  side: VoteSide;
  kind: FlipKind;
  isCorrect: boolean;
  correctSide: SideOrNone;
  revealNote: string;
  createdAt: Timestamp | string | number | null;
}

export interface CommentRecord {
  id: string;
  postId: string;
  ownerId: string;
  authorHandle: string;
  authorInitials: string;
  authorColor: string;
  text: string;
  photoUrl: string;
  side: SideOrNone;
  isPublic: boolean;
  createdAt: Timestamp | string | number | null;
}

export interface UserProfile {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  streak: number;
  totalVotes: number;
  flipTotal: number;
  flipCorrect: number;
  savedPostIds: string[];
  vibeTags: string[];
  createdAt: Timestamp | string | number | null;
  updatedAt: Timestamp | string | number | null;
}

export interface FriendScoreRecord {
  id: string;
  posterId: string;
  voterId: string;
  voterHandle: string;
  voterInitials: string;
  voterColor: string;
  flipTotal: number;
  flipCorrect: number;
  totalVotes: number;
  updatedAt: Timestamp | string | number | null;
}

export interface ActivityRecord {
  id: string;
  recipientId: string;
  actorId: string;
  actorHandle: string;
  actorColor: string;
  postId: string;
  type: 'vote' | 'comment' | 'photo_reply' | 'streak';
  message: string;
  read: boolean;
  createdAt: Timestamp | string | number | null;
}

export interface VoteResponse {
  votesA: number;
  votesB: number;
  side: VoteSide;
  correctSide: SideOrNone;
  revealNote: string;
  isCorrect: boolean;
  streak: number;
  totalVotes: number;
  flipTotal: number;
  flipCorrect: number;
  alreadyVoted: boolean;
}

export interface PromptSuggestion {
  question: string;
  optA: string;
  optB: string;
  topic: FlipTopic;
}

export interface SuggestPromptResponse {
  suggestions: PromptSuggestion[];
  aiPowered: boolean;
  safe: boolean;
}

export interface CreatePostPayload {
  place: string;
  topic: FlipTopic;
  kind: FlipKind;
  imageUrl: string;
  question: string;
  optA: string;
  optB: string;
  correctSide: SideOrNone;
  revealNote: string;
  privacyBlurred: boolean;
}
