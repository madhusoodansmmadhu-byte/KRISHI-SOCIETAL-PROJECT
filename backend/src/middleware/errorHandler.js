export function notFoundHandler(request, response) {
  response.status(404).json({
    error: {
      message: `Route not found: ${request.method} ${request.originalUrl}`,
    },
  });
}

export function errorHandler(error, _request, response, _next) {
  const status = Number.isInteger(error.status) ? error.status : 500;

  console.error(error);
  response.status(status).json({
    error: {
      message: status === 500 ? "Internal server error" : error.message,
    },
  });
}
