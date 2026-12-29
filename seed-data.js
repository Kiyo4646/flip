import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEED_OWNER = 'seed-curator';

const nowMs = Date.now();
const minsAgo = (m) => Timestamp.fromMillis(nowMs - m * 60 * 1000);

export const SEED_POSTS = [
  {
    id: 'seed-ramen',
    post: {
      ownerId: SEED_OWNER,
      authorHandle: 'maya.cooks',
      authorName: 'Maya Rao',
      authorInitials: 'MR',
      authorColor: '#FF5A26',
      place: 'Bandra, Mumbai',
      topic: 'dinners',
      kind: 'flip',
      imageUrl: '/images/noodles.jpg',
      question: 'Homemade from scratch or instant packet glow-up?',
      optA: 'From scratch',
      optB: 'Packet hack',
      votesA: 34,
      votesB: 19,
      commentsCount: 3,
      isPublic: true,
      isFriendSeed: true,
      isSeed: true,
      privacyBlurred: false,
      createdAt: minsAgo(25),
    },
    secret: {
      correctSide: 'B',
      revealNote:
        'Rs 20 packet noodles + jammy 6-min egg, chilli oil, toasted sesame, and scallion stems. Total time: 9 minutes.',
      ownerId: SEED_OWNER,
    },
  },
  {
    id: 'seed-desk',
    post: {
      ownerId: SEED_OWNER,
      authorHandle: 'dev.frames',
      authorName: 'Dev Malhotra',
      authorInitials: 'DM',
      authorColor: '#1E56FF',
      place: 'Indiranagar, BLR',
      topic: 'desks',
      kind: 'verdict',
      imageUrl: '/images/desk.jpg',
      question: 'Does this desk scream "ships code" or "pure vibes"?',
      optA: 'Ships code',
      optB: 'Pure vibes',
      votesA: 28,
      votesB: 41,
      commentsCount: 2,
      isPublic: true,
      isFriendSeed: true,
      isSeed: true,
      privacyBlurred: false,
      createdAt: minsAgo(75),
    },
    secret: {
      correctSide: 'none',
      revealNote: 'Crowd verdict locked. Clean lighting buys at least +20% perceived output.',
      ownerId: SEED_OWNER,
    },
  },
  {
    id: 'seed-jacket',
    post: {
      ownerId: SEED_OWNER,
      authorHandle: 'tara.finds',
      authorName: 'Tara Sen',
      authorInitials: 'TS',
      authorColor: '#0E9F6E',
      place: 'Hauz Khas, Delhi',
      topic: 'thrift',
      kind: 'flip',
      imageUrl: '/images/jacket.jpg',
      question: 'Street thrift gem or boutique splurge?',
      optA: 'Thrift rack',
      optB: 'Boutique buy',
      votesA: 47,
      votesB: 16,
      commentsCount: 2,
      isPublic: true,
      isFriendSeed: false,
      isSeed: true,
      privacyBlurred: false,
      createdAt: minsAgo(160),
    },
    secret: {
      correctSide: 'A',
      revealNote:
        'Pulled off a Sunday street rack for Rs 450. One brass button was loose — stitched it back in 5 minutes.',
      ownerId: SEED_OWNER,
    },
  },
  {
    id: 'seed-chai',
    post: {
      ownerId: SEED_OWNER,
      authorHandle: 'kabir.sips',
      authorName: 'Kabir Joshi',
      authorInitials: 'KJ',
      authorColor: '#B45309',
      place: 'Jayanagar, BLR',
      topic: 'daily',
      kind: 'verdict',
      imageUrl: '/images/chai.jpg',
      question: 'Rainy 4 PM — ginger cutting chai or cold brew?',
      optA: 'Cutting chai',
      optB: 'Cold brew',
      votesA: 63,
      votesB: 14,
      commentsCount: 2,
      isPublic: true,
      isFriendSeed: true,
      isSeed: true,
      privacyBlurred: false,
      createdAt: minsAgo(260),
    },
    secret: {
      correctSide: 'none',
      revealNote: 'Crowd verdict locked. Ginger chai stays undefeated once clouds show up.',
      ownerId: SEED_OWNER,
    },
  },
  {
    id: 'seed-dosa',
    post: {
      ownerId: SEED_OWNER,
      authorHandle: 'ananya.eats',
      authorName: 'Ananya Iyer',
      authorInitials: 'AI',
      authorColor: '#BE123C',
      place: 'Mylapore, Chennai',
      topic: 'dinners',
      kind: 'flip',
      imageUrl: '/images/dosa.jpg',
      question: 'First-ever cast iron flip or Sunday pro move?',
      optA: 'First try',
      optB: 'Seasoned pro',
      votesA: 21,
      votesB: 39,
      commentsCount: 2,
      isPublic: true,
      isFriendSeed: false,
      isSeed: true,
      privacyBlurred: false,
      createdAt: minsAgo(380),
    },
    secret: {
      correctSide: 'A',
      revealNote:
        'Literally seasoned the pan the night before and winged the batter overnight. Pure beginner luck.',
      ownerId: SEED_OWNER,
    },
  },
];

