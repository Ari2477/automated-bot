
const axios = require("axios");


const SIM_API = "https://simsimi-htf3.onrender.com/sim";

const SIM_API_KEY = "arishjashdjaa";

const lastBotReplies = new Map();
const activeChats = new Map();

module.exports.config = {
  name: "sim",
  version: "4.0.0",
  role: 0,
  aliases: ["Sim"],
  credits: "Ari",
  description: "ARI SIM AI Continuous Conversation",
  cooldown: 0,
  hasPrefix: false
};


async function sendSimAI(api, event, message) {
  const { threadID, messageID, senderID } = event;

  const sessionID = `${threadID}_${senderID}`;

  try {
    const { data } = await axios.get(SIM_API, {
      params: {
        q: message,
        uid: sessionID,
        key: SIM_API_KEY
      },
      timeout: 60000
    });

    if (!data.success) {
      throw new Error(data.error || "SIM API error");
    }

    const reply = data.answer || data.respond;

    if (!reply) {
      throw new Error("Empty AI response");
    }

    api.sendMessage(
      reply,
      threadID,
      (err, info) => {
        if (err || !info) return;

        lastBotReplies.set(info.messageID, {
          threadID,
          senderID
        });

        if (lastBotReplies.size > 1000) {
          const oldest = lastBotReplies.keys().next().value;
          lastBotReplies.delete(oldest);
        }
      },
      messageID
    );

  } catch (error) {
    console.error(
      "SIM AI ERROR:",
      error.response?.data || error.message
    );

    api.sendMessage(
      "may problema sa utak ko ngayon, mamaya ulit.",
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
      "sige puh",
      threadID,
      messageID
    );
  }

  if (!input) {
    activeChats.set(sessionID, true);

    return api.sendMessage(
      "ano?",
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

  return sendSimAI(api, event, input);
};


module.exports.handleEvent = async function ({
  api,
  event
}) {
  if (!event.messageReply) return;
  if (!event.body || !event.body.trim()) return;

  const {
    threadID,
    senderID,
    messageReply
  } = event;

  if (String(messageReply.senderID) !== String(api.getCurrentUserID())) {
    return;
  }

  const botReply = lastBotReplies.get(
    messageReply.messageID
  );

  if (!botReply) return;

  if (String(botReply.threadID) !== String(threadID)) return;
  if (String(botReply.senderID) !== String(senderID)) return;

  const sessionID = `${threadID}_${senderID}`;

  if (!activeChats.has(sessionID)) return;

  return sendSimAI(
    api,
    event,
    event.body.trim()
  );
};
