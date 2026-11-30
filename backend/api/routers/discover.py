import xml.etree.ElementTree as ET
from typing import Literal

import httpx
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response,
)

from api.dependencies import (
    get_discover_service,
)
from api.current_user import get_current_user
from database.models import User
from services.entitlements import Feature, can_use
from services.discover_service import (
    FREE_FOR_YOU_RESULTS,
    TOP_100_ENABLED,
    DiscoverService,
)


router = APIRouter()


@router.get(
    "/discover"
)
def get_discover_recommendations(
    response: Response,
    mode: Literal["hot", "top100", "for_you"] = Query("hot"),
    limit: int = Query(
        10,
        ge=1,
        le=20,
    ),
    service: DiscoverService = Depends(
        get_discover_service
    ),
    current_user: User = Depends(get_current_user),
):
    if mode == "top100" and not TOP_100_ENABLED:
        raise HTTPException(status_code=404, detail="Not found")

    preview_only = mode == "for_you" and not can_use(
        current_user,
        Feature.PERSONALIZED_DISCOVER,
    )

    try:
        result = service.get_recommendation_result(
            mode=mode,
            limit=limit,
        )
        recommendations = result.recommendations
        if preview_only:
            recommendations = recommendations[:FREE_FOR_YOU_RESULTS]
        response.headers["X-ShelfPick-Personalisation"] = result.personalisation
        response.headers["X-ShelfPick-Personalisation-Signals"] = ",".join(result.signals)
        response.headers["X-ShelfPick-Locked-Results"] = str(
            len(result.recommendations) - len(recommendations)
        )
        return recommendations
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=(
                "BoardGameGeek took too long "
                "to respond. Please try again."
            ),
        ) from exc
    except (
        httpx.HTTPStatusError,
        RuntimeError,
        ET.ParseError,
        ValueError,
    ) as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "Recommendations are temporarily "
                "unavailable. Please try again."
            ),
        ) from exc
