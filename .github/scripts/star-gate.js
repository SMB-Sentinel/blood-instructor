'use strict';

// Star gate: contributors must star the repository before their PR can merge.
// Runs from the base branch under pull_request_target. It never checks out or
// executes PR code; it only reads PR metadata and the stargazer state.

const MARKER = '<!-- star-gate -->';
const EXEMPT_LOGINS = new Set(['dependabot[bot]', 'github-actions[bot]', 'renovate[bot]']);

function isExempt(author, repoOwner) {
  if (!author || !author.login) return true;
  if (author.login === repoOwner) return true;
  if (author.type === 'Bot') return true;
  if (author.login.endsWith('[bot]')) return true;
  return EXEMPT_LOGINS.has(author.login);
}

function failComment(author, owner, repo) {
  return [
    MARKER,
    `Hi @${author}, thanks for contributing to **${repo}**! ⭐`,
    '',
    `One small step before this PR can merge: please **star the repository** ` +
      `first — https://github.com/${owner}/${repo} — then re-run the ` +
      `\`star-gate\` check (or push a new commit). The gate also refreshes ` +
      `automatically on a schedule, so it will turn green on its own once ` +
      `you have starred.`,
    '',
    'Starring helps the project get discovered and is how we ask ' +
      'contributors to show support. See CONTRIBUTING.md for details.',
  ].join('\n');
}

function passComment(author) {
  return [
    MARKER,
    `Thanks for starring, @${author}! ⭐ The star gate is now green.`,
  ].join('\n');
}

async function hasStarred(github, username, owner, repo) {
  try {
    await github.request('GET /users/{username}/starred/{owner}/{repo}', {
      username, owner, repo,
    });
    return true; // 204 No Content
  } catch (err) {
    if (err && err.status === 404) return false;
    throw err;
  }
}

async function upsertComment(github, owner, repo, prNumber, body) {
  const comments = await github.paginate(
    github.rest.issues.listComments,
    { owner, repo, issue_number: prNumber, per_page: 100 },
  );
  const existing = comments.find(
    (c) => c.user && c.user.type === 'Bot' && c.body && c.body.includes(MARKER),
  );
  if (existing) {
    if (existing.body !== body) {
      await github.rest.issues.updateComment({
        owner, repo, comment_id: existing.id, body,
      });
    }
    return 'updated';
  }
  await github.rest.issues.createComment({
    owner, repo, issue_number: prNumber, body,
  });
  return 'created';
}

// Evaluate one PR. Returns { exempt, starred, ok }.
async function evaluatePr(github, owner, repo, pr, { comment = true } = {}) {
  const author = pr.user;
  if (isExempt(author, owner)) return { exempt: true, starred: true, ok: true };
  const starred = await hasStarred(github, author.login, owner, repo);
  if (comment) {
    if (!starred) {
      await upsertComment(github, owner, repo, pr.number,
        failComment(author.login, owner, repo));
    } else {
      // Only update an existing gate comment; don't add noise to clean PRs.
      const comments = await github.paginate(
        github.rest.issues.listComments,
        { owner, repo, issue_number: pr.number, per_page: 100 },
      );
      const existing = comments.find(
        (c) => c.user && c.user.type === 'Bot' && c.body && c.body.includes(MARKER),
      );
      if (existing && !existing.body.includes('now green')) {
        await github.rest.issues.updateComment({
          owner, repo, comment_id: existing.id, body: passComment(author.login),
        });
      }
    }
  }
  return { exempt: false, starred, ok: starred };
}

async function main({ github, context, core }) {
  const { owner, repo } = context.repo;

  if (context.eventName === 'schedule' || context.eventName === 'workflow_dispatch') {
    // Refresh the gate on every open PR: create a fresh check run on each
    // PR head SHA so contributors who starred after opening go green
    // without pushing a new commit.
    const prs = await github.paginate(github.rest.pulls.list, {
      owner, repo, state: 'open', per_page: 100,
    });
    for (const pr of prs) {
      const result = await evaluatePr(github, owner, repo, pr);
      await github.rest.checks.create({
        owner, repo,
        name: 'star-gate',
        head_sha: pr.head.sha,
        status: 'completed',
        conclusion: result.ok ? 'success' : 'failure',
        output: {
          title: result.ok ? 'Star gate passed' : 'Star required',
          summary: result.exempt
            ? 'Author is exempt (owner or bot).'
            : result.starred
              ? `@${pr.user.login} has starred ${owner}/${repo}.`
              : `@${pr.user.login} has not starred ${owner}/${repo} yet. ` +
                'Please star the repository, then this check will pass.',
        },
      });
      core.info(`PR #${pr.number} @${pr.user.login}: ok=${result.ok}`);
    }
    return;
  }

  const pr = context.payload.pull_request;
  const result = await evaluatePr(github, owner, repo, pr);
  if (result.ok) {
    core.info(result.exempt
      ? `Author @${pr.user.login} is exempt from the star gate.`
      : `@${pr.user.login} has starred ${owner}/${repo}. Star gate passed.`);
    return;
  }
  core.setFailed(
    `Star required: @${pr.user.login} has not starred ${owner}/${repo} yet. ` +
    `Please star https://github.com/${owner}/${repo} and re-run this check ` +
    '(or wait for the scheduled refresh). See CONTRIBUTING.md.',
  );
}

module.exports = { main, evaluatePr, hasStarred, isExempt, failComment, passComment, MARKER };