export const SEED_COMMENTS = [
  {
    id: 'seed-c-ramen-1',
    data: {
      postId: 'seed-ramen',
      ownerId: SEED_OWNER,
      authorHandle: 'rohan.v',
      authorInitials: 'RV',
      authorColor: '#1E56FF',
      text: 'The scallion oil gloss had me convinced this was a 2-hour broth.',
      photoUrl: '',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(18),
    },
  },
  {
    id: 'seed-c-ramen-2',
    data: {
      postId: 'seed-ramen',
      ownerId: SEED_OWNER,
      authorHandle: 'nina.k',
      authorInitials: 'NK',
      authorColor: '#0E9F6E',
      text: 'Recognised that exact wavy noodle edge immediately. Elite pantry hack.',
      photoUrl: '',
      side: 'B',
      isPublic: true,
      createdAt: minsAgo(12),
    },
  },
  {
    id: 'seed-c-ramen-3',
    data: {
      postId: 'seed-ramen',
      ownerId: SEED_OWNER,
      authorHandle: 'ananya.eats',
      authorInitials: 'AI',
      authorColor: '#BE123C',
      text: 'Counter-offer for 9-minute dinner supremacy:',
      photoUrl: '/images/dosa.jpg',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(7),
    },
  },
  {
    id: 'seed-c-desk-1',
    data: {
      postId: 'seed-desk',
      ownerId: SEED_OWNER,
      authorHandle: 'sidd.m',
      authorInitials: 'SM',
      authorColor: '#FF5A26',
      text: 'Too neat. Zero mystery cables means nothing deployed this morning.',
      photoUrl: '',
      side: 'B',
      isPublic: true,
      createdAt: minsAgo(55),
    },
  },
  {
    id: 'seed-c-desk-2',
    data: {
      postId: 'seed-desk',
      ownerId: SEED_OWNER,
      authorHandle: 'priya.d',
      authorInitials: 'PD',
      authorColor: '#1E56FF',
      text: 'Counterpoint: calm desk = calm brain = fewer prod fires.',
      photoUrl: '',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(40),
    },
  },
  {
    id: 'seed-c-jacket-1',
    data: {
      postId: 'seed-jacket',
      ownerId: SEED_OWNER,
      authorHandle: 'zoya.r',
      authorInitials: 'ZR',
      authorColor: '#B45309',
      text: 'No retail rack gives you that worn-in collar drape. Absolute thrift steal.',
      photoUrl: '',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(120),
    },
  },
  {
    id: 'seed-c-jacket-2',
    data: {
      postId: 'seed-jacket',
      ownerId: SEED_OWNER,
      authorHandle: 'arjun.p',
      authorInitials: 'AP',
      authorColor: '#374151',
      text: 'I got totally fooled — guessed boutique because the stitching looked crisp.',
      photoUrl: '',
      side: 'B',
      isPublic: true,
      createdAt: minsAgo(90),
    },
  },
  {
    id: 'seed-c-chai-1',
    data: {
      postId: 'seed-chai',
      ownerId: SEED_OWNER,
      authorHandle: 'meera.t',
      authorInitials: 'MT',
      authorColor: '#0E9F6E',
      text: 'Cold brew at 4 PM when it is drizzling should be illegal.',
      photoUrl: '',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(200),
    },
  },
  {
    id: 'seed-c-chai-2',
    data: {
      postId: 'seed-chai',
      ownerId: SEED_OWNER,
      authorHandle: 'vihaan.b',
      authorInitials: 'VB',
      authorColor: '#1E56FF',
      text: 'Standing my ground on iced coffee year-round.',
      photoUrl: '',
      side: 'B',
      isPublic: true,
      createdAt: minsAgo(170),
    },
  },
  {
    id: 'seed-c-dosa-1',
    data: {
      postId: 'seed-dosa',
      ownerId: SEED_OWNER,
      authorHandle: 'kavya.s',
      authorInitials: 'KS',
      authorColor: '#FF5A26',
      text: 'That lace pattern on a first cast-iron run is genuinely unfair.',
      photoUrl: '',
      side: 'B',
      isPublic: true,
      createdAt: minsAgo(310),
    },
  },
  {
    id: 'seed-c-dosa-2',
    data: {
      postId: 'seed-dosa',
      ownerId: SEED_OWNER,
      authorHandle: 'aditya.n',
      authorInitials: 'AN',
      authorColor: '#1E56FF',
      text: 'Drop the seasoning routine immediately.',
      photoUrl: '',
      side: 'A',
      isPublic: true,
      createdAt: minsAgo(280),
    },
  },
];

