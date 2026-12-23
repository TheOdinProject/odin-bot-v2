const config = require('../../../config');
const { GuildMember, Role } = require('../discord');

const backerRole = new Role(config.roles.backer, 'backer');

module.exports = {
  unverified: {
    nonBacker: {
      member: new GuildMember({ id: '0', username: 'Member' }),
    },
    backer: {
      member: new GuildMember({ id: '0', username: 'Member' }),
      opencollectiveUsername: 'unverifiedBacker',
    },
  },
  verifiedBacker: {
    withRole: {
      member: new GuildMember({
        id: '1',
        username: 'BackerWithRole',
        roles: [backerRole],
      }),
      opencollectiveUsername: 'verifiedBackerWithRole',
    },
    withoutRole: {
      member: new GuildMember({
        id: '2',
        username: 'BackerWithoutRole',
      }),
      opencollectiveUsername: 'verifiedBackerWithoutRole',
    },
  },
};
