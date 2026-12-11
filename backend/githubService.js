const { Octokit } = require('@octokit/rest');
const jwt = require('jsonwebtoken');

/**
 * Generates a JSON Web Token (JWT) to authenticate as the GitHub App.
 */
function generateAppJwt() {
  const appId = (process.env.GITHUB_APP_ID || '').trim();
  const rawKey = (process.env.GITHUB_PRIVATE_KEY || '').trim();
  if (!appId || !rawKey || rawKey.includes('YOUR_PRIVATE_KEY_HERE')) {
    throw new Error(
      'GitHub App credentials (GITHUB_APP_ID or GITHUB_PRIVATE_KEY) are not configured.'
    );
  }
  const privateKey = rawKey.replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');

  const payload = {
    iat: Math.floor(Date.now() / 1000) - 60,
    exp: Math.floor(Date.now() / 1000) + 10 * 60,
    iss: appId,
  };

  return jwt.sign(payload, privateKey, { algorithm: 'RS256' });
}

/**
 * Gets an Octokit client authenticated as a specific installation of the GitHub App.
 */
async function getInstallationOctokit(installationId) {
  if (!installationId) {
    throw new Error('Missing GitHub App installation ID');
  }
  const jwtToken = generateAppJwt();

  const appOctokit = new Octokit({
    auth: jwtToken,
  });

  const { data } = await appOctokit.apps.createInstallationAccessToken({
    installation_id: installationId,
  });

  return new Octokit({
    auth: data.token,
  });
}

/**
 * Fetches files changed and their diff patches for a pull request.
 */
async function fetchPullRequestDiff(octokit, owner, repo, pullNumber) {
  try {
    const repoNameOnly = repo.includes('/') ? repo.split('/').pop() : repo;
    const { data: files } = await octokit.pulls.listFiles({
      owner,
      repo: repoNameOnly,
      pull_number: pullNumber,
      per_page: 100,
    });

    return files
      .map((file) => ({
        filename: file.filename,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        patch: file.patch,
      }))
      .filter((f) => f.patch);
  } catch (error) {
    console.error(
      `Error fetching PR diff for ${owner}/${repo} #${pullNumber}: ${error.message}`
    );
    throw error;
  }
}

/**
 * Posts review comments back to a GitHub PR.
 * Falls back to a summary review body if inline hunk coordinates are rejected (422).
 */
async function postReviewComments(octokit, owner, repo, pullNumber, commitSha, comments) {
  const repoNameOnly = repo.includes('/') ? repo.split('/').pop() : repo;
  const validComments = (comments || []).filter((c) => c && c.file && Number(c.line) > 0);
  if (validComments.length === 0) return;

  const githubComments = validComments.map((c) => ({
    path: c.file,
    line: Number(c.line),
    side: 'RIGHT',
    body: `**[AI Review - ${String(c.severity || 'low').toUpperCase()} Severity]**\n\n${c.comment}`,
  }));

  try {
    await octokit.pulls.createReview({
      owner,
      repo: repoNameOnly,
      pull_number: pullNumber,
      commit_id: commitSha,
      event: 'COMMENT',
      comments: githubComments,
    });
  } catch (error) {
    if (error.status === 422) {
      const summaryBody = validComments
        .map(
          (c) =>
            `- **\`${c.file}\` (Line ${c.line}) [${String(c.severity || 'low').toUpperCase()}]**: ${c.comment}`
        )
        .join('\n\n');

      await octokit.pulls.createReview({
        owner,
        repo: repoNameOnly,
        pull_number: pullNumber,
        commit_id: commitSha,
        event: 'COMMENT',
        body: `### PR Pilot AI Review Summary\n\n${summaryBody}`,
      });
      return;
    }

    console.error(
      `Error posting review comments to ${owner}/${repoNameOnly} #${pullNumber}: ${error.message}`
    );
    throw error;
  }
}

module.exports = {
  getInstallationOctokit,
  fetchPullRequestDiff,
  postReviewComments,
};
