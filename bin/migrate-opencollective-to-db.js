// Execute this script in the production console
// Then verify data, then PR removal of this script

const db = require('../db');
const RedisService = require('../services/redis');

(async () => {
  try {
    RedisService.init();
    const redis = RedisService.getInstance();
    const opencollectiveUsernames = await redis.lrange(
      'verified_oc_usernames',
      0,
      -1,
    );
    redis.end();

    // OC usernames are case-insensitive
    const uniqueOpencollectiveUsernames = [
      ...new Set(opencollectiveUsernames.map((name) => name.toLowerCase())),
    ];

    // Want to make sure all Redis IDs are now in the DB
    // (could end up in DB before running this, even if very low chance)
    // Must do no-op UPDATE to include conflict row in RETURNING
    const { rows } = await db.query(
      `
        INSERT INTO verified_opencollective_usernames
        SELECT * FROM unnest($1::text[])
        ON CONFLICT (username)
        DO UPDATE SET username = EXCLUDED.username
        RETURNING *;
      `,
      [uniqueOpencollectiveUsernames],
    );

    const countMatch = uniqueOpencollectiveUsernames.length === rows.length;
    console.log(
      `
      ${uniqueOpencollectiveUsernames.length} unique Open Collective usernames in Redis
      ${rows.length} of those users now in the DB

      ${countMatch ? 'All good!' : 'Count mismatch!'}
      `,
    );
    await db.end();

    if (!countMatch) {
      throw new Error('Count mismatch');
    }
  } catch (error) {
    console.error('Something went wrong migrating the usernames!');
    throw error;
  }
})();
