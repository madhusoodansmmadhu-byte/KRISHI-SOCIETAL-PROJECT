export function notFoundHandler(request, response) {
  response.status(404).json({
    error: {
      message: `Route not found: ${request.method} ${request.originalUrl}`,
    },
  });
}

export function errorHandler(error, _request, response, _next) {
  const status = Number.isInteger(error.status) ? error.status : 500;

  const isSafeAppError =
    error.name === "ProduceAiError" ||
    error.name === "VoiceLiveError" ||
    error.name === "RouteServiceError";

  if (status >= 500 && !isSafeAppError) {
    console.error(`[${error.code ?? "SERVER_ERROR"}]`, error.message);
  }

  response.status(status).json({
    error: {
      code: error.code ?? (status === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR"),
      message: status === 500 && !isSafeAppError ? "Internal server error" : error.message,
    },
  });
}
