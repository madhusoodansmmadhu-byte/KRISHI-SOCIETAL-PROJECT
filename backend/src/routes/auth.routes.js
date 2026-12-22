import { Router } from "express";

import {
  createProfile,
  csrf,
  clearRegistrationDraft,
  getRegistrationDraft,
  login,
  logout,
  session,
  signup,
  saveRegistrationDraft,
  updateProfile,
} from "../controllers/auth.controller.js";
import { requireSupabaseUser } from "../middleware/auth.middleware.js";
import { requireCsrf } from "../services/authSession.service.js";

const router = Router();

router.get("/csrf", csrf);
router.get("/draft", getRegistrationDraft);
router.post("/draft", requireCsrf, saveRegistrationDraft);
router.delete("/draft", requireCsrf, clearRegistrationDraft);
router.post("/signup", requireCsrf, signup);
router.post("/login", requireCsrf, login);
router.post("/logout", requireCsrf, logout);
router.get("/session", requireSupabaseUser, session);
router.post("/profile", requireCsrf, requireSupabaseUser, createProfile);
router.patch("/profile", requireCsrf, requireSupabaseUser, updateProfile);

export default router;
