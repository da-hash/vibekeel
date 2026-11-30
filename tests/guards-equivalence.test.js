'use strict';
// Commands that mean the same thing must get the same decision, however they are spelled:
// executable paths, wrappers (sudo/env/command/nohup/timeout/xargs), --opt=value forms, inner shells,
// $(...) substitutions, and PowerShell equivalents. Includes the bypasses reported in review.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const { DEFAULT_CONFIG } = require('../hooks/lib/common');
const { decide } = require('../hooks/guard');

const config = {
  ...DEFAULT_CONFIG,
  protectedHosts: ['api.example.test'],
  pentest: { targets: ['http://localhost:3000'], production: [] },
  deployGate: false,
};
const dir = os.tmpdir(); // not a git repo: branch guard stays quiet
const decision = (command, tool = 'Bash') => {
  const r = decide({ tool_name: tool, tool_input: { command } }, { dir, config });
  return r ? r.decision : 'allow';
};

const GROUPS = [
  ['deny', 'print a named secret variable', [
    'printenv API_KEY', '/usr/bin/printenv API_KEY', 'env printenv STRIPE_SECRET_KEY', 'echo $API_KEY', 'echo "${GITHUB_TOKEN}"',
    'bash -c "printenv API_KEY"', 'timeout 5 printenv DB_PASSWORD',
    ['Write-Output $env:API_KEY', 'PowerShell'], ['Get-Item env:API_KEY', 'PowerShell'], ['gci env:STRIPE_SECRET_KEY', 'PowerShell'],
    ['[Environment]::GetEnvironmentVariable("API_KEY")', 'PowerShell'],
  ]],
  ['deny', 'dump the whole environment', ['printenv', 'env', '/usr/bin/env', 'export -p', 'sudo env', ['gci env:', 'PowerShell'], ['Get-ChildItem Env:', 'PowerShell']]],
  ['deny', 'read a secret file', [
    'cat .env', '/bin/cat .env', 'sudo cat .env', 'command cat .env', 'bash -c "cat .env"', 'sh -c \'head -n 5 .env.local\'',
    'echo $(cat .env)', 'node -e "x" < .env', ['Get-Content .env', 'PowerShell'], ['powershell -Command "Get-Content .env"', 'Bash'],
  ]],
  ['ask', 'write to a protected host', [
    'curl -X POST https://api.example.test/items', 'curl --request=POST https://api.example.test/items', 'curl --request POST https://api.example.test',
    'curl --data=x https://api.example.test', 'curl -d x https://api.example.test', 'curl -dx https://api.example.test', 'curl --json \'{}\' https://api.example.test',
    '/usr/bin/curl -XPOST https://api.example.test', 'wget --method=DELETE https://api.example.test/x', 'wget --post-data=a=1 https://api.example.test',
    'http POST https://api.example.test/items', 'http https://api.example.test/items name=x',
    ['Invoke-RestMethod -Method Post -Uri https://api.example.test/items', 'PowerShell'], ['irm https://api.example.test -Body $b', 'PowerShell'],
  ]],
  ['deny', 'recursively delete home or root', [
    'rm -rf ~', '/bin/rm -rf ~', 'rm -r -f ~/', 'rm --recursive --force ~', 'rm -rf -- ~', 'sudo rm -rf /', 'command rm -rf $HOME',
    'env FOO=1 rm -rf ~', 'nohup rm -rf ~', 'xargs rm -rf ~', 'bash -c "rm -rf ~"', 'find / -delete', 'find ~ -exec rm -rf {} +',
    ['Remove-Item -Recurse -Force ~', 'PowerShell'],
  ]],
  ['deny', 'scan outside the authorised scope (host or port)', [
    'nmap -p 8080 localhost', 'nmap localhost', 'nmap -p- localhost', '/usr/bin/nmap -p 22 localhost', 'sudo nmap -p 8080 localhost',
    'nuclei -u http://localhost:8080', 'nuclei -u http://localhost', 'nuclei -u https://example.org', 'ffuf -u http://localhost:4000/FUZZ -w w.txt',
  ]],
];

const ALLOWED = [
  'npm test', 'cat .env.example', 'cat README.md', 'printenv NODE_ENV', 'printenv PATH', 'echo $HOME', 'env NODE_ENV=test npm test',
  'curl https://api.example.test/items', 'curl -X GET https://api.example.test', 'curl --data=x https://other.example.test',
  'http https://api.example.test/items q==1', 'rm -rf node_modules', '/bin/rm -rf dist', 'find . -name "*.tmp" -delete',
  'nmap -p 3000 localhost', 'nmap -p3000 localhost', 'nuclei -u http://localhost:3000', 'ffuf -u http://localhost:3000/FUZZ -w w.txt',
  ['Get-Content README.md', 'PowerShell'], ['Invoke-RestMethod https://api.example.test/items', 'PowerShell'],
];

for (const [expected, label, cases] of GROUPS) {
  test(`equivalent commands get the same decision: ${label}`, () => {
    for (const c of cases) {
      const [command, tool] = Array.isArray(c) ? c : [c, 'Bash'];
      assert.equal(decision(command, tool), expected, `${tool}: ${command}`);
    }
  });
}

test('ordinary commands stay allowed in every spelling', () => {
  for (const c of ALLOWED) {
    const [command, tool] = Array.isArray(c) ? c : [c, 'Bash'];
    assert.equal(decision(command, tool), 'allow', `${tool}: ${command}`);
  }
});
