import React, { useMemo, useState } from 'react';
import { Flame, Search, X } from 'lucide-react';
import type { FlipPost, FlipTopic, VoteRecord } from '../types';
import { computeSplit, formatCount, TOPIC_META } from '../utils';

interface ExploreViewProps {
  posts: FlipPost[];
  votesByPostId: Record<string, VoteRecord>;
  onSelectPost: (post: FlipPost) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  posts,
  votesByPostId,
  onSelectPost,
}) => {
  const [queryText, setQueryText] = useState('');
  const [activeTopic, setActiveTopic] = useState<FlipTopic | null>(null);

  const topicCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of posts) {
      counts[p.topic] = (counts[p.topic] || 0) + 1;
    }
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (activeTopic && p.topic !== activeTopic) return false;
      if (!q) return true;
      return (
        p.question.toLowerCase().includes(q) ||
        p.authorHandle.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.place.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.optA.toLowerCase().includes(q) ||
        p.optB.toLowerCase().includes(q)
      );
    });

    // Rank "Most debated right now": balanced splits with higher vote volume bubble up
    return [...list].sort((a, b) => {
      const sa = computeSplit(a.votesA, a.votesB);
      const sb = computeSplit(b.votesA, b.votesB);
      const scoreA = sa.total / (1 + Math.abs(sa.pctA - 50) / 14);
      const scoreB = sb.total / (1 + Math.abs(sb.pctA - 50) / 14);
      return scoreB - scoreA;
    });
  }, [posts, queryText, activeTopic]);

  return (
    <section className="explore-view" aria-label="Explore flips">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h1 className="view-heading">Explore</h1>
        <div className="search-wrap">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <input
            type="search"
            className="search-input"
            placeholder="Search questions, @handles, spots..."
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            aria-label="Search flips"
          />
          {queryText ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQueryText('')}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-title-row">
          <h2 className="section-title">Topics</h2>
          {activeTopic ? (
            <button type="button" className="btn-ghost" onClick={() => setActiveTopic(null)}>
              Clear #{activeTopic}
            </button>
          ) : null}
        </div>

        <div className="topic-grid">
          {TOPIC_META.map((t) => {
            const isSelected = activeTopic === t.id;
            const count = topicCounts[t.id] || 0;
            return (
              <button
                key={t.id}
                type="button"
                className={`topic-tile ${isSelected ? 'active' : ''}`}
                onClick={() => setActiveTopic(isSelected ? null : t.id)}
                aria-pressed={isSelected}
              >
                <img src={t.image} alt="" loading="lazy" />
                <div className="topic-tile-scrim">
                  <span className="topic-tile-label">#{t.label}</span>
                  <span className="topic-tile-count">
                    {count} {count === 1 ? 'flip' : 'flips'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-title-row">
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flame size={16} color="#FF5A26" aria-hidden="true" />
            {activeTopic
              ? `Most debated in #${activeTopic}`
              : queryText.trim()
                ? 'Matching flips'
                : 'Most debated right now'}
          </h2>
          <span className="field-count">{filteredPosts.length}</span>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">
              <Search size={20} />
            </span>
            <p className="empty-state-title">No matching moments</p>
            <p className="empty-state-sub">
              Try another keyword or clear your topic filter to see what people are debating.
            </p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setQueryText('');
                setActiveTopic(null);
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="debate-grid">
            {filteredPosts.map((post) => {
              const { total, pctA, pctB } = computeSplit(post.votesA, post.votesB);
              const voted = Boolean(votesByPostId[post.id]);
              return (
                <button
                  key={post.id}
                  type="button"
                  className="debate-tile"
                  onClick={() => onSelectPost(post)}
                >
                  <div className="debate-tile-media">
                    <img src={post.imageUrl} alt={post.question} loading="lazy" />
                    <div className="debate-tile-microbar">
                      <div style={{ width: `${pctA}%`, background: 'var(--side-a)' }} />
                      <div style={{ width: `${pctB}%`, background: 'var(--side-b)' }} />
                    </div>
                  </div>
                  <div className="debate-tile-body">
                    <span className="debate-tile-q">{post.question}</span>
                    <span className="debate-tile-meta">
                      <span>@{post.authorHandle}</span>
                      <span>
                        {voted ? `${pctA}/${pctB}%` : `${formatCount(total)} votes`}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
