const { GoogleGenAI } = require('@google/genai');
const { redactSecrets } = require('./cryptoService');

const DEFAULT_MODEL_CHAIN = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
];

const REVIEW_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reviews: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: 'integer' },
          severity: { type: 'string', enum: ['low', 'medium', 'high'] },
          comment: { type: 'string' },
        },
        required: ['file', 'line', 'severity', 'comment'],
        additionalProperties: false,
      },
    },
  },
  required: ['reviews'],
  additionalProperties: false,
};

const VALID_SEVERITIES = new Set(['low', 'medium', 'high']);

function getClient() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error('GEMINI_API_KEY is missing or unconfigured in backend/.env');
    err.statusCode = 401;
    throw err;
  }
  return new GoogleGenAI({ apiKey });
}

function getCandidateModels() {
  return [
    ...new Set([process.env.GEMINI_MODEL?.trim(), ...DEFAULT_MODEL_CHAIN].filter(Boolean)),
  ];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorDetails(error) {
  const rawMessage = error?.message || String(error || 'Unknown Gemini API error');
  let statusCode = Number(error?.status || error?.statusCode || 0);
  let cleanMessage = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart));
      const apiErr = parsed?.error || parsed;
      if (apiErr?.code && !statusCode) {
        statusCode = Number(apiErr.code);
      }
      if (apiErr?.message) {
        cleanMessage = apiErr.message;
      }
    } catch {
      // Keep rawMessage if it isn't valid JSON
    }
  }

  if (!statusCode) {
    const codeMatch = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (codeMatch) statusCode = Number(codeMatch[1]);
  }

  return { statusCode, cleanMessage: redactSecrets(cleanMessage) };
}

function isAuthError(statusCode, message) {
  if (statusCode === 401 || statusCode === 403) return true;
  return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(message);
}

function isTransientError(statusCode, message) {
  if ([429, 500, 502, 503, 504].includes(statusCode)) return true;
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|rate limit|ETIMEDOUT|ECONNRESET|fetch failed/i.test(
    message
  );
}

function parseReviewsPayload(rawText) {
  let text = (rawText || '').trim();
  if (!text) {
    throw new Error('Gemini returned an empty response body');
  }
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }

  const parsed = JSON.parse(text);
  const items = Array.isArray(parsed?.reviews) ? parsed.reviews : [];

  return items
    .filter((item) => item && typeof item === 'object' && item.comment)
    .map((item) => {
      const sev = String(item.severity || 'low').toLowerCase();
      const lineNum = Number.parseInt(item.line, 10);
      return {
        file: String(item.file || 'unknown_file'),
        line: Number.isFinite(lineNum) && lineNum > 0 ? lineNum : 1,
        severity: VALID_SEVERITIES.has(sev) ? sev : 'low',
        comment: redactSecrets(String(item.comment)),
      };
    });
}

async function callModelWithRetry(client, model, prompt) {
  const maxAttempts = 2;
  let includeJsonSchema = true;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const config = {
        responseMimeType: 'application/json',
        httpOptions: {
          timeout: 25000,
          retryOptions: { attempts: 1 },
        },
      };

      if (includeJsonSchema) {
        config.responseJsonSchema = REVIEW_RESPONSE_SCHEMA;
      }

      const response = await client.models.generateContent({
        model,
        contents: prompt,
        config,
      });

      return parseReviewsPayload(response.text);
    } catch (error) {
      const { statusCode, cleanMessage } = extractErrorDetails(error);

      if (isAuthError(statusCode, cleanMessage)) {
        const authErr = new Error(
          `Gemini authentication failed: ${cleanMessage}. Verify GEMINI_API_KEY in backend/.env.`
        );
        authErr.statusCode = statusCode || 401;
        authErr.fatal = true;
        throw authErr;
      }

      if (
        includeJsonSchema &&
        statusCode === 400 &&
        /responseJsonSchema|schema/i.test(cleanMessage)
      ) {
        includeJsonSchema = false;
        continue;
      }

      const shouldRetry = attempt < maxAttempts && isTransientError(statusCode, cleanMessage);
      if (shouldRetry) {
        const delayMs = 800 + Math.floor(Math.random() * 350);
        await sleep(delayMs);
        continue;
      }

      const modelErr = new Error(cleanMessage);
      modelErr.statusCode = statusCode || 500;
      throw modelErr;
    }
  }
}

