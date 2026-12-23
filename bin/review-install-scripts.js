const { readFileSync } = require('node:fs');

function parse(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

const allowedScripts = parse('./package.json').allowScripts;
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
  if (allowedScripts[package] === undefined) {
    console.error(`::error::Unreviewed install script: ${package}`);
    process.exitCode = 1;
  }
}

// check for stale listings
for (const package of Object.keys(allowedScripts)) {
  if (!packagesWithInstallScripts.includes(package)) {
    console.error(
      `::error file=package.json::Stale install script that can be removed: ${package}`,
    );
    process.exitCode = 1;
  }
}

if (process.exitCode === 0) {
  console.log('No unreviewed or stale install scripts found');
}
