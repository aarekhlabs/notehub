// Raises the version. The version is major.minor.build. The build number goes up by one every time, so every version,
// installer file name and Microsoft Store package (major.minor.build.0) is higher than the one before. With "minor" the
// minor number also goes up by one.
// The Version workflow (.github/workflows/version.yml) runs `node scripts/bump-version.js build` after every merge to
// main. The Release workflow runs `node scripts/bump-version.js minor --since <last release tag>` when it creates a
// release. --since skips the minor step when major or minor was changed by hand since then, so a pull request that sets
// 1.0 is released as 1.0.<build>, not 1.1.<build>.
// It writes version, buildNumber, build.buildVersion (the macOS bundle version) and package-lock.json's own version.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const file = path.join(root, 'package.json');
const args = process.argv.slice(2);
const part = args[0];
if (part !== 'minor' && part !== 'build') throw new Error('Usage: node scripts/bump-version.js minor|build [--since <commit>]');

const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
const split = (v) => String(v).split('.').map((n) => parseInt(n, 10));
let [major, minor] = split(pkg.version);
if (!Number.isInteger(major) || !Number.isInteger(minor)) throw new Error('package.json version must start with major.minor: ' + pkg.version);

let raiseMinor = part === 'minor';
const since = args.indexOf('--since');
if (raiseMinor && since !== -1 && args[since + 1]) {
  try {
    const before = JSON.parse(execFileSync('git', ['show', args[since + 1] + ':package.json'], { cwd: root, encoding: 'utf8' }));
    const [oldMajor, oldMinor] = split(before.version);
    if (oldMajor !== major || oldMinor !== minor) {
      raiseMinor = false;
      console.log('Major or minor was changed by hand (' + oldMajor + '.' + oldMinor + ' to ' + major + '.' + minor + '); keeping it.');
    }
  } catch {
    // The earlier commit is unknown (a new branch, or history not fetched): raise the minor number as asked.
  }
}
if (raiseMinor) minor += 1;

const next = (Number(pkg.buildNumber) || 0) + 1;
if (next > 65535) throw new Error('The build number cannot go above 65535 (a Windows version limit).');
pkg.version = major + '.' + minor + '.' + next;
pkg.buildNumber = next;
pkg.build.buildVersion = String(next);
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');

// Keep package-lock.json's own version in step, so npm install does not rewrite it.
const lockFile = path.join(root, 'package-lock.json');
if (fs.existsSync(lockFile)) {
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  lock.version = pkg.version;
  if (lock.packages && lock.packages['']) lock.packages[''].version = pkg.version;
  fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
}
console.log('Version is now', pkg.version);
