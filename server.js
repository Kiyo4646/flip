import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { initializeApp, applicationDefault, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { seedDatabase } from './seed-data.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

let adminApp = null;
let db = null;
let adminAuth = null;

try {
  adminApp = getApps().length
    ? getApps()[0]
    : initializeApp({
        credential: applicationDefault(),
        projectId: firebaseConfig.projectId,
      });
  db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  adminAuth = getAuth(adminApp);
} catch {
  try {
    adminApp = getApps().length
      ? getApps()[0]
      : initializeApp({ projectId: firebaseConfig.projectId });
    db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
    adminAuth = getAuth(adminApp);
  } catch (err) {
    console.warn('[firebase-admin] Init warning:', err?.message || 'unavailable');
  }
}

const VALID_TOPICS = ['dinners', 'thrift', 'desks', 'views', 'daily', 'fits', 'other'];
const VALID_KINDS = ['verdict', 'flip'];
const SEED_OWNER = 'seed-curator';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const LOCAL_IMAGE_RE = /^\/images\/[a-zA-Z0-9._-]+$/;
const DATA_IMAGE_RE = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const HANDLE_RE = /^[a-zA-Z0-9._-]{2,30}$/;

const AVATAR_PALETTE = [
  '#1E56FF',
  '#FF5A26',
  '#0E9F6E',
  '#0F766E',
  '#B45309',
  '#374151',
  '#BE123C',
  '#1D4ED8',
];

const STREAK_MILESTONES = new Set([3, 7, 14, 30, 50, 100]);

function stripControls(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += str[i];
    } else if (code === 9 || code === 10 || code === 13) {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return stripControls(value).slice(0, maxLen).trim();
}

function isValidImageUrl(url, maxLen = 180000) {
  if (typeof url !== 'string' || url.length === 0 || url.length > maxLen) {
    return false;
  }
  return (LOCAL_IMAGE_RE.test(url) && !url.includes('..')) || DATA_IMAGE_RE.test(url);
}

function colorFromUid(uid) {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function deriveHandle(decoded, requested) {
  if (typeof requested === 'string') {
    const normalized = requested.trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (HANDLE_RE.test(normalized)) {
      return normalized;
    }
  }
  const base =
    typeof decoded?.name === 'string' && decoded.name.trim()
      ? decoded.name
          .trim()
          .toLowerCase()
          .replace(/\s+/g, '.')
          .replace(/[^a-z0-9._-]/g, '')
      : `user_${String(decoded?.uid || 'flip').slice(0, 6).toLowerCase()}`;
  const trimmed = base.slice(0, 30);
  if (HANDLE_RE.test(trimmed)) return trimmed;
  return `flip_${String(decoded?.uid || '00').slice(0, 6).toLowerCase()}`;
}

function deriveDisplayName(decoded, requested) {
  const fromReq = cleanText(requested, 40);
  if (fromReq.length >= 1) return fromReq;
  const fromToken = cleanText(decoded?.name, 40);
  if (fromToken.length >= 1) return fromToken;
  return deriveHandle(decoded).slice(0, 40);
}

function deriveInitials(name) {
  const cleaned = cleanText(name, 40).replace(/[^a-zA-Z0-9\s]/g, '').trim();
  if (!cleaned) return 'FL';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function buildDefaultUser(uid, decoded, now, overrides = {}) {
  const handle = deriveHandle(decoded, overrides.authorHandle);
  const displayName = deriveDisplayName(decoded, overrides.authorName);
  const avatarColor =
    typeof overrides.authorColor === 'string' && HEX_COLOR_RE.test(overrides.authorColor)
      ? overrides.authorColor
      : colorFromUid(uid);

  return {
    uid,
    handle,
    displayName,
    bio: '',
    avatarColor,
    streak: 0,
    totalVotes: 0,
    flipTotal: 0,
    flipCorrect: 0,
    savedPostIds: [],
    vibeTags: [],
    createdAt: now,
    updatedAt: now,
  };
}

function utcDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializePost(postId, postData) {
  const createdAt =
    postData.createdAt && typeof postData.createdAt.toDate === 'function'
      ? postData.createdAt.toDate().toISOString()
      : new Date().toISOString();
  return {
    id: postId,
    ownerId: postData.ownerId,
    authorHandle: postData.authorHandle,
    authorName: postData.authorName,
    authorInitials: postData.authorInitials,
    authorColor: postData.authorColor,
    place: postData.place,
    topic: postData.topic,
    kind: postData.kind,
    imageUrl: postData.imageUrl,
    question: postData.question,
    optA: postData.optA,
    optB: postData.optB,
    votesA: postData.votesA,
    votesB: postData.votesB,
    commentsCount: postData.commentsCount,
    isPublic: postData.isPublic,
    isFriendSeed: postData.isFriendSeed,
    isSeed: postData.isSeed,
    privacyBlurred: postData.privacyBlurred,
    createdAt,
  };
}

function serializeComment(commentId, commentData) {
  const createdAt =
    commentData.createdAt && typeof commentData.createdAt.toDate === 'function'
      ? commentData.createdAt.toDate().toISOString()
      : new Date().toISOString();
  return {
    id: commentId,
    postId: commentData.postId,
    ownerId: commentData.ownerId,
    authorHandle: commentData.authorHandle,
    authorInitials: commentData.authorInitials,
    authorColor: commentData.authorColor,
    text: commentData.text,
    photoUrl: commentData.photoUrl,
    side: commentData.side,
    isPublic: commentData.isPublic,
    createdAt,
  };
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// --- Lightweight in-memory IP rate limiter for /api/suggest-prompt ---
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 20;
const rateBuckets = new Map();

function checkRateLimit(key) {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, entry] of rateBuckets) {
      if (now > entry.resetAt) rateBuckets.delete(k);
    }
  }
  const current = rateBuckets.get(key);
  if (!current || now > current.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (current.count >= RATE_MAX_REQ) {
    return { allowed: false, retryAfter: Math.ceil((current.resetAt - now) / 1000) };
  }
  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}

// --- Curated fallback prompt bank (non-repetitive shuffle) ---
const CURATED_PROMPTS = {
  dinners: {
    flip: [
      { question: 'Homemade from scratch or smart packet hack?', optA: 'From scratch', optB: 'Packet hack' },
      { question: 'First try in this pan or seasoned Sunday ritual?', optA: 'First try', optB: 'Seasoned pro' },
      { question: 'Delivered hot or cooked under 15 minutes?', optA: 'Ordered in', optB: '15-min cook' },
      { question: 'Under Rs 150 plate or cafe bill flex?', optA: 'Under Rs 150', optB: 'Cafe splurge' },
      { question: 'Follow the recipe or total fridge improvisation?', optA: 'By the book', optB: 'Pure improv' },
      { question: 'Morning bake or midnight kitchen experiment?', optA: 'Morning bake', optB: 'Midnight cook' },
      { question: 'Leftovers remix or cooked fresh tonight?', optA: 'Leftover flip', optB: 'Cooked fresh' },
    ],
    verdict: [
      { question: 'Weeknight hero dinner or too much effort?', optA: 'Worth making', optB: 'Order instead' },
      { question: 'Crispy edges perfection or needs extra sauce?', optA: 'Nailed it', optB: 'More sauce' },
      { question: 'Comfort plate classic or hype check?', optA: 'Pure comfort', optB: 'Overhyped' },
      { question: 'Share the bowl or guard it fiercely?', optA: 'Will share', optB: 'All mine' },
      { question: 'Street stall beats fancy cafe here?', optA: 'Street wins', optB: 'Cafe wins' },
      { question: 'Needs extra chilli oil or balanced as-is?', optA: 'Add heat', optB: 'Just right' },
    ],
  },
  thrift: {
    flip: [
      { question: 'Street thrift gem or flagship rack find?', optA: 'Thrift rack', optB: 'Retail store' },
      { question: 'Under Rs 500 steal or splurge piece?', optA: 'Under Rs 500', optB: 'Splurge buy' },
      { question: 'Bought yesterday or owned for five years?', optA: 'Brand new', optB: 'Five yrs old' },
      { question: 'Borrowed from a sibling or lucky flea market grab?', optA: 'Borrowed', optB: 'Flea market' },
      { question: 'Tailor-saved discard or showroom original?', optA: 'Fixed it up', optB: 'Showroom' },
      { question: 'Found on trip abroad or Sunday local bazaar?', optA: 'Travel find', optB: 'Local bazaar' },
    ],
    verdict: [
      { question: 'Instant cop or leave it on the rack?', optA: 'Instant cop', optB: 'Hard pass' },
      { question: 'Daily staple energy or once-a-year wear?', optA: 'Daily staple', optB: 'Rare wear' },
      { question: 'Alter the sleeves or keep it oversized?', optA: 'Keep baggy', optB: 'Tailor it' },
      { question: 'Keep the patina or deep clean to new?', optA: 'Keep patina', optB: 'Clean it' },
      { question: 'Frame-worthy find or sneaky impulse buy?', optA: 'Total gem', optB: 'Impulse buy' },
      { question: 'Gift it to a friend or lock it in your closet?', optA: 'Keep it', optB: 'Gift it' },
    ],
  },
  desks: {
    flip: [
      { question: 'Built on a weekend budget or studio gear?', optA: 'Budget build', optB: 'Studio setup' },
      { question: 'Always this clean or staged for the photo?', optA: 'Actually neat', optB: 'Quickly swept' },
      { question: 'WFH corner or neighborhood cafe table?', optA: 'Home corner', optB: 'Cafe desk' },
      { question: 'Morning start setup or 2 AM crunch scene?', optA: '9 AM calm', optB: '2 AM crunch' },
      { question: 'DIY desk build or flat-pack store kit?', optA: 'DIY build', optB: 'Store bought' },
      { question: 'Zero clutter daily or hidden cable chaos behind?', optA: 'Truly tidy', optB: 'Cable mess' },
    ],
    verdict: [
      { question: 'Ships code fast or pure ambient vibes?', optA: 'Ships code', optB: 'Pure vibes' },
      { question: 'Needs a second monitor or clean single screen?', optA: 'Add monitor', optB: 'One is enough' },
      { question: 'Warm lamp glow or bright daylight energy?', optA: 'Warm lamp', optB: 'Daylight' },
      { question: 'Add a desk plant or keep it ultra-minimal?', optA: 'Add green', optB: 'Keep sparse' },
      { question: 'Cozy reading nook or deep-work bunker?', optA: 'Reading nook', optB: 'Work bunker' },
      { question: 'Wireless everything or wired reliability?', optA: 'All wireless', optB: 'Wired wins' },
    ],
  },
  views: {
    flip: [
      { question: 'Unedited phone snap or color-graded shot?', optA: 'Straight raw', optB: 'Color graded' },
      { question: '6 AM sunrise or golden hour dusk?', optA: 'Sunrise', optB: 'Sunset' },
      { question: 'Five minutes from home or weekend trip?', optA: 'Right nearby', optB: 'Road trip' },
      { question: 'Caught from a bus window or planned viewpoint?', optA: 'Bus window', optB: 'Planned stop' },
      { question: 'Taken yesterday or deep camera-roll archive?', optA: 'Yesterday', optB: 'Throwback' },
      { question: 'Zoomed phone crop or wide-angle lens?', optA: 'Phone zoom', optB: 'Wide lens' },
    ],
    verdict: [
      { question: 'Stop everything and stare or keep walking?', optA: 'Stay & watch', optB: 'Keep moving' },
      { question: 'Window seat magic or rooftop view wins?', optA: 'Rooftop view', optB: 'Street level' },
      { question: 'No filter needed or crop tighter?', optA: 'Keep wide', optB: 'Crop closer' },
      { question: 'Postcard print worthy or story-only moment?', optA: 'Print it', optB: 'Story only' },
      { question: 'Monsoon clouds beat clear blue skies?', optA: 'Drama clouds', optB: 'Clear blue' },
      { question: 'Share the exact pin or gatekeep this spot?', optA: 'Drop the pin', optB: 'Gatekeep it' },
    ],
  },
  daily: {
    flip: [
      { question: 'First cup of the day or round three?', optA: 'First cup', optB: 'Round three' },
      { question: 'Planned this morning or spontaneous detour?', optA: 'Planned out', optB: 'Total detour' },
      { question: 'Worth the queue or totally accidental stop?', optA: 'Waited for it', optB: 'Stumbled in' },
      { question: 'Five-minute errand or two-hour wander?', optA: 'Quick errand', optB: 'Long wander' },
      { question: 'Phone reminder habit or pure winging it?', optA: 'Scheduled', optB: 'Winging it' },
      { question: 'Weekday staple or rare Saturday reset?', optA: 'Weekday', optB: 'Saturday' },
    ],
    verdict: [
      { question: 'Rainy 4 PM — hot chai or cold brew?', optA: 'Hot chai', optB: 'Cold brew' },
      { question: 'Elite everyday upgrade or skip the hype?', optA: 'Upgrade it', optB: 'Skip hype' },
      { question: 'Weekday lifesaver or weekend treat only?', optA: 'Every day', optB: 'Weekend only' },
      { question: 'Keep the ritual sacred or switch it up?', optA: 'Keep sacred', optB: 'Mix it up' },
      { question: 'Walk there or hail an auto?', optA: 'Walk it', optB: 'Take an auto' },
      { question: 'Headphones on or raw city sounds?', optA: 'Music on', optB: 'City sounds' },
    ],
  },
  fits: {
    flip: [
      { question: 'Took 2 minutes to pick or planned all week?', optA: '2-min throw', optB: 'Planned fit' },
      { question: 'Matched on purpose or happy accident?', optA: 'On purpose', optB: 'Pure luck' },
      { question: 'Thrift layer or boutique anchor piece?', optA: 'Thrift layer', optB: 'Boutique' },
      { question: 'First time wearing or closet MVP since 2022?', optA: 'Debut wear', optB: 'Closet MVP' },
      { question: 'Built around the shoes or the jacket?', optA: 'Shoes first', optB: 'Jacket first' },
      { question: 'Under Rs 2k total or sneaky statement piece?', optA: 'Under Rs 2k', optB: 'Statement' },
    ],
    verdict: [
      { question: 'Swap the shoes or lock the fit as-is?', optA: 'Lock it in', optB: 'Swap shoes' },
      { question: 'Too bold for Tuesday or main character energy?', optA: 'Main character', optB: 'Dial it back' },
      { question: 'Tuck it in or leave it relaxed?', optA: 'Tuck it', optB: 'Relaxed' },
      { question: 'Add a silver chain or keep it minimal?', optA: 'Add layers', optB: 'Keep clean' },
      { question: 'Daytime brunch fit or evening rooftop ready?', optA: 'Brunch vibe', optB: 'Rooftop ready' },
      { question: 'Roll the cuffs or leave full length?', optA: 'Roll cuffs', optB: 'Full length' },
    ],
  },
  other: {
    flip: [
      { question: 'Happy accident or carefully staged?', optA: 'Accident', optB: 'Staged it' },
      { question: 'Keep forever or pass it along next week?', optA: 'Keep it', optB: 'Pass it on' },
      { question: 'Under Rs 500 or sneaky splurge?', optA: 'Under Rs 500', optB: 'Splurge' },
      { question: 'Borrowed idea or completely original call?', optA: 'Inspired', optB: 'Original' },
      { question: 'Fixed it in 5 minutes or took all Sunday?', optA: '5-min fix', optB: 'All Sunday' },
      { question: 'Spotted first try or hidden in plain sight?', optA: 'Instant spot', optB: 'Took a while' },
    ],
    verdict: [
      { question: 'Smart move or mildly chaotic choice?', optA: 'Smart move', optB: 'Pure chaos' },
      { question: 'Underrated gem or easy pass?', optA: 'Underrated', optB: 'Easy pass' },
      { question: 'Try this tomorrow or admire from afar?', optA: 'Try it', optB: 'Just admire' },
      { question: 'Worth the detour or save the energy?', optA: 'Worth it', optB: 'Skip detour' },
      { question: 'Tell the group chat or keep it quiet?', optA: 'Share it', optB: 'Keep quiet' },
      { question: '10/10 logic or charming nonsense?', optA: 'Pure logic', optB: 'Good chaos' },
    ],
  },
};

const KEYWORD_PROMPTS = [
  {
    match: /\b(chai|tea|coffee|brew|latte|matcha)\b/i,
    topic: 'daily',
    item: { question: 'Roadside tapri magic or Rs 300 cafe cup?', optA: 'Tapri cup', optB: 'Cafe pour' },
  },
  {
    match: /\b(noodle|ramen|maggi|pasta|egg|spice|bowl)\b/i,
    topic: 'dinners',
    item: { question: 'Real slow-simmer broth or midnight packet hack?', optA: 'Slow simmer', optB: 'Packet hack' },
  },
  {
    match: /\b(dosa|idli|roti|pan|cast iron|breakfast)\b/i,
    topic: 'dinners',
    item: { question: 'First cast-iron flip or veteran skill?', optA: 'First flip', optB: 'Veteran move' },
  },
  {
    match: /\b(jacket|coat|thrift|denim|vintage|shirt|sneaker|shoe|fit)\b/i,
    topic: 'thrift',
    item: { question: 'Lucky Rs 450 rack find or boutique price tag?', optA: 'Thrift find', optB: 'Boutique' },
  },
  {
    match: /\b(desk|laptop|setup|keyboard|monitor|code|study)\b/i,
    topic: 'desks',
    item: { question: 'Deep-work sanctuary or cleaned for 30 seconds?', optA: 'Always neat', optB: 'Staged fast' },
  },
];

let fallbackCursor = 0;

function seededShuffle(items, seed) {
  const arr = items.slice();
  let s = (Math.abs(Math.trunc(seed)) + 1) >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function pickFallbackSuggestions({ hint = '', topic = '', kind = 'flip', salt = 0 }) {
  const safeKind = VALID_KINDS.includes(kind) ? kind : 'flip';
  const safeTopic = VALID_TOPICS.includes(topic) ? topic : 'other';
  const numericSalt = Number.isFinite(Number(salt)) ? Math.abs(Math.trunc(Number(salt))) : 0;
  const step = numericSalt > 0 ? numericSalt : fallbackCursor;
  fallbackCursor = (fallbackCursor + 1) % 100000;

  const pool = [];

  for (const kw of KEYWORD_PROMPTS) {
    if (hint && kw.match.test(hint)) {
      pool.push({
        question: kw.item.question,
        optA: kw.item.optA,
        optB: kw.item.optB,
        topic: kw.topic,
      });
    }
  }

  const bucket = CURATED_PROMPTS[safeTopic] || CURATED_PROMPTS.other;
  const cycleSeed = Math.floor(step / 4) * 17 + safeTopic.length * 13 + safeKind.length;
  const orderedBucket = seededShuffle(bucket[safeKind], cycleSeed);
  for (const item of orderedBucket) {
    pool.push({
      question: item.question,
      optA: item.optA,
      optB: item.optB,
      topic: safeTopic,
    });
  }

  const otherTopics = seededShuffle(
    VALID_TOPICS.filter((t) => t !== safeTopic),
    cycleSeed + 29
  );
  for (const t of otherTopics) {
    const items = CURATED_PROMPTS[t][safeKind];
    const pickedItem = items[(cycleSeed + t.length) % items.length];
    if (pickedItem) {
      pool.push({
        question: pickedItem.question,
        optA: pickedItem.optA,
        optB: pickedItem.optB,
        topic: safeTopic === 'other' ? t : safeTopic,
      });
    }
  }

  const seen = new Set();
  const deduped = [];
  for (const p of pool) {
    if (!seen.has(p.question)) {
      seen.add(p.question);
      deduped.push(p);
    }
  }

  const start = deduped.length > 3 ? (step * 3) % deduped.length : 0;
  const picked = [];
  for (let i = 0; i < deduped.length && picked.length < 3; i += 1) {
    picked.push(deduped[(start + i) % deduped.length]);
  }
  return picked;
}

function parseGeminiJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function generateGeminiSuggestions({ hint, topic, kind, imageDataUrl, salt = 0 }) {
  const apiKey = process.env.GOOGLE_AI_STUDIO_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const safeKind = VALID_KINDS.includes(kind) ? kind : 'flip';
  const safeTopic = VALID_TOPICS.includes(topic) ? topic : '';
  const safeSalt = Number.isFinite(Number(salt)) ? Math.abs(Math.trunc(Number(salt))) % 10000 : 0;
  const modeDesc =
    safeKind === 'flip'
      ? 'a guessing game where there is a surprising true answer revealed after voting (e.g., homemade vs packet, thrift vs boutique, first try vs pro)'
      : 'an opinion verdict poll with two fun, debatable sides (no right answer)';

  const instruction = [
    'You write crisp, witty, zero-cringe prompts for a social photo voting app called flip.',
    `Mode: ${modeDesc}.`,
    safeTopic ? `Preferred topic: ${safeTopic}.` : 'Pick the best matching topic.',
    hint ? `User hint: "${hint}".` : '',
    safeSalt > 0 ? `Shuffle variation #${safeSalt}: pick fresh angles and phrasing distinct from obvious first ideas.` : '',
    'Safety check: if the image or hint contains explicit, hateful, violent, harassing, or self-harm content, respond with {"safe":false,"suggestions":[]}.',
    'Otherwise return ONLY valid JSON (no markdown fences) matching:',
    '{"safe":true,"suggestions":[{"question":"...","optA":"...","optB":"...","topic":"dinners|thrift|desks|views|daily|fits|other"}]}',
    'Provide exactly 3 distinct, natural suggestions. Rules: question 18..95 chars, optA 2..22 chars, optB 2..22 chars, no hashtags, no emojis overload.',
  ]
    .filter(Boolean)
    .join('\n');

  const parts = [{ text: instruction }];
  if (imageDataUrl && DATA_IMAGE_RE.test(imageDataUrl)) {
    const commaIdx = imageDataUrl.indexOf(',');
    const header = imageDataUrl.slice(5, commaIdx);
    const mimeType = header.split(';')[0];
    const base64Data = imageDataUrl.slice(commaIdx + 1);
    parts.push({
      inline_data: {
        mime_type: mimeType,
        data: base64Data,
      },
    });
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.9,
        maxOutputTokens: 450,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const json = await res.json();
  const responseParts = json?.candidates?.[0]?.content?.parts || [];
  const candidateText = responseParts.find((p) => typeof p?.text === 'string')?.text || '';
  const parsed = parseGeminiJson(candidateText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Malformed Gemini response');
  }

  if (parsed.safe === false) {
    return { safe: false, suggestions: [] };
  }

  if (!Array.isArray(parsed.suggestions)) {
    throw new Error('Missing suggestions array');
  }

  const valid = [];
  for (const item of parsed.suggestions) {
    const question = cleanText(item?.question, 110);
    const optA = cleanText(item?.optA, 28);
    const optB = cleanText(item?.optB, 28);
    const itemTopic = VALID_TOPICS.includes(item?.topic)
      ? item.topic
      : VALID_TOPICS.includes(topic)
        ? topic
        : 'other';
    if (question.length >= 6 && optA.length >= 1 && optB.length >= 1 && optA !== optB) {
      valid.push({ question, optA, optB, topic: itemTopic });
    }
    if (valid.length >= 3) break;
  }

  if (valid.length === 0) {
    throw new Error('No valid suggestions returned');
  }

  return { safe: true, suggestions: valid };
}

// --- Express App ---
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '500kb' }));

app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload too large.' });
  }
  if (err instanceof SyntaxError && err.status === 400) {
    return res.status(400).json({ error: 'Invalid JSON payload.' });
  }
  return next(err);
});

