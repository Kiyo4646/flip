import React from 'react';
import {
  Bell,
  Camera,
  CheckCheck,
  ExternalLink,
  Flame,
  MessageCircle,
  Vote,
} from 'lucide-react';
import type { ActivityRecord } from '../types';
import { formatRelativeTime } from '../utils';

interface ActivityViewProps {
  isSignedIn: boolean;
  items: ActivityRecord[];
  onSignIn: () => void;
  standaloneUrl?: string | null;
  onMarkRead: (item: ActivityRecord) => void;
  onMarkAllRead: () => void;
  onOpenPostById: (postId: string) => void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  isSignedIn,
  items,
  onSignIn,
  standaloneUrl,
  onMarkRead,
  onMarkAllRead,
  onOpenPostById,
}) => {
  const unreadCount = items.filter((item) => !item.read).length;

  const renderIcon = (type: ActivityRecord['type']) => {
    switch (type) {
      case 'photo_reply':
        return <Camera size={15} />;
      case 'comment':
        return <MessageCircle size={15} />;
      case 'streak':
        return <Flame size={15} />;
      default:
        return <Vote size={15} />;
    }
  };

  if (!isSignedIn) {
    return (
      <section className="activity-view" aria-label="Activity">
        <h1 className="view-heading">Activity</h1>
        <div className="empty-state">
          <span className="empty-state-icon">
            <Bell size={22} />
          </span>
          <p className="empty-state-title">See who voted on your flips</p>
          <p className="empty-state-sub">
            Sign in with Google to track real-time votes, clapbacks, photo replies, and streak milestones.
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

  return (
    <section className="activity-view" aria-label="Activity">
      <div className="section-title-row">
        <h1 className="view-heading">Activity</h1>
        {unreadCount > 0 ? (
          <button type="button" className="btn-secondary" onClick={onMarkAllRead} style={{ height: 32 }}>
            <CheckCheck size={14} />
            Mark all read ({unreadCount})
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state-icon">
            <Bell size={22} />
          </span>
          <p className="empty-state-title">Quiet for now</p>
          <p className="empty-state-sub">
            Post a flip and send the blind link to friends — every vote and photo reply lands here live.
          </p>
        </div>
      ) : (
        <div className="activity-list">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`activity-row ${item.read ? '' : 'unread'}`}
              onClick={() => {
                if (!item.read) onMarkRead(item);
                if (item.postId) onOpenPostById(item.postId);
              }}
            >
              <span
                className="avatar avatar-md"
                style={{ backgroundColor: item.actorColor || '#1E56FF' }}
                aria-hidden="true"
              >
                {renderIcon(item.type)}
              </span>
              <span className="activity-text">
                {item.message.startsWith(`@${item.actorHandle}`) ? (
                  <>
                    <strong>@{item.actorHandle}</strong>
                    {item.message.slice(item.actorHandle.length + 1)}
                  </>
                ) : (
                  <>
                    <strong>@{item.actorHandle}</strong> {item.message}
                  </>
                )}
              </span>
              <span className="activity-time">{formatRelativeTime(item.createdAt)}</span>
              {!item.read ? <span className="activity-unread-dot" aria-label="Unread" /> : null}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
