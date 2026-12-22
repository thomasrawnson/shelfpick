from fastapi import FastAPI
from fastapi.middleware.cors import (
    CORSMiddleware,
)
from config import settings
from api.dependencies import (
    get_collection_service,
    get_game_service,
    get_picker_analytics_repository,
    get_play_repository,
    get_play_service,
)

from api.routers import (
    auth,
    billing,
    collection,
    discover,
    export_config,
    export_cover,
    feedback,
    games,
    game_night,
    health,
    imports,
    insights,
    picker,
    places,
    plays,
    rankings,
    scoresheets,
    stats,
    wishlist,
)

from logging_config import (
    configure_logging,
)
from middleware.request_logging import (
    RequestLoggingMiddleware,
)

configure_logging()

app = FastAPI(
    title="ShelfPick API",
    version="0.1.0",
)


app.add_middleware(
    RequestLoggingMiddleware
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=(
        settings.cors_origins
    ),
    allow_credentials=False,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allow_headers=[
    "Authorization",
    "Content-Type",
    "X-Game-Night-Guest",
    "X-Request-ID",
    ],
    expose_headers=[
        "X-Request-ID",
        "X-ShelfPick-Personalisation",
        "X-ShelfPick-Personalisation-Signals",
        "X-ShelfPick-Locked-Results",
    ],
    )

app.include_router(
    health.router
)

app.include_router(
    export_config.router
)

app.include_router(
    export_cover.router
)

app.include_router(
    games.router
)

app.include_router(
    collection.router
)

app.include_router(
    picker.router
)

app.include_router(
    game_night.router
)

app.include_router(
    plays.router
)

app.include_router(
    places.router
)

app.include_router(
    scoresheets.router
)

app.include_router(
    rankings.router
)

app.include_router(
    insights.router
)

app.include_router(
    stats.router
)

app.include_router(
    imports.router
)

app.include_router(
    auth.router
)

app.include_router(
    discover.router
)

app.include_router(
    wishlist.router
)

app.include_router(
    billing.router
)

app.include_router(
    feedback.router
)
