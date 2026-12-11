require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');

const {
  User,
  ConnectedRepo,
  Review,
  migrateLegacyUnencryptedData,
} = require('./models');
const {
  decrypt,
  blindIndex,
  hashPassword,
  verifyPassword,
  redactSecrets,
} = require('./cryptoService');
const {
  getInstallationOctokit,
  fetchPullRequestDiff,
  postReviewComments,
} = require('./githubService');
const { analyzeDiffWithGemini, analyzeRawDiff } = require('./geminiService');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5000;
const isProd = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Secret & Config Helpers
// ---------------------------------------------------------------------------
function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  const isPlaceholder =
    !secret ||
    secret === 'your_secure_jwt_random_secret_here' ||
    secret === 'fallback_secret';

  if (isProd && isPlaceholder) {
    throw new Error('FATAL: JWT_SECRET must be set to a strong secret in production.');
  }
  if (isPlaceholder) {
    throw new Error('FATAL: JWT_SECRET is missing or set to placeholder in backend/.env.');
  }
  return secret;
}

// Validate critical keys immediately on startup
getJwtSecret();

function safeErrorMessage(error, fallback = 'Internal server error') {
  if (!error) return fallback;
  const msg = redactSecrets(String(error.message || fallback));
  if (isProd && (!error.statusCode || error.statusCode >= 500)) {
    return fallback;
  }
  return msg;
}

// ---------------------------------------------------------------------------
// MongoDB Connection + Automatic Encryption Migration for Legacy Records
// ---------------------------------------------------------------------------
const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/ai_pr_bot';
mongoose
  .connect(mongoUri, {
    serverSelectionTimeoutMS: 4000,
  })
  .then(async () => {
    console.log(`✓ Connected to MongoDB: ${redactSecrets(mongoUri)}`);
    await migrateLegacyUnencryptedData();
  })
  .catch((err) => {
    console.warn('⚠️  MongoDB connection warning:', redactSecrets(err.message));
  });

// ---------------------------------------------------------------------------
// Security Headers & Rate Limiting
// ---------------------------------------------------------------------------
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (now > v.resetAt) hits.delete(k);
        }
      }
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      return res.status(429).json({ error: message });
    }
    next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const aiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many AI analysis requests. Please slow down and try again shortly.',
});

// ---------------------------------------------------------------------------
// Strict CORS Configuration
// ---------------------------------------------------------------------------
const configuredOrigins = process.env.CLIENT_URL
  ? process.env.CLIENT_URL.split(',').map((u) => u.trim()).filter(Boolean)
  : ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:3000'];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const isLocalOrigin =
        !isProd &&
        (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'));
      if (configuredOrigins.includes(origin) || isLocalOrigin) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Webhook endpoint needs raw body for HMAC verification
app.use('/api/webhooks/github', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '512kb' }));

