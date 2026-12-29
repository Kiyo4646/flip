import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  RotateCcw,
  Shield,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiCreatePost, apiSuggestPrompt } from '../api';
import { auth } from '../firebase';
import type {
  FlipKind,
  FlipPost,
  FlipTopic,
  PromptSuggestion,
  VoteSide,
} from '../types';
import {
  exportCompressedCanvas,
  loadImageFromFile,
  loadImageFromSrc,
  renderBlurredCanvas,
  SAMPLE_PHOTOS,
  TOPIC_META,
  type BlurStroke,
} from '../utils';

interface ComposerModalProps {
  onClose: () => void;
  onCreated: (post: FlipPost) => void;
  onRequireAuth: () => Promise<boolean>;
  onToast: (message: string) => void;
}

const BRUSH_RADII = {
  S: 20,
  M: 34,
  L: 52,
} as const;

export const ComposerModal: React.FC<ComposerModalProps> = ({
  onClose,
  onCreated,
  onRequireAuth,
  onToast,
}) => {
  const [hasPhoto, setHasPhoto] = useState(false);
  const [selectedSample, setSelectedSample] = useState<string | null>(null);
  const [brushMode, setBrushMode] = useState(true);
  const [brushSize, setBrushSize] = useState<'S' | 'M' | 'L'>('M');
  const [strokes, setStrokes] = useState<BlurStroke[]>([]);
  const [kind, setKind] = useState<FlipKind>('flip');
  const [topic, setTopic] = useState<FlipTopic>('daily');
  const [place, setPlace] = useState('');
  const [question, setQuestion] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [correctSide, setCorrectSide] = useState<VoteSide>('A');
  const [revealNote, setRevealNote] = useState('');

  const [suggestions, setSuggestions] = useState<PromptSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [aiPowered, setAiPowered] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const currentStrokeRef = useRef<BlurStroke | null>(null);
  const suggestOffsetRef = useRef(0);

  const redraw = (nextStrokes: BlurStroke[]) => {
    const base = baseCanvasRef.current;
    const target = previewCanvasRef.current;
    if (!base || !target || base.width === 0) return;
    renderBlurredCanvas(target, base, nextStrokes);
  };

  useEffect(() => {
    if (hasPhoto) {
      redraw(strokes);
    }
  }, [hasPhoto, strokes]);

  const drawSourceToBase = (img: HTMLImageElement, maxWidth = 840) => {
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const offscreen = document.createElement('canvas');
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable in this browser.');
    ctx.drawImage(img, 0, 0, w, h);
    baseCanvasRef.current = offscreen;
    setStrokes([]);
    setHasPhoto(true);
    setFormError(null);
    window.requestAnimationFrame(() => redraw([]));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const img = await loadImageFromFile(file);
      setSelectedSample(null);
      drawSourceToBase(img, 840);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to load image.');
    }
  };

  const handlePickSample = async (url: string, sampleTopic: FlipTopic) => {
    try {
      const img = await loadImageFromSrc(url);
      setSelectedSample(url);
      setTopic(sampleTopic);
      drawSourceToBase(img, 840);
    } catch {
      setFormError('Could not load starter photo.');
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!brushMode || !hasPhoto || !previewCanvasRef.current) return;
    e.preventDefault();
    previewCanvasRef.current.setPointerCapture(e.pointerId);
    const point = getCanvasPoint(e);
    const newStroke: BlurStroke = {
      points: [point],
      radius: BRUSH_RADII[brushSize],
    };
    drawingRef.current = true;
    currentStrokeRef.current = newStroke;
    redraw([...strokes, newStroke]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !currentStrokeRef.current) return;
    e.preventDefault();
    const point = getCanvasPoint(e);
    currentStrokeRef.current = {
      ...currentStrokeRef.current,
      points: [...currentStrokeRef.current.points, point],
    };
    redraw([...strokes, currentStrokeRef.current]);
  };

  const finishStroke = () => {
    if (!drawingRef.current || !currentStrokeRef.current) return;
    const completed = currentStrokeRef.current;
    drawingRef.current = false;
    currentStrokeRef.current = null;
    setStrokes((prev) => [...prev, completed]);
  };

  const getCompressedDataUrl = (): string => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !hasPhoto) return '';
    return exportCompressedCanvas(canvas, 136000);
  };

  const handleSuggest = async () => {
    setSuggestLoading(true);
    setFormError(null);
    const offset = suggestOffsetRef.current;
    suggestOffsetRef.current += 1;
    try {
      const imageDataUrl = hasPhoto ? getCompressedDataUrl() : undefined;
      const res = await apiSuggestPrompt({
        hint: question.trim() || place.trim() || undefined,
        topic,
        kind,
        imageDataUrl,
        offset,
        salt: Date.now() + offset,
      });
      setSuggestions(res.suggestions || []);
      setAiPowered(res.aiPowered);
      if (!res.suggestions?.length) {
        onToast('No prompt ideas returned — try another topic');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not fetch prompt suggestions.');
    } finally {
      setSuggestLoading(false);
    }
  };

  const applySuggestion = (s: PromptSuggestion) => {
    setQuestion(s.question.slice(0, 110));
    setOptA(s.optA.slice(0, 28));
    setOptB(s.optB.slice(0, 28));
    if (s.topic) setTopic(s.topic);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!hasPhoto) {
      setFormError('Add a photo or pick a starter frame first.');
      return;
    }
    const q = question.trim();
    const a = optA.trim();
    const b = optB.trim();
    if (q.length < 3 || q.length > 110) {
      setFormError('Question must be between 3 and 110 characters.');
      return;
    }
    if (a.length < 1 || a.length > 28 || b.length < 1 || b.length > 28) {
      setFormError('Both button choices must be 1–28 characters.');
      return;
    }

    if (!auth.currentUser) {
      const signedIn = await onRequireAuth();
      if (!signedIn || !auth.currentUser) return;
    }

    setSubmitting(true);
    try {
      const compressed = getCompressedDataUrl();
      if (!compressed || compressed.length > 180000) {
        throw new Error('Photo is still too large after compression. Try another image.');
      }

      const { post } = await apiCreatePost({
        place: place.trim().slice(0, 40),
        topic,
        kind,
        imageUrl: compressed,
        question: q,
        optA: a,
        optB: b,
        correctSide: kind === 'flip' ? correctSide : 'none',
        revealNote: revealNote.trim().slice(0, 240),
        privacyBlurred: strokes.length > 0,
      });

      onCreated(post);
      onToast(kind === 'flip' ? 'Flip published blind' : 'Verdict live');
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to publish right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Create a new flip"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <form className="modal-sheet" onSubmit={(e) => void handleSubmit(e)}>
        <div className="modal-header">
          <h2 className="modal-title">New flip</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close composer"
            disabled={submitting}
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => void handleFileChange(e)}
          />

          {!hasPhoto ? (
            <button
              type="button"
              className="photo-dropzone"
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={28} strokeWidth={1.8} />
              <strong style={{ fontSize: 15, color: 'var(--ink)' }}>Snap or upload a real photo</strong>
              <span style={{ fontSize: 12 }}>
                Resized on your device · paint out faces or addresses next
              </span>
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="canvas-editor-wrap">
                <canvas
                  ref={previewCanvasRef}
                  className={`blur-canvas ${brushMode ? 'brush-active' : ''}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                />
              </div>

              <div className="canvas-toolbar">
                <div className="canvas-toolbar-group">
                  <button
                    type="button"
                    className={`tool-pill ${brushMode ? 'active' : ''}`}
                    onClick={() => setBrushMode(true)}
                  >
                    <Brush size={12} />
                    Blur brush
                  </button>
                  <button
                    type="button"
                    className={`tool-pill ${!brushMode ? 'active' : ''}`}
                    onClick={() => setBrushMode(false)}
                  >
                    <Eye size={12} />
                    Preview
                  </button>
                  {brushMode
                    ? (['S', 'M', 'L'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          className={`tool-pill ${brushSize === sz ? 'active' : ''}`}
                          onClick={() => setBrushSize(sz)}
                          aria-label={`Brush size ${sz}`}
                        >
                          {sz}
                        </button>
                      ))
                    : null}
                </div>

                <div className="canvas-toolbar-group">
                  <button
                    type="button"
                    className="tool-pill"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    title="Undo last stroke"
                  >
                    <RotateCcw size={12} />
                    Undo
                  </button>
                  <button
                    type="button"
                    className="tool-pill"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes([])}
                    title="Clear all blur strokes"
                  >
                    <Eraser size={12} />
                    Clear
                  </button>
                  <button
                    type="button"
                    className="tool-pill"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={12} />
                    Swap
                  </button>
                </div>
              </div>

              <span style={{ fontSize: 12, color: strokes.length > 0 ? 'var(--emerald)' : 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Shield size={13} />
                {strokes.length > 0
                  ? `${strokes.length} privacy blur ${strokes.length === 1 ? 'stroke' : 'strokes'} baked into export`
                  : 'Drag across faces, labels, or addresses to pixel-blur before posting'}
              </span>
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Quick-pick a sample moment</span>
            <div className="sample-strip">
              {SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.url}
                  type="button"
                  className={`sample-chip ${selectedSample === sample.url ? 'active' : ''}`}
                  onClick={() => void handlePickSample(sample.url, sample.topic)}
                >
                  <img src={sample.url} alt="" />
                  <span>{sample.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="segmented" role="tablist" aria-label="Post format">
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'flip'}
              className={`segmented-btn ${kind === 'flip' ? 'active' : ''}`}
              onClick={() => setKind('flip')}
            >
              <EyeOff size={15} />
              Flip reveal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'verdict'}
              className={`segmented-btn ${kind === 'verdict' ? 'active' : ''}`}
              onClick={() => setKind('verdict')}
            >
              <Flame size={15} />
              Verdict
            </button>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="flip-question" className="field-label">
                Ask the crowd
              </label>
              <button
                type="button"
                className="tool-pill"
                onClick={() => void handleSuggest()}
                disabled={suggestLoading}
                style={{ borderColor: 'var(--side-a-border)', color: 'var(--side-a)' }}
              >
                <Sparkles size={12} />
                {suggestLoading ? 'Thinking...' : suggestions.length ? 'Shuffle' : 'Suggest with AI'}
              </button>
            </div>
            <input
              id="flip-question"
              type="text"
              className="text-input"
              placeholder={
                kind === 'flip'
                  ? 'Did I make this or order it?'
                  : 'Keep this jacket or return it?'
              }
              maxLength={110}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>

          {suggestions.length > 0 ? (
            <div className="suggestion-list">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {aiPowered ? 'Tap a fresh idea to drop it in:' : 'Tap a starter idea to drop it in:'}
              </span>
              {suggestions.map((s, idx) => (
                <button
                  key={`${s.question}-${idx}`}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => applySuggestion(s)}
                >
                  <span className="suggestion-q">{s.question}</span>
                  <span className="suggestion-opts">
                    {s.optA} vs {s.optB} · #{s.topic}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="two-col">
            <div className="field-group">
              <label htmlFor="flip-opt-a" className="field-label" style={{ color: 'var(--side-a)' }}>
                Side A (Cobalt)
              </label>
              <input
                id="flip-opt-a"
                type="text"
                className="text-input"
                placeholder="Homemade"
                maxLength={28}
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="flip-opt-b" className="field-label" style={{ color: 'var(--side-b)' }}>
                Side B (Tangerine)
              </label>
              <input
                id="flip-opt-b"
                type="text"
                className="text-input"
                placeholder="Takeout"
                maxLength={28}
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
              />
            </div>
          </div>

          {kind === 'flip' ? (
            <>
              <div className="field-group">
                <span className="field-label">Hidden truth (locked until people vote)</span>
                <div className="side-picker">
                  <button
                    type="button"
                    className={`side-pick-btn ${correctSide === 'A' ? 'active-a' : ''}`}
                    onClick={() => setCorrectSide('A')}
                  >
                    A · {optA.trim() || 'Side A'}
                  </button>
                  <button
                    type="button"
                    className={`side-pick-btn ${correctSide === 'B' ? 'active-b' : ''}`}
                    onClick={() => setCorrectSide('B')}
                  >
                    B · {optB.trim() || 'Side B'}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <label htmlFor="flip-reveal-note" className="field-label">
                    Twist / reveal note
                  </label>
                  <span className="field-count">{revealNote.length}/240</span>
                </div>
                <textarea
                  id="flip-reveal-note"
                  className="text-area"
                  placeholder="Share the real backstory that unfolds after voting..."
                  maxLength={240}
                  value={revealNote}
                  onChange={(e) => setRevealNote(e.target.value)}
                />
              </div>
            </>
          ) : (
            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="flip-verdict-note" className="field-label">
                  Context note (shown after vote)
                </label>
                <span className="field-count">{revealNote.length}/240</span>
              </div>
              <input
                id="flip-verdict-note"
                type="text"
                className="text-input"
                placeholder="Optional note or price detail..."
                maxLength={240}
                value={revealNote}
                onChange={(e) => setRevealNote(e.target.value)}
              />
            </div>
          )}

          <div className="two-col">
            <div className="field-group">
              <label htmlFor="flip-topic" className="field-label">
                Topic
              </label>
              <select
                id="flip-topic"
                className="select-input"
                value={topic}
                onChange={(e) => setTopic(e.target.value as FlipTopic)}
              >
                {TOPIC_META.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.label}
                  </option>
                ))}
                <option value="other">#other</option>
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="flip-place" className="field-label">
                Neighborhood / spot
              </label>
              <input
                id="flip-place"
                type="text"
                className="text-input"
                placeholder="Indiranagar, kitchen..."
                maxLength={40}
                value={place}
                onChange={(e) => setPlace(e.target.value)}
              />
            </div>
          </div>

          {formError ? <div className="form-error">{formError}</div> : null}
        </div>

        <div className="modal-footer">
          <button
            type="submit"
            className="btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || !hasPhoto}
          >
            {submitting
              ? 'Publishing...'
              : kind === 'flip'
                ? 'Post blind flip'
                : 'Post verdict'}
          </button>
        </div>
      </form>
    </div>
  );
};
