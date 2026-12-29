'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { evaluatePr, isExempt, MARKER } = require('./star-gate.js');

function mockGithub({ starred, comments = [] }) {
  const calls = { created: [], updated: [] };
  const github = {
    calls,
    async request() {
      if (starred) return { status: 204 };
      const err = new Error('Not Found'); err.status = 404; throw err;
    },
    async paginate(fn, params) { return fn(params); },
    rest: {
      issues: {
        async listComments() { return comments; },
        async createComment(args) { calls.created.push(args); },
        async updateComment(args) { calls.updated.push(args); },
      },
    },
  };
  return github;
}

const pr = (login, type = 'User') => ({ number: 1, user: { login, type } });

test('owner and bots are exempt', () => {
  assert.equal(isExempt({ login: 'Zul-Qarnain', type: 'User' }, 'Zul-Qarnain'), true);
  assert.equal(isExempt({ login: 'dependabot[bot]', type: 'Bot' }, 'Zul-Qarnain'), true);
  assert.equal(isExempt({ login: 'someone', type: 'User' }, 'Zul-Qarnain'), false);
});

test('non-stargazer fails and gets one comment', async () => {
  const gh = mockGithub({ starred: false });
  const r = await evaluatePr(gh, 'Zul-Qarnain', 'blood-instructor', pr('alice'));
  assert.deepEqual(r, { exempt: false, starred: false, ok: false });
  assert.equal(gh.calls.created.length, 1);
  assert.ok(gh.calls.created[0].body.includes(MARKER));
  assert.ok(gh.calls.created[0].body.includes('star the repository'));
});

test('existing gate comment is updated, not duplicated', async () => {
  const gh = mockGithub({
    starred: false,
    comments: [{ id: 9, user: { type: 'Bot' }, body: `${MARKER}\nold text` }],
  });
  await evaluatePr(gh, 'Zul-Qarnain', 'blood-instructor', pr('alice'));
  assert.equal(gh.calls.created.length, 0);
  assert.equal(gh.calls.updated.length, 1);
  assert.equal(gh.calls.updated[0].comment_id, 9);
});

test('stargazer passes with no new comment', async () => {
  const gh = mockGithub({ starred: true });
  const r = await evaluatePr(gh, 'Zul-Qarnain', 'blood-instructor', pr('bob'));
  assert.equal(r.ok, true);
  assert.equal(gh.calls.created.length, 0);
});

test('stargazer with old gate comment gets it flipped to green', async () => {
  const gh = mockGithub({
    starred: true,
    comments: [{ id: 7, user: { type: 'Bot' }, body: `${MARKER}\nplease star` }],
  });
  const r = await evaluatePr(gh, 'Zul-Qarnain', 'blood-instructor', pr('bob'));
  assert.equal(r.ok, true);
  assert.equal(gh.calls.updated.length, 1);
  assert.ok(gh.calls.updated[0].body.includes('now green'));
});

test('exempt author passes without star lookup comment', async () => {
  const gh = mockGithub({ starred: false });
  const r = await evaluatePr(gh, 'Zul-Qarnain', 'blood-instructor', pr('Zul-Qarnain'));
  assert.equal(r.ok, true);
  assert.equal(gh.calls.created.length, 0);
});
