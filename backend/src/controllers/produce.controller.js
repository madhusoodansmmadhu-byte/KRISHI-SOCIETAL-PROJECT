import { identifyProduceFromImage } from "../services/geminiProduce.service.js";
import { validateUploadedProduceImage } from "../validators/produceIdentify.validator.js";

export async function identifyProduceController(request, response, next) {
  try {
    const fileValidation = validateUploadedProduceImage(request.file);
    if (!fileValidation.valid) {
      response.status(fileValidation.status).json({
        error: {
          code: fileValidation.code,
          message: fileValidation.message,
        },
      });
      return;
    }

    const result = await identifyProduceFromImage({
      buffer: request.file.buffer,
      mimeType: fileValidation.mimeType,
    });

    response.status(200).json({
      status: "ok",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
