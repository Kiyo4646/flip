import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  LogOut,
  Moon,
  Pencil,
  Sun,
  Trash2,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import type {
  FlipPost,
  FriendScoreRecord,
  ThemePreference,
  UserProfile,
  VoteRecord,
} from '../types';
import {
  computeSplit,
  copyToClipboard,
  formatCount,
  HANDLE_RE,
  initialsFromName,
} from '../utils';

interface ProfileViewProps {
  isSignedIn: boolean;
  uid: string | null;
  profile: UserProfile | null;
  myPosts: FlipPost[];
  allPosts: FlipPost[];
  votes: VoteRecord[];
  friendScores: FriendScoreRecord[];
  themePref: ThemePreference;
  standaloneUrl?: string | null;
  onChangeTheme: (pref: ThemePreference) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveProfile: (updates: { displayName: string; handle: string; bio: string }) => Promise<void>;
  onSelectPost: (post: FlipPost) => void;
  onDeletePost: (post: FlipPost) => void;
  onToast: (message: string) => void;
}

type ProfileSubTab = 'grid' | 'friends' | 'vibe';

export const ProfileView: React.FC<ProfileViewProps> = ({
  isSignedIn,
  uid,
  profile,
  myPosts,
  allPosts,
  votes,
  friendScores,
  themePref,
  standaloneUrl,
  onChangeTheme,
  onSignIn,
  onSignOut,
  onSaveProfile,
  onSelectPost,
  onDeletePost,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<ProfileSubTab>('grid');
  const [gridMode, setGridMode] = useState<'mine' | 'saved'>('mine');
  const [editing, setEditing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftHandle, setDraftHandle] = useState('');
  const [draftBio, setDraftBio] = useState('');

  const savedSet = useMemo(() => new Set(profile?.savedPostIds ?? []), [profile?.savedPostIds]);
  const savedPosts = useMemo(
    () => allPosts.filter((p) => savedSet.has(p.id)),
    [allPosts, savedSet],
  );

  const sharpPct = useMemo(() => {
    const total = profile?.flipTotal ?? 0;
    const correct = profile?.flipCorrect ?? 0;
    if (total <= 0) return 0;
    return Math.round((correct / total) * 100);
  }, [profile?.flipTotal, profile?.flipCorrect]);

  const sortedLeaderboard = useMemo(() => {
    return [...friendScores].sort((a, b) => {
      const rateA = a.flipTotal > 0 ? a.flipCorrect / a.flipTotal : -1;
      const rateB = b.flipTotal > 0 ? b.flipCorrect / b.flipTotal : -1;
      if (rateB !== rateA) return rateB - rateA;
      return b.totalVotes - a.totalVotes;
    });
  }, [friendScores]);

  const vibeMirror = useMemo(() => {
    const postsById = new Map(allPosts.map((p) => [p.id, p]));
    let sideACount = 0;
    let sideBCount = 0;
    let withCrowd = 0;
    let verdictVotes = 0;
    const topicCounts: Record<string, number> = {};

    for (const v of votes) {
      if (v.side === 'A') sideACount += 1;
      if (v.side === 'B') sideBCount += 1;
      const post = postsById.get(v.postId);
      if (post) {
        topicCounts[post.topic] = (topicCounts[post.topic] || 0) + 1;
        const { pctA, pctB, total } = computeSplit(post.votesA, post.votesB);
        if (total >= 2) {
          verdictVotes += 1;
          const votedSidePct = v.side === 'A' ? pctA : pctB;
          if (votedSidePct >= 50) withCrowd += 1;
        }
      }
    }

    const totalVotes = sideACount + sideBCount;
    const sideAPct = totalVotes > 0 ? Math.round((sideACount / totalVotes) * 100) : 50;
    const crowdAlignPct = verdictVotes > 0 ? Math.round((withCrowd / verdictVotes) * 100) : 0;

    let topTopic = 'daily';
    let maxTopic = 0;
    for (const [k, count] of Object.entries(topicCounts)) {
      if (count > maxTopic) {
        maxTopic = count;
        topTopic = k;
      }
    }

    const headline =
      totalVotes === 0
        ? 'Blank Canvas'
        : sharpPct >= 75 && (profile?.flipTotal ?? 0) >= 2
          ? 'Mind Reader'
          : verdictVotes >= 2 && crowdAlignPct < 45
            ? 'Plot-Twist Voter'
            : sideAPct >= 65
              ? 'Team Cobalt'
              : sideAPct <= 35
                ? 'Team Tangerine'
                : 'Balanced Eye';

    const derivedTags = new Set<string>(profile?.vibeTags ?? []);
    if ((profile?.streak ?? 0) >= 3) derivedTags.add('Streak holder');
    if (sharpPct >= 70 && (profile?.flipTotal ?? 0) >= 1) derivedTags.add('Sharp instinct');
    if (verdictVotes >= 2 && crowdAlignPct < 45) derivedTags.add('Contrarian');
    if (verdictVotes >= 2 && crowdAlignPct >= 65) derivedTags.add('Pulse checker');
    if (myPosts.length > 0) derivedTags.add('Story maker');
    if (maxTopic > 0) derivedTags.add(`#${topTopic} regular`);

    return {
      headline,
      totalVotes,
      sideAPct,
      sideBPct: 100 - sideAPct,
      crowdAlignPct,
      verdictVotes,
      topTopic,
      tags: Array.from(derivedTags).slice(0, 6),
    };
  }, [allPosts, myPosts.length, profile?.flipTotal, profile?.streak, profile?.vibeTags, sharpPct, votes]);

  const startEditing = () => {
    setDraftName(profile?.displayName ?? '');
    setDraftHandle(profile?.handle ?? '');
    setDraftBio(profile?.bio ?? '');
    setEditError(null);
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const displayName = draftName.trim();
    const handle = draftHandle.trim().replace(/^@+/, '');
    const bio = draftBio.trim();

    if (displayName.length < 1 || displayName.length > 40) {
      setEditError('Display name must be 1–40 characters.');
      return;
    }
    if (!HANDLE_RE.test(handle)) {
      setEditError('Handle must be 2–30 characters using letters, numbers, ".", "_", or "-".');
      return;
    }
    if (bio.length > 140) {
      setEditError('Bio must be under 140 characters.');
      return;
    }

    setSavingProfile(true);
    setEditError(null);
    try {
      await onSaveProfile({ displayName, handle, bio });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCopyVibe = async () => {
    const handle = profile?.handle ? `@${profile.handle}` : 'me';
    const text = `My flip Vibe Mirror (${handle}): ${vibeMirror.headline} · ${sharpPct}% sharp · ${profile?.streak ?? 0}d streak · ${vibeMirror.sideAPct}/${vibeMirror.sideBPct} Cobalt/Tangerine split`;
    const ok = await copyToClipboard(text);
    onToast(ok ? 'Vibe Mirror copied' : 'Copy unavailable in this browser');
  };

  const themeControls = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {(['system', 'light', 'dark'] as const).map((pref) => (
        <button
          key={pref}
          type="button"
          className={`tool-pill ${themePref === pref ? 'active' : ''}`}
          onClick={() => onChangeTheme(pref)}
          aria-pressed={themePref === pref}
        >
          {pref === 'light' ? <Sun size={12} /> : pref === 'dark' ? <Moon size={12} /> : null}
          {pref === 'system' ? 'Auto' : pref === 'light' ? 'Light' : 'Dark'}
        </button>
      ))}
    </div>
  );

  if (!isSignedIn || !uid) {
    return (
      <section className="profile-view" aria-label="Profile">
        <div className="section-title-row">
          <h1 className="view-heading">You</h1>
          {themeControls}
        </div>
        <div className="empty-state">
          <span className="empty-state-icon">
            <UserIcon size={22} />
          </span>
          <p className="empty-state-title">Build your streak &amp; Vibe Mirror</p>
          <p className="empty-state-sub">
            Sign in with Google to save flips, see which friends read you best, and keep your daily sharp % score.
          </p>
          <button type="button" className="btn-primary" onClick={onSignIn}>
            Sign in with Google
          </button>
          {standaloneUrl ? (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <ExternalLink size={14} />
              Open in Browser to Sign In
            </a>
          ) : null}
        </div>
      </section>
    );
  }

  const displayName = profile?.displayName || 'Flip member';
  const handle = profile?.handle || 'member';
  const bio = profile?.bio || 'Posting real moments with a twist.';
  const gridPosts = gridMode === 'mine' ? myPosts : savedPosts;

  return (
    <section className="profile-view" aria-label="Profile">
      <div className="section-title-row">
        <h1 className="view-heading">You</h1>
        {themeControls}
      </div>

      <div className="profile-card">
        <div className="profile-top">
          <span
            className="avatar avatar-xl"
            style={{ backgroundColor: profile?.avatarColor || '#1E56FF' }}
            aria-hidden="true"
          >
            {initialsFromName(displayName)}
          </span>
          <div className="profile-identity">
            <h2 className="profile-name">{displayName}</h2>
            <span className="profile-handle">@{handle}</span>
          </div>
        </div>

        {!editing ? (
          <>
            <p className="profile-bio">{bio}</p>
            <div className="profile-actions-row">
              <button type="button" className="btn-secondary" onClick={startEditing} style={{ height: 34 }}>
                <Pencil size={13} />
                Edit profile
              </button>
              <button type="button" className="btn-ghost" onClick={onSignOut}>
                <LogOut size={14} />
                Sign out
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="field-group">
              <label htmlFor="prof-name" className="field-label">Display name</label>
              <input
                id="prof-name"
                type="text"
                className="text-input"
                maxLength={40}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="prof-handle" className="field-label">Handle</label>
              <input
                id="prof-handle"
                type="text"
                className="text-input"
                maxLength={30}
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
              />
            </div>
            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="prof-bio" className="field-label">Bio</label>
                <span className="field-count">{draftBio.length}/140</span>
              </div>
              <textarea
                id="prof-bio"
                className="text-area"
                maxLength={140}
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
              />
            </div>
            {editError ? <div className="form-error">{editError}</div> : null}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn-primary" disabled={savingProfile} style={{ height: 36 }}>
                <Check size={14} />
                {savingProfile ? 'Saving...' : 'Save changes'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={savingProfile}
                onClick={() => setEditing(false)}
                style={{ height: 36 }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="stats-row">
          <div className="stat-cell">
            <span className="stat-val">{formatCount(myPosts.length)}</span>
            <span className="stat-lbl">Flips</span>
          </div>
          <div className="stat-cell">
            <span className="stat-val emerald">
              {(profile?.flipTotal ?? 0) > 0 ? `${sharpPct}%` : '—'}
            </span>
            <span className="stat-lbl">Sharp %</span>
          </div>
          <div className="stat-cell">
            <span className="stat-val">{profile?.streak ?? 0}</span>
            <span className="stat-lbl">Streak</span>
          </div>
        </div>
      </div>

      <div className="profile-tabs" role="tablist" aria-label="Profile sections">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'grid'}
          className={`profile-tab-btn ${subTab === 'grid' ? 'active' : ''}`}
          onClick={() => setSubTab('grid')}
        >
          Grid
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'friends'}
          className={`profile-tab-btn ${subTab === 'friends' ? 'active' : ''}`}
          onClick={() => setSubTab('friends')}
        >
          Who knows me
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'vibe'}
          className={`profile-tab-btn ${subTab === 'vibe' ? 'active' : ''}`}
          onClick={() => setSubTab('vibe')}
        >
          Vibe Mirror
        </button>
      </div>

      {subTab === 'grid' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="grid-toggle-row">
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`tool-pill ${gridMode === 'mine' ? 'active' : ''}`}
                onClick={() => setGridMode('mine')}
              >
                My flips ({myPosts.length})
              </button>
              <button
                type="button"
                className={`tool-pill ${gridMode === 'saved' ? 'active' : ''}`}
                onClick={() => setGridMode('saved')}
              >
                <Bookmark size={12} />
                Saved ({savedPosts.length})
              </button>
            </div>
          </div>

          {gridPosts.length === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">
                {gridMode === 'mine' ? 'No flips posted yet' : 'No saved flips yet'}
              </p>
              <p className="empty-state-sub">
                {gridMode === 'mine'
                  ? 'Tap New flip to post your first real moment with a hidden twist or open verdict.'
                  : 'Bookmark moments from the feed to revisit their splits and replies anytime.'}
              </p>
            </div>
          ) : (
            <div className="profile-photo-grid">
              {gridPosts.map((post) => {
                const { pctA, pctB } = computeSplit(post.votesA, post.votesB);
                const canDelete = gridMode === 'mine' && post.ownerId === uid;
                return (
                  <div key={post.id} className="grid-tile">
                    <button
                      type="button"
                      style={{ width: '100%', height: '100%', display: 'block' }}
                      onClick={() => onSelectPost(post)}
                      aria-label={post.question}
                    >
                      <img src={post.imageUrl} alt={post.question} loading="lazy" />
                      <div className="grid-tile-bar">
                        <div style={{ width: `${pctA}%`, background: 'var(--side-a)' }} />
                        <div style={{ width: `${pctB}%`, background: 'var(--side-b)' }} />
                      </div>
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        aria-label={`Delete ${post.question}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePost(post);
                        }}
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          width: 26,
                          height: 26,
                          borderRadius: '50%',
                          background: 'rgba(11, 13, 16, 0.72)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {subTab === 'friends' ? (
        sortedLeaderboard.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">
              <Trophy size={22} />
            </span>
            <p className="empty-state-title">Leaderboard unlocks after votes</p>
            <p className="empty-state-sub">
              Post a Flip reveal and share the blind link. Every friend who guesses gets ranked here by accuracy.
            </p>
          </div>
        ) : (
          <div className="leaderboard-list">
            {sortedLeaderboard.map((entry, idx) => {
              const pct =
                entry.flipTotal > 0 ? Math.round((entry.flipCorrect / entry.flipTotal) * 100) : 0;
              return (
                <div key={entry.id} className="leader-row">
                  <span className={`leader-rank ${idx === 0 ? 'top' : ''}`}>#{idx + 1}</span>
                  <span
                    className="avatar avatar-md"
                    style={{ backgroundColor: entry.voterColor || '#1E56FF' }}
                    aria-hidden="true"
                  >
                    {entry.voterInitials}
                  </span>
                  <div className="leader-info">
                    <div className="leader-name-line">
                      <span className="leader-handle">@{entry.voterHandle}</span>
                      <span className="leader-pct">{entry.flipTotal > 0 ? `${pct}%` : '—'}</span>
                    </div>
                    <div className="leader-meter">
                      <div className="leader-meter-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="leader-sub">
                      {entry.flipCorrect}/{entry.flipTotal} flips nailed · {entry.totalVotes} total votes
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : null}

      {subTab === 'vibe' ? (
        <div className="vibe-card">
          <div className="vibe-hero">
            <span className="vibe-kicker">Your Vibe Mirror · @{handle}</span>
            <h2 className="vibe-headline">{vibeMirror.headline}</h2>
            <span style={{ fontSize: 13, opacity: 0.9 }} className="tabular">
              {vibeMirror.totalVotes} votes cast · {(profile?.flipTotal ?? 0) > 0 ? `${sharpPct}% sharp intuition` : 'Start voting to sharpen your read'}
            </span>
          </div>
          <div className="vibe-body">
            <div className="vibe-bar-wrap">
              <div className="vibe-bar-label">
                <span style={{ color: 'var(--side-a)' }}>Side A {vibeMirror.sideAPct}%</span>
                <span style={{ color: 'var(--side-b)' }}>Side B {vibeMirror.sideBPct}%</span>
              </div>
              <div className="vibe-bar-track">
                <div style={{ width: `${vibeMirror.sideAPct}%`, background: 'var(--side-a)' }} />
                <div style={{ width: `${vibeMirror.sideBPct}%`, background: 'var(--side-b)' }} />
              </div>
            </div>

            {vibeMirror.verdictVotes > 0 ? (
              <div className="vibe-bar-wrap">
                <div className="vibe-bar-label">
                  <span>Crowd alignment</span>
                  <span style={{ color: 'var(--emerald)' }}>{vibeMirror.crowdAlignPct}%</span>
                </div>
                <div className="vibe-bar-track">
                  <div
                    style={{
                      width: `${vibeMirror.crowdAlignPct}%`,
                      background: 'var(--emerald)',
                    }}
                  />
                </div>
              </div>
            ) : null}

            {vibeMirror.tags.length > 0 ? (
              <div className="vibe-tags">
                {vibeMirror.tags.map((tag) => (
                  <span key={tag} className="vibe-tag">
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="reveal-note" style={{ color: 'var(--ink-muted)' }}>
                Vote on a few flips and verdicts to unlock your crowd-read tags.
              </p>
            )}

            <button
              type="button"
              className="btn-secondary"
              onClick={() => void handleCopyVibe()}
              style={{ width: '100%' }}
            >
              <Copy size={14} />
              Copy Vibe Card
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
