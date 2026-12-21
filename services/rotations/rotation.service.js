const { escapeMarkdown, GuildMember } = require('discord.js');
const db = require('../../db');

class RotationService {
  static rotations = [];

  constructor(name) {
    this.name = name;
    RotationService.rotations.push(name);
  }

  async #getQueue() {
    const { rows } = await db.query(
      'SELECT queue FROM rotations WHERE name = $1;',
      [this.name],
    );

    const rowFound = Boolean(rows.length);
    const currentQueue = rows[0]?.queue;

    return [currentQueue, rowFound];
  }

  async #idsToMembers(ids, guild) {
    return Promise.all(
      ids.map(async (memberId) => {
        try {
          return await guild.members.fetch(memberId);
        } catch {
          return memberId;
        }
      }),
    );
  }

  async #formatQueue(queue, guild) {
    const queueMembers = await this.#idsToMembers(queue, guild);

    const formattedQueue = queueMembers
      .map((member, i) => {
        const displayName =
          member instanceof GuildMember
            ? member.nickname || member.user.username
            : `User not in server (ID: ${member})`;
        return `${escapeMarkdown(displayName)} ${i === 0 ? '*(current)* >' : '>'}`;
      })
      .join(' ');
    const capitalizedRotationName =
      this.name[0].toUpperCase() + this.name.slice(1);

    return formattedQueue
      ? `${capitalizedRotationName} rotation queue order: ${formattedQueue}`
      : 'No members';
  }

  async #add({ currentQueue, mentionedMembers, interaction }) {
    const addedMembers = [];
    const membersAlreadyInQueue = [];
    let nonMembersMentioned = false;

    for (const member of mentionedMembers) {
      const inServer = member instanceof GuildMember;
      if (!inServer) {
        nonMembersMentioned = true;
        continue;
      }

      if (currentQueue.includes(member.id)) {
        membersAlreadyInQueue.push(member);
      } else if (!addedMembers.includes(member)) {
        addedMembers.push(member);
      }
    }

    const { rows } = await db.query(
      `
        UPDATE rotations
        SET queue = array_cat(queue, $1::text[])
        WHERE name = $2
        RETURNING queue;
      `,
      [addedMembers.map(({ id }) => id), this.name],
    );

    let reply = '';
    if (nonMembersMentioned) {
      reply +=
        "Tried to add a user who isn't in the server - user not added to the queue\n\n";
    }
    if (membersAlreadyInQueue.length) {
      const mentions = membersAlreadyInQueue.map((member) => member.toString());
      reply += `${mentions.join(' ')} not added as they are already in the queue\n\n`;
    }
    if (addedMembers.length) {
      const mentions = addedMembers.map((member) => member.toString());
      reply += `${mentions.join(' ')} successfully added to the queue\n\n`;
    }

    const newQueue = rows[0].queue;
    reply += await this.#formatQueue(newQueue, interaction.guild);

    return await interaction.reply(reply);
  }

  async #remove({ memberToRemove, interaction }) {
    const { rows } = await db.query(
      `
        UPDATE rotations
        SET queue = array_remove(queue, $1)
        WHERE name = $2
        RETURNING queue;
      `,
      [memberToRemove.id, this.name],
    );

    const newQueue = rows[0].queue;
    const formattedQueue = await this.#formatQueue(newQueue, interaction.guild);
    return await interaction.reply(
      `${memberToRemove} removed from the queue\n\n${formattedQueue}`,
    );
  }

  async #swap({ mentionedMembers, interaction }) {
    const [firstMember, secondMember] = mentionedMembers;

    const { rows } = await db.query(
      `
        UPDATE rotations
        SET queue[array_position(queue, $1)] = $2,
          queue[array_position(queue, $2)] = $1
        WHERE name = $3
          AND $1 = ANY(queue)
          AND $2 = ANY(queue)
        RETURNING queue;
      `,
      [firstMember.id, secondMember.id, this.name],
    );

    if (!rows.length) {
      return await interaction.reply(
        'Could not swap as not all provided values are in the queue',
      );
    }

    const newQueue = rows[0].queue;
    const formattedQueue = await this.#formatQueue(newQueue, interaction.guild);
    return await interaction.reply(
      `${firstMember} swapped with ${secondMember}\n\n${formattedQueue}`,
    );
  }

  async #rotate({ interaction }) {
    const { rows } = await db.query(
      `
        UPDATE rotations
        SET queue = array_append(queue[2:], queue[1])
        WHERE name = $1
        RETURNING queue;
      `,
      [this.name],
    );

    const newQueue = rows[0].queue;
    const formattedQueue = await this.#formatQueue(newQueue, interaction.guild);
    return await interaction.reply(
      `<@${newQueue[0]}>, it's your turn for the ${this.name} rotation\n\n${formattedQueue}`,
    );
  }

  async #read({ currentQueue, interaction }) {
    const formattedQueue = await this.#formatQueue(
      currentQueue,
      interaction.guild,
    );
    return await interaction.reply(formattedQueue);
  }

  #getMembers(interactionOptions) {
    const members = [];
    for (let i = 0; i < 10; i += 1) {
      const option = `user${i}`;
      const mentionedMember =
        interactionOptions.getMember(option) ??
        interactionOptions.getUser(option);

      if (mentionedMember) {
        members.push(mentionedMember);
      }
    }
    return members;
  }

  async handleInteraction(interaction) {
    const subcommand = interaction.options.getSubcommand();

    const [currentQueue, rowFound] = await this.#getQueue();
    if (!rowFound) {
      return await interaction.reply(
        `No rotation called "${this.name}" found in the database! This should be automatically seeded on bot startup, so check that.`,
      );
    }

    const subcommandsNeedingMultipleMembers = ['swap', 'rotate'];
    if (
      currentQueue.length < 2 &&
      subcommandsNeedingMultipleMembers.includes(subcommand)
    ) {
      return await interaction.reply(
        'Fewer than two members in the queue. Try adding some with the `add` subcommand!',
      );
    }

    const mentionedMembers = this.#getMembers(interaction.options);

    switch (subcommand) {
      case 'add':
        return await this.#add({ currentQueue, mentionedMembers, interaction });
      case 'remove':
        return await this.#remove({
          memberToRemove: mentionedMembers[0],
          interaction,
        });
      case 'swap':
        return await this.#swap({ mentionedMembers, interaction });
      case 'rotate':
        return await this.#rotate({ interaction });
      default:
        return await this.#read({ currentQueue, interaction });
    }
  }
}

module.exports = RotationService;
