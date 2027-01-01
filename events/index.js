const { globSync } = require('node:fs');
const path = require('path');

const eventFiles = globSync('./events/**/*.js', {
  exclude: ['events/index.js', 'events/**/*.test.js'],
});

const events = new Map();

eventFiles.forEach((file) => {
  const filePath = path.resolve(file);
  const event = require(filePath);
  events.set(event.name, event);
});

module.exports = events;
