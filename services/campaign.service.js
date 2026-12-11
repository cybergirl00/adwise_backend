import Campaigns, { CAMPAIGN_STATUS } from "../models/campaign.model.js";
import Media from "../models/media.model.js";
import Transaction from "../models/transactions.model.js";
import User from "../models/user.model.js";

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

/*
 * Dates are picked as calendar days ("2026-12-20") and stored as midnight UTC of that day.
 * A campaign runs from 00:00 Lagos on its start day until 24:00 Lagos on its end day.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const startsAt = (date) => new Date(date).getTime() - LAGOS_OFFSET_MS;
const endsAt = (date) => new Date(date).getTime() + DAY_MS - LAGOS_OFFSET_MS;

/** True when a live campaign's dates, days and hours allow it to show right now. */
export function isScheduledNow(campaign, now = new Date()) {
  const s = campaign.schedule || {};
  const t = now.getTime();
  if (s.startDate && t < startsAt(s.startDate)) return false;
  if (s.endDate && t >= endsAt(s.endDate)) return false;
  const lagos = new Date(t + LAGOS_OFFSET_MS);
  if (Array.isArray(s.days) && s.days.length > 0 && !s.days.includes(DAY_NAMES[lagos.getUTCDay()])) return false;
  if (s.startHour != null && s.endHour != null) {
    const hour = lagos.getUTCHours();
    if (hour < s.startHour || hour >= s.endHour) return false;
  }
  return true;
}

/** Puts a campaign's unspent budget back in the owner's wallet and records it. */
export async function refundRemaining(campaign, reason) {
  const amount = Math.max(0, Number(campaign.budget) || 0);
  if (amount === 0) return 0;
  const owner = await User.findOne({ clerkId: campaign.clerkId });
  if (!owner) return 0;
  owner.balance += amount;
  campaign.budget = 0;
  await owner.save();
  await Transaction.create({
    desc: `${reason}: ${campaign.title}`,
    status: 1,
    type: 1,
    clerkId: campaign.clerkId,
    amount,
  });
  return amount;
}

/** Campaigns with their media and owner attached, shaped for the dashboard. */
export async function withMediaAndOwner(campaigns) {
  const mediaIds = [...new Set(campaigns.map((c) => c.mediaId).filter(Boolean))];
  const ownerIds = [...new Set(campaigns.map((c) => c.clerkId))];
  const [media, owners] = await Promise.all([
    Media.find({ _id: { $in: mediaIds } }).select('title mediaUrl').lean(),
    User.find({ clerkId: { $in: ownerIds } }).select('clerkId firstName lastName email imageUrl balance').lean(),
  ]);
  const mediaById = Object.fromEntries(media.map((m) => [String(m._id), m]));
  const ownerById = Object.fromEntries(owners.map((o) => [o.clerkId, o]));
  return campaigns.map((c) => {
    const m = mediaById[String(c.mediaId)];
    return {
      ...c,
      clickCount: (c.clickIds || []).length,
      clickIds: undefined,
      media: m ? { _id: String(m._id), title: m.title, mediaUrl: m.mediaUrl } : null,
      owner: ownerById[c.clerkId] || null,
    };
  });
}

/** Ends live campaigns whose end date has passed and returns what they didn't spend. */
export async function endFinishedCampaigns(now = new Date()) {
  const live = await Campaigns.find({ status: CAMPAIGN_STATUS.LIVE, 'schedule.endDate': { $ne: null } });
  let ended = 0;
  for (const campaign of live) {
    if (now.getTime() < endsAt(campaign.schedule.endDate)) continue;
    campaign.status = CAMPAIGN_STATUS.ENDED;
    await refundRemaining(campaign, 'Unspent budget returned after campaign ended');
    await campaign.save();
    ended += 1;
  }
  return ended;
}

/** Campaigns created before reviews existed were already running; keep them live. */
export async function migrateLegacyCampaigns() {
  const res = await Campaigns.updateMany({ status: { $exists: false } }, { $set: { status: CAMPAIGN_STATUS.LIVE } });
  if (res.modifiedCount) console.log(`Marked ${res.modifiedCount} existing campaign(s) as live`);
}
