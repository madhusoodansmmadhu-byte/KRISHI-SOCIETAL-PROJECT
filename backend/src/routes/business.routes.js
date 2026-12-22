import { Router } from "express";

import { create, list, remove, update } from "../controllers/business.controller.js";
import { requireSupabaseAuth } from "../middleware/auth.middleware.js";
import { requireCsrf } from "../services/authSession.service.js";

const router = Router();

router.use(requireSupabaseAuth);
router.get("/:resource", list);
router.post("/:resource", requireCsrf, create);
router.patch("/:resource/:id", requireCsrf, update);
router.delete("/:resource/:id", requireCsrf, remove);

export default router;
