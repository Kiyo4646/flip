import React, { useState } from 'react';
import { Check, Copy, EyeOff, Share2, X } from 'lucide-react';
import type { FlipPost } from '../types';
import { copyToClipboard, getShareUrl } from '../utils';

interface ShareModalProps {
  post: FlipPost;
  onClose: () => void;
  onToast: (message: string) => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ post, onClose, onToast }) => {
  const [copied, setCopied] = useState(false);
  const shareUrl = getShareUrl(post.id);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      onToast('Blind link copied');
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      onToast('Copy the URL below manually');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: `flip · ${post.question}`,
        text: `Vote blind before you see the reveal: ${post.optA} vs ${post.optB}`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Send blind link"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 className="modal-title">Send blind</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close share sheet">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="share-preview-card">
            <div className="share-preview-media">
              <img src={post.imageUrl} alt={post.question} />
              <div className="share-preview-scrim">
                <span className="share-preview-badge">
                  <EyeOff size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                  {post.kind === 'flip' ? 'Hidden reveal · vote blind' : 'Open verdict · pick a side'}
                </span>
                <div className="share-preview-q">{post.question}</div>
              </div>
            </div>
            <div className="share-preview-meta">
              <span className="card-handle" style={{ fontSize: 13 }}>
                @{post.authorHandle}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <span className="comment-side-tag a">{post.optA}</span>
                <span className="comment-side-tag b">{post.optB}</span>
              </div>
            </div>
          </div>

          <p className="reveal-note" style={{ color: 'var(--ink-muted)' }}>
            Friends see only the photo and two choices. Crowd percentages and any twist reveal stay locked until they tap a side.
          </p>

          <div className="share-url-box">
            <span className="share-url-text">{shareUrl}</span>
            <button type="button" className="btn-secondary" onClick={handleCopy} style={{ height: 32 }}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="modal-footer">
          {canNativeShare ? (
            <button type="button" className="btn-primary" onClick={handleNativeShare} style={{ width: '100%' }}>
              <Share2 size={16} />
              Share blind link
            </button>
          ) : (
            <button type="button" className="btn-primary" onClick={handleCopy} style={{ width: '100%' }}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Link copied to clipboard' : 'Copy blind link'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
