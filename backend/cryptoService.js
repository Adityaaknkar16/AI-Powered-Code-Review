const crypto = require('crypto');

const CIPHER_PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

let cachedKeys = null;
let warnedFallbackKey = false;

/**
 * Derives separate 256-bit keys for AES-256-GCM encryption and HMAC-SHA256 blind indexing.
 * Uses ENCRYPTION_KEY from env (64-char hex, base64 32 bytes, or passphrase),
 * with strict enforcement in production.
 */
function getKeys() {
  if (cachedKeys) return cachedKeys;

  const rawEnvKey = (process.env.ENCRYPTION_KEY || '').trim();
  const isProd = process.env.NODE_ENV === 'production';

  let masterSecretBuffer;

  if (rawEnvKey && rawEnvKey !== 'your_64_char_hex_encryption_key_here') {
    if (/^[0-9a-fA-F]{64}$/.test(rawEnvKey)) {
      masterSecretBuffer = Buffer.from(rawEnvKey, 'hex');
    } else {
      const b64 = Buffer.from(rawEnvKey, 'base64');
      if (b64.length === 32) {
        masterSecretBuffer = b64;
      } else {
        masterSecretBuffer = crypto.scryptSync(rawEnvKey, 'pr-pilot-master-kdf-v1', 32);
      }
    }
  } else {
    if (isProd) {
      throw new Error(
        'FATAL: ENCRYPTION_KEY must be set to a 32-byte (64 hex char) secret in production.'
      );
    }
    const jwtFallback = (process.env.JWT_SECRET || '').trim();
    if (!jwtFallback || jwtFallback === 'your_secure_jwt_random_secret_here') {
      throw new Error(
        'FATAL: Set ENCRYPTION_KEY (64 hex chars) in backend/.env to encrypt stored data.'
      );
    }
    if (!warnedFallbackKey) {
      console.warn(
        '[Security] ENCRYPTION_KEY not set; deriving development key from JWT_SECRET. Set a dedicated ENCRYPTION_KEY in backend/.env.'
      );
      warnedFallbackKey = true;
    }
    masterSecretBuffer = crypto.scryptSync(jwtFallback, 'pr-pilot-dev-fallback-salt-v1', 32);
  }

  // Domain-separate encryption key and blind-index HMAC key via HKDF-SHA256
  const encKey = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      masterSecretBuffer,
      Buffer.from('pr-pilot-aes-salt-v1'),
      Buffer.from('aes-256-gcm-field-encryption'),
      32
    )
  );
  const indexKey = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      masterSecretBuffer,
      Buffer.from('pr-pilot-hmac-salt-v1'),
      Buffer.from('hmac-sha256-blind-index'),
      32
    )
  );

  cachedKeys = { encKey, indexKey };
  return cachedKeys;
}

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(CIPHER_PREFIX);
}

/**
 * Encrypts a plaintext string using AES-256-GCM with a random 96-bit IV per call.
 * Idempotent: returns null/undefined/empty/already-encrypted values unchanged.
 */
function encrypt(value) {
  if (value === null || value === undefined || value === '') return value;
  const str = String(value);
  if (isEncrypted(str)) return str;

  const { encKey } = getKeys();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, encKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${CIPHER_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM ciphertext envelope.
 * If value is legacy unencrypted plaintext (no enc:v1: prefix), returns it as-is.
 */
function decrypt(value) {
  if (value === null || value === undefined || value === '') return value;
  if (typeof value !== 'string' || !isEncrypted(value)) return value;

  const payload = value.slice(CIPHER_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted encrypted payload format');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid encrypted payload metadata length');
  }

  const { encKey } = getKeys();
  const decipher = crypto.createDecipheriv(ALGORITHM, encKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Computes a deterministic HMAC-SHA256 blind index for encrypted equality queries.
 */
function blindIndex(value) {
  if (value === null || value === undefined || value === '') return null;
  const { indexKey } = getKeys();
  return crypto.createHmac('sha256', indexKey).update(String(value), 'utf8').digest('hex');
}

/**
 * Hashes a user password with a unique 16-byte random salt using scrypt.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored salt:hash using constant-time comparison.
 */
function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;

  const storedBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (storedBuf.length !== derivedBuf.length) return false;

  return crypto.timingSafeEqual(storedBuf, derivedBuf);
}

/**
 * Redacts sensitive credentials, tokens, private keys, and DB URIs from code diffs/text
 * before transmitting to external AI models or writing logs.
 */
function redactSecrets(text) {
  if (!text || typeof text !== 'string') return text;

  let sanitized = text;

  // PEM private keys
  sanitized = sanitized.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    '-----BEGIN PRIVATE KEY-----\n[REDACTED_PRIVATE_KEY]\n-----END PRIVATE KEY-----'
  );

  // Database connection strings with embedded credentials
  sanitized = sanitized.replace(
    /((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqp):\/\/)([^\s:@/]+):([^\s@/]+)@/gi,
    '$1[REDACTED_USER]:[REDACTED_PASSWORD]@'
  );

  // GitHub tokens
  sanitized = sanitized.replace(
    /\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]{12,}\b/g,
    '$1[REDACTED_GITHUB_TOKEN]'
  );

  // Google / Gemini API keys
  sanitized = sanitized.replace(
    /\b(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,})\b/g,
    '[REDACTED_GOOGLE_API_KEY]'
  );

  // AWS Access Key IDs
  sanitized = sanitized.replace(/\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g, '[REDACTED_AWS_KEY]');

  // OpenAI / Stripe / Slack / Generic Bearer JWTs
  sanitized = sanitized.replace(
    /\b(sk-[A-Za-z0-9_-]{20,}|[sr]k_(?:live|test)_[0-9A-Za-z]{16,}|xox[abpr]-[0-9A-Za-z-]{10,})\b/g,
    '[REDACTED_API_KEY]'
  );
  sanitized = sanitized.replace(
    /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    '[REDACTED_JWT_TOKEN]'
  );

  // Hardcoded secret/password/token literals in assignments
  sanitized = sanitized.replace(
    /((?:password|passwd|pwd|secret|api_?key|access_?token|auth_?token|private_?key|jwt_?secret)\s*[:=]\s*)(['"`])(?!\[REDACTED_)[^'"`\n]{6,}\2/gi,
    '$1$2[REDACTED_HARDCODED_SECRET]$2'
  );

  return sanitized;
}

module.exports = {
  encrypt,
  decrypt,
  isEncrypted,
  blindIndex,
  hashPassword,
  verifyPassword,
  redactSecrets,
};
