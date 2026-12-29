import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Compass,
  ExternalLink,
  EyeOff,
  Flame,
  Home,
  Moon,
  Plus,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { apiDeletePost, apiGetPost, apiListPosts, apiVotePost } from './api';
import { ActivityView } from './components/ActivityView';
import { ComposerModal } from './components/ComposerModal';
import { CommentsModal } from './components/CommentsModal';
import { ExploreView } from './components/ExploreView';
import { FlipCard } from './components/FlipCard';
import { ProfileView } from './components/ProfileView';
import { ShareModal } from './components/ShareModal';
import {
  auth,
  db,
  getStandaloneUrl,
  isEmbeddedContext,
  signInWithGooglePopup,
  signOutUser,
} from './firebase';
import type {
  ActivityRecord,
  FeedFilter,
  FlipPost,
  FriendScoreRecord,
  NavTab,
  ThemePreference,
  UserProfile,
  VoteRecord,
  VoteSide,
} from './types';
import {
  colorFromString,
  initialsFromName,
  parseDeepLinkPostId,
  sanitizeHandle,
  toMillis,
} from './utils';

interface AuthFallbackState {
  message: string;
  standaloneUrl: string;
}

function getInitialTheme(): ThemePreference {
  try {
    const saved = window.localStorage.getItem('flip-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export const App: React.FC = () => {
  const [navTab, setNavTab] = useState<NavTab>('feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [selectedAuthorId, setSelectedAuthorId] = useState<string | null>(null);
  const [deepLinkPostId, setDeepLinkPostId] = useState<string | null>(() => parseDeepLinkPostId());
  const [deepLinkPost, setDeepLinkPost] = useState<FlipPost | null>(null);
  const [deepLinkLoading, setDeepLinkLoading] = useState<boolean>(() => Boolean(parseDeepLinkPostId()));

  const [themePref, setThemePref] = useState<ThemePreference>(getInitialTheme);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authFallback, setAuthFallback] = useState<AuthFallbackState | null>(null);

  const [publicPosts, setPublicPosts] = useState<FlipPost[]>([]);
  const [myOwnedPosts, setMyOwnedPosts] = useState<FlipPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [optimisticVotes, setOptimisticVotes] = useState<Record<string, VoteRecord>>({});
  const [votingPostIds, setVotingPostIds] = useState<Record<string, boolean>>({});
  const [activityItems, setActivityItems] = useState<ActivityRecord[]>([]);
  const [friendScores, setFriendScores] = useState<FriendScoreRecord[]>([]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [commentsState, setCommentsState] = useState<{
    postId: string;
    fallbackPost: FlipPost;
    openPhotoPicker: boolean;
  } | null>(null);
  const [sharePost, setSharePost] = useState<FlipPost | null>(null);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const ensuringProfileRef = useRef<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  // Theme application
  useEffect(() => {
    if (themePref === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', themePref);
    }
    try {
      window.localStorage.setItem('flip-theme', themePref);
    } catch {
      // Ignore storage access errors
    }
  }, [themePref]);

  const cycleTheme = () => {
    setThemePref((prev) => {
      if (prev === 'system') return 'dark';
      if (prev === 'dark') return 'light';
      return 'system';
    });
  };

  // Detect browser back/forward for /f/:postId deep links
  useEffect(() => {
    const onPopState = () => {
      setDeepLinkPostId(parseDeepLinkPostId());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Public live feed listener with immediate same-origin Firestore API hydration (NO login wall, NO composite index)
  useEffect(() => {
    let cancelled = false;
    let snapshotSucceeded = false;
    let apiSucceeded = false;

    const hydrateFeed = async (showErrorIfBothFail: boolean) => {
      try {
        const list = await apiListPosts();
        if (cancelled) return;
        apiSucceeded = true;
        if (!snapshotSucceeded) {
          setPublicPosts(list);
        }
        setFeedLoading(false);
        setFeedError(null);
      } catch (err) {
        if (cancelled) return;
        if (showErrorIfBothFail && !snapshotSucceeded && !apiSucceeded) {
          console.error('Public feed API fallback error:', err);
          setFeedError('Could not load the live feed right now.');
          setFeedLoading(false);
        }
      }
    };

    void hydrateFeed(false);

    const q = query(
      collection(db, 'posts'),
      where('isPublic', '==', true),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (cancelled) return;
        if (snap.metadata.fromCache && snap.empty) {
          return;
        }
        snapshotSucceeded = true;
        const list: FlipPost[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FlipPost, 'id'>),
        }));
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setPublicPosts(list);
        setFeedLoading(false);
        setFeedError(null);
      },
      (err) => {
        console.warn('Public feed live listener unavailable, using API hydration:', err);
        if (!apiSucceeded) {
          void hydrateFeed(true);
        } else {
          setFeedLoading(false);
        }
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Deep-link fallback fetch (API + Firestore) if the shared post is outside the first 60 public docs
  useEffect(() => {
    if (!deepLinkPostId) {
      setDeepLinkPost(null);
      setDeepLinkLoading(false);
      return;
    }
    const existing = publicPosts.find((p) => p.id === deepLinkPostId);
    if (existing) {
      setDeepLinkPost(existing);
      setDeepLinkLoading(false);
      return;
    }
    if (deepLinkPost && deepLinkPost.id === deepLinkPostId) {
      setDeepLinkLoading(false);
      return;
    }
    let cancelled = false;
    setDeepLinkLoading(true);
    void (async () => {
      try {
        try {
          const fromApi = await apiGetPost(deepLinkPostId);
          if (!cancelled && fromApi) {
            setDeepLinkPost(fromApi);
            return;
          }
        } catch (err) {
          console.warn('Deep-link API fetch skipped:', err);
        }
        try {
          const snap = await getDoc(doc(db, 'posts', deepLinkPostId));
          if (!cancelled && snap.exists()) {
            setDeepLinkPost({ id: snap.id, ...(snap.data() as Omit<FlipPost, 'id'>) });
          }
        } catch (err) {
          console.warn('Deep-link Firestore fetch skipped:', err);
        }
      } finally {
        if (!cancelled) {
          setDeepLinkLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deepLinkPostId, publicPosts, deepLinkPost]);

  // Keep document.title synced when navigating into or out of /f/:postId
  useEffect(() => {
    if (deepLinkPostId && deepLinkPost) {
      document.title = `${deepLinkPost.question} — flip`;
    } else {
      document.title = 'flip — Pick a side on real moments';
    }
  }, [deepLinkPostId, deepLinkPost]);

  // Gate ALL private listeners strictly inside onAuthStateChanged
  useEffect(() => {
    let unsubPrivate: Array<() => void> = [];

    const clearPrivate = () => {
      for (const u of unsubPrivate) {
        u();
      }
      unsubPrivate = [];
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      clearPrivate();
      setUser(currentUser);
      setAuthFallback((prev) => (currentUser ? null : prev));

      if (!currentUser) {
        setProfile(null);
        setVotes([]);
        setOptimisticVotes({});
        setActivityItems([]);
        setFriendScores([]);
        setMyOwnedPosts([]);
        ensuringProfileRef.current = null;
        return;
      }

      const uid = currentUser.uid;

      // 1. Owner-only user profile doc
      const userDocRef = doc(db, 'users', uid);
      unsubPrivate.push(
        onSnapshot(
          userDocRef,
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
            } else if (ensuringProfileRef.current !== uid) {
              ensuringProfileRef.current = uid;
              const rawName = (currentUser.displayName || 'Flip member').trim().slice(0, 40) || 'Flip member';
              const handle = sanitizeHandle(currentUser.displayName || '', uid);
              const color = colorFromString(uid);
              void setDoc(userDocRef, {
                uid,
                handle,
                displayName: rawName,
                bio: '',
                avatarColor: color,
                streak: 0,
                totalVotes: 0,
                flipTotal: 0,
                flipCorrect: 0,
                savedPostIds: [],
                vibeTags: [],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch((err) => {
                console.warn('Initial profile bootstrap skipped:', err);
              });
            }
          },
          (err) => {
            console.error('Profile listener error:', err);
          },
        ),
      );

      // 2. Private votes by current voter
      unsubPrivate.push(
        onSnapshot(
          query(collection(db, 'votes'), where('voterId', '==', uid)),
          (snap) => {
            const list: VoteRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<VoteRecord, 'id'>),
            }));
            setVotes(list);
          },
          (err) => {
            console.error('Votes listener error:', err);
          },
        ),
      );

      // 3. Private activity inbox
      unsubPrivate.push(
        onSnapshot(
          query(collection(db, 'activity'), where('recipientId', '==', uid)),
          (snap) => {
            const list: ActivityRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ActivityRecord, 'id'>),
            }));
            list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setActivityItems(list);
          },
          (err) => {
            console.error('Activity listener error:', err);
          },
        ),
      );

      // 4. Friend accuracy leaderboard for posts owned by current user
      unsubPrivate.push(
        onSnapshot(
          query(collection(db, 'friendScores'), where('posterId', '==', uid)),
          (snap) => {
            const list: FriendScoreRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FriendScoreRecord, 'id'>),
            }));
            setFriendScores(list);
          },
          (err) => {
            console.error('FriendScores listener error:', err);
          },
        ),
      );

      // 5. All posts owned by current user (includes private/unlisted if any)
      unsubPrivate.push(
        onSnapshot(
          query(collection(db, 'posts'), where('ownerId', '==', uid)),
          (snap) => {
            const list: FlipPost[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FlipPost, 'id'>),
            }));
            list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setMyOwnedPosts(list);
          },
          (err) => {
            console.error('My posts listener error:', err);
          },
        ),
      );
    });

    return () => {
      unsubAuth();
      clearPrivate();
    };
  }, []);

  const handleSignIn = useCallback(async (): Promise<boolean> => {
    const result = await signInWithGooglePopup();
    if (result.ok) {
      setAuthFallback(null);
      showToast('Signed in with Google');
      return true;
    }
    if (result.needsExternalBrowser || isEmbeddedContext()) {
      setAuthFallback({
        message: result.message,
        standaloneUrl: getStandaloneUrl(),
      });
    } else if (result.code !== 'redirecting-localhost') {
      showToast(result.message);
    }
    return false;
  }, [showToast]);

  const handleSignOut = async () => {
    await signOutUser();
    showToast('Signed out');
  };

  // Merge server votes with just-completed optimistic votes so UI stays instant
  const votesByPostId = useMemo(() => {
    const map: Record<string, VoteRecord> = { ...optimisticVotes };
    for (const v of votes) {
      map[v.postId] = v;
    }
    return map;
  }, [votes, optimisticVotes]);

  const savedSet = useMemo(() => new Set(profile?.savedPostIds ?? []), [profile?.savedPostIds]);

  const allKnownPosts = useMemo(() => {
    const byId = new Map<string, FlipPost>();
    for (const p of publicPosts) byId.set(p.id, p);
    for (const p of myOwnedPosts) byId.set(p.id, p);
    if (deepLinkPost) byId.set(deepLinkPost.id, deepLinkPost);
    return Array.from(byId.values()).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  }, [publicPosts, myOwnedPosts, deepLinkPost]);

  const unreadCount = useMemo(
    () => activityItems.filter((item) => !item.read).length,
    [activityItems],
  );

  const getAuthorFilterKey = (p: FlipPost) => (p.isSeed ? `seed:${p.authorHandle}` : p.ownerId);

  // Horizontal active poster strip with dual conic ring for unvoted posters
  const storyAuthors = useMemo(() => {
    const map = new Map<
      string,
      {
        ownerId: string;
        handle: string;
        initials: string;
        color: string;
        hasUnvoted: boolean;
      }
    >();
    for (const p of publicPosts) {
      const key = getAuthorFilterKey(p);
      const existing = map.get(key);
      const isUnvoted = !votesByPostId[p.id];
      if (!existing) {
        map.set(key, {
          ownerId: key,
          handle: p.authorHandle,
          initials: p.authorInitials,
          color: p.authorColor,
          hasUnvoted: isUnvoted,
        });
      } else if (isUnvoted) {
        existing.hasUnvoted = true;
      }
    }
    return Array.from(map.values());
  }, [publicPosts, votesByPostId]);

  const visibleFeedPosts = useMemo(() => {
    const base = publicPosts.filter((p) => {
      if (selectedAuthorId && getAuthorFilterKey(p) !== selectedAuthorId) return false;
      if (feedFilter === 'flip') return p.kind === 'flip';
      if (feedFilter === 'verdict') return p.kind === 'verdict';
      if (feedFilter === 'friends') return p.isFriendSeed || p.ownerId === user?.uid;
      return true;
    });
    return base;
  }, [publicPosts, selectedAuthorId, feedFilter, user?.uid]);

  const selectedAuthorHandle = useMemo(() => {
    if (!selectedAuthorId) return '';
    return storyAuthors.find((s) => s.ownerId === selectedAuthorId)?.handle ?? 'creator';
  }, [selectedAuthorId, storyAuthors]);

  const detailPost = useMemo(
    () => (detailPostId ? allKnownPosts.find((p) => p.id === detailPostId) ?? null : null),
    [detailPostId, allKnownPosts],
  );

  const handleVote = async (post: FlipPost, side: VoteSide) => {
    if (votesByPostId[post.id] || votingPostIds[post.id]) return;

    if (!auth.currentUser) {
      const ok = await handleSignIn();
      if (!ok || !auth.currentUser) return;
    }

    setVotingPostIds((prev) => ({ ...prev, [post.id]: true }));
    try {
      const res = await apiVotePost(post.id, side);

      // Update local post vote counts immediately so split bar animates smoothly
      setPublicPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, votesA: res.votesA, votesB: res.votesB } : p,
        ),
      );
      setDeepLinkPost((prev) =>
        prev && prev.id === post.id
          ? { ...prev, votesA: res.votesA, votesB: res.votesB }
          : prev,
      );

      const newVote: VoteRecord = {
        id: `${post.id}_${auth.currentUser.uid}`,
        postId: post.id,
        posterId: post.ownerId,
        voterId: auth.currentUser.uid,
        side: res.side,
        kind: post.kind,
        isCorrect: res.isCorrect,
        correctSide: res.correctSide,
        revealNote: res.revealNote,
        createdAt: Date.now(),
      };
      setOptimisticVotes((prev) => ({ ...prev, [post.id]: newVote }));

      if (res.alreadyVoted) {
        showToast('Your vote was already locked');
      } else if (post.kind === 'flip') {
        showToast(res.isCorrect ? 'Nailed it! Streak updated' : 'Fooled — check the twist');
      } else {
        showToast('Verdict locked in');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Vote failed — try again');
    } finally {
      setVotingPostIds((prev) => {
        const next = { ...prev };
        delete next[post.id];
        return next;
      });
    }
  };

  const handleToggleSave = async (post: FlipPost) => {
    if (!auth.currentUser) {
      const ok = await handleSignIn();
      if (!ok || !auth.currentUser) return;
    }
    const uid = auth.currentUser.uid;
    const current = profile?.savedPostIds ?? [];
    const exists = current.includes(post.id);
    const nextSaved = exists
      ? current.filter((id) => id !== post.id)
      : [post.id, ...current.filter((id) => id !== post.id)].slice(0, 100);

    try {
      await updateDoc(doc(db, 'users', uid), {
        savedPostIds: nextSaved,
        updatedAt: serverTimestamp(),
      });
      showToast(exists ? 'Removed from saved' : 'Saved to your grid');
    } catch (err) {
      console.error('Save toggle failed:', err);
      showToast('Could not update bookmark');
    }
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    handle: string;
    bio: string;
  }) => {
    if (!auth.currentUser) return;
    await updateDoc(doc(db, 'users', auth.currentUser.uid), {
      displayName: updates.displayName,
      handle: updates.handle,
      bio: updates.bio,
      updatedAt: serverTimestamp(),
    });
    showToast('Profile saved');
  };

  const handleDeletePost = async (post: FlipPost) => {
    if (!auth.currentUser || auth.currentUser.uid !== post.ownerId) return;
    const confirmed = window.confirm('Delete this flip permanently? Its votes and reveal will be removed.');
    if (!confirmed) return;

    try {
      await apiDeletePost(post.id);
      setPublicPosts((prev) => prev.filter((p) => p.id !== post.id));
      setMyOwnedPosts((prev) => prev.filter((p) => p.id !== post.id));
      if (detailPostId === post.id) setDetailPostId(null);
      if (deepLinkPostId === post.id) clearDeepLink();
      showToast('Flip deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete flip');
    }
  };

  const handleMarkActivityRead = async (item: ActivityRecord) => {
    try {
      await updateDoc(doc(db, 'activity', item.id), { read: true });
    } catch (err) {
      console.warn('Mark read failed:', err);
    }
  };

  const handleMarkAllActivityRead = async () => {
    const unread = activityItems.filter((item) => !item.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const item of unread.slice(0, 400)) {
        batch.update(doc(db, 'activity', item.id), { read: true });
      }
      await batch.commit();
      showToast('All caught up');
    } catch (err) {
      console.warn('Mark all read failed:', err);
    }
  };

  const clearDeepLink = () => {
    setDeepLinkPostId(null);
    setDeepLinkPost(null);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  const handlePostCreated = (post: FlipPost) => {
    setPublicPosts((prev) => {
      if (prev.some((p) => p.id === post.id)) return prev;
      return [post, ...prev];
    });
    setNavTab('feed');
    setFeedFilter('all');
    setSelectedAuthorId(null);
    clearDeepLink();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPostById = (postId: string) => {
    if (allKnownPosts.some((p) => p.id === postId)) {
      setDetailPostId(postId);
    } else {
      window.history.pushState({}, '', `/f/${encodeURIComponent(postId)}`);
      setDeepLinkPostId(postId);
      setNavTab('feed');
    }
  };

  const openComposer = () => {
    setComposerOpen(true);
  };

  const renderBrand = () => (
    <button
      type="button"
      className="brand-mark"
      onClick={() => {
        setNavTab('feed');
        setSelectedAuthorId(null);
        clearDeepLink();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      aria-label="flip home"
    >
      <span className="brand-pills" aria-hidden="true">
        <span className="brand-pill-a" />
        <span className="brand-pill-b" />
      </span>
      <span>flip</span>
    </button>
  );

  const isDarkIcon = themePref === 'dark';

  return (
    <div className="app-shell">
      {/* Desktop Compact Left Rail (>= 960px) */}
      <aside className="desktop-rail" aria-label="Primary navigation">
        <div className="rail-brand">{renderBrand()}</div>

        <nav className="rail-nav">
          <button
            type="button"
            className={`rail-item ${navTab === 'feed' ? 'active' : ''}`}
            onClick={() => setNavTab('feed')}
          >
            <Home size={20} strokeWidth={navTab === 'feed' ? 2.4 : 1.9} />
            <span>Feed</span>
          </button>

          <button
            type="button"
            className={`rail-item ${navTab === 'explore' ? 'active' : ''}`}
            onClick={() => setNavTab('explore')}
          >
            <Compass size={20} strokeWidth={navTab === 'explore' ? 2.4 : 1.9} />
            <span>Explore</span>
          </button>

          <button
            type="button"
            className={`rail-item ${navTab === 'activity' ? 'active' : ''}`}
            onClick={() => setNavTab('activity')}
          >
            <Bell size={20} strokeWidth={navTab === 'activity' ? 2.4 : 1.9} />
            <span>Activity</span>
            {unreadCount > 0 ? <span className="rail-badge">{unreadCount}</span> : null}
          </button>

          <button
            type="button"
            className={`rail-item ${navTab === 'profile' ? 'active' : ''}`}
            onClick={() => setNavTab('profile')}
          >
            <UserIcon size={20} strokeWidth={navTab === 'profile' ? 2.4 : 1.9} />
            <span>You</span>
          </button>

          <button type="button" className="rail-item rail-item-create" onClick={openComposer}>
            <Plus size={20} strokeWidth={2.4} />
            <span>New flip</span>
          </button>
        </nav>

        <div className="rail-footer">
          <button
            type="button"
            className="rail-item"
            onClick={cycleTheme}
            style={{ height: 38, fontSize: 13 }}
          >
            {isDarkIcon ? <Moon size={16} /> : <Sun size={16} />}
            <span>
              Theme: {themePref === 'system' ? 'Auto' : themePref === 'dark' ? 'Dark' : 'Light'}
            </span>
          </button>

          {user ? (
            <button
              type="button"
              className="rail-user-btn"
              onClick={() => setNavTab('profile')}
            >
              <span
                className="avatar avatar-md"
                style={{ backgroundColor: profile?.avatarColor || colorFromString(user.uid) }}
              >
                {initialsFromName(profile?.displayName || user.displayName || 'FL')}
              </span>
              <span className="rail-user-meta">
                <span className="rail-user-name">
                  {profile?.displayName || user.displayName || 'Flip member'}
                </span>
                <span className="rail-user-sub">
                  @{profile?.handle || 'member'} · {profile?.streak ?? 0}d streak
                </span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="signin-pill"
              onClick={() => void handleSignIn()}
              style={{ width: '100%', justifyContent: 'center', height: 38 }}
            >
              Sign in with Google
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Sticky Top Header (< 960px) */}
      <header className="mobile-topbar">
        <div className="topbar-left">{renderBrand()}</div>
        <div className="topbar-right">
          {user && (profile?.streak ?? 0) > 0 ? (
            <span className="streak-chip" title="Current streak">
              <Flame size={12} />
              {profile?.streak}
            </span>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            aria-label={`Switch theme (current: ${themePref})`}
            title={`Theme: ${themePref}`}
          >
            {isDarkIcon ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => setNavTab('profile')}
              aria-label="Open profile"
            >
              <span
                className="avatar avatar-sm"
                style={{ backgroundColor: profile?.avatarColor || colorFromString(user.uid) }}
              >
                {initialsFromName(profile?.displayName || user.displayName || 'FL')}
              </span>
            </button>
          ) : (
            <button type="button" className="signin-pill" onClick={() => void handleSignIn()}>
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Centered Gallery Stage */}
      <main className="main-stage">
        {authFallback ? (
          <div className="auth-alert" role="alert">
            <div className="auth-alert-row">
              <div>
                <div className="auth-alert-title">Open flip in a browser tab to sign in</div>
                <p className="auth-alert-msg">{authFallback.message}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAuthFallback(null)}
                aria-label="Dismiss sign-in notice"
                style={{ width: 28, height: 28 }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="auth-alert-actions">
              <a
                href={authFallback.standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ height: 34, fontSize: 12 }}
              >
                <ExternalLink size={13} />
                Open in Browser to Sign In
              </a>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 34, fontSize: 12 }}
                onClick={() => void handleSignIn()}
              >
                Try popup again
              </button>
            </div>
          </div>
        ) : null}

        {navTab === 'feed' ? (
          <div>
            {deepLinkPostId ? (
              <div>
                <div className="deeplink-banner">
                  <div>
                    <div className="deeplink-title">
                      <EyeOff size={14} />
                      Shared blind
                    </div>
                    <div className="deeplink-sub">Vote blind before you see the reveal</div>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={clearDeepLink}
                    style={{ height: 32 }}
                  >
                    <ArrowLeft size={14} />
                    Full feed
                  </button>
                </div>

                {deepLinkPost ? (
                  <div className="feed-list">
                    <FlipCard
                      post={deepLinkPost}
                      vote={votesByPostId[deepLinkPost.id]}
                      isSaved={savedSet.has(deepLinkPost.id)}
                      isVoting={Boolean(votingPostIds[deepLinkPost.id])}
                      isOwner={user?.uid === deepLinkPost.ownerId}
                      onVote={(p, s) => void handleVote(p, s)}
                      onOpenComments={(p, pick) =>
                        setCommentsState({ postId: p.id, fallbackPost: p, openPhotoPicker: Boolean(pick) })
                      }
                      onOpenShare={(p) => setSharePost(p)}
                      onToggleSave={(p) => void handleToggleSave(p)}
                      onDelete={(p) => void handleDeletePost(p)}
                      onOpenLightbox={(url) => setLightboxUrl(url)}
                      showDelete={user?.uid === deepLinkPost.ownerId}
                    />
                  </div>
                ) : feedLoading || deepLinkLoading ? (
                  <div className="skeleton-card" style={{ height: 520 }}>
                    <div className="skeleton-shimmer" style={{ width: '100%', height: '100%' }} />
                  </div>
                ) : (
                  <div className="empty-state" style={{ margin: '0 14px' }}>
                    <p className="empty-state-title">This flip link isn&apos;t available</p>
                    <p className="empty-state-sub">
                      It may have been deleted or set private by its creator.
                    </p>
                    <button type="button" className="btn-primary" onClick={clearDeepLink}>
                      Browse live feed
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="feed-controls">
                  <div className="filter-pills" role="tablist" aria-label="Feed filter">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'friends', label: 'Friends' },
                        { id: 'flip', label: 'Flips' },
                        { id: 'verdict', label: 'Verdicts' },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        role="tab"
                        aria-selected={feedFilter === pill.id}
                        className={`filter-pill ${feedFilter === pill.id ? 'active' : ''}`}
                        onClick={() => setFeedFilter(pill.id)}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {storyAuthors.length > 0 ? (
                    <div className="stories-strip" aria-label="Active posters">
                      {storyAuthors.map((author) => {
                        const isSelected = selectedAuthorId === author.ownerId;
                        return (
                          <button
                            key={author.ownerId}
                            type="button"
                            className={`story-item ${isSelected ? 'selected' : ''}`}
                            onClick={() =>
                              setSelectedAuthorId(isSelected ? null : author.ownerId)
                            }
                            aria-pressed={isSelected}
                            title={`Filter by @${author.handle}`}
                          >
                            <span
                              className={`story-ring ${author.hasUnvoted ? 'unvoted' : ''} ${isSelected ? 'selected' : ''}`}
                            >
                              <span className="story-inner">
                                <span
                                  className="avatar"
                                  style={{ backgroundColor: author.color || '#1E56FF', fontSize: 15 }}
                                >
                                  {author.initials}
                                </span>
                              </span>
                            </span>
                            <span className="story-handle">{author.handle}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                {selectedAuthorId ? (
                  <div className="active-filter-row">
                    <span className="active-filter-chip">
                      Showing @{selectedAuthorHandle}
                      <button
                        type="button"
                        onClick={() => setSelectedAuthorId(null)}
                        aria-label="Clear author filter"
                        style={{ display: 'inline-flex', color: 'var(--ink-muted)' }}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  </div>
                ) : null}

                {feedLoading ? (
                  <div className="feed-list">
                    {[0, 1].map((idx) => (
                      <div key={idx} className="skeleton-card">
                        <div style={{ padding: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
                          <div className="skeleton-shimmer" style={{ width: 36, height: 36, borderRadius: '50%' }} />
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="skeleton-shimmer" style={{ width: '36%', height: 12, borderRadius: 6 }} />
                            <div className="skeleton-shimmer" style={{ width: '24%', height: 10, borderRadius: 6 }} />
                          </div>
                        </div>
                        <div className="skeleton-shimmer" style={{ width: '100%', aspectRatio: '3 / 4' }} />
                      </div>
                    ))}
                  </div>
                ) : feedError ? (
                  <div className="empty-state" style={{ margin: '0 14px' }}>
                    <p className="empty-state-title">Feed hiccup</p>
                    <p className="empty-state-sub">{feedError}</p>
                  </div>
                ) : visibleFeedPosts.length === 0 ? (
                  <div className="empty-state" style={{ margin: '0 14px' }}>
                    <p className="empty-state-title">No flips in this filter yet</p>
                    <p className="empty-state-sub">
                      Switch back to All or post the first moment yourself.
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setFeedFilter('all');
                          setSelectedAuthorId(null);
                        }}
                      >
                        Show all
                      </button>
                      <button type="button" className="btn-primary" onClick={openComposer}>
                        Post a flip
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="feed-list">
                    {visibleFeedPosts.map((post) => (
                      <FlipCard
                        key={post.id}
                        post={post}
                        vote={votesByPostId[post.id]}
                        isSaved={savedSet.has(post.id)}
                        isVoting={Boolean(votingPostIds[post.id])}
                        isOwner={user?.uid === post.ownerId}
                        onVote={(p, s) => void handleVote(p, s)}
                        onOpenComments={(p, pick) =>
                          setCommentsState({ postId: p.id, fallbackPost: p, openPhotoPicker: Boolean(pick) })
                        }
                        onOpenShare={(p) => setSharePost(p)}
                        onToggleSave={(p) => void handleToggleSave(p)}
                        onFilterAuthor={() => {
                          const key = getAuthorFilterKey(post);
                          setSelectedAuthorId((prev) => (prev === key ? null : key));
                        }}
                        onDelete={(p) => void handleDeletePost(p)}
                        onOpenLightbox={(url) => setLightboxUrl(url)}
                      />
                    ))}
                  </div>
                )}

                {!feedLoading && visibleFeedPosts.length > 0 ? (
                  <div className="caught-up">
                    <span className="caught-up-icon">
                      <CheckCircle2 size={22} />
                    </span>
                    <h3 className="caught-up-title">You&apos;re all caught up</h3>
                    <p className="caught-up-sub">
                      No endless scroll. Post a real moment and see whether your friends call it right.
                    </p>
                    <button type="button" className="btn-primary" onClick={openComposer}>
                      <Plus size={16} />
                      Post a flip
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {navTab === 'explore' ? (
          <ExploreView
            posts={publicPosts}
            votesByPostId={votesByPostId}
            onSelectPost={(post) => setDetailPostId(post.id)}
          />
        ) : null}

        {navTab === 'activity' ? (
          <ActivityView
            isSignedIn={Boolean(user)}
            items={activityItems}
            onSignIn={() => void handleSignIn()}
            standaloneUrl={authFallback?.standaloneUrl ?? null}
            onMarkRead={(item) => void handleMarkActivityRead(item)}
            onMarkAllRead={() => void handleMarkAllActivityRead()}
            onOpenPostById={handleOpenPostById}
          />
        ) : null}

        {navTab === 'profile' ? (
          <ProfileView
            isSignedIn={Boolean(user)}
            uid={user?.uid ?? null}
            profile={profile}
            myPosts={myOwnedPosts}
            allPosts={allKnownPosts}
            votes={votes}
            friendScores={friendScores}
            themePref={themePref}
            standaloneUrl={authFallback?.standaloneUrl ?? null}
            onChangeTheme={setThemePref}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onSaveProfile={handleSaveProfile}
            onSelectPost={(post) => setDetailPostId(post.id)}
            onDeletePost={(post) => void handleDeletePost(post)}
            onToast={showToast}
          />
        ) : null}
      </main>

      {/* Mobile Bottom Navigation (< 960px) */}
      <nav className="mobile-bottombar" aria-label="Bottom navigation">
        <button
          type="button"
          className={`tab-btn ${navTab === 'feed' ? 'active' : ''}`}
          onClick={() => setNavTab('feed')}
          aria-current={navTab === 'feed' ? 'page' : undefined}
        >
          <Home size={21} strokeWidth={navTab === 'feed' ? 2.4 : 1.9} />
          <span>Feed</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${navTab === 'explore' ? 'active' : ''}`}
          onClick={() => setNavTab('explore')}
          aria-current={navTab === 'explore' ? 'page' : undefined}
        >
          <Compass size={21} strokeWidth={navTab === 'explore' ? 2.4 : 1.9} />
          <span>Explore</span>
        </button>

        <button
          type="button"
          className="tab-btn-create"
          onClick={openComposer}
          aria-label="Create a new flip"
        >
          <Plus size={22} strokeWidth={2.6} />
        </button>

        <button
          type="button"
          className={`tab-btn ${navTab === 'activity' ? 'active' : ''}`}
          onClick={() => setNavTab('activity')}
          aria-current={navTab === 'activity' ? 'page' : undefined}
        >
          <Bell size={21} strokeWidth={navTab === 'activity' ? 2.4 : 1.9} />
          <span>Activity</span>
          {unreadCount > 0 ? <span className="unread-dot" aria-label="Unread notifications" /> : null}
        </button>

        <button
          type="button"
          className={`tab-btn ${navTab === 'profile' ? 'active' : ''}`}
          onClick={() => setNavTab('profile')}
          aria-current={navTab === 'profile' ? 'page' : undefined}
        >
          <UserIcon size={21} strokeWidth={navTab === 'profile' ? 2.4 : 1.9} />
          <span>You</span>
        </button>
      </nav>

      {/* Modals & Sheets */}
      {composerOpen ? (
        <ComposerModal
          onClose={() => setComposerOpen(false)}
          onCreated={handlePostCreated}
          onRequireAuth={handleSignIn}
          onToast={showToast}
        />
      ) : null}

      {commentsState ? (
        <CommentsModal
          post={
            allKnownPosts.find((p) => p.id === commentsState.postId) ??
            commentsState.fallbackPost
          }
          userVote={votesByPostId[commentsState.postId]}
          autoOpenPhotoPicker={commentsState.openPhotoPicker}
          onClose={() => setCommentsState(null)}
          onRequireAuth={handleSignIn}
          onOpenLightbox={(url) => setLightboxUrl(url)}
          onToast={showToast}
        />
      ) : null}

      {sharePost ? (
        <ShareModal
          post={sharePost}
          onClose={() => setSharePost(null)}
          onToast={showToast}
        />
      ) : null}

      {detailPost ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={detailPost.question}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailPostId(null);
          }}
        >
          <div className="modal-sheet">
            <div className="modal-header">
              <h2 className="modal-title">Flip</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDetailPostId(null)}
                aria-label="Close post view"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ padding: 0 }}>
              <FlipCard
                post={detailPost}
                vote={votesByPostId[detailPost.id]}
                isSaved={savedSet.has(detailPost.id)}
                isVoting={Boolean(votingPostIds[detailPost.id])}
                isOwner={user?.uid === detailPost.ownerId}
                onVote={(p, s) => void handleVote(p, s)}
                onOpenComments={(p, pick) =>
                  setCommentsState({
                    postId: p.id,
                    fallbackPost: p,
                    openPhotoPicker: Boolean(pick),
                  })
                }
                onOpenShare={(p) => setSharePost(p)}
                onToggleSave={(p) => void handleToggleSave(p)}
                onDelete={(p) => void handleDeletePost(p)}
                onOpenLightbox={(url) => setLightboxUrl(url)}
                showDelete={user?.uid === detailPost.ownerId}
              />
            </div>
          </div>
        </div>
      ) : null}

      {lightboxUrl ? (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Full-size photo"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close photo viewer"
          >
            <X size={22} />
          </button>
          <img
            src={lightboxUrl}
            alt="Full view"
            className="lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}

      {toastMsg ? (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
};
