import { Router } from "express";
import multer from "multer";

import { identifyProduceController } from "../controllers/produce.controller.js";
import { MAX_PRODUCE_IMAGE_BYTES } from "../validators/produceIdentify.validator.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PRODUCE_IMAGE_BYTES,
    files: 1,
  },
});

function handleSingleImageUpload(request, response, next) {
  upload.single("image")(request, response, (err) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        response.status(413).json({
          error: {
            code: "IMAGE_TOO_LARGE",
            message: "Image size exceeds the 8 MB limit. Please upload a smaller photograph.",
          },
        });
        return;
      }

      response.status(400).json({
        error: {
          code: "UPLOAD_ERROR",
          message: "Unable to process the uploaded image file.",
        },
      });
      return;
    }

    next(err);
  });
}

router.post("/identify", handleSingleImageUpload, identifyProduceController);

export default router;
