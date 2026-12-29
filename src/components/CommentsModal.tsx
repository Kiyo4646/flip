import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Camera, Send, Trash2, X } from 'lucide-react';
import { apiCreateComment, apiDeleteComment, apiListComments } from '../api';
import { auth, db } from '../firebase';
import type { CommentRecord, FlipPost, VoteRecord } from '../types';
import {
  compressImageFileToDataUrl,
  formatRelativeTime,
  toMillis,
} from '../utils';

interface CommentsModalProps {
  post: FlipPost;
  userVote?: VoteRecord;
  autoOpenPhotoPicker?: boolean;
  onClose: () => void;
  onRequireAuth: () => Promise<boolean>;
  onOpenLightbox: (url: string) => void;
  onToast: (message: string) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  post,
  userVote,
  autoOpenPhotoPicker = false,
  onClose,
  onRequireAuth,
  onOpenLightbox,
  onToast,
}) => {
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [pendingAdded, setPendingAdded] = useState<CommentRecord[]>([]);
  const [deletedIds, setDeletedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let snapshotSucceeded = false;
    let apiSucceeded = false;

    const hydrateFromApi = async (showErrorIfBothFail: boolean) => {
      try {
        const list = await apiListComments(post.id);
        if (cancelled) return;
        apiSucceeded = true;
        if (!snapshotSucceeded) {
          setComments(list);
        }
        setLoading(false);
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        if (showErrorIfBothFail && !snapshotSucceeded && !apiSucceeded) {
          console.error('Comments API fallback error:', err);
          setLoadError('Unable to load replies right now.');
          setLoading(false);
        }
      }
    };

    void hydrateFromApi(false);

    const q = query(
      collection(db, 'comments'),
      where('isPublic', '==', true),
      where('postId', '==', post.id),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (cancelled) return;
        if (snap.metadata.fromCache && snap.empty) {
          return;
        }
        snapshotSucceeded = true;
        const list: CommentRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommentRecord, 'id'>),
        }));
        setComments(list);
        const liveIds = new Set(list.map((c) => c.id));
        setPendingAdded((prev) => prev.filter((c) => !liveIds.has(c.id)));
        setLoading(false);
        setLoadError(null);
      },
      (err) => {
        console.warn('Comments live listener unavailable, using API hydration:', err);
        if (!apiSucceeded) {
          void hydrateFromApi(true);
        } else {
          setLoading(false);
        }
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [post.id]);

  const displayedComments = useMemo(() => {
    const byId = new Map<string, CommentRecord>();
    for (const c of comments) {
      if (!deletedIds[c.id]) byId.set(c.id, c);
    }
    for (const c of pendingAdded) {
      if (!deletedIds[c.id] && !byId.has(c.id)) byId.set(c.id, c);
    }
    return Array.from(byId.values()).sort(
      (a, b) => toMillis(a.createdAt) - toMillis(b.createdAt),
    );
  }, [comments, pendingAdded, deletedIds]);

  useEffect(() => {
    if (autoOpenPhotoPicker && fileInputRef.current) {
      const timer = window.setTimeout(() => {
        fileInputRef.current?.click();
      }, 180);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [autoOpenPhotoPicker]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setCompressing(true);
    try {
      const { dataUrl } = await compressImageFileToDataUrl(file, 720, 136000);
      setPhotoUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not process that photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed && !photoUrl) {
      setFormError('Write a clapback or attach a photo reply.');
      return;
    }
    if (trimmed.length > 240) {
      setFormError('Keep your reply under 240 characters.');
      return;
    }
    setFormError(null);

    if (!auth.currentUser) {
      const signedIn = await onRequireAuth();
      if (!signedIn || !auth.currentUser) return;
    }

    setSubmitting(true);
    try {
      const { comment } = await apiCreateComment(post.id, {
        text: trimmed,
        photoUrl,
      });
      if (comment?.id) {
        setPendingAdded((prev) =>
          prev.some((c) => c.id === comment.id) ? prev : [...prev, comment],
        );
      }
      setText('');
      setPhotoUrl('');
      onToast(photoUrl ? 'Photo reply posted' : 'Reply posted');
    } catch (err) {
      console.error('Failed to post comment:', err);
      setFormError(err instanceof Error ? err.message : 'Could not post reply.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (comment: CommentRecord) => {
    if (!auth.currentUser || auth.currentUser.uid !== comment.ownerId) return;
    setDeletedIds((prev) => ({ ...prev, [comment.id]: true }));
    try {
      await apiDeleteComment(comment.id);
      setPendingAdded((prev) => prev.filter((c) => c.id !== comment.id));
      onToast('Reply deleted');
    } catch (err) {
      console.error('Delete comment failed:', err);
      setDeletedIds((prev) => {
        const next = { ...prev };
        delete next[comment.id];
        return next;
      });
      onToast(err instanceof Error ? err.message : 'Could not delete reply');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Clapbacks and photo replies"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Clapbacks &amp; Photo Replies</h2>
            <span className="card-place">{post.question}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close replies">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[0, 1].map((idx) => (
                <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <div className="skeleton-shimmer" style={{ width: 32, height: 32, borderRadius: '50%' }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="skeleton-shimmer" style={{ width: '38%', height: 12, borderRadius: 6 }} />
                    <div className="skeleton-shimmer" style={{ width: '78%', height: 14, borderRadius: 6 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="form-error">{loadError}</div>
          ) : displayedComments.length === 0 ? (
            <div className="empty-state" style={{ border: 'none', padding: '24px 12px' }}>
              <span className="empty-state-icon">
                <Camera size={22} />
              </span>
              <p className="empty-state-title">No clapbacks yet</p>
              <p className="empty-state-sub">
                Drop the first hot take or snap a photo reply to back up your side.
              </p>
            </div>
          ) : (
            <div className="comments-list">
              {displayedComments.map((comment) => {
                const isMine = auth.currentUser?.uid === comment.ownerId;
                return (
                  <div key={comment.id} className="comment-row">
                    <span
                      className="avatar avatar-sm"
                      style={{ backgroundColor: comment.authorColor || '#1E56FF', marginTop: 2 }}
                      aria-hidden="true"
                    >
                      {comment.authorInitials}
                    </span>
                    <div className="comment-body">
                      <div className="comment-meta">
                        <span className="comment-author">@{comment.authorHandle}</span>
                        {comment.side === 'A' ? (
                          <span className="comment-side-tag a">{post.optA}</span>
                        ) : comment.side === 'B' ? (
                          <span className="comment-side-tag b">{post.optB}</span>
                        ) : null}
                        <span className="card-time">· {formatRelativeTime(comment.createdAt)}</span>
                      </div>
                      {comment.text ? <p className="comment-text">{comment.text}</p> : null}
                      {comment.photoUrl ? (
                        <img
                          src={comment.photoUrl}
                          alt={`Photo reply by @${comment.authorHandle}`}
                          className="comment-photo-thumb"
                          onClick={() => onOpenLightbox(comment.photoUrl)}
                        />
                      ) : null}
                    </div>
                    {isMine ? (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Delete reply"
                        onClick={() => void handleDeleteComment(comment)}
                        style={{ width: 30, height: 30 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form className="modal-footer" onSubmit={(e) => void handleSubmit(e)}>
          {formError ? <div className="form-error">{formError}</div> : null}

          {photoUrl ? (
            <div className="comment-photo-preview">
              <img src={photoUrl} alt="Attached photo reply" />
              <button
                type="button"
                className="comment-photo-remove"
                aria-label="Remove attached photo"
                onClick={() => setPhotoUrl('')}
              >
                <X size={13} />
              </button>
            </div>
          ) : null}

          <div className="comment-compose-bar">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => void handlePhotoSelected(e)}
            />
            <button
              type="button"
              className="btn-secondary"
              style={{ width: 40, height: 40, padding: 0, flexShrink: 0 }}
              onClick={() => fileInputRef.current?.click()}
              disabled={compressing}
              aria-label="Attach a photo reply"
              title="Attach a photo reply"
            >
              <Camera size={18} />
            </button>
            <input
              type="text"
              className="text-input"
              placeholder={
                compressing
                  ? 'Optimizing photo...'
                  : userVote
                    ? `Back up ${userVote.side === 'A' ? post.optA : post.optB}...`
                    : 'Add a clapback...'
              }
              maxLength={240}
              value={text}
              onChange={(e) => setText(e.target.value)}
              style={{ height: 40, borderRadius: 999 }}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={submitting || compressing || (!text.trim() && !photoUrl)}
              style={{ height: 40, padding: '0 14px', flexShrink: 0 }}
              aria-label="Post reply"
            >
              <Send size={15} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
