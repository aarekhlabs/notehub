// Prepares a release: raises the build number, commits it and tags the commit as v<version>.
// Pushing the tag starts the Release workflow (.github/workflows/release.yml), which builds the installers
// and creates a draft GitHub release. Nothing is pushed by this script; it prints the push command.
// Run on an up-to-date main with no uncommitted changes: npm run release
const { execFileSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

function fail(message) {
  console.error(message);
  process.exit(1);
}

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch !== 'main') fail('Releases are made from main. You are on ' + branch + '.');
if (git('status', '--porcelain')) fail('Commit or discard your changes first: git status shows uncommitted work.');

git('fetch', '--quiet', 'origin', 'main');
if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') fail('origin/main has commits you do not have. Run git pull first.');

execFileSync(process.execPath, [path.join(__dirname, 'bump-build.js')], { cwd: root, stdio: 'inherit' });
const version = require(path.join(root, 'package.json')).version;
const tag = 'v' + version;
if (git('tag', '--list', tag)) fail('The tag ' + tag + ' already exists.');

git('add', 'package.json', 'package-lock.json');
git('commit', '--quiet', '-m', 'Release ' + version);
git('tag', '-a', tag, '-m', 'Note Hub Desktop ' + version);

console.log('\nCommitted and tagged ' + tag + '. To build the installers and create the draft release, run:');
console.log('  git push origin main ' + tag);
