import { Router } from "express";

import {
  getDrivingRouteController,
  getMultiLegRoutesController,
} from "../controllers/route.controller.js";

const router = Router();

router.get("/driving", getDrivingRouteController);
router.post("/legs", getMultiLegRoutesController);

export default router;