/**
 * Idempotently seeds showcase posts, blind-vote secrets, and starter comments
 * (including a photo reply) only when each document does not already exist.
 */
export async function seedDatabase(db) {
  let postsCreated = 0;
  let secretsCreated = 0;
  let commentsCreated = 0;

  for (const item of SEED_POSTS) {
    const postRef = db.collection('posts').doc(item.id);
    const secretRef = db.collection('flipSecrets').doc(item.id);

    const [postSnap, secretSnap] = await Promise.all([postRef.get(), secretRef.get()]);

    if (!postSnap.exists) {
      await postRef.create(item.post).catch((err) => {
        if (err?.code !== 6 && err?.code !== 'already-exists') throw err;
      });
      postsCreated += 1;
    }

    if (!secretSnap.exists) {
      await secretRef.create(item.secret).catch((err) => {
        if (err?.code !== 6 && err?.code !== 'already-exists') throw err;
      });
      secretsCreated += 1;
    }
  }

  for (const comment of SEED_COMMENTS) {
    const commentRef = db.collection('comments').doc(comment.id);
    const snap = await commentRef.get();
    if (!snap.exists) {
      await commentRef.create(comment.data).catch((err) => {
        if (err?.code !== 6 && err?.code !== 'already-exists') throw err;
      });
      commentsCreated += 1;
    }
  }

  return { postsCreated, secretsCreated, commentsCreated };
}

function loadConfig() {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
}

async function runCli() {
  const firebaseConfig = loadConfig();
  let adminApp;
  try {
    adminApp = getApps().length
      ? getApps()[0]
      : initializeApp({
          credential: applicationDefault(),
          projectId: firebaseConfig.projectId,
        });
  } catch {
    adminApp = getApps().length
      ? getApps()[0]
      : initializeApp({ projectId: firebaseConfig.projectId });
  }

  const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  const result = await seedDatabase(db);
  console.log(
    `[seed] Done (${firebaseConfig.firestoreDatabaseId}): posts=${result.postsCreated}, secrets=${result.secretsCreated}, comments=${result.commentsCreated}`
  );
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runCli().catch((err) => {
    console.error('[seed] Failed:', err?.message || err);
    process.exit(1);
  });
}