/**
 * Reviews a set of file patches using Gemini API with secret redaction,
 * retry backoff, and multi-model failover.
 */
async function analyzeDiffWithGemini(filePatches, focusArea = 'full') {
  if (!Array.isArray(filePatches) || filePatches.length === 0) {
    return [];
  }

  const client = getClient();

  // Redact live credentials/keys/URIs before sending patches outside the server
  const sanitizedPatches = filePatches.map((fp) => ({
    filename: redactSecrets(String(fp.filename || 'unknown_file')),
    ...(fp.status ? { status: fp.status } : {}),
    patch: redactSecrets(String(fp.patch || '')),
  }));

  const prompt = `
You are a highly experienced software engineer and code reviewer.
Review the following Git patch changes for a pull request.
Focus area: ${focusArea}

For each patch, search for potential bugs, security vulnerabilities (like injection, XSS, bad auth, hardcoded credentials, etc.), performance issues, or readability/style violations.
Note: Any placeholder matching [REDACTED_...] (such as [REDACTED_HARDCODED_SECRET], [REDACTED_GOOGLE_API_KEY], or [REDACTED_PASSWORD]) represents a real credential redacted prior to inspection — you MUST still flag it as a HIGH severity security vulnerability and recommend moving it to environment variables or a secret manager.

You must output a JSON object strictly matching this schema:
{
  "reviews": [
    {
      "file": "string (the file path exactly)",
      "line": "number (the exact line number in the new file where the issue occurs)",
      "severity": "string ('low' | 'medium' | 'high')",
      "comment": "string (clear, professional, actionable explanation of the issue and suggested fix)"
    }
  ]
}

Only comment on lines that exist in the patch additions (prefixed with '+'). Do not review lines that are deleted or unchanged.
If you find no issues, return an empty array under "reviews".

Patch data:
${JSON.stringify(sanitizedPatches, null, 2)}
`;

  const candidateModels = getCandidateModels();
  let lastError = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      return await callModelWithRetry(client, model, prompt);
    } catch (error) {
      lastError = error;
      if (error.fatal) {
        throw error;
      }
      const hasNext = i < candidateModels.length - 1;
      if (hasNext) {
        console.warn(
          `[Gemini] ${model} unavailable (${error.statusCode || 'ERR'}): ${error.message}. Failing over to ${candidateModels[i + 1]}...`
        );
      }
    }
  }

  const finalStatus = lastError?.statusCode || 503;
  const finalMsg =
    finalStatus === 503
      ? 'All Gemini review models are temporarily experiencing high demand (503). Please retry in a few seconds.'
      : `Gemini code review failed across all candidate models (${finalStatus}): ${lastError?.message || 'Unknown error'}`;

  console.error(`[Gemini] ${finalMsg}`);
  const finalErr = new Error(finalMsg);
  finalErr.statusCode = finalStatus;
  throw finalErr;
}

/**
 * Analyzes a raw patch string or text diff directly for playground / testing.
 */
async function analyzeRawDiff(rawDiff, focusArea = 'full') {
  const fileMatch = rawDiff.match(/^\+\+\+\s+(?:b\/)?(.+)$/m);
  const filename = fileMatch?.[1]?.trim() || 'sample_patch.js';

  const patches = [
    {
      filename,
      patch: rawDiff,
    },
  ];
  return analyzeDiffWithGemini(patches, focusArea);
}

module.exports = {
  analyzeDiffWithGemini,
  analyzeRawDiff,
};