// Health endpoints
app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'AI PR Reviewer API', version: '1.0.0' });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
function verifyWebhookSignature(req, res, next) {
  const signature = req.headers['x-hub-signature-256'];
  if (!signature || typeof signature !== 'string') {
    return res.status(401).json({ error: 'GitHub signature missing' });
  }

  const secret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
  if (!secret || secret === 'your_webhook_secret') {
    return res.status(503).json({ error: 'Webhook secret is not configured' });
  }

  const hmac = crypto.createHmac('sha256', secret);
  const digest = 'sha256=' + hmac.update(req.body).digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const digBuf = Buffer.from(digest, 'utf8');
  if (sigBuf.length !== digBuf.length || !crypto.timingSafeEqual(sigBuf, digBuf)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  next();
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access token missing' });

  jwt.verify(token, getJwtSecret(), (err, user) => {
    if (err) return res.status(401).json({ error: 'Token invalid or expired' });
    req.user = user;
    next();
  });
}

// ---------------------------------------------------------------------------
// Serializers (ensure explicit decryption & zero internal hash/secret leakage)
// ---------------------------------------------------------------------------
function serializeRepo(repo, prsReviewedCount = 0) {
  return {
    id: repo._id,
    _id: repo._id,
    githubRepoId: repo.githubRepoId,
    name: decrypt(repo.name),
    owner: decrypt(repo.owner),
    installationId: repo.installationId,
    isActive: repo.isActive,
    settings: repo.settings,
    prsReviewed: prsReviewedCount,
    createdAt: repo.createdAt,
  };
}

function serializeReview(review) {
  const repo = review.repoId;
  const stats = review.summaryStats || {};
  const high = stats.highCount || 0;
  const medium = stats.mediumCount || 0;
  const low = stats.lowCount || 0;

  let issueSummary = '0 issues';
  const parts = [];
  if (high > 0) parts.push(`${high} high`);
  if (medium > 0) parts.push(`${medium} medium`);
  if (low > 0) parts.push(`${low} low`);
  if (parts.length > 0) issueSummary = parts.join(', ');

  const decryptedComments = (review.comments || []).map((c) => ({
    file: decrypt(c.file),
    line: c.line,
    severity: c.severity,
    comment: decrypt(c.comment),
    ...(c.githubCommentId ? { githubCommentId: c.githubCommentId } : {}),
  }));

  return {
    id: review._id,
    _id: review._id,
    pullNumber: review.pullNumber,
    title: decrypt(review.prTitle),
    prTitle: decrypt(review.prTitle),
    prUrl: decrypt(review.prUrl),
    date: review.createdAt ? review.createdAt.toISOString().slice(0, 10) : '',
    sender: decrypt(review.sender),
    commitSha: decrypt(review.commitSha),
    status: review.status,
    issueSummary,
    summaryStats: review.summaryStats,
    issuesCount: high + medium + low,
    comments: decryptedComments,
    turnaroundTimeMs: review.turnaroundTimeMs,
    repoId: repo ? { _id: repo._id, name: decrypt(repo.name) } : null,
    repoName: repo ? decrypt(repo.name) : null,
    createdAt: review.createdAt,
  };
}

// ---------------------------------------------------------------------------
// 1. GITHUB APP WEBHOOK RECEIVER
// ---------------------------------------------------------------------------
app.post('/api/webhooks/github', verifyWebhookSignature, async (req, res) => {
  let payload;
  try {
    payload = JSON.parse(req.body.toString());
  } catch {
    return res.status(400).send('Invalid JSON');
  }

  const eventName = req.headers['x-github-event'];

  // Respond immediately to avoid GitHub webhook 10s timeout
  res.status(202).json({ status: 'Accepted' });

  try {
    if (eventName === 'installation' && payload.action === 'created') {
      const installerId = payload.installation?.account?.id;
      const installerLogin = payload.installation?.account?.login || 'unknown';
      const installationId = payload.installation?.id || 0;

      const user = installerId
        ? await User.findOne({ githubIdHash: blindIndex(String(installerId)) })
        : null;

      if (Array.isArray(payload.repositories)) {
        for (const repoInfo of payload.repositories) {
          const fullName = repoInfo.full_name;
          const existing =
            (await ConnectedRepo.findOne({ githubRepoId: repoInfo.id })) ||
            (await ConnectedRepo.findOne({
              nameHash: blindIndex(String(fullName).toLowerCase()),
            }));

          if (!existing) {
            const newRepo = new ConnectedRepo({
              githubRepoId: repoInfo.id,
              name: fullName,
              owner: installerLogin,
              installationId,
              isActive: true,
              connectedBy: user ? user._id : undefined,
              settings: { reviewFocus: 'full', minSeverity: 'low', autoApprove: false },
            });
            await newRepo.save();
          } else {
            existing.githubRepoId = repoInfo.id;
            existing.installationId = installationId;
            if (!existing.connectedBy && user) {
              existing.connectedBy = user._id;
            }
            await existing.save();
          }
        }
      }
      return;
    }

    if (
      eventName === 'pull_request' &&
      (payload.action === 'opened' || payload.action === 'synchronize')
    ) {
      const startTime = Date.now();
      const pullNumber = payload.pull_request?.number;
      const fullRepoName = payload.repository?.full_name;
      const shortRepoName = payload.repository?.name;
      const repoOwner = payload.repository?.owner?.login;
      const githubRepoId = payload.repository?.id;
      const commitSha = payload.pull_request?.head?.sha;
      const prTitle = payload.pull_request?.title;
      const prUrl = payload.pull_request?.html_url;
      const sender = payload.pull_request?.user?.login || 'unknown';
      const installationId = payload.installation?.id;

      if (!pullNumber || !fullRepoName || !repoOwner || !githubRepoId || !commitSha) {
        return;
      }

      let repo =
        (await ConnectedRepo.findOne({ githubRepoId })) ||
        (await ConnectedRepo.findOne({
          nameHash: blindIndex(String(fullRepoName).toLowerCase()),
        }));

      if (!repo) {
        const ownerUser = await User.findOne({
          usernameHash: blindIndex(String(repoOwner).toLowerCase()),
        });
        repo = new ConnectedRepo({
          githubRepoId,
          name: fullRepoName,
          owner: repoOwner,
          installationId: installationId || 0,
          isActive: true,
          connectedBy: ownerUser ? ownerUser._id : undefined,
          settings: { reviewFocus: 'full', minSeverity: 'low', autoApprove: false },
        });
        await repo.save();
      } else if (installationId && (!repo.installationId || repo.githubRepoId !== githubRepoId)) {
        repo.githubRepoId = githubRepoId;
        repo.installationId = installationId;
        await repo.save();
      }

      if (!repo.isActive) {
        return;
      }

      const reviewRecord = new Review({
        repoId: repo._id,
        pullNumber,
        commitSha,
        prTitle,
        prUrl,
        sender,
        status: 'pending',
      });
      await reviewRecord.save();

      try {
        const octokit = await getInstallationOctokit(repo.installationId || installationId);
        const filePatches = await fetchPullRequestDiff(
          octokit,
          repoOwner,
          shortRepoName || fullRepoName,
          pullNumber
        );

        if (filePatches.length === 0) {
          reviewRecord.status = 'completed';
          reviewRecord.turnaroundTimeMs = Date.now() - startTime;
          await reviewRecord.save();
          return;
        }

        const reviewFocus = repo.settings.reviewFocus;
        const reviews = await analyzeDiffWithGemini(filePatches, reviewFocus);

        const severityWeights = { low: 1, medium: 2, high: 3 };
        const minSeverityWeight = severityWeights[repo.settings.minSeverity] || 1;
        const filteredReviews = reviews.filter((r) => {
          const itemWeight = severityWeights[r.severity] || 1;
          return itemWeight >= minSeverityWeight;
        });

        if (filteredReviews.length > 0) {
          await postReviewComments(
            octokit,
            repoOwner,
            shortRepoName || fullRepoName,
            pullNumber,
            commitSha,
            filteredReviews
          );
        }

        const lowCount = filteredReviews.filter((c) => c.severity === 'low').length;
        const mediumCount = filteredReviews.filter((c) => c.severity === 'medium').length;
        const highCount = filteredReviews.filter((c) => c.severity === 'high').length;

        reviewRecord.status = 'completed';
        reviewRecord.comments = filteredReviews;
        reviewRecord.summaryStats = {
          lowCount,
          mediumCount,
          highCount,
          filesReviewed: new Set(filteredReviews.map((r) => r.file)).size,
        };
        reviewRecord.turnaroundTimeMs = Date.now() - startTime;
        await reviewRecord.save();
      } catch (err) {
        console.error(
          `Review process failed for PR #${pullNumber}: ${redactSecrets(err.message)}`
        );
        reviewRecord.status = 'failed';
        reviewRecord.errorDetails = redactSecrets(err.message);
        await reviewRecord.save();
      }
    }
  } catch (outerErr) {
    console.error('Webhook processing error:', redactSecrets(outerErr.message));
  }
});

// ---------------------------------------------------------------------------
// 2. AUTHENTICATION ROUTES
// ---------------------------------------------------------------------------
app.post('/api/auth/github', authLimiter, async (req, res) => {
  const { code } = req.body;
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'OAuth code missing' });
  }

  try {
    const tokenRes = await axios.post(
      'https://github.com/login/oauth/access_token',
      {
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      },
      { headers: { Accept: 'application/json' }, timeout: 10000 }
    );

    const accessToken = tokenRes.data.access_token;
    if (!accessToken) {
      return res.status(400).json({ error: 'Failed to retrieve access token' });
    }

    const userRes = await axios.get('https://api.github.com/user', {
      headers: { Authorization: `token ${accessToken}` },
      timeout: 10000,
    });

    const { id: githubId, login: username, email, avatar_url: avatarUrl } = userRes.data;
    const githubIdHash = blindIndex(String(githubId));

    let user = await User.findOne({ githubIdHash });
    if (!user) {
      user = new User({
        githubId: String(githubId),
        username,
        email,
        avatarUrl,
        accessToken,
        authProvider: 'github',
      });
    } else {
      user.accessToken = accessToken;
      user.username = username;
      user.avatarUrl = avatarUrl;
      if (email) user.email = email;
      user.authProvider = 'github';
    }
    await user.save();

    await ConnectedRepo.updateMany(
      {
        ownerHash: blindIndex(String(username).toLowerCase()),
        connectedBy: { $exists: false },
      },
      { $set: { connectedBy: user._id } }
    );

    const token = jwt.sign(
      { id: user._id, githubId: String(githubId), username },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    res.json({ token, user: { username, avatarUrl, email } });
  } catch (error) {
    console.error('OAuth handler error:', redactSecrets(error.message));
    res.status(500).json({ error: 'Authentication failed' });
  }
});

