require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder
} = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const JOB_BOARD_CHANNEL_ID = '1487981367923970198';

const jobs = new Map();
const applications = new Map();

/* ---------------- UTIL ---------------- */

function jobId() {
  return 'JOB-' + Math.floor(1000 + Math.random() * 9000);
}

/* ---------------- COMMAND ---------------- */

const commands = [
  {
    name: 'job',
    description: 'Create a marketplace job'
  }
];

/* ---------------- REGISTER ---------------- */

const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);

async function registerCommands() {
  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: commands }
  );
}

/* ---------------- READY ---------------- */

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  await registerCommands();
  console.log('Commands registered');
});

/* ---------------- EMBED BUILDER ---------------- */

function buildJob(job) {
  return new EmbedBuilder()
    .setTitle(`💼 ${job.title}`)
    .setColor(0x3498db)
    .setDescription(
`📌 ${job.type}
📝 ${job.desc}
💰 ${job.pay}
📍 ${job.location}
⏰ ${job.duration}

⚙️ Status: ${job.status}`
    )
    .setFooter({ text: job.id });
}

/* ---------------- INTERACTIONS ---------------- */

client.on('interactionCreate', async interaction => {

  /* ================= /JOB ================= */
  if (interaction.isChatInputCommand() && interaction.commandName === 'job') {

    const menu = new StringSelectMenuBuilder()
      .setCustomId('job_type')
      .setPlaceholder('Select job type')
      .addOptions([
        { label: '🟢 Hiring', value: 'Hiring' },
        { label: '🟡 Contract', value: 'Contract' },
        { label: '🔵 Service', value: 'Service' }
      ]);

    return interaction.reply({
      content: '💼 Create a job listing:',
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true
    });
  }

  /* ================= TYPE SELECT ================= */
  if (interaction.isStringSelectMenu() && interaction.customId === 'job_type') {

    const type = interaction.values[0];

    const modal = new ModalBuilder()
      .setCustomId(`job_create_${type}`)
      .setTitle('Create Job');

    const fields = [
      { id: 'title', label: 'Job Title', style: TextInputStyle.Short },
      { id: 'desc', label: 'Description', style: TextInputStyle.Paragraph },
      { id: 'pay', label: 'Payment', style: TextInputStyle.Short },
      { id: 'location', label: 'Location', style: TextInputStyle.Short },
      { id: 'duration', label: 'Duration', style: TextInputStyle.Short }
    ];

    modal.addComponents(
      ...fields.map(f =>
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId(f.id)
            .setLabel(f.label)
            .setStyle(f.style)
            .setRequired(true)
        )
      )
    );

    return interaction.showModal(modal);
  }

  /* ================= CREATE JOB ================= */
  if (interaction.isModalSubmit() && interaction.customId.startsWith('job_create_')) {

    const id = jobId();

    const job = {
      id,
      type: interaction.customId.replace('job_create_', ''),
      owner: interaction.user.id,
      title: interaction.fields.getTextInputValue('title'),
      desc: interaction.fields.getTextInputValue('desc'),
      pay: interaction.fields.getTextInputValue('pay'),
      location: interaction.fields.getTextInputValue('location'),
      duration: interaction.fields.getTextInputValue('duration'),
      status: 'open'
    };

    jobs.set(id, job);
    applications.set(id, []);

    const embed = buildJob(job);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`apply_${id}`)
        .setLabel('Apply')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(`manage_${id}`)
        .setLabel('Manage Status')
        .setStyle(ButtonStyle.Secondary)
    );

    const channel = await client.channels.fetch(JOB_BOARD_CHANNEL_ID);

    const msg = await channel.send({
      embeds: [embed],
      components: [row]
    });

    job.messageId = msg.id;

    return interaction.reply({ content: '✅ Job posted', ephemeral: true });
  }

  /* ================= APPLY ================= */
  if (interaction.isButton() && interaction.customId.startsWith('apply_')) {

    const jobId = interaction.customId.replace('apply_', '');
    const job = jobs.get(jobId);

    applications.get(jobId).push({
      id: interaction.user.id,
      tag: interaction.user.tag
    });

    const owner = await client.users.fetch(job.owner);

    const embed = new EmbedBuilder()
      .setTitle('📥 New Application')
      .setDescription(
`👤 ${interaction.user.tag}
💼 ${job.title}
💰 ${job.pay}`
      )
      .setColor(0x2ecc71);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`accept_${jobId}_${interaction.user.id}`)
        .setLabel('Accept')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(`reject_${jobId}_${interaction.user.id}`)
        .setLabel('Reject')
        .setStyle(ButtonStyle.Danger)
    );

    await owner.send({ embeds: [embed], components: [row] });

    return interaction.reply({ content: '📨 Applied', ephemeral: true });
  }

  /* ================= MANAGE → STATUS ================= */
  if (interaction.isButton() && interaction.customId.startsWith('manage_')) {

    const jobId = interaction.customId.replace('manage_', '');
    const job = jobs.get(jobId);

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`status_${jobId}`)
      .setPlaceholder(`Current: ${job.status}`)
      .addOptions([
        { label: '🟢 Open', value: 'open' },
        { label: '🟡 Filling Fast', value: 'mid' },
        { label: '🔴 Closed', value: 'closed' }
      ]);

    return interaction.reply({
      content: `⚙️ Update status for **${job.title}**`,
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true
    });
  }

  /* ================= STATUS UPDATE ================= */
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('status_')) {

    const jobId = interaction.customId.replace('status_', '');
    const job = jobs.get(jobId);

    job.status = interaction.values[0];

    const updatedEmbed = buildJob(job);

    const channel = await client.channels.fetch(JOB_BOARD_CHANNEL_ID);
    const message = await channel.messages.fetch(job.messageId);

    await message.edit({ embeds: [updatedEmbed] });

    return interaction.reply({
      content: `✅ Status updated → ${job.status}`,
      ephemeral: true
    });
  }

  /* ================= ACCEPT / REJECT ================= */
  if (interaction.isButton() && interaction.customId.startsWith('accept_')) {

    const [, jobId, userId] = interaction.customId.split('_');
    const user = await client.users.fetch(userId);

    await user.send(`✅ Accepted for ${jobId}`);

    return interaction.reply({ content: 'Accepted', ephemeral: true });
  }

  if (interaction.isButton() && interaction.customId.startsWith('reject_')) {

    const [, jobId, userId] = interaction.customId.split('_');
    const user = await client.users.fetch(userId);

    await user.send(`❌ Rejected for ${jobId}`);

    return interaction.reply({ content: 'Rejected', ephemeral: true });
  }

});

/* ---------------- LOGIN ---------------- */

client.login(process.env.TOKEN);