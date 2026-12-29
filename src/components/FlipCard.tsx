import React from 'react';
import {
  Bookmark,
  Camera,
  Check,
  EyeOff,
  Flame,
  MessageCircle,
  Send,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { FlipPost, VoteRecord, VoteSide } from '../types';
import { computeSplit, formatCount, formatRelativeTime } from '../utils';

interface FlipCardProps {
  post: FlipPost;
  vote?: VoteRecord;
  isSaved: boolean;
  isVoting: boolean;
  isOwner: boolean;
  onVote: (post: FlipPost, side: VoteSide) => void;
  onOpenComments: (post: FlipPost, openPhotoPicker?: boolean) => void;
  onOpenShare: (post: FlipPost) => void;
  onToggleSave: (post: FlipPost) => void;
  onFilterAuthor?: (ownerId: string, handle: string) => void;
  onDelete?: (post: FlipPost) => void;
  onOpenLightbox?: (url: string) => void;
  showDelete?: boolean;
}

export const FlipCard: React.FC<FlipCardProps> = ({
  post,
  vote,
  isSaved,
  isVoting,
  isOwner,
  onVote,
  onOpenComments,
  onOpenShare,
  onToggleSave,
  onFilterAuthor,
  onDelete,
  onOpenLightbox,
  showDelete = false,
}) => {
  const { total, pctA, pctB } = computeSplit(post.votesA, post.votesB);
  const hasVoted = Boolean(vote);
  const isFlip = post.kind === 'flip';

  const revealLabel = (() => {
    if (!vote) return '';
    if (isFlip) {
      return vote.isCorrect ? 'Nailed it!' : 'Fooled!';
    }
    const crowdPct = vote.side === 'A' ? pctA : pctB;
    if (total <= 1) return 'First verdict locked';
    if (crowdPct >= 55) return `With the crowd · ${crowdPct}%`;
    if (crowdPct <= 45) return `Bold call · ${crowdPct}% agree`;
    return 'Dead heat · split crowd';
  })();

  const answerText = (() => {
    if (!vote || !isFlip) return '';
    if (vote.correctSide === 'A') return post.optA;
    if (vote.correctSide === 'B') return post.optB;
    return '';
  })();

  const winningVerdictText = (() => {
    if (!vote || isFlip || total === 0) return '';
    if (pctA === pctB) return '50 / 50 split';
    return pctA > pctB ? `${post.optA} leads (${pctA}%)` : `${post.optB} leads (${pctB}%)`;
  })();

  return (
    <article className="flip-card" aria-label={post.question}>
      <header className="card-header">
        <button
          type="button"
          className="card-author"
          onClick={() => onFilterAuthor?.(post.ownerId, post.authorHandle)}
          disabled={!onFilterAuthor}
        >
          <span
            className="avatar avatar-md"
            style={{ backgroundColor: post.authorColor || '#1E56FF' }}
            aria-hidden="true"
          >
            {post.authorInitials}
          </span>
          <span className="card-author-info">
            <span className="card-author-line">
              <span className="card-handle">@{post.authorHandle}</span>
              <span className="card-time">· {formatRelativeTime(post.createdAt)}</span>
            </span>
            {post.place ? <span className="card-place">{post.place}</span> : null}
          </span>
        </button>

        <div className="card-kind-badges">
          {post.privacyBlurred ? (
            <span className="privacy-badge" title="Details blurred before posting">
              <Shield size={13} aria-hidden="true" />
              <span className="sr-only">Privacy blurred</span>
            </span>
          ) : null}
          <span className={`kind-pill ${isFlip ? 'flip' : 'verdict'}`}>
            {isFlip ? <EyeOff size={12} aria-hidden="true" /> : <Flame size={12} aria-hidden="true" />}
            {isFlip ? 'Flip reveal' : 'Verdict'}
          </span>
        </div>
      </header>

      <div className="card-media">
        <img
          src={post.imageUrl}
          alt={post.question}
          className="card-photo"
          loading="lazy"
          onDoubleClick={() => onOpenLightbox?.(post.imageUrl)}
        />
        <div className="card-photo-scrim" />
        <span className="card-topic-float">#{post.topic}</span>

        <div className="card-overlay">
          <h2 className="card-question">{post.question}</h2>

          {!hasVoted ? (
            <div className="split-buttons" role="group" aria-label="Pick a side">
              <button
                type="button"
                className="split-btn split-btn-a"
                onClick={() => onVote(post, 'A')}
                disabled={isVoting}
              >
                {post.optA}
              </button>
              <button
                type="button"
                className="split-btn split-btn-b"
                onClick={() => onVote(post, 'B')}
                disabled={isVoting}
              >
                {post.optB}
              </button>
              <span className="split-vs-badge" aria-hidden="true">
                VS
              </span>
            </div>
          ) : (
            <div className="split-result" aria-live="polite">
              <div className="split-bar">
                <div
                  className={`split-fill split-fill-a ${vote?.side === 'B' ? 'split-fill-muted' : ''}`}
                  style={{ width: `${Math.max(8, pctA)}%` }}
                />
                <div
                  className={`split-fill split-fill-b ${vote?.side === 'A' ? 'split-fill-muted' : ''}`}
                  style={{ width: `${Math.max(8, pctB)}%` }}
                />
                <div className="split-labels-overlay">
                  <span className="split-label-side">
                    {vote?.side === 'A' ? <Check size={14} strokeWidth={3} /> : null}
                    <span className="split-opt-text">{post.optA}</span>
                    <span className="split-pct">{pctA}%</span>
                  </span>
                  <span className="split-label-side right">
                    <span className="split-pct">{pctB}%</span>
                    <span className="split-opt-text">{post.optB}</span>
                    {vote?.side === 'B' ? <Check size={14} strokeWidth={3} /> : null}
                  </span>
                </div>
              </div>
              <div className="split-tally-line">
                <span>
                  {formatCount(total)} {total === 1 ? 'vote' : 'votes'}
                </span>
                <span>You picked {vote?.side === 'A' ? post.optA : post.optB}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {hasVoted && vote ? (
        <div
          className={`reveal-card ${isFlip && vote.isCorrect ? 'nailed' : ''}`}
          role="status"
          aria-live="polite"
        >
          <div className="reveal-head">
            <span className="reveal-badge">
              {isFlip && vote.isCorrect ? (
                <Sparkles size={14} aria-hidden="true" />
              ) : (
                <Check size={14} aria-hidden="true" />
              )}
              {revealLabel}
            </span>
            {isFlip && answerText ? (
              <span className="reveal-answer-tag">Answer: {answerText}</span>
            ) : winningVerdictText ? (
              <span className="reveal-answer-tag">{winningVerdictText}</span>
            ) : null}
          </div>
          {vote.revealNote ? <p className="reveal-note">{vote.revealNote}</p> : null}
        </div>
      ) : null}

      <div className="card-actions">
        <div className="card-actions-left">
          <button
            type="button"
            className="action-btn"
            onClick={() => onOpenComments(post, false)}
            aria-label={`Open clapbacks and photo replies (${post.commentsCount})`}
          >
            <MessageCircle size={19} />
            <span>{formatCount(post.commentsCount)}</span>
          </button>

          <button
            type="button"
            className="action-btn"
            onClick={() => onOpenComments(post, true)}
            aria-label="Post a photo reply"
          >
            <Camera size={19} />
            <span>Photo reply</span>
          </button>

          <button
            type="button"
            className="action-btn"
            onClick={() => onOpenShare(post)}
            aria-label="Send blind link"
          >
            <Send size={18} />
            <span>Send blind</span>
          </button>
        </div>

        <div className="card-actions-left">
          {showDelete && isOwner && onDelete ? (
            <button
              type="button"
              className="action-btn"
              onClick={() => onDelete(post)}
              aria-label="Delete flip"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 size={18} />
            </button>
          ) : null}
          <button
            type="button"
            className={`action-btn ${isSaved ? 'saved' : ''}`}
            onClick={() => onToggleSave(post)}
            aria-label={isSaved ? 'Remove bookmark' : 'Save flip'}
            aria-pressed={isSaved}
          >
            <Bookmark size={19} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </article>
  );
};