/**
 * Local / Workspace Sign-In (password-protected with salted scrypt hash;
 * prevents hijacking real GitHub OAuth accounts or impersonating existing workspaces).
 */
app.post('/api/auth/dev-login', authLimiter, async (req, res) => {
  if (process.env.ALLOW_DEV_LOGIN === 'false') {
    return res.status(403).json({ error: 'Local workspace login is disabled.' });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!/^[a-zA-Z0-9_-]{2,39}$/.test(username)) {
    return res.status(400).json({
      error: 'Username must be 2-39 characters (letters, numbers, hyphens, underscores).',
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: 'Password must be at least 6 characters.',
    });
  }

  try {
    const uHash = blindIndex(username.toLowerCase());
    let user = await User.findOne({ usernameHash: uHash });

    if (user) {
      if (user.authProvider === 'github') {
        return res.status(403).json({
          error: 'This username belongs to a GitHub OAuth account. Please sign in via GitHub.',
        });
      }

      if (user.passwordHash) {
        const ok = verifyPassword(password, user.passwordHash);
        if (!ok) {
          return res.status(401).json({ error: 'Invalid username or password.' });
        }
      } else {
        if (isProd) {
          return res.status(401).json({ error: 'Account requires password setup.' });
        }
        // One-time upgrade for legacy pre-password dev accounts in local development
        user.passwordHash = hashPassword(password);
        await user.save();
      }
    } else {
      const randomGithubId = `local_${crypto.randomUUID()}`;
      user = new User({
        githubId: randomGithubId,
        username,
        email: `${username}@workspace.local`,
        avatarUrl: `https://avatars.githubusercontent.com/u/${crypto.randomInt(1000000, 9999999)}?v=4`,
        accessToken: 'dev_token_live',
        authProvider: 'local',
        passwordHash: hashPassword(password),
      });
      await user.save();
    }

    const existingRepoCount = await ConnectedRepo.countDocuments({ connectedBy: user._id });
    if (existingRepoCount === 0) {
      const defaultRepo = new ConnectedRepo({
        githubRepoId: Date.now() + crypto.randomInt(1, 999),
        name: `${decrypt(user.username)}/AI-Powered-Code-Review`,
        owner: decrypt(user.username),
        installationId: 0,
        isActive: true,
        connectedBy: user._id,
        settings: { reviewFocus: 'full', minSeverity: 'low', autoApprove: false },
      });
      await defaultRepo.save();
    }

    const plainUsername = decrypt(user.username);
    const token = jwt.sign(
      { id: user._id, username: plainUsername },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        username: plainUsername,
        avatarUrl: decrypt(user.avatarUrl),
        email: decrypt(user.email),
      },
    });
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error, 'Sign in failed') });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ error: 'User session invalid' });
    res.json({
      username: decrypt(user.username),
      avatarUrl: decrypt(user.avatarUrl),
      email: decrypt(user.email),
    });
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