async function requireAuth(req, res, next) {
  if (!adminAuth || !db) {
    return res.status(503).json({ error: 'Backend authentication is unavailable.' });
  }
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded?.uid) {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: firebaseConfig.firestoreDatabaseId });
});

// Public read-only same-origin feed fallback (zero PII, zero flipSecrets)
app.get('/api/posts', async (req, res) => {
  if (!db) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  try {
    const snap = await db
      .collection('posts')
      .where('isPublic', '==', true)
      .limit(60)
      .get();

    const posts = snap.docs
      .map((docSnap) => {
        const data = docSnap.data();
        const ms =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0;
        return { ms, post: serializePost(docSnap.id, data) };
      })
      .sort((a, b) => b.ms - a.ms)
      .map((entry) => entry.post);

    res.setHeader('Cache-Control', 'no-store');
    return res.json({ posts });
  } catch (err) {
    console.error('[GET /api/posts] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not load posts.' });
  }
});

// Public read-only single post endpoint (zero flipSecrets)
app.get('/api/posts/:postId', async (req, res) => {
  const { postId } = req.params;
  if (!DOC_ID_RE.test(postId)) {
    return res.status(400).json({ error: 'Invalid post ID.' });
  }
  if (!db) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  try {
    const snap = await db.collection('posts').doc(postId).get();
    if (!snap.exists || snap.data()?.isPublic !== true) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ post: serializePost(snap.id, snap.data()) });
  } catch (err) {
    console.error('[GET /api/posts/:postId] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not load post.' });
  }
});

