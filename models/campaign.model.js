import mongoose from "mongoose";

/**
 * Campaign status.
 * Every new campaign starts IN_REVIEW and only an admin can make it LIVE.
 */
export const CAMPAIGN_STATUS = {
  IN_REVIEW: 0,
  LIVE: 1,
  REJECTED: 2,
  PAUSED: 3,
  ENDED: 4,
};

const campaignSchema = new mongoose.Schema({
  title: { type: String, required: [true, 'title is required'], trim: true, minLength: 2 },
  description: { type: String },
  clerkId: { type: String, required: [true, 'Clerk Id id required'] },
  audience: { type: String },
  category: { type: String },
  /** What is left to spend. Clicks are paid from this. */
  budget: { type: Number, default: 0 },
  /** What the business funded the campaign with, so spend = totalBudget - budget. */
  totalBudget: { type: Number, default: 0 },
  mediaId: { type: String, required: [true, "Media Ad is required"] },
  format: { type: String },
  redirectUrl: { type: String, default: 'https://adwise.vercel.app' },
  clickIds: { type: Array(String), default: [] },

  // Review
  status: { type: Number, default: CAMPAIGN_STATUS.IN_REVIEW, index: true },
  reviewNote: { type: String },
  reviewedBy: { type: String },
  reviewedAt: { type: Date },
  /** The wallet transaction that holds the budget: settled on approval, refunded on rejection. */
  fundingTransactionId: { type: String },

  // Ad
  goal: { type: String },
  businessName: { type: String, trim: true },
  headlines: { type: [String], default: [] },
  descriptions: { type: [String], default: [] },
  callToAction: { type: String },
  displayUrl: { type: String },

  // Targeting
  targeting: {
    locations: { type: [String], default: [] },
    ageRanges: { type: [String], default: [] },
    gender: { type: String, default: 'all' },
    languages: { type: [String], default: [] },
    devices: { type: [String], default: [] },
  },

  // Budget, schedule and bidding
  budgetType: { type: String, enum: ['daily', 'total'], default: 'total' },
  dailyBudget: { type: Number },
  schedule: {
    startDate: { type: Date },
    endDate: { type: Date },
    /** Empty means every day. Values: Mon, Tue, … Sun. */
    days: { type: [String], default: [] },
    /** Hours in Lagos time (0–24); null means all day. */
    startHour: { type: Number, default: null },
    endHour: { type: Number, default: null },
    timezone: { type: String, default: 'Africa/Lagos' },
  },
  bidding: {
    strategy: { type: String, default: 'clicks' },
    maxCpc: { type: Number, default: null },
  },
  frequencyCapPerDay: { type: Number, default: null },
}, { timestamps: true })

const Campaigns = mongoose.model("Campaigns", campaignSchema)

export default Campaigns;
