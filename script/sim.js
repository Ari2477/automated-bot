
const axios = require("axios");

const endpoint =
  "https://markdevs-last-api-s7d0.onrender.com/sim?q=";

const lastBotReplies = new Map();
const activeChats = new Map();

module.exports.config = {
  name: "sim",
  version: "3.0.0",
  role: 0,
  aliases: ["Sim"],
  credits: "Ari", //api by mark
  description: "Personal Continuous SimSimi Chat",
  cooldown: 0,
  hasPrefix: false
};

async function sendSimSimi(api, event, message) {
  const { threadID, messageID, senderID } = event;

  try {
    const { data } = await axios.get(
      `${endpoint}${encodeURIComponent(message)}`,
      { timeout: 20000 }
    );

    if (data.error) {
      throw new Error(data.error);
    }

    const reply = data.response;

    if (!reply) {
      throw new Error("Empty API response");
    }

    api.sendMessage(reply, threadID, (err, info) => {
      if (err || !info) return;

      lastBotReplies.set(info.messageID, {
        threadID,
        senderID
      });

      if (lastBotReplies.size > 1000) {
        const oldest = lastBotReplies.keys().next().value;
        lastBotReplies.delete(oldest);
      }
    }, messageID);

  } catch (error) {
    console.error(
      "SIM API ERROR:",
      error.response?.data || error.message
    );

    api.sendMessage(
      "May problema ako ngayon. Try mo ulit.",
      threadID,
      messageID
    );
  }
}

module.exports.run = async function ({
  api,
  event,
  args
}) {
  const { threadID, messageID, senderID } = event;
  const input = args.join(" ").trim();

  const sessionID = `${threadID}_${senderID}`;

  if (input.toLowerCase() === "stop") {
    activeChats.delete(sessionID);

    return api.sendMessage(
      "Sige, stop na muna tayo.",
      threadID,
      messageID
    );
  }

  if (!input) {
    activeChats.set(sessionID, true);

    return api.sendMessage(
      "Ano?",
      threadID,
      (err, info) => {
        if (err || !info) return;

        lastBotReplies.set(info.messageID, {
          threadID,
          senderID
        });
      },
      messageID
    );
  }

  activeChats.set(sessionID, true);

  return sendSimSimi(api, event, input);
};

module.exports.handleEvent = async function ({
  api,
  event
}) {
  if (!event.messageReply) return;
  if (!event.body || !event.body.trim()) return;

  const { threadID, senderID, messageReply } = event;

  if (messageReply.senderID !== api.getCurrentUserID()) {
    return;
  }

  const botReply = lastBotReplies.get(
    messageReply.messageID
  );

  if (!botReply) return;

  if (botReply.threadID !== threadID) return;
  if (botReply.senderID !== senderID) return;

  const sessionID = `${threadID}_${senderID}`;

  if (!activeChats.has(sessionID)) return;

  return sendSimSimi(
    api,
    event,
    event.body.trim()
  );
};
