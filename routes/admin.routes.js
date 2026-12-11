import { Router } from "express";
import { requireAdmin } from "../middleware/admin.middleware.js";
import {
  adminMe,
  approveCampaign,
  getCampaign,
  listCampaigns,
  pauseCampaign,
  rejectCampaign,
  resumeCampaign,
} from "../controller/admin.controller.js";

const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/me', adminMe);
adminRouter.get('/campaigns', listCampaigns);
adminRouter.get('/campaigns/:id', getCampaign);
adminRouter.post('/campaigns/:id/approve', approveCampaign);
adminRouter.post('/campaigns/:id/reject', rejectCampaign);
adminRouter.post('/campaigns/:id/pause', pauseCampaign);
adminRouter.post('/campaigns/:id/resume', resumeCampaign);

export default adminRouter;
