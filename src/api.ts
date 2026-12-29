import { auth } from './firebase';
import type {
  CommentRecord,
  CreatePostPayload,
  FlipKind,
  FlipPost,
  FlipTopic,
  SuggestPromptResponse,
  VoteResponse,
  VoteSide,
} from './types';

async function getBearerHeaders(requireAuth: boolean): Promise<HeadersInit> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  } else if (requireAuth) {
    throw new Error('Please sign in with Google to continue.');
  }
  return headers;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    return body.error || body.message || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function apiVotePost(postId: string, side: VoteSide): Promise<VoteResponse> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/vote`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ side }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as VoteResponse;
}

export async function apiCreatePost(
  payload: CreatePostPayload,
): Promise<{ postId: string; post: FlipPost }> {
  const headers = await getBearerHeaders(true);
  const res = await fetch('/api/posts', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as { postId: string; post: FlipPost };
}

export async function apiDeletePost(postId: string): Promise<void> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
}

export async function apiCreateComment(
  postId: string,
  payload: { text: string; photoUrl: string },
): Promise<{ comment: CommentRecord }> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as { comment: CommentRecord };
}

export async function apiDeleteComment(commentId: string): Promise<void> {
  const headers = await getBearerHeaders(true);
  const res = await fetch(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
}

export async function apiListPosts(): Promise<FlipPost[]> {
  const res = await fetch('/api/posts', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { posts?: FlipPost[] };
  return Array.isArray(data.posts) ? data.posts : [];
}

export async function apiGetPost(postId: string): Promise<FlipPost | null> {
  const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { post?: FlipPost };
  return data.post ?? null;
}

export async function apiListComments(postId: string): Promise<CommentRecord[]> {
  const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { comments?: CommentRecord[] };
  return Array.isArray(data.comments) ? data.comments : [];
}

export async function apiSuggestPrompt(params: {
  hint?: string;
  topic?: FlipTopic;
  kind?: FlipKind;
  imageDataUrl?: string;
  offset?: number;
  salt?: number;
}): Promise<SuggestPromptResponse> {
  const headers = await getBearerHeaders(false);
  const res = await fetch('/api/suggest-prompt', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as SuggestPromptResponse;
}
