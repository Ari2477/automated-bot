
const axios = require("axios");
const fs = require("fs");
const os = require("os");
const path = require("path");

module.exports.config = {
  name: "ai",
  version: "4.1.0",
  role: 0,
  hasPrefix: false,
  aliases: ["gpt", "gimage"],
  description: "ARI AI Chat, Image Generation and Image Analysis",
  usage: "ai chat [prompt] | ai gen [prompt] | ai analyze [prompt]",
  credits: "ARI",
  cooldown: 3
};

const BASE_URL = "https://ari-api-rn7y.onrender.com";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const UI = {
  divider: "──────────────",

  menu: `୨୧ 𝗮𝗿𝗶

your little AI companion ♡

a cozy place for questions,
ideas, and creativity.

──────────────

✿ 𝗪𝗛𝗔𝗧 𝗖𝗔𝗡 𝗜 𝗗𝗢?

♡ 01 · chat with ari ai
   ask anything, anytime.

♡ 02 · create an image
   turn your imagination into art.

♡ 03 · understand pictures
   send a photo and explore its details.

──────────────

✿ 𝗛𝗢𝗪 𝗧𝗢 𝗨𝗦𝗘

💬 ai chat What is AI?

🎨 ai gen A dreamy pastel garden

🖼️ reply to a photo:
   ai analyze Describe this image

──────────────

made with a little magic ♡`,

  processing: `୨୧ 𝗮𝗿𝗶

just a little moment...
I'm preparing your answer ♡`,

  generating: `୨୧ 𝗮𝗿𝗶

creating something lovely...
please wait a little ♡`,

  analyzing: `୨୧ 𝗮𝗿𝗶 𝘃𝗶𝘀𝗶𝗼𝗻

taking a closer look...
I'll tell you what I notice ♡`
};


function edit(api, id, text) {
  if (!id) return;

  try {
    api.editMessage(text, id);
  } catch (error) {
    console.error("ARI Edit Error:", error);
  }
}

function getElapsed(startTime) {
  const seconds = (Date.now() - startTime) / 1000;
  return seconds < 10
    ? `${seconds.toFixed(2)}s`
    : `${seconds.toFixed(1)}s`;
}

function getError(error) {
  const status = error.response?.status;

  if (error.message === "IMAGE_URL_MISSING") {
    return "I couldn't retrieve the photo URL. Please send the image again.";
  }

  if (error.message === "INVALID_IMAGE_URL") {
    return "The image attachment has an invalid URL.";
  }

  if (error.message === "UNSUPPORTED_IMAGE_FORMAT") {
    return "Please use a JPG, PNG, or WebP image.";
  }

  if (error.message === "IMAGE_TOO_LARGE") {
    return "The image is too large. Please send an image smaller than 10 MB.";
  }

  if (error.message === "EMPTY_IMAGE") {
    return "The downloaded image appears to be empty. Please try again.";
  }

  if (error.message === "INVALID_IMAGE_DATA") {
    return "The image data appears to be invalid. Please send it again.";
  }

  if (status === 413) {
    return "The image or request is too large.";
  }

  if (status === 429) {
    return "ARI is receiving too many requests. Please wait a moment.";
  }

  if (status >= 500) {
    return "The AI service is temporarily unavailable. Please try again later.";
  }

  if (
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT"
  ) {
    return "The request took too long. Please try again.";
  }

  if (
    error.code === "ENOTFOUND" ||
    error.code === "ECONNREFUSED"
  ) {
    return "Unable to connect to ARI. Please try again later.";
  }

  return "Something went wrong. Please try again in a little while.";
}

function sendMessage(api, text, threadID, messageID) {
  return api.sendMessage(text, threadID, messageID);
}

function getImageAttachment(event) {
  const attachments =
    event.messageReply?.attachments || [];

  if (!Array.isArray(attachments)) {
    return null;
  }

  return attachments.find(item => {
    if (!item) return false;

    const type = String(item.type || "").toLowerCase();

    return (
      type === "photo" ||
      type === "image" ||
      type.startsWith("image/")
    );
  }) || null;
}

