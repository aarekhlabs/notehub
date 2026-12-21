// Raises the build number before every packaged build. The version is major.minor.build: you change major and minor by
// hand in package.json ("version"), and this script sets the third part to the new build number, so every build, and
// every Microsoft Store package (major.minor.build.0), is higher than the one before. It also writes buildNumber and
// build.buildVersion (the macOS bundle version). Runs from the prepack and predist scripts; by hand: npm run bump-build
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
const [major, minor] = String(pkg.version).split('.').map((n) => parseInt(n, 10));
if (!Number.isInteger(major) || !Number.isInteger(minor)) throw new Error('package.json version must start with major.minor: ' + pkg.version);
const next = (Number(pkg.buildNumber) || 0) + 1;
if (next > 65535) throw new Error('The build number cannot go above 65535 (a Windows version limit).');
pkg.version = major + '.' + minor + '.' + next;
pkg.buildNumber = next;
pkg.build.buildVersion = String(next);
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
// Keep package-lock.json's own version in step, so npm install does not rewrite it.
const lockFile = path.join(__dirname, '..', 'package-lock.json');
if (fs.existsSync(lockFile)) {
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  lock.version = pkg.version;
  if (lock.packages && lock.packages['']) lock.packages[''].version = pkg.version;
  fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
}
console.log('Version is now', pkg.version, '(build ' + next + ')');
