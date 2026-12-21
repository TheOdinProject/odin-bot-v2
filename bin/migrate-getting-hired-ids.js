// Execute this script in the production console
// Then verify data, then PR removal of this script

const db = require('../db');
const RedisService = require('../services/redis');

(async () => {
  try {
    RedisService.init();
    const redis = RedisService.getInstance();
    const listKeys = [
      'maintainerTriageRotationList',
      'emailRotationList',
      'verified_oc_usernames',
    ];

    const keys = await redis.keys('*');
    const userIds = keys.filter((key) => !listKeys.includes(key));
    redis.end();

    // Want to make sure all Redis IDs are now in the DB
    // (could end up in DB before running this)
    // Must do no-op UPDATE to include conflict row in RETURNING
    const { rows } = await db.query(
      `
        INSERT INTO getting_hired_participants
        SELECT * FROM unnest($1::text[])
        ON CONFLICT (discord_id)
        DO UPDATE SET discord_id = EXCLUDED.discord_id
        RETURNING *;
      `,
      [userIds],
    );
    console.log(
      `
      ${userIds.length} users in Redis
      ${rows.length} of those users now in the DB

      ${userIds.length === rows.length ? 'All good!' : 'Count mismatch!'}
      `,
    );
    await db.end();
  } catch (error) {
    console.error('Something went wrong migrating the users!');
    console.error(error);
  }
})();