function getImageUrl(attachment) {
  if (!attachment) return null;

  return (
    attachment.url ||
    attachment.payload?.url ||
    attachment.image_data?.url ||
    attachment.imageData?.url ||
    attachment.largePreviewUrl ||
    attachment.previewUrl ||
    attachment.preview_url ||
    null
  );
}


async function downloadImage(url) {
  if (!url) {
    throw new Error("IMAGE_URL_MISSING");
  }

  let parsed;

  try {
    parsed = new URL(url);
  } catch {
    throw new Error("INVALID_IMAGE_URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("INVALID_IMAGE_URL");
  }

  const response = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 30000,
    maxRedirects: 3,
    maxContentLength: MAX_IMAGE_BYTES,
    headers: {
      Accept: "image/jpeg,image/png,image/webp"
    }
  });

  const buffer = Buffer.from(response.data);

  if (!buffer.length) {
    throw new Error("EMPTY_IMAGE");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("IMAGE_TOO_LARGE");
  }

  const header = buffer.subarray(0, 12);

  let mime = null;

  if (
    header[0] === 0xFF &&
    header[1] === 0xD8 &&
    header[2] === 0xFF
  ) {
    mime = "image/jpeg";
  }

  else if (
    header.subarray(0, 8).equals(
      Buffer.from([
        0x89, 0x50, 0x4E, 0x47,
        0x0D, 0x0A, 0x1A, 0x0A
      ])
    )
  ) {
    mime = "image/png";
  }

  else if (
    header.toString("ascii", 0, 4) === "RIFF" &&
    header.toString("ascii", 8, 12) === "WEBP"
  ) {
    mime = "image/webp";
  }

  if (!mime) {
    throw new Error("UNSUPPORTED_IMAGE_FORMAT");
  }

  return {
    buffer,
    mime
  };
}


async function saveImage(buffer, mime) {
  const extension =
    mime === "image/png"
      ? "png"
      : mime === "image/webp"
      ? "webp"
      : "jpg";

  const filePath = path.join(
    os.tmpdir(),
    `ari-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.${extension}`
  );

  await fs.promises.writeFile(filePath, buffer);

  return filePath;
}