// ---------------------------------------------------------------------------
// 3. REPO SETTINGS & CRUD (Per-user isolated + blind-indexed)
// ---------------------------------------------------------------------------
app.get('/api/repos', authenticateToken, async (req, res) => {
  try {
    const repos = await ConnectedRepo.find({ connectedBy: req.user.id }).sort({ createdAt: -1 });
    const repoIds = repos.map((r) => r._id);

    const reviewCounts = await Review.aggregate([
      { $match: { repoId: { $in: repoIds } } },
      { $group: { _id: '$repoId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(reviewCounts.map((item) => [String(item._id), item.count]));

    res.json(repos.map((r) => serializeRepo(r, countMap.get(String(r._id)) || 0)));
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

app.post('/api/repos', authenticateToken, async (req, res) => {
  const rawName = String(req.body?.name || '').trim();
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(rawName)) {
    return res
      .status(400)
      .json({ error: 'Provide a valid repository name in "owner/repo" format' });
  }

  try {
    const nameHash = blindIndex(rawName.toLowerCase());

    // Return if this user already connected this repo
    const userExisting = await ConnectedRepo.findOne({
      nameHash,
      connectedBy: req.user.id,
    });
    if (userExisting) {
      const count = await Review.countDocuments({ repoId: userExisting._id });
      return res.json(serializeRepo(userExisting, count));
    }

    // Claim an unclaimed webhook-created repo ONLY if owner matches authenticated username
    const [owner] = rawName.split('/');
    const ownerMatchesUser =
      owner.toLowerCase() === String(req.user.username || '').toLowerCase();

    if (ownerMatchesUser) {
      const unclaimed = await ConnectedRepo.findOne({
        nameHash,
        connectedBy: { $exists: false },
      });
      if (unclaimed) {
        unclaimed.connectedBy = req.user.id;
        await unclaimed.save();
        const count = await Review.countDocuments({ repoId: unclaimed._id });
        return res.json(serializeRepo(unclaimed, count));
      }
    }

    const newRepo = new ConnectedRepo({
      githubRepoId: Date.now() + crypto.randomInt(1, 999),
      name: rawName,
      owner,
      installationId: 0,
      isActive: true,
      connectedBy: req.user.id,
      settings: { reviewFocus: 'full', minSeverity: 'low', autoApprove: false },
    });
    await newRepo.save();
    res.status(201).json(serializeRepo(newRepo, 0));
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

app.put('/api/repos/:id/settings', authenticateToken, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid repository ID' });
  }

  const { reviewFocus, minSeverity, autoApprove, isActive } = req.body;
  const validFocus = ['full', 'security', 'performance', 'style'];
  const validSeverity = ['low', 'medium', 'high'];

  try {
    const repo = await ConnectedRepo.findOne({
      _id: req.params.id,
      connectedBy: req.user.id,
    });
    if (!repo) return res.status(404).json({ error: 'Repo not found' });

    if (reviewFocus !== undefined) {
      if (!validFocus.includes(reviewFocus)) {
        return res.status(400).json({ error: 'Invalid reviewFocus value' });
      }
      repo.settings.reviewFocus = reviewFocus;
    }
    if (minSeverity !== undefined) {
      if (!validSeverity.includes(minSeverity)) {
        return res.status(400).json({ error: 'Invalid minSeverity value' });
      }
      repo.settings.minSeverity = minSeverity;
    }
    if (autoApprove !== undefined) repo.settings.autoApprove = Boolean(autoApprove);
    if (isActive !== undefined) repo.isActive = Boolean(isActive);

    await repo.save();
    const count = await Review.countDocuments({ repoId: repo._id });
    res.json(serializeRepo(repo, count));
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

app.delete('/api/repos/:id', authenticateToken, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid repository ID' });
  }

  try {
    const repo = await ConnectedRepo.findOneAndDelete({
      _id: req.params.id,
      connectedBy: req.user.id,
    });
    if (!repo) return res.status(404).json({ error: 'Repo not found or unauthorized' });
    await Review.deleteMany({ repoId: repo._id });
    res.json({ message: 'Repository disconnected successfully', repoId: req.params.id });
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

// ---------------------------------------------------------------------------
// 3.5. PLAYGROUND & TEST DIFF ANALYSIS
// ---------------------------------------------------------------------------
app.post('/api/reviews/test-diff', authenticateToken, aiLimiter, async (req, res) => {
  const { diff, focusArea = 'full' } = req.body;
  if (!diff || typeof diff !== 'string' || !diff.trim()) {
    return res.status(400).json({ error: 'Diff string is required' });
  }
  if (diff.length > 200000) {
    return res.status(413).json({ error: 'Diff payload exceeds 200KB limit' });
  }
  const safeFocus = ['full', 'security', 'performance', 'style'].includes(focusArea)
    ? focusArea
    : 'full';

  const startTime = Date.now();
  try {
    const reviews = await analyzeRawDiff(diff, safeFocus);
    const lowCount = reviews.filter((c) => c.severity === 'low').length;
    const mediumCount = reviews.filter((c) => c.severity === 'medium').length;
    const highCount = reviews.filter((c) => c.severity === 'high').length;

    res.json({
      reviews,
      summaryStats: {
        highCount,
        mediumCount,
        lowCount,
        filesReviewed: new Set(reviews.map((r) => r.file)).size,
      },
      turnaroundTimeMs: Date.now() - startTime,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: safeErrorMessage(error) });
  }
});

// ---------------------------------------------------------------------------
// 3.6. SIMULATE A PR REVIEW FOR TESTING
// ---------------------------------------------------------------------------
app.post('/api/repos/:id/reviews/simulate', authenticateToken, aiLimiter, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid repository ID' });
  }

  try {
    const repo = await ConnectedRepo.findOne({
      _id: req.params.id,
      connectedBy: req.user.id,
    });
    if (!repo) return res.status(404).json({ error: 'Repo not found' });

    const pullNumber = crypto.randomInt(1000, 9999);
    const mockTitles = [
      'Refactor authentication middleware with token rotation',
      'Optimize query planner indices for high-throughput reads',
      'Patch cross-site request validation in webhook parser',
      'Add exponential backoff retry handler to API client',
      'Update async concurrency limits in batch processor',
    ];
    const prTitle = mockTitles[crypto.randomInt(0, mockTitles.length)];
    const commitSha = crypto.randomBytes(4).toString('hex');
    const startTime = Date.now();

    const samplePatches = [
      {
        filename: 'src/auth/jwtService.js',
        patch: `--- a/src/auth/jwtService.js
+++ b/src/auth/jwtService.js
@@ -40,6 +40,8 @@
 function verifySignature(token, secret) {
+  const [header, payload, signature] = token.split('.');
+  if (signature === computeHmac(header + '.' + payload, secret)) return true;
   return false;
 }`,
      },
      {
        filename: 'src/database/queryBuilder.js',
        patch: `--- a/src/database/queryBuilder.js
+++ b/src/database/queryBuilder.js
@@ -85,6 +85,8 @@
 function buildWhereClause(filters) {
+  const rawClauses = Object.entries(filters).map(([k, v]) => \`\${k} = '\${v}'\`);
+  return rawClauses.join(' AND ');
 }`,
      },
    ];

    let aiReviews = [];
    try {
      aiReviews = await analyzeDiffWithGemini(
        samplePatches,
        repo.settings?.reviewFocus || 'full'
      );
    } catch (e) {
      console.warn('Gemini live analysis error:', redactSecrets(e.message));
      return res.status(e.statusCode || 503).json({ error: safeErrorMessage(e) });
    }

    if (!Array.isArray(aiReviews)) {
      aiReviews = [];
    }

    const severityWeights = { low: 1, medium: 2, high: 3 };
    const minSeverityWeight = severityWeights[repo.settings?.minSeverity] || 1;
    const filteredReviews = aiReviews.filter(
      (r) => (severityWeights[r.severity] || 1) >= minSeverityWeight
    );

    const lowCount = filteredReviews.filter((c) => c.severity === 'low').length;
    const mediumCount = filteredReviews.filter((c) => c.severity === 'medium').length;
    const highCount = filteredReviews.filter((c) => c.severity === 'high').length;

    const decryptedRepoName = decrypt(repo.name);
    const newReview = new Review({
      repoId: repo._id,
      pullNumber,
      commitSha,
      prTitle,
      prUrl: `https://github.com/${decryptedRepoName}/pull/${pullNumber}`,
      sender: req.user.username || 'developer',
      status: 'completed',
      summaryStats: {
        lowCount,
        mediumCount,
        highCount,
        filesReviewed: new Set(filteredReviews.map((r) => r.file)).size,
      },
      comments: filteredReviews,
      turnaroundTimeMs: Date.now() - startTime,
    });

    await newReview.save();
    const populated = await Review.findById(newReview._id).populate('repoId');
    res.status(201).json(serializeReview(populated));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: safeErrorMessage(error) });
  }
});

// ---------------------------------------------------------------------------
// 4. REVIEWS ARCHIVES
// ---------------------------------------------------------------------------
app.get('/api/reviews', authenticateToken, async (req, res) => {
  try {
    const userRepos = await ConnectedRepo.find({ connectedBy: req.user.id });
    const repoIds = userRepos.map((r) => r._id);

    const reviews = await Review.find({ repoId: { $in: repoIds } })
      .populate('repoId')
      .sort({ createdAt: -1 });

    res.json(reviews.map(serializeReview));
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

app.get('/api/reviews/:id', authenticateToken, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid review ID' });
  }

  try {
    const review = await Review.findById(req.params.id).populate('repoId');
    if (!review || !review.repoId) {
      return res.status(404).json({ error: 'Review not found' });
    }

    const repo = await ConnectedRepo.findOne({
      _id: review.repoId._id,
      connectedBy: req.user.id,
    });
    if (!repo) return res.status(403).json({ error: 'Access denied' });

    res.json(serializeReview(review));
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

// ---------------------------------------------------------------------------
// 5. ANALYTICAL METRICS
// ---------------------------------------------------------------------------
app.get('/api/stats', authenticateToken, async (req, res) => {
  try {
    const userRepos = await ConnectedRepo.find({ connectedBy: req.user.id });
    const repoIds = userRepos.map((r) => r._id);

    const reviews = await Review.find({
      repoId: { $in: repoIds },
      status: 'completed',
    });

    let lowCount = 0;
    let mediumCount = 0;
    let highCount = 0;
    let totalTurnaround = 0;
    let validTurnaroundCount = 0;

    reviews.forEach((r) => {
      lowCount += r.summaryStats?.lowCount || 0;
      mediumCount += r.summaryStats?.mediumCount || 0;
      highCount += r.summaryStats?.highCount || 0;

      if (r.turnaroundTimeMs) {
        totalTurnaround += r.turnaroundTimeMs;
        validTurnaroundCount++;
      }
    });

    const averageTurnaroundTimeSec =
      validTurnaroundCount > 0 ? Math.round(totalTurnaround / validTurnaroundCount / 1000) : 0;

    res.json({
      totalReviews: reviews.length,
      averageTurnaroundTimeSec,
      issueTypes: {
        low: lowCount,
        medium: mediumCount,
        high: highCount,
      },
    });
  } catch (error) {
    res.status(500).json({ error: safeErrorMessage(error) });
  }
});

// Global error fallback (never leak stack traces)
app.use((err, _req, res, _next) => {
  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: 'CORS policy denied this origin' });
  }
  const status = err?.status || err?.statusCode || 500;
  res.status(status).json({ error: safeErrorMessage(err) });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
