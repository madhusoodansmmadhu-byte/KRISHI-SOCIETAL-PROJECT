import { Router } from "express";

import { issueLiveVoiceTokenController } from "../controllers/liveVoice.controller.js";

const router = Router();

router.post("/token", issueLiveVoiceTokenController);

export default router;