module.exports.run = async function ({
  api,
  event,
  args
}) {
  const threadID = event.threadID;
  const senderID = event.senderID;
  const messageID = event.messageID;

  const input = args.join(" ").trim();
  const parts = input.split(/\s+/);

  const mode = (parts.shift() || "").toLowerCase();
  const prompt = parts.join(" ").trim();

  const isChat = mode === "chat";

  const isGenerate =
    mode === "gen" ||
    mode === "generate";

  const isAnalyze =
    mode === "analyze" ||
    mode === "analysis";


  if (
    !mode ||
    mode === "menu" ||
    mode === "help"
  ) {
    return sendMessage(
      api,
      UI.menu,
      threadID,
      messageID
    );
  }


  if (!isChat && !isGenerate && !isAnalyze) {
    return sendMessage(
      api,
      `୨୧ 𝗮𝗿𝗶

I couldn't recognize that command.

type 𝗮𝗶 to see what I can do ♡`,
      threadID,
      messageID
    );
  }

  if (!prompt && !isAnalyze) {
    return sendMessage(
      api,
      `୨୧ 𝗮𝗿𝗶

please tell me what you'd like me to do ♡

example:
ai chat Explain artificial intelligence`,
      threadID,
      messageID
    );
  }


  const repliedImage = isAnalyze
    ? getImageAttachment(event)
    : null;

  if (isAnalyze && !repliedImage) {
    return sendMessage(
      api,
      `୨୧ 𝗮𝗿𝗶 𝘃𝗶𝘀𝗶𝗼𝗻

no image detected ♡

please reply directly to a photo,
then send:

ai analyze Describe this image`,
      threadID,
      messageID
    );
  }

  const imageUrl = isAnalyze
    ? getImageUrl(repliedImage)
    : null;

  if (isAnalyze && !imageUrl) {
    return sendMessage(
      api,
      `୨୧ 𝗮𝗿𝗶 𝘃𝗶𝘀𝗶𝗼𝗻

I found your attachment, but couldn't
retrieve its image URL.

please send the photo again ♡`,
      threadID,
      messageID
    );
  }


  const startTime = Date.now();


  const processingText = isGenerate
    ? UI.generating
    : isAnalyze
    ? UI.analyzing
    : UI.processing;

  api.sendMessage(
    processingText,
    threadID,
    async (err, info) => {
      if (err || !info) {
        console.error("ARI Processing Error:", err);
        return;
      }

      const processingID = info.messageID;

      try {


        if (isChat) {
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

          if (
            !data.success ||
            typeof data.response !== "string" ||
            !data.response.trim()
          ) {
            throw new Error("EMPTY_AI_RESPONSE");
          }

          const elapsed = getElapsed(startTime);

          return edit(
            api,
            processingID,
`୨୧ 𝗮𝗿𝗶

${data.response.trim()}

──────────────
♡ hope that helps!

⏱ response time: ${elapsed}`
          );
        }

      

        if (isGenerate) {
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
              maxContentLength: 30 * 1024 * 1024,
              maxBodyLength: 30 * 1024 * 1024
            }
          );

          if (
            !data.success ||
            typeof data.image_base64 !== "string"
          ) {
            throw new Error("IMAGE_GENERATION_FAILED");
          }

          const base64 = data.image_base64.replace(
            /^data:image\/[^;]+;base64,/i,
            ""
          );

          const buffer = Buffer.from(base64, "base64");

          if (!buffer.length) {
            throw new Error("EMPTY_IMAGE");
          }

          const mime = data.mime_type || "image/jpeg";

          const filePath = await saveImage(
            buffer,
            mime
          );

          const elapsed = getElapsed(startTime);

          edit(
            api,
            processingID,
`୨୧ 𝗮𝗿𝗶

your creation is ready! ♡

sending your image now...
⏱ generation time: ${elapsed}`
          );

          return api.sendMessage(
            {
              body:
`୨୧ 𝗮𝗿𝗶 𝗰𝗿𝗲𝗮𝘁𝗲

your imagination, brought to life ♡

✿ ${prompt}

──────────────
⏱ creation time: ${elapsed}
made with a little magic ♡`,

              attachment: fs.createReadStream(filePath)
            },
            threadID,
            async sendErr => {
              try {
                await fs.promises.unlink(filePath);
              } catch (_) {}

              if (sendErr) {
                console.error(
                  "ARI Image Send Error:",
                  sendErr
                );

                api.sendMessage(
`୨୧ 𝗮𝗿𝗶

your image was created, but I
couldn't send it to Messenger.

please try again ♡`,
                  threadID
                );
              }
            }
          );
        }


        if (isAnalyze) {
    
          const {
            buffer,
            mime
          } = await downloadImage(imageUrl);
          
          const base64 = buffer.toString("base64");

          const { data } = await axios.post(
            `${BASE_URL}/api/ai/image/analyze`,
            {
              prompt:
                prompt ||
                "Describe this image carefully and explain its important details.",

              image: `data:${mime};base64,${base64}`
            },
            {
              headers: {
                "Content-Type": "application/json"
              },
              timeout: 120000,
              maxBodyLength: 15 * 1024 * 1024,
              maxContentLength: 15 * 1024 * 1024
            }
          );

          if (
            !data.success ||
            typeof data.response !== "string" ||
            !data.response.trim()
          ) {
            throw new Error("IMAGE_ANALYSIS_FAILED");
          }

          const elapsed = getElapsed(startTime);

          return edit(
            api,
            processingID,
`୨୧ 𝗮𝗿𝗶 𝘃𝗶𝘀𝗶𝗼𝗻

${data.response.trim()}

──────────────
♡ a little observation from ari

⏱ analysis time: ${elapsed}`
          );
        }

      } catch (error) {
        console.error(
          "ARI AI Error:",
          error.response?.data || error
        );

        const elapsed = getElapsed(startTime);
        const message = getError(error);

        edit(
          api,
          processingID,
`୨୧ 𝗮𝗿𝗶

${message}

──────────────
♡ please try again.

⏱ time elapsed: ${elapsed}`
        );
      }
    }
  );
};
