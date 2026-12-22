import { Router } from "express";
import multer from "multer";

import {
  remove,
  signedUrl,
  upload,
} from "../controllers/images.controller.js";
import { requireSupabaseAuth } from "../middleware/auth.middleware.js";
import { requireCsrf } from "../services/authSession.service.js";

const router = Router();
const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024,
    files: 1,
  },
});

router.use(requireSupabaseAuth);
router.post("/", requireCsrf, uploadMiddleware.single("image"), upload);
router.get("/:id/signed-url", signedUrl);
router.delete("/:id", requireCsrf, remove);

export default router;
