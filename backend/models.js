const mongoose = require('mongoose');
const { encrypt, decrypt, blindIndex, isEncrypted } = require('./cryptoService');

function encryptedStringField(options = {}) {
  return {
    type: String,
    set: (val) => encrypt(val),
    get: (val) => decrypt(val),
    ...options,
  };
}

// Users Schema (all PII & OAuth tokens encrypted at rest with AES-256-GCM)
const UserSchema = new mongoose.Schema(
  {
    githubId: encryptedStringField({ required: true }),
    githubIdHash: { type: String, unique: true, sparse: true, index: true },
    username: encryptedStringField({ required: true }),
    usernameHash: { type: String, index: true },
    email: encryptedStringField(),
    avatarUrl: encryptedStringField(),
    accessToken: encryptedStringField({ required: true }), // GitHub OAuth Token (never serialized)
    authProvider: { type: String, enum: ['github', 'local'], default: 'local' },
    passwordHash: { type: String }, // Salted scrypt hash for local workspace accounts
    createdAt: { type: Date, default: Date.now },
  },
  {
    toJSON: {
      getters: true,
      transform: (_doc, ret) => {
        delete ret.accessToken;
        delete ret.passwordHash;
        delete ret.githubIdHash;
        delete ret.usernameHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: { getters: true },
  }
);

UserSchema.pre('validate', function (next) {
  const rawGithubId = this.get('githubId', null, { getters: true });
  const rawUsername = this.get('username', null, { getters: true });
  if (rawGithubId) {
    this.githubIdHash = blindIndex(String(rawGithubId));
  }
  if (rawUsername) {
    this.usernameHash = blindIndex(String(rawUsername).toLowerCase());
  }
  next();
});

// Connected Repositories Schema (repo names & owners encrypted at rest)
const ConnectedRepoSchema = new mongoose.Schema(
  {
    githubRepoId: { type: Number, required: true, index: true },
    name: encryptedStringField({ required: true }), // e.g., "owner/repo"
    nameHash: { type: String, index: true },
    owner: encryptedStringField({ required: true }),
    ownerHash: { type: String, index: true },
    installationId: { type: Number, required: true },
    isActive: { type: Boolean, default: true },
    settings: {
      reviewFocus: {
        type: String,
        enum: ['full', 'security', 'performance', 'style'],
        default: 'full',
      },
      minSeverity: {
        type: String,
        enum: ['low', 'medium', 'high'],
        default: 'low',
      },
      autoApprove: { type: Boolean, default: false },
    },
    connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    createdAt: { type: Date, default: Date.now },
  },
  {
    toJSON: {
      getters: true,
      transform: (_doc, ret) => {
        delete ret.nameHash;
        delete ret.ownerHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: { getters: true },
  }
);

ConnectedRepoSchema.pre('validate', function (next) {
  const rawName = this.get('name', null, { getters: true });
  const rawOwner = this.get('owner', null, { getters: true });
  if (rawName) {
    this.nameHash = blindIndex(String(rawName).toLowerCase());
  }
  if (rawOwner) {
    this.ownerHash = blindIndex(String(rawOwner).toLowerCase());
  }
  next();
});

// Encrypted Comment Sub-Schema
const ReviewCommentSchema = new mongoose.Schema(
  {
    file: encryptedStringField({ required: true }),
    line: { type: Number, required: true },
    severity: { type: String, enum: ['low', 'medium', 'high'], required: true },
    comment: encryptedStringField({ required: true }),
    githubCommentId: { type: Number },
  },
  {
    _id: false,
    toJSON: { getters: true },
    toObject: { getters: true },
  }
);

// Reviews Schema (PR titles, URLs, commit SHAs, authors, errors, and AI comments encrypted at rest)
const ReviewSchema = new mongoose.Schema(
  {
    repoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ConnectedRepo',
      required: true,
      index: true,
    },
    pullNumber: { type: Number, required: true },
    commitSha: encryptedStringField({ required: true }),
    prTitle: encryptedStringField({ required: true }),
    prUrl: encryptedStringField({ required: true }),
    sender: encryptedStringField({ required: true }),
    status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
    errorDetails: encryptedStringField(),
    summaryStats: {
      lowCount: { type: Number, default: 0 },
      mediumCount: { type: Number, default: 0 },
      highCount: { type: Number, default: 0 },
      filesReviewed: { type: Number, default: 0 },
    },
    comments: [ReviewCommentSchema],
    turnaroundTimeMs: { type: Number },
    createdAt: { type: Date, default: Date.now },
  },
  {
    toJSON: {
      getters: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: { getters: true },
  }
);

const User = mongoose.model('User', UserSchema);
const ConnectedRepo = mongoose.model('ConnectedRepo', ConnectedRepoSchema);
const Review = mongoose.model('Review', ReviewSchema);

/**
 * Automatically encrypts any legacy plaintext documents already in MongoDB on startup
 * and removes legacy global unique index on githubRepoId so multi-user isolation works.
 */
async function migrateLegacyUnencryptedData() {
  try {
    try {
      await ConnectedRepo.collection.dropIndex('githubRepoId_1');
    } catch {
      // Index already removed or never existed
    }

    const users = await User.find({}).lean();
    for (const u of users) {
      const needsUpdate =
        !isEncrypted(u.githubId) ||
        !isEncrypted(u.username) ||
        !isEncrypted(u.accessToken) ||
        (u.email && !isEncrypted(u.email)) ||
        (u.avatarUrl && !isEncrypted(u.avatarUrl)) ||
        !u.githubIdHash ||
        !u.usernameHash;

      if (needsUpdate) {
        const plainGithubId = decrypt(u.githubId);
        const plainUsername = decrypt(u.username);
        const authProvider =
          u.authProvider ||
          (decrypt(u.accessToken) === 'dev_token_live' ? 'local' : 'github');

        await User.collection.updateOne(
          { _id: u._id },
          {
            $set: {
              githubId: encrypt(plainGithubId),
              githubIdHash: blindIndex(String(plainGithubId)),
              username: encrypt(plainUsername),
              usernameHash: blindIndex(String(plainUsername).toLowerCase()),
              email: u.email ? encrypt(decrypt(u.email)) : u.email,
              avatarUrl: u.avatarUrl ? encrypt(decrypt(u.avatarUrl)) : u.avatarUrl,
              accessToken: encrypt(decrypt(u.accessToken)),
              authProvider,
            },
          }
        );
      }
    }

    const repos = await ConnectedRepo.find({}).lean();
    for (const r of repos) {
      const needsUpdate =
        !isEncrypted(r.name) ||
        !isEncrypted(r.owner) ||
        !r.nameHash ||
        !r.ownerHash;

      if (needsUpdate) {
        const plainName = decrypt(r.name);
        const plainOwner = decrypt(r.owner);
        await ConnectedRepo.collection.updateOne(
          { _id: r._id },
          {
            $set: {
              name: encrypt(plainName),
              nameHash: blindIndex(String(plainName).toLowerCase()),
              owner: encrypt(plainOwner),
              ownerHash: blindIndex(String(plainOwner).toLowerCase()),
            },
          }
        );
      }
    }

    const reviews = await Review.find({}).lean();
    for (const rev of reviews) {
      const hasPlainComments =
        Array.isArray(rev.comments) &&
        rev.comments.some((c) => !isEncrypted(c.file) || !isEncrypted(c.comment));

      const needsUpdate =
        !isEncrypted(rev.commitSha) ||
        !isEncrypted(rev.prTitle) ||
        !isEncrypted(rev.prUrl) ||
        !isEncrypted(rev.sender) ||
        (rev.errorDetails && !isEncrypted(rev.errorDetails)) ||
        hasPlainComments;

      if (needsUpdate) {
        const encryptedComments = (rev.comments || []).map((c) => ({
          ...c,
          file: encrypt(decrypt(c.file)),
          comment: encrypt(decrypt(c.comment)),
        }));

        await Review.collection.updateOne(
          { _id: rev._id },
          {
            $set: {
              commitSha: encrypt(decrypt(rev.commitSha)),
              prTitle: encrypt(decrypt(rev.prTitle)),
              prUrl: encrypt(decrypt(rev.prUrl)),
              sender: encrypt(decrypt(rev.sender)),
              ...(rev.errorDetails
                ? { errorDetails: encrypt(decrypt(rev.errorDetails)) }
                : {}),
              comments: encryptedComments,
            },
          }
        );
      }
    }
  } catch (err) {
    console.warn('[Security] Legacy data encryption migration notice:', err.message);
  }
}

module.exports = {
  User,
  ConnectedRepo,
  Review,
  migrateLegacyUnencryptedData,
};
