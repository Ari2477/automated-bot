
const axios = require("axios");
const fs = require("fs");
const os = require("os");
const path = require("path");

module.exports.config = {
  name: "ai",
  version: "2.0.0",
  role: 0,
  hasPrefix: false,
  aliases: ["gpt", "gimage"],
  description: "AI Chat, Image Analysis and Image Generation",
  usage: "ai [prompt] or reply to an image",
  credits: " ARI",
  cooldown: 3
};

const ARI_API = "https://ari-api-rn7y.onrender.com";

function getError(error) {
  return (
    error.response?.data?.error ||
    error.response?.data?.message ||
    error.message ||
    "Unknown error occurred."
  );
}

function editStatus(api, messageID, text) {
  if (messageID && typeof api.editMessage === "function") {
    api.editMessage(text, messageID);
  }
}

module.exports.run = async function ({ api, event, args }) {
  const promptText = args.join(" ").trim();
  const senderID = event.senderID;
  const threadID = event.threadID;

  const attachments = event.messageReply?.attachments || [];

  const repliedImage = attachments.find(
    a => a.type === "photo" || a.type === "image"
  );

  const imageUrl = repliedImage?.url;

  if (!promptText && !imageUrl) {
    return api.sendMessage(
      "❌ Please provide a prompt or reply to an image.\n\n" +
      "🎨 Generate: ai a beautiful anime city at night\n" +
      "🖼️ Analyze: Reply to an image with ai describe this picture",
      threadID,
      event.messageID
    );
  }

  api.sendMessage(
    "🤖 𝗔𝗥𝗜 𝗔𝗜 𝗜𝗦 𝗣𝗥𝗢𝗖𝗘𝗦𝗦𝗜𝗡𝗚...\nPlease wait.",
    threadID,
    async (err, info) => {
      if (err || !info) return;

      try {

        if (imageUrl) {
          const imageResponse = await axios.get(imageUrl, {
            responseType: "arraybuffer",
            timeout: 30000,
            maxContentLength: 10 * 1024 * 1024
          });

          const mimeType =
            imageResponse.headers["content-type"] || "image/jpeg";

          if (!/^image\/(jpeg|png|webp|gif)$/i.test(mimeType)) {
            throw new Error("Unsupported image format.");
          }

          const base64 = Buffer.from(imageResponse.data).toString("base64");

          const { data } = await axios.post(
            `${ARI_API}/api/ai/image/analyze`,
            {
              prompt: promptText || "Describe this image in detail.",
              image: `data:${mimeType};base64,${base64}`
            },
            {
              headers: { "Content-Type": "application/json" },
              timeout: 120000
            }
          );

          if (!data.success || !data.response) {
            throw new Error("AI did not return an analysis.");
          }

          const reply =
            `🖼️ 𝗔𝗥𝗜 𝗜𝗠𝗔𝗚𝗘 𝗔𝗡𝗔𝗟𝗬𝗦𝗜𝗦\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            `${data.response}\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            `🤖 Model: ${data.model || "ARI Vision"}`;

          return editStatus(api, info.messageID, reply);
        }

        
        const { data } = await axios.post(
          `${ARI_API}/api/ai/image/generate`,
          {
            prompt: promptText,
            size: "1024x1024"
          },
          {
            headers: { "Content-Type": "application/json" },
            timeout: 180000,
            maxContentLength: 30 * 1024 * 1024
          }
        );

        if (!data.success || !data.image_base64) {
          throw new Error("Image generation returned no image data.");
        }

        const base64 = data.image_base64.replace(
          /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
          ""
        );

        const imageBuffer = Buffer.from(base64, "base64");

        if (!imageBuffer.length) {
          throw new Error("Generated image is empty.");
        }

        const mimeType = data.mime_type || "image/jpeg";

        const extension = mimeType.includes("png")
          ? "png"
          : mimeType.includes("webp")
          ? "webp"
          : "jpg";

        const filePath = path.join(
          os.tmpdir(),
          `ari-generated-${Date.now()}.${extension}`
        );

        await fs.promises.writeFile(filePath, imageBuffer);

        editStatus(
          api,
          info.messageID,
          "✅ Image generated!\n📤 Sending your image..."
        );

        api.sendMessage(
          {
            body:
              `🎨 𝗔𝗥𝗜 𝗜𝗠𝗔𝗚𝗘 𝗚𝗘𝗡𝗘𝗥𝗔𝗧𝗘𝗗\n` +
              `━━━━━━━━━━━━━━━━━━\n` +
              `📝 Prompt: ${promptText}\n` +
              `🤖 Model: ${data.model || "FLUX.1 Schnell"}\n` +
              `━━━━━━━━━━━━━━━━━━`,
            attachment: fs.createReadStream(filePath)
          },
          threadID,
          async sendErr => {
            try {
              await fs.promises.unlink(filePath);
            } catch (_) {}

            if (sendErr) {
              console.error("Image Send Error:", sendErr);
              api.sendMessage(
                "❌ Generated successfully, but Messenger could not send the image.",
                threadID
              );
            }
          }
        );

      } catch (error) {
        console.error("ARI AI Error:", error.response?.data || error);

        editStatus(
          api,
          info.messageID,
          `❌ 𝗔𝗥𝗜 𝗔𝗜 𝗘𝗥𝗥𝗢𝗥\n━━━━━━━━━━━━━━━━━━\n${getError(error)}`
        );
      }
    }
  );
};
