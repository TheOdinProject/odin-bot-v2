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

  async #updateQueue(newQueue) {
    await db.query(
      `
        UPDATE rotations
        SET queue = $1::text[]
        WHERE name = $2;
      `,
      [newQueue, this.name],
    );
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

    const newQueue = [...currentQueue, ...addedMembers.map(({ id }) => id)];
    await this.#updateQueue(newQueue);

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

    reply += await this.#formatQueue(newQueue, interaction.guild);

    return await interaction.reply(reply);
  }

  async #remove({ currentQueue, memberToRemove, interaction }) {
    const newQueue = currentQueue.filter((id) => id !== memberToRemove.id);

    await this.#updateQueue(newQueue);

    const formattedQueue = await this.#formatQueue(newQueue, interaction.guild);
    return await interaction.reply(
      `${memberToRemove} removed from the queue\n\n${formattedQueue}`,
    );
  }

  async #swap({ currentQueue, mentionedMembers, interaction }) {
    const [firstMember, secondMember] = mentionedMembers;
    const firstMemberIndex = currentQueue.indexOf(firstMember.id);
    const secondMemberIndex = currentQueue.indexOf(secondMember.id);

    const newQueue = [...currentQueue];
    newQueue[firstMemberIndex] = secondMember.id;
    newQueue[secondMemberIndex] = firstMember.id;

    await this.#updateQueue(newQueue);

    const formattedQueue = await this.#formatQueue(newQueue, interaction.guild);
    return await interaction.reply(
      `${firstMember} swapped with ${secondMember}\n\n${formattedQueue}`,
    );
  }

  async #rotate({ currentQueue, interaction }) {
    const newQueue = [...currentQueue.slice(1), currentQueue[0]];
    await this.#updateQueue(newQueue);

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
          currentQueue,
          memberToRemove: mentionedMembers[0],
          interaction,
        });
      case 'swap':
        return await this.#swap({
          currentQueue,
          mentionedMembers,
          interaction,
        });
      case 'rotate':
        return await this.#rotate({ currentQueue, interaction });
      default:
        return await this.#read({ currentQueue, interaction });
    }
  }
}

module.exports = RotationService;
