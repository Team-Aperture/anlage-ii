// Cloudflare Workers entry. pool.json is generated on the owner's machine
// (npm run pool) and bundled at deploy time — it is git-ignored and must
// never be committed: it holds the solutions.
import POOL from '../pool.json';
import { handle } from './core.js';

export default {
  fetch(request, env) { return handle(request, env, POOL); },
};