// Public read-only comments endpoint for a public post (no composite index required)
app.get('/api/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  if (!DOC_ID_RE.test(postId)) {
    return res.status(400).json({ error: 'Invalid post ID.' });
  }
  if (!db) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  try {
    const postSnap = await db.collection('posts').doc(postId).get();
    if (!postSnap.exists || postSnap.data()?.isPublic !== true) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const snap = await db
      .collection('comments')
      .where('postId', '==', postId)
      .limit(200)
      .get();

    const comments = snap.docs
      .filter((docSnap) => docSnap.data()?.isPublic === true)
      .map((docSnap) => {
        const data = docSnap.data();
        const ms =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0;
        return { ms, comment: serializeComment(docSnap.id, data) };
      })
      .sort((a, b) => a.ms - b.ms)
      .map((entry) => entry.comment);

    res.setHeader('Cache-Control', 'no-store');
    return res.json({ comments });
  } catch (err) {
    console.error('[GET /api/posts/:postId/comments] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not load comments.' });
  }
});

// Create post + isolated flipSecret in atomic batch
app.post('/api/posts', requireAuth, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const uid = req.user.uid;

    const question = cleanText(body.question, 110);
    const optA = cleanText(body.optA, 28);
    const optB = cleanText(body.optB, 28);
    const place = cleanText(body.place ?? '', 40);
    const topic = body.topic;
    const kind = body.kind;
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const isPublic = typeof body.isPublic === 'boolean' ? body.isPublic : true;
    const privacyBlurred = typeof body.privacyBlurred === 'boolean' ? body.privacyBlurred : false;
    const revealNote = cleanText(body.revealNote ?? '', 240);

    if (question.length < 3 || question.length > 110) {
      return res.status(400).json({ error: 'Question must be between 3 and 110 characters.' });
    }
    if (optA.length < 1 || optA.length > 28) {
      return res.status(400).json({ error: 'Option A must be between 1 and 28 characters.' });
    }
    if (optB.length < 1 || optB.length > 28) {
      return res.status(400).json({ error: 'Option B must be between 1 and 28 characters.' });
    }
    if (!VALID_TOPICS.includes(topic)) {
      return res.status(400).json({ error: 'Invalid topic.' });
    }
    if (!VALID_KINDS.includes(kind)) {
      return res.status(400).json({ error: 'Invalid post kind.' });
    }
    if (!isValidImageUrl(imageUrl, 180000)) {
      return res.status(400).json({ error: 'Image must be a valid local image or compressed jpeg/webp data URI (<=180KB).' });
    }

    let correctSide = 'none';
    if (kind === 'flip') {
      if (body.correctSide !== 'A' && body.correctSide !== 'B') {
        return res.status(400).json({ error: 'Flip posts require correctSide to be "A" or "B".' });
      }
      correctSide = body.correctSide;
    }

    const now = Timestamp.now();
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists
      ? userSnap.data()
      : buildDefaultUser(uid, req.user, now, {
          authorHandle: body.authorHandle,
          authorName: body.authorName,
          authorColor: body.authorColor,
        });

    const authorHandle = HANDLE_RE.test(String(userData.handle || ''))
      ? String(userData.handle).slice(0, 30)
      : deriveHandle(req.user);
    const authorName = cleanText(userData.displayName || deriveDisplayName(req.user), 40) || 'flip user';
    const authorInitials = deriveInitials(authorName);
    const authorColor = HEX_COLOR_RE.test(String(userData.avatarColor || ''))
      ? userData.avatarColor
      : colorFromUid(uid);

    const postRef = db.collection('posts').doc();
    const postId = postRef.id;
    const secretRef = db.collection('flipSecrets').doc(postId);

    const postData = {
      ownerId: uid,
      authorHandle,
      authorName,
      authorInitials,
      authorColor,
      place,
      topic,
      kind,
      imageUrl,
      question,
      optA,
      optB,
      votesA: 0,
      votesB: 0,
      commentsCount: 0,
      isPublic,
      isFriendSeed: false,
      isSeed: false,
      privacyBlurred,
      createdAt: now,
    };

    const secretData = {
      correctSide,
      revealNote,
      ownerId: uid,
    };

    const batch = db.batch();
    if (!userSnap.exists) {
      batch.set(userRef, userData);
    }
    batch.set(postRef, postData);
    batch.set(secretRef, secretData);
    await batch.commit();

    return res.status(201).json({
      postId,
      post: serializePost(postId, postData),
    });
  } catch (err) {
    console.error('[POST /api/posts] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not create post.' });
  }
});

