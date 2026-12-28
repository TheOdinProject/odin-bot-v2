// This script checks for any dependency install scripts that have not been approved or denied
// or any that have been but are not longer in use (stale), and is OS-agnostic.
// This script is run automatically in CI for any PRs that make changes to `package.json` or `package-lock.json`
// but can also be run independently via `node bin/check-install-scripts.js` in the repo root.

const { readFileSync } = require('node:fs');

function parse(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

const reviewedScripts = parse('./package.json').allowScripts ?? {};
const { packages } = parse('./package-lock.json');

// default is undefined and 0 makes for a more explicit condition later
process.exitCode = 0;

const packagesWithInstallScripts = Object.entries(packages)
  .filter(([_, package]) => package.hasInstallScript)
  .map(([key, value]) => {
    // aliased packages have a "name" field, otherwise the package name is at the end of the key
    const name = value.name || key.split('node_modules/').pop();
    return `${name}@${value.version}`;
  });

// check for unreviewed install scripts
for (const package of packagesWithInstallScripts) {
  const packageNameOnly = package.slice(0, package.lastIndexOf('@'));

  // `allowScripts` entries may be name-only i.e. not pinned to version
  if (
    reviewedScripts[package] !== undefined ||
    reviewedScripts[packageNameOnly] !== undefined
  ) {
    console.log(
      `${package} has a reviewed install script. No action required for this one.`,
    );
  } else {
    console.error(`::error::Unreviewed install script: ${package}`);
    process.exitCode = 1;
  }
}

// check for stale entries
for (const script of Object.keys(reviewedScripts)) {
  // some entries will be name only (i.e. all versions)
  const isInUse = packagesWithInstallScripts.some(
    (package) => package === script || package.startsWith(`${script}@`),
  );

  if (isInUse) {
    console.log(
      `Reviewed entry for ${script} script still in use. No action required for this one.`,
    );
  } else {
    console.error(
      `::error file=package.json::Stale install script that can be removed: ${script}`,
    );
    process.exitCode = 1;
  }
}

if (process.exitCode === 0) {
  console.log('No unreviewed or stale install scripts found');
}
