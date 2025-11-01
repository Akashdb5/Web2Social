import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  buildFallbackPayload,
} from "./common.js";
import { generateYoutubeShort } from "./youtubeShort.js";
import { generateTikTok } from "./tikTok.js";
import { generateXThread } from "./xThread.js";
import { generateInstagram } from "./instagram.js";
import { generateFacebook } from "./facebook.js";
import { generateLinkedIn } from "./linkedin.js";
import { generatePinterest } from "./pinterest.js";
import { generateReddit } from "./reddit.js";
import { generateStoryboard } from "./storyboard.js";

export { DEFAULT_SOCIAL_SYSTEM_PROMPT } from "./common.js";

export async function generateSocialContent(context, plan) {
  const fallbackBundle = buildFallbackPayload(context);
  const sharedContext = {
    ...context,
    fallback: fallbackBundle,
  };

  const outputs = {};
  const rawBundle = {};
  let usedFallback = false;

  const youtube = await generateYoutubeShort(sharedContext, plan);
  outputs.youtubeShort = youtube.value;
  rawBundle.youtubeShort = youtube.raw;
  usedFallback ||= youtube.fallbackUsed;

  const tikTok = await generateTikTok(sharedContext, plan);
  outputs.tikTok = tikTok.value;
  rawBundle.tikTok = tikTok.raw;
  usedFallback ||= tikTok.fallbackUsed;

  const xThread = await generateXThread(sharedContext, plan);
  outputs.xThread = xThread.value;
  rawBundle.xThread = xThread.raw;
  usedFallback ||= xThread.fallbackUsed;

  const instagram = await generateInstagram(sharedContext, plan);
  outputs.instagram = instagram.value;
  rawBundle.instagram = instagram.raw;
  usedFallback ||= instagram.fallbackUsed;

  const facebook = await generateFacebook(sharedContext, plan);
  outputs.facebook = facebook.value;
  rawBundle.facebook = facebook.raw;
  usedFallback ||= facebook.fallbackUsed;

  const linkedin = await generateLinkedIn(sharedContext, plan);
  outputs.linkedin = linkedin.value;
  rawBundle.linkedin = linkedin.raw;
  usedFallback ||= linkedin.fallbackUsed;

  const pinterest = await generatePinterest(sharedContext, plan);
  outputs.pinterest = pinterest.value;
  rawBundle.pinterest = pinterest.raw;
  usedFallback ||= pinterest.fallbackUsed;

  const reddit = await generateReddit(sharedContext, plan);
  outputs.reddit = reddit.value;
  rawBundle.reddit = reddit.raw;
  usedFallback ||= reddit.fallbackUsed;

  const storyboard = await generateStoryboard(sharedContext, plan);
  outputs.storyboard = storyboard.value;
  rawBundle.storyboard = storyboard.raw;
  usedFallback ||= storyboard.fallbackUsed;

  return {
    value: outputs,
    raw: JSON.stringify(rawBundle, null, 2),
    fallback: usedFallback,
  };
}