// Delete own post + flipSecret + cascade comments (chunked <= 400 writes/batch)
app.delete('/api/posts/:postId', requireAuth, async (req, res) => {
  try {
    const { postId } = req.params;
    if (!DOC_ID_RE.test(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const postRef = db.collection('posts').doc(postId);
    const postSnap = await postRef.get();
    if (!postSnap.exists) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (postSnap.data().ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }

    const commentsSnap = await db
      .collection('comments')
      .where('postId', '==', postId)
      .select()
      .get();

    const refsToDelete = [
      postRef,
      db.collection('flipSecrets').doc(postId),
      ...commentsSnap.docs.map((docSnap) => docSnap.ref),
    ];

    const BATCH_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += BATCH_SIZE) {
      const batch = db.batch();
      const chunk = refsToDelete.slice(i, i + BATCH_SIZE);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return res.json({ ok: true, postId, deletedComments: commentsSnap.size });
  } catch (err) {
    console.error('[DELETE /api/posts/:postId] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not delete post.' });
  }
});

// Cast blind vote in Firestore transaction (1 vote/user)
app.post('/api/posts/:postId/vote', requireAuth, async (req, res) => {
  try {
    const { postId } = req.params;
    if (!DOC_ID_RE.test(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const side = req.body?.side;
    if (side !== 'A' && side !== 'B') {
      return res.status(400).json({ error: 'Side must be "A" or "B".' });
    }

    const uid = req.user.uid;
    const voteId = `${postId}_${uid}`;
    const postRef = db.collection('posts').doc(postId);
    const voteRef = db.collection('votes').doc(voteId);
    const secretRef = db.collection('flipSecrets').doc(postId);
    const userRef = db.collection('users').doc(uid);

    const result = await db.runTransaction(async (tx) => {
      const [postSnap, voteSnap, secretSnap, userSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(voteRef),
        tx.get(secretRef),
        tx.get(userRef),
      ]);

      if (!postSnap.exists) {
        throw createHttpError(404, 'Post not found.');
      }
      const post = postSnap.data();
      if (!post.isPublic && post.ownerId !== uid) {
        throw createHttpError(403, 'This post is private.');
      }

      const existingUser = userSnap.exists ? userSnap.data() : null;

      // Return existing vote idempotently without modifying counters
      if (voteSnap.exists) {
        const existingVote = voteSnap.data();
        return {
          votesA: Number(post.votesA) || 0,
          votesB: Number(post.votesB) || 0,
          side: existingVote.side,
          correctSide: existingVote.correctSide || 'none',
          revealNote: existingVote.revealNote || '',
          isCorrect: Boolean(existingVote.isCorrect),
          streak: Number(existingUser?.streak) || 0,
          totalVotes: Number(existingUser?.totalVotes) || 0,
          flipTotal: Number(existingUser?.flipTotal) || 0,
          flipCorrect: Number(existingUser?.flipCorrect) || 0,
          alreadyVoted: true,
        };
      }

      const posterId = String(post.ownerId || '');
      const friendScoreRef =
        posterId && posterId !== uid
          ? db.collection('friendScores').doc(`${posterId}_${uid}`)
          : null;

      const userVotesQuery = db
        .collection('votes')
        .where('voterId', '==', uid)
        .select('createdAt')
        .limit(200);

      const [friendScoreSnap, userVotesSnap] = await Promise.all([
        friendScoreRef ? tx.get(friendScoreRef) : Promise.resolve(null),
        tx.get(userVotesQuery),
      ]);

      const now = Timestamp.now();
      const userData = existingUser || buildDefaultUser(uid, req.user, now);

      // Compute UTC consecutive-day streak strictly from vote timestamps (keeps users/{uid} schema exact)
      let latestPrevVoteMs = 0;
      for (const docSnap of userVotesSnap.docs) {
        const ts = docSnap.get('createdAt');
        if (ts && typeof ts.toMillis === 'function') {
          const ms = ts.toMillis();
          if (ms > latestPrevVoteMs) latestPrevVoteMs = ms;
        }
      }

      const prevStreak = Number(userData.streak) || 0;
      const todayKey = utcDateKey(now.toDate());
      const yesterdayKey = utcDateKey(new Date(now.toMillis() - 86400000));
      let nextStreak = 1;
      if (latestPrevVoteMs > 0) {
        const lastKey = utcDateKey(new Date(latestPrevVoteMs));
        if (lastKey === todayKey) {
          nextStreak = Math.max(1, prevStreak);
        } else if (lastKey === yesterdayKey) {
          nextStreak = Math.max(1, prevStreak) + 1;
        } else {
          nextStreak = 1;
        }
      }

      const kind = post.kind === 'flip' ? 'flip' : 'verdict';
      const secret = secretSnap.exists ? secretSnap.data() : {};
      const correctSide =
        kind === 'flip' && (secret.correctSide === 'A' || secret.correctSide === 'B')
          ? secret.correctSide
          : 'none';
      const revealNote = cleanText(secret.revealNote || '', 240);
      const isCorrect = kind === 'flip' && correctSide === side;

      const nextVotesA = (Number(post.votesA) || 0) + (side === 'A' ? 1 : 0);
      const nextVotesB = (Number(post.votesB) || 0) + (side === 'B' ? 1 : 0);
      const nextTotalVotes = (Number(userData.totalVotes) || 0) + 1;
      const nextFlipTotal = (Number(userData.flipTotal) || 0) + (kind === 'flip' ? 1 : 0);
      const nextFlipCorrect = (Number(userData.flipCorrect) || 0) + (isCorrect ? 1 : 0);

      // 1. Immutable vote receipt
      tx.set(voteRef, {
        postId,
        posterId,
        voterId: uid,
        side,
        kind,
        isCorrect,
        correctSide,
        revealNote,
        createdAt: now,
      });

      // 2. Atomic post counter increment
      tx.update(
        postRef,
        side === 'A'
          ? { votesA: FieldValue.increment(1) }
          : { votesB: FieldValue.increment(1) }
      );

      // 3. User profile stats update (exact 13-key schema)
      if (!existingUser) {
        tx.set(userRef, {
          ...userData,
          streak: nextStreak,
          totalVotes: nextTotalVotes,
          flipTotal: nextFlipTotal,
          flipCorrect: nextFlipCorrect,
          updatedAt: now,
        });
      } else {
        tx.update(userRef, {
          streak: nextStreak,
          totalVotes: nextTotalVotes,
          flipTotal: nextFlipTotal,
          flipCorrect: nextFlipCorrect,
          updatedAt: now,
        });
      }

      const voterHandle = HANDLE_RE.test(String(userData.handle || ''))
        ? String(userData.handle).slice(0, 30)
        : deriveHandle(req.user);
      const voterName = cleanText(userData.displayName || deriveDisplayName(req.user), 40);
      const voterInitials = deriveInitials(voterName);
      const voterColor = HEX_COLOR_RE.test(String(userData.avatarColor || ''))
        ? userData.avatarColor
        : colorFromUid(uid);

      // 4. Friend score leaderboard record for poster <-> voter
      if (friendScoreRef) {
        const prevScore = friendScoreSnap?.exists ? friendScoreSnap.data() : null;
        tx.set(friendScoreRef, {
          posterId,
          voterId: uid,
          voterHandle,
          voterInitials,
          voterColor,
          flipTotal: (Number(prevScore?.flipTotal) || 0) + (kind === 'flip' ? 1 : 0),
          flipCorrect: (Number(prevScore?.flipCorrect) || 0) + (isCorrect ? 1 : 0),
          totalVotes: (Number(prevScore?.totalVotes) || 0) + 1,
          updatedAt: now,
        });
      }

      // 5. Activity notification for real poster
      if (posterId && posterId !== uid && posterId !== SEED_OWNER) {
        const chosenLabel = side === 'A' ? post.optA : post.optB;
        const shortQuestion = cleanText(post.question, 60);
        const message = cleanText(
          `@${voterHandle} picked "${chosenLabel}" on "${shortQuestion}"`,
          220
        );
        const notifRef = db.collection('activity').doc(`vote_${voteId}`);
        tx.set(notifRef, {
          recipientId: posterId,
          actorId: uid,
          actorHandle: voterHandle,
          actorColor: voterColor,
          postId,
          type: 'vote',
          message,
          read: false,
          createdAt: now,
        });
      }

      // 6. Streak milestone notification for voter
      if (nextStreak > prevStreak && STREAK_MILESTONES.has(nextStreak)) {
        const streakRef = db.collection('activity').doc(`streak_${uid}_${nextStreak}`);
        tx.set(streakRef, {
          recipientId: uid,
          actorId: uid,
          actorHandle: voterHandle,
          actorColor: '#0E9F6E',
          postId,
          type: 'streak',
          message: cleanText(`${nextStreak}-day flip streak. Your gut is dialed in.`, 220),
          read: false,
          createdAt: now,
        });
      }

      return {
        votesA: nextVotesA,
        votesB: nextVotesB,
        side,
        correctSide,
        revealNote,
        isCorrect,
        streak: nextStreak,
        totalVotes: nextTotalVotes,
        flipTotal: nextFlipTotal,
        flipCorrect: nextFlipCorrect,
        alreadyVoted: false,
      };
    });

    return res.json(result);
  } catch (err) {
    if (err?.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[POST /api/posts/:postId/vote] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not record vote.' });
  }
});

// Create comment or photo reply atomically (strictly server-derived identity, side, counter, and activity)
app.post('/api/posts/:postId/comments', requireAuth, async (req, res) => {
  try {
    const { postId } = req.params;
    if (!DOC_ID_RE.test(postId)) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const text = cleanText(body.text ?? '', 240);
    const photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : '';

    if (photoUrl.length > 0 && !isValidImageUrl(photoUrl, 150000)) {
      return res.status(400).json({
        error: 'Photo reply must be a valid local image or compressed jpeg/webp data URI (<=150KB).',
      });
    }
    if (text.length === 0 && photoUrl.length === 0) {
      return res.status(400).json({ error: 'Add a clapback or photo reply before posting.' });
    }

    const uid = req.user.uid;
    const postRef = db.collection('posts').doc(postId);
    const userRef = db.collection('users').doc(uid);
    const voteRef = db.collection('votes').doc(`${postId}_${uid}`);
    const commentRef = db.collection('comments').doc();
    const commentId = commentRef.id;

    const created = await db.runTransaction(async (tx) => {
      const [postSnap, userSnap, voteSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(userRef),
        tx.get(voteRef),
      ]);

      if (!postSnap.exists) {
        throw createHttpError(404, 'Post not found.');
      }
      const post = postSnap.data();
      if (post.isPublic !== true) {
        throw createHttpError(403, 'Comments are only allowed on public posts.');
      }

      const now = Timestamp.now();
      const userData = userSnap.exists ? userSnap.data() : buildDefaultUser(uid, req.user, now);

      const authorHandle = HANDLE_RE.test(String(userData.handle || ''))
        ? String(userData.handle).slice(0, 30)
        : deriveHandle(req.user);
      const authorName =
        cleanText(userData.displayName || deriveDisplayName(req.user), 40) || 'flip user';
      const authorInitials = deriveInitials(authorName);
      const authorColor = HEX_COLOR_RE.test(String(userData.avatarColor || ''))
        ? userData.avatarColor
        : colorFromUid(uid);

      const voteData = voteSnap.exists ? voteSnap.data() : null;
      const side = voteData && (voteData.side === 'A' || voteData.side === 'B') ? voteData.side : 'none';

      const commentData = {
        postId,
        ownerId: uid,
        authorHandle,
        authorInitials,
        authorColor,
        text,
        photoUrl,
        side,
        isPublic: true,
        createdAt: now,
      };

      if (!userSnap.exists) {
        tx.set(userRef, userData);
      }
      tx.set(commentRef, commentData);
      tx.update(postRef, { commentsCount: FieldValue.increment(1) });

      const posterId = String(post.ownerId || '');
      if (posterId && posterId !== uid && posterId !== SEED_OWNER) {
        const isPhotoReply = photoUrl.length > 0;
        const shortQ = cleanText(post.question, 55);
        const shortText = cleanText(text, 80);
        const message = isPhotoReply
          ? cleanText(`@${authorHandle} dropped a photo reply on "${shortQ}"`, 220)
          : cleanText(`@${authorHandle} clapped back on "${shortQ}": "${shortText}"`, 220);

        tx.set(db.collection('activity').doc(`comment_${commentId}`), {
          recipientId: posterId,
          actorId: uid,
          actorHandle: authorHandle,
          actorColor: authorColor,
          postId,
          type: isPhotoReply ? 'photo_reply' : 'comment',
          message,
          read: false,
          createdAt: now,
        });
      }

      return commentData;
    });

    return res.status(201).json({ comment: serializeComment(commentId, created) });
  } catch (err) {
    if (err?.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[POST /api/posts/:postId/comments] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not post comment.' });
  }
});

// Delete own comment atomically and decrement posts.commentsCount (clamped >= 0)
app.delete('/api/comments/:commentId', requireAuth, async (req, res) => {
  try {
    const { commentId } = req.params;
    if (!DOC_ID_RE.test(commentId)) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }

    const uid = req.user.uid;
    const commentRef = db.collection('comments').doc(commentId);

    await db.runTransaction(async (tx) => {
      const commentSnap = await tx.get(commentRef);
      if (!commentSnap.exists) {
        throw createHttpError(404, 'Comment not found.');
      }
      const comment = commentSnap.data();
      if (comment.ownerId !== uid) {
        throw createHttpError(403, 'You can only delete your own comments.');
      }

      const postId = typeof comment.postId === 'string' && DOC_ID_RE.test(comment.postId)
        ? comment.postId
        : null;
      const postRef = postId ? db.collection('posts').doc(postId) : null;
      const postSnap = postRef ? await tx.get(postRef) : null;

      tx.delete(commentRef);
      if (postSnap && postSnap.exists) {
        const nextCount = Math.max(0, (Number(postSnap.data().commentsCount) || 0) - 1);
        tx.update(postRef, { commentsCount: nextCount });
      }
    });

    return res.json({ deleted: true });
  } catch (err) {
    if (err?.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[DELETE /api/comments/:commentId] Error:', err?.message || err);
    return res.status(500).json({ error: 'Could not delete comment.' });
  }
});

// Suggest prompt with Gemini (falls back cleanly to curated topic/image-aware pairs)
app.post('/api/suggest-prompt', async (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfter));
    return res.status(429).json({ error: 'Too many suggestion requests. Try again shortly.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hint = cleanText(body.hint ?? '', 200);
  const topic = VALID_TOPICS.includes(body.topic) ? body.topic : '';
  const kind = VALID_KINDS.includes(body.kind) ? body.kind : 'flip';
  const imageDataUrl =
    typeof body.imageDataUrl === 'string' &&
    body.imageDataUrl.length <= 180000 &&
    DATA_IMAGE_RE.test(body.imageDataUrl)
      ? body.imageDataUrl
      : '';
  const rawSalt = body.salt ?? body.offset ?? 0;
  const salt = Number.isFinite(Number(rawSalt)) ? Math.abs(Math.trunc(Number(rawSalt))) : 0;

  try {
    const aiResult = await generateGeminiSuggestions({ hint, topic, kind, imageDataUrl, salt });
    if (aiResult) {
      return res.json({
        suggestions: aiResult.suggestions,
        aiPowered: true,
        safe: aiResult.safe,
      });
    }
  } catch (err) {
    console.warn('[POST /api/suggest-prompt] AI fallback:', err?.message || 'request failed');
  }

  return res.json({
    suggestions: pickFallbackSuggestions({ hint, topic, kind, salt }),
    aiPowered: false,
    safe: true,
  });
});

// Return 404 for unknown API paths
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// Static assets
const imagesDir = path.join(__dirname, 'public', 'images');
const distDir = path.join(__dirname, 'dist');
const distIndexPath = path.join(distDir, 'index.html');

app.use('/images', express.static(imagesDir, { maxAge: '7d', index: false }));

function readSpaTemplate() {
  if (fs.existsSync(distIndexPath)) {
    return fs.readFileSync(distIndexPath, 'utf8');
  }
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>flip — vote blind before you see the reveal</title>
  </head>
  <body>
    <div id="root">flip frontend build not found. Run npm run build first.</div>
  </body>
</html>`;
}

// Blind-link SSR OpenGraph preview
app.get('/f/:postId', async (req, res) => {
  const { postId } = req.params;
  const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.headers.host || 'localhost:8080';
  const origin = `${proto}://${host}`;
  const canonicalUrl = `${origin}/f/${encodeURIComponent(postId)}`;

  let title = 'flip — vote blind before you see the reveal';
  let description = 'Pick a side before the crowd percentage or reveal unlocks.';
  let ogImage = '';

  if (db && DOC_ID_RE.test(postId)) {
    try {
      const snap = await db.collection('posts').doc(postId).get();
      if (snap.exists && snap.data()?.isPublic === true) {
        const post = snap.data();
        const q = cleanText(post.question, 110);
        const a = cleanText(post.optA, 28);
        const b = cleanText(post.optB, 28);
        const author = cleanText(post.authorHandle, 30);
        title = q ? `${q} — flip` : title;
        description = `Vote blind before you see the reveal · ${a} vs ${b}${author ? ` (@${author})` : ''}`;
        if (typeof post.imageUrl === 'string' && LOCAL_IMAGE_RE.test(post.imageUrl)) {
          ogImage = `${origin}${post.imageUrl}`;
        }
      }
    } catch {
      // Fall back to generic OpenGraph metadata without failing page load
    }
  }

  const metaTags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta property="og:site_name" content="flip" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" />` : '',
    `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />` : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  let html = readSpaTemplate();
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '');
  html = html.replace(/<meta\s+(?:property="og:[^"]*"|name="twitter:[^"]*"|name="description")[^>]*>\s*/gi, '');
  if (html.includes('</head>')) {
    html = html.replace('</head>', `    ${metaTags}\n  </head>`);
  }

  res.setHeader('Cache-Control', 'no-cache');
  return res.type('html').send(html);
});

app.use(express.static(distDir, { index: false }));

// SPA fallback compatible with both Express 4 and Express 5
app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(404).json({ error: 'Not found.' });
  }
  return res.type('html').send(readSpaTemplate());
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`flip server listening on http://localhost:${PORT}`);
  if (db) {
    seedDatabase(db)
      .then((counts) => {
        if (counts.postsCreated || counts.secretsCreated || counts.commentsCreated) {
          console.log(
            `[seed] Seeded posts=${counts.postsCreated}, secrets=${counts.secretsCreated}, comments=${counts.commentsCreated}`
          );
        }
      })
      .catch((err) => {
        console.warn('[seed] Auto-seed skipped:', err?.message || 'unavailable');
      });
  }
});
