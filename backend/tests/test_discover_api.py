from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from api.current_user import get_current_user
from api.dependencies import get_discover_service
from api.main import app
from bgg.client import BGGSourceUnavailableError
from services.discover_service import DiscoverRecommendationResult


client = TestClient(app)


class FakeDiscoverService:
    def __init__(self):
        self.calls = []

    def get_recommendation_result(self, mode="hot", limit=10):
        self.calls.append((mode, limit))
        return DiscoverRecommendationResult(
            recommendations=[],
            personalisation=(
                "personalised" if mode == "for_you" else "not_applicable"
            ),
            signals=("preferences", "rankings") if mode == "for_you" else (),
        )


class FullDiscoverService(FakeDiscoverService):
    def __init__(self, total=10):
        super().__init__()
        self.total = total

    def get_recommendation_result(self, mode="hot", limit=10):
        self.calls.append((mode, limit))
        return DiscoverRecommendationResult(
            recommendations=[{"rank": rank} for rank in range(min(self.total, limit))],
            personalisation="personalised",
            signals=("collection",),
        )


def get_for_you(tier, service, **params):
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(tier=tier)
    app.dependency_overrides[get_discover_service] = lambda: service
    try:
        return client.get(
            "/discover",
            params={"mode": "for_you", **params},
            headers={"Origin": "http://localhost:5173"},
        )
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("limit", [4, 10, 20])
def test_free_user_receives_only_the_first_three_for_you_results(limit):
    response = get_for_you("FREE", FullDiscoverService(total=20), limit=limit)

    assert response.status_code == 200
    assert response.json() == [{"rank": 0}, {"rank": 1}, {"rank": 2}]
    assert response.headers["x-shelfpick-locked-results"] == str(limit - 3)
    exposed = response.headers["access-control-expose-headers"].lower()
    assert "x-shelfpick-locked-results" in exposed


def test_free_user_cannot_widen_or_page_past_the_preview():
    response = get_for_you("FREE", FullDiscoverService(), limit=20, offset=3)

    assert response.json() == [{"rank": 0}, {"rank": 1}, {"rank": 2}]


@pytest.mark.parametrize("total", [0, 2, 3])
def test_free_user_with_three_or_fewer_results_has_nothing_locked(total):
    response = get_for_you("FREE", FullDiscoverService(total=total))

    assert len(response.json()) == total
    assert response.headers["x-shelfpick-locked-results"] == "0"


def test_pro_user_receives_every_for_you_result():
    response = get_for_you("PRO", FullDiscoverService())

    assert len(response.json()) == 10
    assert response.headers["x-shelfpick-locked-results"] == "0"


def test_pro_user_can_load_personalized_discover():
    service = FakeDiscoverService()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(tier="PRO")
    app.dependency_overrides[get_discover_service] = lambda: service

    try:
        response = client.get(
            "/discover",
            params={"mode": "for_you"},
            headers={"Origin": "http://localhost:5173"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert service.calls == [("for_you", 10)]
    assert response.headers["x-shelfpick-personalisation"] == "personalised"
    assert response.headers["x-shelfpick-personalisation-signals"] == "preferences,rankings"
    exposed_headers = {
        header.strip().lower()
        for header in response.headers["access-control-expose-headers"].split(",")
    }
    assert "x-shelfpick-personalisation" in exposed_headers
    assert "x-shelfpick-personalisation-signals" in exposed_headers


def test_unavailable_discover_source_is_not_an_empty_success():
    class UnavailableDiscoverService:
        def get_recommendation_result(self, mode="hot", limit=10):
            raise BGGSourceUnavailableError(
                source="hot",
                status_code=502,
            )

    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(tier="FREE")
    app.dependency_overrides[get_discover_service] = UnavailableDiscoverService

    try:
        response = client.get("/discover", params={"mode": "hot"})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 502
    assert response.json() == {
        "detail": "Recommendations are temporarily unavailable. Please try again."
    }


def test_top100_is_unavailable_without_calling_discover_service():
    class EmptyDiscoverService:
        def get_recommendation_result(
            self,
            mode="hot",
            limit=10,
        ):
            raise AssertionError("Top 100 must fail before source retrieval")
            return DiscoverRecommendationResult(
                recommendations=[],
                personalisation="not_applicable",
            )

    app.dependency_overrides[get_current_user] = (
        lambda: SimpleNamespace(tier="FREE")
    )
    app.dependency_overrides[get_discover_service] = (
        EmptyDiscoverService
    )

    try:
        response = client.get(
            "/discover",
            params={"mode": "top100"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
