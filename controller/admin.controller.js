import mongoose from "mongoose";
import Campaigns, { CAMPAIGN_STATUS } from "../models/campaign.model.js";
import Transaction from "../models/transactions.model.js";
import { refundRemaining, withMediaAndOwner } from "../services/campaign.service.js";

const STATUS_BY_NAME = {
  review: CAMPAIGN_STATUS.IN_REVIEW,
  live: CAMPAIGN_STATUS.LIVE,
  rejected: CAMPAIGN_STATUS.REJECTED,
  paused: CAMPAIGN_STATUS.PAUSED,
  ended: CAMPAIGN_STATUS.ENDED,
};

export const adminMe = (req, res) => res.status(200).json({ admin: true, clerkId: req.adminId });

/** Campaigns by status (?status=review|live|rejected|paused|ended|all) plus a count for each status. */
export const listCampaigns = async (req, res) => {
  try {
    const name = String(req.query.status || "review");
    const filter = name === "all" ? {} : { status: STATUS_BY_NAME[name] ?? CAMPAIGN_STATUS.IN_REVIEW };
    // Oldest first in the review queue, so nobody waits too long; newest first elsewhere.
    const sort = name === "review" ? { createdAt: 1 } : { updatedAt: -1 };
    const [campaigns, grouped] = await Promise.all([
      Campaigns.find(filter).sort(sort).limit(200).lean(),
      Campaigns.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    ]);
    const counts = Object.fromEntries(Object.keys(STATUS_BY_NAME).map((k) => [k, 0]));
    for (const g of grouped) {
      const key = Object.keys(STATUS_BY_NAME).find((k) => STATUS_BY_NAME[k] === g._id);
      if (key) counts[key] = g.n;
    }
    return res.status(200).json({ data: await withMediaAndOwner(campaigns), counts });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

/** One campaign with its media and owner, for the review screen. */
export const getCampaign = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Campaign not found" });
    const campaign = await Campaigns.findById(req.params.id).lean();
    if (!campaign) return res.status(404).json({ message: "Campaign not found" });
    const [data] = await withMediaAndOwner([campaign]);
    return res.status(200).json({ data });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

async function findCampaign(req, res) {
  const campaign = await Campaigns.findById(req.params.id);
  if (!campaign) res.status(404).json({ message: "Campaign not found" });
  return campaign;
}

export const approveCampaign = async (req, res) => {
  try {
    const campaign = await findCampaign(req, res);
    if (!campaign) return;
    if (campaign.status !== CAMPAIGN_STATUS.IN_REVIEW) {
      return res.status(400).json({ message: "Only campaigns in review can be approved" });
    }
    campaign.status = CAMPAIGN_STATUS.LIVE;
    campaign.reviewNote = req.body?.note || undefined;
    campaign.reviewedBy = req.adminId;
    campaign.reviewedAt = new Date();
    await campaign.save();
    if (campaign.fundingTransactionId) {
      await Transaction.updateOne(
        { _id: campaign.fundingTransactionId },
        { $set: { status: 1, desc: `Campaign funding for ${campaign.title}` } },
      );
    }
    return res.status(200).json({ message: "Campaign approved and live", data: campaign });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

export const rejectCampaign = async (req, res) => {
  try {
    const note = String(req.body?.note || "").trim();
    if (note.length < 5) return res.status(400).json({ message: "Tell the business why, so they can fix it" });
    const campaign = await findCampaign(req, res);
    if (!campaign) return;
    if (campaign.status !== CAMPAIGN_STATUS.IN_REVIEW) {
      return res.status(400).json({ message: "Only campaigns in review can be rejected" });
    }
    const refunded = await refundRemaining(campaign, "Budget returned, campaign not approved");
    if (campaign.fundingTransactionId) {
      await Transaction.updateOne({ _id: campaign.fundingTransactionId }, { $set: { status: 2 } });
    }
    campaign.status = CAMPAIGN_STATUS.REJECTED;
    campaign.reviewNote = note;
    campaign.reviewedBy = req.adminId;
    campaign.reviewedAt = new Date();
    await campaign.save();
    return res.status(200).json({ message: "Campaign rejected and budget returned", refunded, data: campaign });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

export const pauseCampaign = async (req, res) => {
  try {
    const campaign = await findCampaign(req, res);
    if (!campaign) return;
    if (campaign.status !== CAMPAIGN_STATUS.LIVE) return res.status(400).json({ message: "Only live campaigns can be paused" });
    campaign.status = CAMPAIGN_STATUS.PAUSED;
    campaign.reviewNote = String(req.body?.note || "").trim() || "Paused by Adwise";
    campaign.reviewedBy = req.adminId;
    campaign.reviewedAt = new Date();
    await campaign.save();
    return res.status(200).json({ message: "Campaign paused", data: campaign });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

export const resumeCampaign = async (req, res) => {
  try {
    const campaign = await findCampaign(req, res);
    if (!campaign) return;
    if (campaign.status !== CAMPAIGN_STATUS.PAUSED) return res.status(400).json({ message: "Only paused campaigns can be resumed" });
    campaign.status = CAMPAIGN_STATUS.LIVE;
    campaign.reviewNote = undefined;
    campaign.reviewedBy = req.adminId;
    campaign.reviewedAt = new Date();
    await campaign.save();
    return res.status(200).json({ message: "Campaign resumed", data: campaign });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};
