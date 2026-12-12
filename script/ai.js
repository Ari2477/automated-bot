
const axios = require("axios");
const fs = require("fs");
const os = require("os");
const path = require("path");

module.exports.config = {
  name: "ai",
  version: "3.0.0",
  role: 0,
  hasPrefix: false,
  aliases: ["gpt", "gimage"],
  description: "ARI AI Chat, Image Generator and Image Analyzer",
  usage: "ai",
  credits: "ARI",
  cooldown: 3
};

const BASE_URL = "https://ari-api-rn7y.onrender.com";

function edit(api, id, text) {
  if (id) api.editMessage(text, id);
}

function getError(error) {
  return error.response?.data?.error ||
    error.response?.data?.message ||
    error.message ||
    "Unknown error.";
}

module.exports.run = async function ({ api, event, args }) {
  const threadID = event.threadID;
  const senderID = event.senderID;
  const messageID = event.messageID;

  const input = args.join(" ").trim();
  const parts = input.split(/\s+/);
  const mode = (parts.shift() || "").toLowerCase();
  const prompt = parts.join(" ").trim();

  const replyAttachments =
    event.messageReply?.attachments || [];

  const repliedImage = replyAttachments.find(
    item => ["photo", "image"].includes(item.type)
  );


  if (!mode || mode === "menu" || mode === "help") {
    return api.sendMessage(
`🤖 𝗔𝗥𝗜 𝗔𝗜 𝗔𝗦𝗦𝗜𝗦𝗧𝗔𝗡𝗧
━━━━━━━━━━━━━━━━━━

Choose your AI mode:

💬 1. NORMAL AI CHAT
Ask anything and get an AI answer.

🎨 2. IMAGE GENERATION
Generate an image from your text prompt.

🖼️ 3. IMAGE ANALYSIS
Reply to an image and let AI analyze it.

━━━━━━━━━━━━━━━━━━
𝗛𝗢𝗪 𝗧𝗢 𝗨𝗦𝗘:

💬 ai chat What is AI?
🎨 ai gen A futuristic city at night
🖼️ Reply to a photo:
ai analyze Describe this image

━━━━━━━━━━━━━━━━━━
Powered by ARI API`,
      threadID,
      messageID
    );
  }



  const validModes = ["chat", "gen", "generate", "analyze", "analysis"];

  if (!validModes.includes(mode)) {
    return api.sendMessage(
      "❌ Invalid mode!\n\nType ai to see the available options.",
      threadID,
      messageID
    );
  }

  if (!prompt && mode !== "analyze" && mode !== "analysis") {
    return api.sendMessage(
      "❌ Please provide a prompt.",
      threadID,
      messageID
    );
  }

  if ((mode === "analyze" || mode === "analysis") && !repliedImage) {
    return api.sendMessage(
      "❌ Please reply to an image first, then type:\nai analyze Describe this image",
      threadID,
      messageID
    );
  }

  if ((mode === "analyze" || mode === "analysis") && !prompt) {
  }


  api.sendMessage(
    "🤖 𝗔𝗥𝗜 𝗔𝗜 𝗜𝗦 𝗣𝗥𝗢𝗖𝗘𝗦𝗦𝗜𝗡𝗚...\nPlease wait.",
    threadID,
    async (err, info) => {
      if (err || !info) return;

      try {


        if (mode === "chat") {
          const { data } = await axios.get(
            `${BASE_URL}/api/gpt4-convo`,
            {
              params: {
                prompt,
                uid: senderID
              },
              timeout: 90000
            }
          );

          if (!data.success || !data.response) {
            throw new Error("No AI response received.");
          }

          return edit(
            api,
            info.messageID,
`💬 𝗔𝗥𝗜 𝗔𝗜 𝗥𝗘𝗦𝗣𝗢𝗡𝗦𝗘
━━━━━━━━━━━━━━━━━━

${data.response}

━━━━━━━━━━━━━━━━━━
🤖 Model: ${data.model || "ARI AI"}
👤 User ID: ${senderID}`
          );
        }


        if (mode === "gen" || mode === "generate") {
          const { data } = await axios.post(
            `${BASE_URL}/api/ai/image/generate`,
            {
              prompt,
              size: "1024x1024"
            },
            {
              headers: {
                "Content-Type": "application/json"
              },
              timeout: 180000,
              maxContentLength: 30 * 1024 * 1024
            }
          );

          if (!data.success || !data.image_base64) {
            throw new Error("Image generation returned no image.");
          }

          const base64 = data.image_base64.replace(
            /^data:image\/[^;]+;base64,/i,
            ""
          );

          const buffer = Buffer.from(base64, "base64");

          if (!buffer.length) {
            throw new Error("Generated image is empty.");
          }

          const mime = data.mime_type || "image/jpeg";

          const extension = mime.includes("png")
            ? "png"
            : mime.includes("webp")
            ? "webp"
            : "jpg";

          const filePath = path.join(
            os.tmpdir(),
            `ari-${Date.now()}.${extension}`
          );

          await fs.promises.writeFile(filePath, buffer);

          edit(
            api,
            info.messageID,
            "✅ Image generated!\n📤 Sending image..."
          );

          return api.sendMessage(
            {
              body:
`🎨 𝗔𝗥𝗜 𝗜𝗠𝗔𝗚𝗘 𝗚𝗘𝗡𝗘𝗥𝗔𝗧𝗘𝗗
━━━━━━━━━━━━━━━━━━
📝 Prompt: ${prompt}
🤖 Model: ${data.model || "FLUX.1 Schnell"}
━━━━━━━━━━━━━━━━━━`,
              attachment: fs.createReadStream(filePath)
            },
            threadID,
            async sendErr => {
              try {
                await fs.promises.unlink(filePath);
              } catch (_) {}

              if (sendErr) {
                console.error("Image send error:", sendErr);
                api.sendMessage(
                  "❌ Image was generated but could not be sent.",
                  threadID
                );
              }
            }
          );
        }


        if (mode === "analyze" || mode === "analysis") {
          const imageUrl = repliedImage.url;

          const imageResponse = await axios.get(imageUrl, {
            responseType: "arraybuffer",
            timeout: 30000,
            maxContentLength: 10 * 1024 * 1024
          });

          const mime =
            imageResponse.headers["content-type"] || "image/jpeg";

          if (!/^image\/(jpeg|png|webp|gif)$/i.test(mime)) {
            throw new Error("Unsupported image format.");
          }

          const base64 = Buffer.from(
            imageResponse.data
          ).toString("base64");

          const { data } = await axios.post(
            `${BASE_URL}/api/ai/image/analyze`,
            {
              prompt: prompt || "Describe this image in detail.",
              image: `data:${mime};base64,${base64}`
            },
            {
              headers: {
                "Content-Type": "application/json"
              },
              timeout: 120000,
              maxBodyLength: 15 * 1024 * 1024
            }
          );

          if (!data.success || !data.response) {
            throw new Error("No analysis received.");
          }

          return edit(
            api,
            info.messageID,
`🖼️ 𝗔𝗥𝗜 𝗜𝗠𝗔𝗚𝗘 𝗔𝗡𝗔𝗟𝗬𝗦𝗜𝗦
━━━━━━━━━━━━━━━━━━

${data.response}

━━━━━━━━━━━━━━━━━━
🤖 Model: ${data.model || "ARI Vision"}`
          );
        }

      } catch (error) {
        console.error("ARI AI Error:", error.response?.data || error);

        edit(
          api,
          info.messageID,
          `❌ 𝗔𝗥𝗜 𝗔𝗜 𝗘𝗥𝗥𝗢𝗥\n━━━━━━━━━━━━━━━━━━\n${getError(error)}`
        );
      }
    }
  );
};
