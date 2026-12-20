import { RouteServiceError, getDrivingRoute } from "../services/osrmRoute.service.js";

export async function getDrivingRouteController(request, response, next) {
  try {
    const { originLat, originLng, destLat, destLng } = request.query;
    const data = await getDrivingRoute({
      originLat,
      originLng,
      destLat,
      destLng,
    });

    response.status(200).json({
      status: "ok",
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function getMultiLegRoutesController(request, response, next) {
  try {
    const legs = request.body?.legs;
    if (!Array.isArray(legs) || legs.length === 0 || legs.length > 10) {
      throw new RouteServiceError(
        "INVALID_ROUTE_LEGS",
        400,
        "Provide between 1 and 10 route legs to calculate.",
      );
    }

    const results = await Promise.all(
      legs.map(async (leg) => {
        try {
          const route = await getDrivingRoute({
            originLat: leg.originLat,
            originLng: leg.originLng,
            destLat: leg.destLat,
            destLng: leg.destLng,
          });
          return {
            id: String(leg.id ?? ""),
            ...route,
          };
        } catch (err) {
          return {
            id: String(leg.id ?? ""),
            available: false,
            error: {
              code: err.code ?? "OSRM_UNAVAILABLE",
              message: err.message,
            },
          };
        }
      }),
    );

    response.status(200).json({
      status: "ok",
      data: {
        legs: results,
      },
    });
  } catch (error) {
    next(error);
  }
}
