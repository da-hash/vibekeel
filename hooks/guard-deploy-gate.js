#!/usr/bin/env node
'use strict';
// PreToolUse: nothing reaches production without evidence.
// When Claude runs a production deploy command (vercel --prod, fly deploy, firebase deploy, terraform apply,
// supabase db push, ...), it asks first unless the "launch" gate passed for this exact commit with no
// uncommitted changes. Record the gate with /vibekeel:launch-check (scripts/gate.js run launch ...).
// Set "deployGate": false in .claude/vibekeel.json to turn this off, or "deployGateName" to use another gate.

const { run, segments, shellSegments, shellCommand } = require('./lib/common');
const { checkLaunch } = require('./lib/gates');

const DEPLOY = [
  /\bvercel\b.*(--prod\b|\bdeploy\b.*--prod)/,
  /\bnetlify\s+deploy\b.*--prod/,
  /\bfly(ctl)?\s+deploy\b/,
  /\brailway\s+(up|deploy)\b/,
  /\brender\s+deploys?\s+create\b/,
  /\bfirebase\s+deploy\b/,
  /\b(npx\s+)?wrangler\s+(deploy|publish|pages\s+deploy)\b/,
  /\bsupabase\s+(db\s+push|functions\s+deploy)\b/,
  /\bgcloud\s+(run|app|functions)\s+deploy\b/,
  /\beb\s+deploy\b/,
  /\baws\s+(deploy|ecs\s+update-service|lambda\s+update-function-code|amplify\s+start-deployment|s3\s+sync\b.*\s--delete)/,
  /\bterraform\s+apply\b/,
  /\bpulumi\s+up\b/,
  /\bkubectl\s+(apply|rollout\s+restart|set\s+image)\b/,
  /\bhelm\s+(upgrade|install)\b/,
  /\bgit\s+push\s+(heroku|dokku|production|prod)\b/,
  /\bheroku\s+(container:release|releases:rollback)\b/,
  /\bdocker\s+push\b.*:(prod|production|latest)\b/,
  /\bprisma\s+migrate\s+deploy\b/,
  /\bnpm\s+publish\b/,
  /\b(?:rails|rake)\s+db:(?:migrate|schema:load|structure:load)\b/,
  /\balembic\s+upgrade\b/,
];
const PROGRAMS = new Set(['vercel', 'netlify', 'fly', 'flyctl', 'railway', 'render', 'firebase', 'wrangler', 'supabase', 'gcloud', 'eb', 'aws', 'terraform', 'pulumi', 'kubectl', 'helm', 'git', 'heroku', 'docker', 'prisma', 'npm', 'rails', 'rake', 'alembic', 'npx', 'pnpm', 'yarn', 'bunx', 'bundle']);
const matchesDeploy = (s) => PROGRAMS.has(s.prog) && DEPLOY.some((re) => re.test(s.words.join(' ')));

function isDeploy(cmd) {
  return segments(cmd).some(matchesDeploy);
}

// Clearance needs both the machine gate and a recorded "go" decision for the current clean commit.
// "deployRequireDecision": false in the config accepts the machine gate alone.
function evaluate(input, { dir, config, check }) {
  if (config.deployGate === false) return null;
  const cmd = shellCommand(input);
  if (!cmd) return null;
  const name = config.deployGateName || 'launch';
  for (const seg of shellSegments(input, dir)) {
    if (seg.inner || !matchesDeploy(seg)) continue;
    if (!seg.cwd) return { decision: 'ask', reason: 'The deploy working directory cannot be resolved. Confirm the target repository and its launch evidence first.' };
    const r = check ? check(seg.cwd, name) : checkLaunch(seg.cwd, name, { requireDecision: config.deployRequireDecision !== false });
    if (r.ok) continue;
    return {
      decision: 'ask',
      reason: `This looks like a production deploy, but ${r.reason}. Run /vibekeel:launch-check first: it records the checks (scripts/gate.js run ${name} ...) and the go/no-go decision (scripts/gate.js decide ${name} --go) for this exact commit. Or allow if the person accepts the risk.`,
    };
  }
  return null;
}

module.exports = { evaluate, isDeploy };
if (require.main === module) run('guard-deploy-gate', evaluate);
